"use strict";
/* Orra sticky stages (pass 7, Daksh; scroll-fix pass): each section
   has a "perfect stage" scroll position where its effect is fully
   composed. Near a stage, wheel scrolling meets rubber-band
   resistance — deltas are scaled down as you pull away, so it
   catches — and when genuine vertical scrolling comes to rest
   inside the catch radius the page gently settles into the stage
   instead of stopping wherever it was left. Continued scrolling
   accumulates and breaks through; nothing traps.
   Wheel gets the full virtual-scroll treatment (target + lerp);
   touch and keyboard stay native and settle on release.
   Settle is armed ONLY by genuine vertical intent (wheel, a touch
   gesture that actually scrolled the page vertically, keyboard
   scroll, or the ring's vertical drag-scroll handoff) — never by
   taps or horizontal carousel drags. It waits for real rest:
   observed position stability across real time (spread-out
   observations, no unobserved gaps) AND no scroll velocity sampled
   over >=300ms, with the quiet window scaled up when the measured
   rAF cadence is slow — so frame/event starvation during a fling
   can't fake rest and the spring never fights momentum. Wheel
   settle additionally waits ~900ms after the last wheel input, so
   slow notches break through instead of springing back between
   them. Resize/rotate re-composes: a settle in flight retargets
   its stage's recomputed position, resting near a stage re-arms
   to that same stage, and a resize mid-momentum keeps the settle
   armed for the true rest. Blocked settles reschedule instead of
   silently dropping (including momentum resuming inside the catch
   radius) — a residual offset near the hero always returns to
   exactly 0 unless the user clearly moves on. Reduced motion:
   plain native scroll. */
window.Orra = window.Orra || {};

(function () {
  function init() {
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    /* ONE viewport definition everywhere: the layout viewport
       (window.innerHeight). Catch radius, stage centres, max scroll
       and clamping all derive from it; fixed-element rects (visual
       viewport coords) are converted into it. Mixing visualViewport
       height with innerHeight made destinations jump when the
       address bar showed/hid and could put a stage past the
       reachable max scroll. */
    function viewportH() { return window.innerHeight; }
    var vh = viewportH();
    var stages = [];

    /* ---- state ---- */
    var targetY = window.scrollY;
    var animating = false;       /* rAF loop running */
    var settling = false;        /* springing into a stage */
    var touching = false;        /* at least one finger down */
    var nativeScroll = false;    /* touch/keyboard/handoff: page is truth */
    var lastInput = 0;           /* last genuine scroll input */
    var suppressSettleUntil = 0; /* anchor jumps etc. */
    var lastFrame = 0;
    var frameEpisode = 0;        /* frames since kick: hard cap */
    var noProgressFrames = 0;    /* watchdog: scrollTo not moving page */
    var prevDiff = 0, lastCurY = window.scrollY;

    /* settle intent: armed by genuine vertical scroll only, and
       never silently dropped — blocked settles reschedule until
       they run or the user clearly moves on (rest outside the
       catch radius, anchor jump, scrollbar grab, reduced motion) */
    var armed = false, armedAt = 0, armAnchorY = 0, armSource = "";
    var forcedStageId = null;    /* resize re-compose: same stage id */
    var forcedMaxDist = 0;       /* how far that settle may travel */
    var settleRetries = 0;
    var settleTimer = 0, settleElapsed = 0, settleStageId = null;
    var settleStartY = 0;        /* spring origin: lag vs grab test */
    var lastWheelT = 0;          /* last wheel input (900ms gate) */

    var gesture = null;          /* current touch sequence */
    var dragScrollActive = false;/* ring vertical handoff in progress */

    var resizeTimer = 0, pendingResize = false;
    var resizeSnap = null;       /* context at first resize of a burst */
    var lastResizeFlushT = 0;
    var lastWinW = window.innerWidth, lastWinH = window.innerHeight;

    /* rest detection: non-programmatic scroll samples + observed
       quiet. Quiet must be OBSERVED over a sustained window
       (spread-out timer/frame observations with an unchanged
       position and no unobserved gap), so a main-thread stall
       mid-fling — where scroll events simply stop arriving and
       scrollY reads stale — cannot look like rest. The window
       scales with the measured rAF cadence: the slower frames
       arrive, the longer stability must be proven. Velocity is
       sampled over a >=300ms span and is NEVER zeroed just for
       going stale (stale samples are exactly the starvation
       case); a fast last-known velocity extends the quiet window
       that must elapse before settle may start. */
    var samples = [];            /* {t, y} non-programmatic scrolls */
    var velocity = 0;            /* px/s, best available span */
    var velLong = 0;             /* px/s over a >=300ms span */
    var lastSampleT = 0;
    var lastScrollY = window.scrollY;
    var lastScrollMoveT = 0;     /* last non-programmatic move > .5px */
    var lastScrollEndT = 0;      /* last native scrollend */
    var quietSince = 0, quietObs = 0, lastObsY = window.scrollY;
    var lastObserveT = 0, lastObsCountT = 0;
    var restEstablished = false;
    /* rAF cadence: EMA + decaying peak gap (starvation shows up
       as peak gaps long before the EMA admits it) */
    var prevFrameT = 0, frameGapEMA = 16.7, frameGapPeak = 16.7;
    var cadenceT = 0;
    var obsGapEMA = 16.7, obsGapPeak = 16.7, obsCadenceT = 0;
    var progTrail = [];          /* {t, y} our own scrollTo positions */
    var lastProgY = -1, lastProgT = 0;

    function maxScroll() {
      return Math.max(0, document.documentElement.scrollHeight - viewportH());
    }
    function clampY(y) { return Math.max(0, Math.min(maxScroll(), y)); }
    function nearestStage(y) {
      var best = stages[0], bd = Infinity;
      stages.forEach(function (s) {
        var d = Math.abs(y - s.y);
        if (d < bd) { bd = d; best = s; }
      });
      return { stage: best, dist: bd };
    }
    function stageById(id) {
      for (var i = 0; i < stages.length; i++)
        if (stages[i].id === id) return stages[i];
      return null;
    }
    function overlayOpen() {
      return !!document.querySelector("dialog[open]") ||
             !!document.querySelector(".drawer.is-open");
    }
    function dragScroll() { return !!window.__orraDragScroll; }

    /* document-space top via offset chain: entrance transforms and
       clip-paths never pollute the measurement */
    function docTop(el) {
      var y = 0;
      while (el) { y += el.offsetTop || 0; el = el.offsetParent; }
      return y;
    }
    function computeStages() {
      vh = viewportH();
      /* safe area between the fixed header and the fixed dock,
         measured live so every viewport composes; rects are in
         visual-viewport coords, converted to layout-viewport
         coords (+ visualViewport.offsetTop) to match vh */
      var vv = window.visualViewport;
      var vOff = vv ? vv.offsetTop : 0;
      var header = document.querySelector(".topbar");
      var dock = document.getElementById("dock");
      var safeTop = (header ? header.getBoundingClientRect().bottom + vOff : 66) + 16;
      var safeBottom = (dock ? dock.getBoundingClientRect().top + vOff : vh - 80) - 16;
      var maxY = maxScroll();
      /* solve a stop: content top below header AND content bottom
         above dock; prefer the composition centre, clamp into the
         feasible interval (midpoint if it cannot fully fit) */
      function solve(top, bottom, preferred) {
        var low = bottom - safeBottom, high = top - safeTop;
        var y = low <= high ? Math.max(low, Math.min(high, preferred))
                            : (low + high) / 2;
        return Math.max(0, Math.min(maxY, y));
      }
      stages = [{ id: "ring", y: 0 }];
      ["cold", "hot", "sealed", "held"].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        var word = el.querySelector(".chapter-word");
        var copy = el.querySelector(".chapter-copy");
        var centre = docTop(el) + el.offsetHeight / 2 - vh / 2;
        var y = (word && copy)
          ? solve(docTop(word), docTop(copy) + copy.offsetHeight, centre)
          : centre;
        stages.push({ id: id, y: Math.max(0, Math.min(maxY, y)) });
      });
      var reviews = document.getElementById("reviews");
      if (reviews) {
        var rWord = reviews.querySelector(".reviews-word");
        var status = reviews.querySelector(".review-status");
        var controls = reviews.querySelector(".review-controls");
        var rBottomEl = status || controls;
        stages.push({ id: "reviews", y: (rWord && rBottomEl)
          ? solve(docTop(rWord), docTop(rBottomEl) + rBottomEl.offsetHeight,
                  docTop(reviews) - safeTop + 16)
          : Math.max(0, Math.min(maxY, docTop(reviews) - 66)) });
      }
      var close = document.querySelector(".close");
      if (close) {
        var cCopy = close.querySelector(".close-copy");
        var cImg = close.querySelector(".close-img");
        var cTop = Math.min(cCopy ? docTop(cCopy) : Infinity,
                            cImg ? docTop(cImg) : Infinity);
        var cBottom = Math.max(
          cCopy ? docTop(cCopy) + cCopy.offsetHeight : 0,
          cImg ? docTop(cImg) + cImg.offsetHeight : 0);
        stages.push({ id: "close", y: solve(cTop, cBottom,
          docTop(close) + close.offsetHeight / 2 - vh / 2) });
      }
      /* max scroll is itself a composed resting place (footer text
         clears the dock), never a clipped close section */
      stages.push({ id: "footer", y: maxY });
      stages.sort(function (a, b) { return a.y - b.y; });
      /* destinations may have moved: never leave targetY past the
         reachable max (that was an rAF livelock — scrollTo clamps,
         the diff never closes, the loop spins forever) */
      targetY = clampY(targetY);
    }

    /* resize: debounced, and deferred while a finger / drag-scroll
       owns the page — height-only address-bar changes must not
       recompute destinations mid-gesture. A settle in flight does
       NOT defer the flush: destinations are recomputed and the
       spring retargets its stage's new position, so a resize
       mid-settle still lands exactly composed instead of on the
       old stage. Resting near a stage (or mid-momentum with a
       settle armed) likewise re-arms on flush — see below. */
    function flushResize() {
      if (!pendingResize) return;
      if (touching || dragScroll()) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(flushResize, 200);
        return;
      }
      pendingResize = false;
      var now = performance.now();
      lastResizeFlushT = now;
      var snap = resizeSnap; resizeSnap = null;
      computeStages();
      if (reduced.matches) { targetY = window.scrollY; return; }
      if (now < suppressSettleUntil) {
        if (!animating && !nativeScroll) targetY = window.scrollY;
        return;
      }
      /* fresh rest proof from the flush: pre-resize quiet/velocity
         say nothing about the post-resize page */
      function resetQuiet() {
        quietSince = now; quietObs = 0; lastObsY = window.scrollY;
        lastObserveT = now; lastObsCountT = now;
        restEstablished = false;
      }
      if (settling) {
        /* retarget the same stage at its recomputed position */
        var st = stageById(settleStageId) ||
                 (snap && stageById(snap.stageId));
        samples = []; velocity = 0; velLong = 0;
        lastScrollMoveT = now; resetQuiet();
        if (st) {
          settleStageId = st.id; settleStartY = window.scrollY;
          settleElapsed = 0;
          armed = true; forcedStageId = st.id;
          forcedMaxDist = Math.abs(window.scrollY - st.y) + vh;
          kick();
          return;
        }
        settling = false;
      }
      var snapStage = snap && snap.stageId ? stageById(snap.stageId) : null;
      var restingNow = restEstablished || quietSatisfied(now) ||
                       now - lastScrollMoveT > quietNeed(now);
      /* allowance: however far recomputation moved the stage from
         where the user rested (a rotate can move it >1 viewport),
         plus the catch radius; farther than that means the user
         moved on after the resize */
      var allowance = snapStage
        ? Math.abs((snap.scrollY || 0) - snapStage.y) + vh * 0.32 : 0;
      if (snapStage && (snap.wasSettling || snap.atRest || restingNow) &&
          Math.abs(window.scrollY - snapStage.y) <= allowance) {
        /* rotate/resize at rest near a stage: re-compose to the
           SAME stage (identity captured pre-resize), even if the
           recomputed stage now sits outside the catch radius */
        samples = []; velocity = 0; velLong = 0;
        lastScrollMoveT = now; resetQuiet();
        armSettle("resize", snapStage.id, false, allowance);
        kick();
        return;
      }
      if (snap && (snap.wasArmed || snap.moving) && armed) {
        /* resize mid-momentum: keep the settle armed for the true
           rest. Samples span the resize discontinuity, so drop
           them, but keep the last-known velocity and require a
           full quiet window from the flush — momentum continuing
           past the resize keeps resetting it via scroll moves. */
        samples = [];
        lastScrollMoveT = Math.max(lastScrollMoveT, now);
        resetQuiet();
        scheduleSettle(140);
        kick();
        return;
      }
      if (!animating && !nativeScroll) targetY = window.scrollY;
    }
    function requestRecompute(delay) {
      pendingResize = true;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(flushResize, delay == null ? 180 : delay);
    }
    function onResize() {
      var w = window.innerWidth, h = window.innerHeight;
      var widthChanged = w !== lastWinW;
      lastWinW = w; lastWinH = h;
      if (!pendingResize) {
        /* first event of a burst: capture context against the OLD
           stages before anything recomputes. Stage identity (not
           position) is what re-compose must preserve. */
        var now = performance.now();
        var near = nearestStage(window.scrollY);
        var atRest = !touching && !dragScroll() &&
          Math.abs(velLong) <= 80 &&
          (settling || restEstablished ||
           now - lastScrollMoveT > 500 || now - lastInput > 1500);
        resizeSnap = {
          scrollY: window.scrollY,
          stageId: settling ? settleStageId
                   : (near.dist < vh * 0.32 ? near.stage.id : null),
          wasSettling: settling,
          wasArmed: armed,
          atRest: atRest,
          moving: !atRest && (armed || touching ||
                   Math.abs(velLong) > 40 ||
                   now - lastScrollMoveT < 500)
        };
      }
      requestRecompute(widthChanged ? 120 : 180);
    }
    computeStages();
    targetY = window.scrollY;
    window.addEventListener("resize", onResize);
    if (window.visualViewport)
      window.visualViewport.addEventListener("resize", onResize);
    window.addEventListener("load", function () { requestRecompute(60); });
    if (document.fonts && document.fonts.ready)
      document.fonts.ready.then(function () { requestRecompute(60); });
    if (reduced.addEventListener)
      reduced.addEventListener("change", function () {
        if (reduced.matches) {
          settling = false; disarm(); targetY = window.scrollY;
        }
      });

    /* ---- programmatic scroll bookkeeping ---- */
    function progScrollTo(y) {
      var now = performance.now();
      lastProgY = y; lastProgT = now;
      progTrail.push({ t: now, y: y });
      if (progTrail.length > 120) progTrail.shift();
      window.scrollTo({ top: y, behavior: "instant" });
    }
    function isProgrammatic(y, now) {
      while (progTrail.length && now - progTrail[0].t > 1200) progTrail.shift();
      for (var i = 0; i < progTrail.length; i++)
        if (Math.abs(y - progTrail[i].y) <= 2) return true;
      return false;
    }

    /* ---- rest / momentum detection ---- */
    function sampleScroll(now, y) {
      samples.push({ t: now, y: y });
      while (samples.length > 1 && now - samples[0].t > 900) samples.shift();
      lastSampleT = now;
      var b = samples[samples.length - 1];
      /* long-span velocity: sample nearest to 350ms before the
         latest, span must be >=300ms. A short-span sample never
         overwrites it — under starvation the long span is the
         only honest read of fling speed. */
      var best = null, bestErr = Infinity;
      for (var i = 0; i < samples.length - 1; i++) {
        var span = b.t - samples[i].t;
        if (span < 300 || span > 700) continue;
        var err = Math.abs(span - 350);
        if (err < bestErr) { bestErr = err; best = samples[i]; }
      }
      if (best) {
        velLong = (b.y - best.y) / ((b.t - best.t) / 1000);
        velocity = velLong;
        return;
      }
      var a = samples[0];
      if (b.t - a.t >= 50)
        velocity = (b.y - a.y) / ((b.t - a.t) / 1000);
    }
    function effectiveFrameInterval(now) {
      /* cadence from a previous episode says nothing about now.
         Observation cadence counts too: if timers/frames only get
         to observe every few hundred ms, that IS the frame rate
         rest detection has to work with. */
      var eff = 16.7;
      if (cadenceT && now - cadenceT <= 5000)
        eff = Math.max(eff, frameGapEMA, frameGapPeak);
      if (obsCadenceT && now - obsCadenceT <= 5000)
        eff = Math.max(eff, obsGapEMA, obsGapPeak);
      return Math.min(400, eff);
    }
    /* quiet window that must elapse, fully observed, after the
       last move before settle may start. Scales with measured
       frame cadence (10fps => ~2.4x) and with last-known fling
       velocity: the faster it was moving when samples stopped,
       the longer stability must be proven — that is the fake-rest
       case, where events starve but momentum has not ended.
       scrollend after the last move is a strong native rest
       signal and shortens (but does not remove) the window. */
    function quietNeed(now) {
      var scale = Math.sqrt(effectiveFrameInterval(now) / 16.7);
      var scrollEnded = lastScrollEndT > lastScrollMoveT && lastScrollEndT > 0;
      var base = scrollEnded ? 300 : 460;
      var need = Math.min(1700, base * scale);
      var v = Math.abs(velLong);
      if (v > 40) {
        var extra = Math.min(550, (v - 40) / 3);
        need += scrollEnded ? Math.min(250, extra) : extra;
      }
      return need;
    }
    function quietSatisfied(now) {
      if (!quietSince) return false;
      var need = quietNeed(now);
      if (now - quietSince < need) return false;
      if (now - lastScrollMoveT < need) return false;
      /* observations must be spread across the window, not bunched
         timer catch-ups after a stall (counted >=30ms apart);
         the count scales with cadence so chronically sparse
         observation can still prove rest over the longer window */
      var eff = Math.max(30, effectiveFrameInterval(now));
      var needObs = Math.max(3, Math.min(14, Math.round(need / eff * 0.7)));
      if (quietObs < needObs) return false;
      return true;
    }
    function observeRest(now) {
      var y = window.scrollY;
      if (Math.abs(y - lastObsY) > 0.5) {
        /* movement seen by polling even if scroll events starved:
           feed the same velocity/move bookkeeping (our own glide
           and spring positions are programmatic, not momentum) */
        if (!settling && !isProgrammatic(y, now)) {
          sampleScroll(now, y);
          lastScrollMoveT = now;
        }
        lastObsY = y; quietSince = now; quietObs = 0;
        lastObserveT = now; lastObsCountT = now;
        restEstablished = false;
        return;
      }
      if (!quietSince) {
        quietSince = now; quietObs = 1;
        lastObserveT = now; lastObsCountT = now;
        return;
      }
      /* an unobserved gap longer than the cadence can explain:
         stability during it was never witnessed (scrollY may have
         read stale through a stall), so the window restarts */
      var gapLimit = Math.max(220, effectiveFrameInterval(now) * 3.5);
      if (lastObserveT && now - lastObserveT > gapLimit &&
          now - lastObserveT > 350) {
        quietSince = now; quietObs = 0; lastObsCountT = now;
      }
      lastObserveT = now;
      if (now - lastObsCountT >= 30) {
        var ogap = now - lastObsCountT;
        if (ogap < 2000) {
          /* counted observations are throttled to >=30ms, so
             subtract that floor: 33ms counted cadence = 60fps */
          var osample = Math.max(16.7, ogap - 16);
          obsGapEMA += (Math.min(osample, 400) - obsGapEMA) * 0.15;
          obsGapPeak = Math.max(Math.min(osample, 1000), obsGapPeak * 0.94);
          obsCadenceT = now;
        }
        quietObs++; lastObsCountT = now;
      }
      /* established rest (for scrollbar-takeover detection) needs
         a longer quiet than settle itself, so a momentum tail can
         never masquerade as rest-then-external-move */
      if (quietSatisfied(now) &&
          now - quietSince >= Math.max(700, quietNeed(now) * 1.5)) {
        restEstablished = true;
        velLong = 0; velocity = 0; /* rest proven: velocity is 0 */
      }
    }

    /* ---- settle arming ---- */
    function disarm() {
      armed = false; armSource = ""; forcedStageId = null;
      forcedMaxDist = 0;
      clearTimeout(settleTimer);
    }
    /* forcedId: resize re-compose to that exact stage; genuine
       input arms without it and clears any forced stage */
    function armSettle(source, forcedId, keepRetries, maxDist) {
      armed = true; armedAt = performance.now();
      armAnchorY = window.scrollY; armSource = source;
      forcedStageId = forcedId || null;
      forcedMaxDist = forcedId ? (maxDist || vh * 0.9) : 0;
      if (!keepRetries) settleRetries = 0;
      scheduleSettle(420);
    }
    function scheduleSettle(delay) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(trySettle, delay == null ? 140 : delay);
    }
    function trySettle() {
      if (!armed) return;
      checkDragScroll();
      var r = maybeStartSettle(performance.now());
      if (r === "started" || r === "done") return;
      /* blocked (finger down, momentum, handoff, overlay, resize):
         reschedule, never silently drop the residual offset */
      scheduleSettle(r === "overlay" ? 420 : 140);
    }
    /* returns "started", "done" (disarmed: at stage / moved on /
       suppressed / reduced), or a blocked reason to retry on */
    function maybeStartSettle(now) {
      if (!armed) return "done";
      if (settling) return "settling";
      if (reduced.matches) { disarm(); return "done"; }
      if (now < suppressSettleUntil) { disarm(); return "done"; }
      if (overlayOpen()) return "overlay";
      if (touching) return "touching";
      if (dragScroll()) return "dragscroll";
      flushResize();
      if (pendingResize) return "resize";
      observeRest(now);
      /* slow wheel notches: never settle between them — the
         spring-back used to fight breakthrough. Settle only
         after ~900ms with no wheel input at all. */
      if (now - lastWheelT < 900) return "wheel";
      if (now - lastInput < 550) return "recent";
      if (!quietSatisfied(now)) return "momentum";
      /* wheel glide not yet rendered (starved rAF): targetY holds
         travel the page hasn't made — settling from scrollY here
         would silently discard it. Wait for the glide, unless it
         is truly stuck. */
      if (armSource === "wheel" &&
          Math.abs(targetY - window.scrollY) > 2 &&
          now - lastInput < 2500) return "glide";
      velLong = 0; velocity = 0; samples = []; /* rest proven */
      /* settle from where the page actually came to rest; a forced
         (resize re-compose) settle goes to its own stage even if
         recomputation moved it outside the catch radius */
      targetY = clampY(window.scrollY);
      var forced = forcedStageId ? stageById(forcedStageId) : null;
      var near = forced
        ? { stage: forced, dist: Math.abs(targetY - forced.y) }
        : nearestStage(targetY);
      if (near.dist <= 0.5) {
        /* already composed — but land EXACTLY on the stage (a
           sub-pixel residual at the hero freezes the bottle
           handoff, so ring means scrollY === 0) */
        if (window.scrollY !== near.stage.y) progScrollTo(near.stage.y);
        targetY = near.stage.y;
        disarm();
        return "done";
      }
      if (near.dist >= (forced ? Math.max(vh * 0.9, forcedMaxDist)
                                : vh * 0.32)) {
        disarm(); return "done"; /* moved on */
      }
      settling = true; nativeScroll = false;
      settleStageId = near.stage.id;
      settleStartY = window.scrollY;
      settleElapsed = 0;  /* frame-time cap below: no spring livelock */
      clearTimeout(settleTimer);
      kick();
      return "started";
    }

    /* ring vertical-scroll handoff: while window.__orraDragScroll
       is set the ring scrolls the window following the finger.
       Treat exactly like native touch scroll — never fight it —
       and settle after it ends. */
    function checkDragScroll() {
      var active = dragScroll();
      if (active) {
        if (!dragScrollActive) {
          dragScrollActive = true;
          settling = false; nativeScroll = true;
          targetY = window.scrollY;
        }
        if (gesture) gesture.sawDragScroll = true;
      } else if (dragScrollActive) {
        dragScrollActive = false;
        if (gesture) gesture.sawDragScroll = true;
        if (!touching) armSettle("dragscroll");
        else if (armed) scheduleSettle(300);
      }
    }

    /* ---- frame loop ---- */
    function stopLoop() { animating = false; lastFrame = 0; frameEpisode = 0; }
    function kick() {
      if (!animating) {
        animating = true; lastFrame = 0; frameEpisode = 0;
        noProgressFrames = 0;
        requestAnimationFrame(frame);
      }
    }
    function frame(t) {
      var dt = Math.min(200, t - (lastFrame || t)) / 1000;
      lastFrame = t;
      var now = performance.now();
      frameEpisode++;
      /* measured rAF cadence (uncapped gaps within a continuous
         episode) drives the quiet-window scaling */
      if (prevFrameT && frameEpisode > 1) {
        var gap = t - prevFrameT;
        if (gap > 0 && gap < 1000) {
          frameGapEMA += (Math.min(gap, 400) - frameGapEMA) * 0.15;
          frameGapPeak = Math.max(Math.min(gap, 1000), frameGapPeak * 0.94);
          cadenceT = now;
        }
      }
      prevFrameT = t;
      checkDragScroll();

      /* anchor jump in flight: sync, never fight it */
      if (now < suppressSettleUntil) {
        targetY = window.scrollY; settling = false;
        if (now - lastInput < 2000) { requestAnimationFrame(frame); }
        else stopLoop();
        return;
      }
      /* drag-scroll handoff owns the page */
      if (dragScroll()) {
        settling = false; nativeScroll = true;
        targetY = window.scrollY;
        observeRest(now);
        if ((touching && now - lastInput < 4700) || now - lastInput < 1500)
          requestAnimationFrame(frame);
        else stopLoop();
        return;
      }
      /* native touch/keyboard scroll (incl. momentum): the page is
         the truth, target follows it — NEVER scrollTo against a
         finger or a fling. */
      if (nativeScroll && !settling) {
        targetY = window.scrollY;
        observeRest(now);
        if (!(armed && maybeStartSettle(now) === "started")) {
          if ((touching && now - lastInput < 4700) ||
              now - lastInput < 4700 ||
              (armed && now - armedAt < 9000 && !quietSatisfied(now)))
            requestAnimationFrame(frame);
          else stopLoop();
          return;
        }
        /* settle just started: fall through to the spring */
      }
      if (!settling && armed) maybeStartSettle(now);

      if (settling && pendingResize) {
        /* resize in flight: hold position until the flush
           retargets the spring to the recomputed stage — never
           spring toward the pre-resize destination meanwhile */
        targetY = window.scrollY;
      } else if (settling) {
        var st = stageById(settleStageId) || nearestStage(targetY).stage;
        settleElapsed += dt; /* frame time, not wall: a hidden tab
                                must not snap/abort the spring */
        targetY += (st.y - targetY) * (1 - Math.exp(-dt / 0.14));
        if (Math.abs(st.y - targetY) < 0.6) targetY = st.y;
        var cap = 3 + Math.min(4, Math.abs(settleStartY - st.y) / vh);
        if (settleElapsed > cap) {
          /* hard cap: snap if close; if still inside the catch
             radius, re-arm for a fresh rest proof instead of
             dropping the residual; otherwise give the page back */
          if (Math.abs(st.y - window.scrollY) < vh * 0.08) {
            targetY = st.y; progScrollTo(st.y);
            settling = false; disarm();
          } else if ((Math.abs(st.y - window.scrollY) < vh * 0.32 ||
                      forcedStageId) && settleRetries < 2) {
            settleRetries++;
            settling = false; targetY = window.scrollY;
            armSettle(armSource || "retry", forcedStageId, true, forcedMaxDist);
          } else {
            targetY = window.scrollY;
            settling = false; disarm();
          }
        }
      }

      var cur = window.scrollY;
      var diff = targetY - cur;
      if (Math.abs(diff) > 0.4) {
        /* progress watchdog: if our scrollTo stops moving the page
           (unreachable target, user holding the scrollbar against
           us), abort instead of spinning rAF forever */
        if (Math.abs(cur - lastCurY) > 0.05 ||
            Math.abs(diff) < Math.abs(prevDiff) - 0.01)
          noProgressFrames = 0;
        else noProgressFrames++;
        prevDiff = diff; lastCurY = cur;
        if (noProgressFrames > 50) {
          targetY = cur;
          if (settling && settleRetries < 2 &&
              (forcedStageId || nearestStage(cur).dist < vh * 0.32)) {
            settleRetries++; settling = false;
            armSettle(armSource || "retry", forcedStageId, true,
                      forcedMaxDist);
          } else { settling = false; disarm(); }
          stopLoop();
          return;
        }
        var step = diff * (1 - Math.exp(-dt / 0.085));
        progScrollTo(cur + step);
        if (frameEpisode > 3600 ||
            (now - lastInput > 6000 && !settling && frameEpisode > 600)) {
          targetY = window.scrollY; stopLoop(); return;
        }
        requestAnimationFrame(frame);
        return;
      }
      /* arrived: land exactly (stage y, incl. exactly 0 at ring) */
      if (settling) {
        var st2 = stageById(settleStageId);
        if (st2 && targetY === st2.y) {
          if (cur !== st2.y) progScrollTo(st2.y);
          settling = false; disarm();
        } else if (Math.abs(diff) > 0.01) progScrollTo(targetY);
      } else if (Math.abs(diff) > 0.01) progScrollTo(targetY);
      noProgressFrames = 0; prevDiff = 0; lastCurY = cur;
      if ((settling || now - lastInput < 4700) && frameEpisode <= 3600)
        requestAnimationFrame(frame);
      else stopLoop();
    }

    /* rubber band: pulling away from a stage inside its zone is
       resisted, hardest right at the stage, easing off with distance
       so continued scrolling breaks through */
    function resist(y, dy) {
      var near = nearestStage(y);
      var R = vh * 0.36;
      if (near.dist > R) return dy;
      var d = y - near.stage.y;
      var movingAway = d === 0 || (dy > 0) === (d > 0);
      if (!movingAway) return dy;               /* toward the stage: free */
      var f = 0.30 + 0.70 * Math.pow(near.dist / R, 1.3);
      return dy * f;
    }

    window.addEventListener("wheel", function (e) {
      if (reduced.matches || e.ctrlKey || overlayOpen()) return;
      if (dragScroll()) return;      /* handoff owns the page */
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      lastInput = performance.now();
      lastWheelT = lastInput;
      if (resizeSnap) resizeSnap.stageId = null; /* user took over */
      settling = false; nativeScroll = false;
      /* note: touching is owned by touch events alone — a wheel
         event must not clear a finger that is still down */
      noProgressFrames = 0;
      var dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= vh;
      targetY = clampY(targetY + resist(targetY, dy));
      armSettle("wheel");
      kick();
    }, { passive: false });

    /* touch: native scroll, settle on release ONLY if the gesture
       was genuine vertical scroll. Taps and horizontal carousel
       drags never arm a settle (they used to yank the page to the
       nearest stage 650ms later). A settle armed by an earlier
       vertical scroll survives them, though: it reschedules past
       the gesture so a residual offset still returns to its stage. */
    window.addEventListener("touchstart", function (e) {
      var now = performance.now();
      touching = true; nativeScroll = true; settling = false;
      targetY = window.scrollY; lastInput = now;
      var t = e.changedTouches && e.changedTouches[0];
      if (!gesture && t) {
        gesture = {
          id: t.identifier, startX: t.clientX, startY: t.clientY,
          maxDx: 0, maxDy: 0, startScrollY: window.scrollY,
          startT: now, multi: e.touches.length > 1,
          sawDragScroll: dragScroll()
        };
      } else if (gesture) {
        gesture.multi = gesture.multi || e.touches.length > 1;
        if (dragScroll()) gesture.sawDragScroll = true;
      }
      if (armed) armAnchorY = window.scrollY; /* residual follows grab */
      kick();
    }, { passive: true });
    window.addEventListener("touchmove", function (e) {
      var now = performance.now();
      touching = true; nativeScroll = true; settling = false;
      lastInput = now;
      if (gesture) {
        gesture.multi = gesture.multi || e.touches.length > 1;
        if (dragScroll()) gesture.sawDragScroll = true;
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          if (t.identifier === gesture.id) {
            gesture.maxDx = Math.max(gesture.maxDx,
              Math.abs(t.clientX - gesture.startX));
            gesture.maxDy = Math.max(gesture.maxDy,
              Math.abs(t.clientY - gesture.startY));
          }
        }
      }
      checkDragScroll();
      kick();
    }, { passive: true });
    function touchDone(e) {
      var now = performance.now();
      /* touching until ALL fingers are up: one finger lifting
         while another is still down ends nothing */
      if (e.touches && e.touches.length > 0) {
        touching = true; lastInput = now;
        if (gesture) gesture.multi = true;
        return;
      }
      touching = false; lastInput = now;
      targetY = window.scrollY;
      var g = gesture; gesture = null;
      checkDragScroll(); /* handoff may end exactly here */
      if (!g) {
        if (armed) scheduleSettle(420);
        kick();
        return;
      }
      var dScroll = window.scrollY - g.startScrollY;
      var mostlyHorizontal = g.maxDx > 24 && g.maxDx > g.maxDy * 1.3;
      var genuine =
        g.sawDragScroll ||                       /* handoff = vertical */
        Math.abs(dScroll) > 12 ||                /* page really scrolled */
        (!mostlyHorizontal && Math.abs(dScroll) > 6) ||
        (!g.multi && g.maxDy > 28 && g.maxDy > g.maxDx * 1.15);
      if (genuine) {
        if (resizeSnap) resizeSnap.stageId = null; /* user took over */
        armSettle(e.type === "touchcancel" ? "touchcancel" : "touch");
      }
      else if (armed) scheduleSettle(500); /* pending residual resumes */
      kick();
    }
    window.addEventListener("touchend", touchDone, { passive: true });
    window.addEventListener("touchcancel", touchDone, { passive: true });

    window.addEventListener("keydown", function (e) {
      var el = e.target;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" ||
                 el.tagName === "SELECT" || el.isContentEditable)) return;
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"]
          .indexOf(e.key) !== -1) {
        if (resizeSnap) resizeSnap.stageId = null; /* user took over */
        nativeScroll = true; targetY = window.scrollY;
        lastInput = performance.now(); settling = false;
        armSettle("key");
        kick();
      }
    });
    /* anchor clicks: let the jump land, don't settle it away */
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (a) {
        suppressSettleUntil = performance.now() + 1600;
        settling = false; disarm();
      }
    });
    window.addEventListener("scroll", function () {
      var now = performance.now();
      var y = window.scrollY;
      checkDragScroll();
      if (!isProgrammatic(y, now)) {
        if (Math.abs(y - lastScrollY) > 0.5) {
          var wasRest = restEstablished;
          sampleScroll(now, y);
          lastScrollMoveT = now;
          quietSince = now; quietObs = 0; lastObsY = y;
          restEstablished = false;
          /* movement from established rest with no genuine input
             recently = scrollbar / find-in-page / external jump:
             the user moved on, drop any pending settle — UNLESS
             the movement is resize-induced (pending/recent flush)
             or it lands still inside the catch radius, where it
             is far more likely momentum resuming after a fake
             rest: then keep the settle armed for the true rest
             instead of dropping it inside the catch. */
          if (armed && wasRest && !touching && !dragScroll() &&
              now - lastInput > 700 &&
              Math.abs(y - armAnchorY) > 24) {
            if (pendingResize || now - lastResizeFlushT < 900) {
              armAnchorY = y;
            } else if (nearestStage(y).dist < vh * 0.32) {
              armAnchorY = y;
              scheduleSettle(200);
            } else {
              disarm(); settling = false;
            }
          }
          /* grabbed mid-settle (scrollbar): hand the page back at
             once. A merely LAGGING scroll event (heavy main thread)
             reports a position between the spring origin and the
             last commanded position — that is not a grab and must
             not cancel the spring short of the stage. Only a
             position outside that whole interval is external.
             Resize jumps are not grabs (the flush retargets), and
             an external position still inside the catch radius is
             momentum the spring should not have fought: cancel
             the spring but re-arm for the true rest. */
          if (settling && now - lastProgT < 1200 &&
              !pendingResize && now - lastResizeFlushT >= 600) {
            var lo = Math.min(settleStartY, lastProgY) - 24;
            var hi = Math.max(settleStartY, lastProgY) + 24;
            if (y < lo || y > hi) {
              settling = false;
              nativeScroll = true; targetY = y;
              if (nearestStage(y).dist < vh * 0.32)
                armSettle("momentum", forcedStageId, true, forcedMaxDist);
              else disarm();
            }
          }
        }
        if (dragScroll()) {
          nativeScroll = true; settling = false; targetY = y;
          if (gesture) gesture.sawDragScroll = true;
        } else if (now < suppressSettleUntil) {
          targetY = y;
        } else if (nativeScroll && !settling) {
          targetY = y; /* finger/momentum/handoff owns the page */
        } else if (!animating) {
          targetY = y; /* scrollbar drag / find-in-page: sync */
        } else if (!settling && Math.abs(y - targetY) > vh * 0.6) {
          targetY = y; /* user grabbed it during a wheel glide */
        }
      }
      lastScrollY = y;
    }, { passive: true });
    /* native rest signal: shortens the quiet window, and re-checks
       a pending settle promptly after a fling actually ends.
       Our own scrollTo glide/settle scrollends are ignored. */
    window.addEventListener("scrollend", function () {
      var now = performance.now();
      if (settling || now - lastProgT < 180) return;
      lastScrollEndT = now;
      if (armed) scheduleSettle(160);
    }, { passive: true });

    Orra.sticky = {
      stages: function () { return stages.slice(); },
      debug: function () {
        var near = nearestStage(window.scrollY);
        return { targetY: Math.round(targetY),
                 scrollY: Math.round(window.scrollY),
                 settling: settling,
                 armed: armed, armSource: armSource,
                 touching: touching, dragScroll: dragScroll(),
                 velocity: Math.round(velocity),
                 velLong: Math.round(velLong),
                 quietNeed: Math.round(quietNeed(performance.now())),
                 frameInterval: Math.round(effectiveFrameInterval(performance.now())),
                 wheelAge: Math.round(performance.now() - lastWheelT),
                 forced: forcedStageId,
                 pendingResize: pendingResize,
                 nearest: near.stage.id,
                 dist: Math.round(near.dist) };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
