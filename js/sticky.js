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
   taps or horizontal carousel drags. It waits for real rest
   (scrollend + velocity sampling + a sustained observed-quiet
   window, so a main-thread gap during an Android fling can't fake
   rest), never fights a finger, momentum, the drag-scroll handoff,
   anchors, scrollbar drags or open overlays, and if it is blocked
   it reschedules instead of silently dropping — a residual offset
   near the hero always returns to exactly 0 unless the user
   clearly moves on. Reduced motion: plain native scroll. */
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
    var settleTimer = 0, settleElapsed = 0, settleStageId = null;
    var settleStartY = 0;        /* spring origin: lag vs grab test */

    var gesture = null;          /* current touch sequence */
    var dragScrollActive = false;/* ring vertical handoff in progress */

    var resizeTimer = 0, pendingResize = false;
    var lastWinW = window.innerWidth, lastWinH = window.innerHeight;

    /* rest detection: non-programmatic scroll samples + observed
       quiet. Quiet must be OBSERVED over a sustained window
       (multiple timer/frame observations with an unchanged
       position), so a main-thread stall mid-fling — where scroll
       events simply stop arriving — cannot look like rest. */
    var samples = [];            /* {t, y} non-programmatic scrolls */
    var velocity = 0;            /* px/s, from samples */
    var lastScrollY = window.scrollY;
    var lastScrollMoveT = 0;     /* last non-programmatic move > .5px */
    var lastScrollEndT = 0;      /* last native scrollend */
    var quietSince = 0, quietObs = 0, lastObsY = window.scrollY;
    var restEstablished = false;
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

    /* resize: debounced, and deferred while a finger / settle /
       drag-scroll owns the page — height-only address-bar changes
       must not recompute destinations mid-gesture. Recompute runs
       after quiet, and always before a settle starts. */
    function flushResize() {
      if (!pendingResize) return;
      if (touching || settling || dragScroll()) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(flushResize, 200);
        return;
      }
      pendingResize = false;
      computeStages();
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
      while (samples.length && now - samples[0].t > 240) samples.shift();
      if (samples.length >= 2) {
        var a = samples[0], b = samples[samples.length - 1];
        if (b.t - a.t >= 30) velocity = (b.y - a.y) / ((b.t - a.t) / 1000);
      }
    }
    function quietSatisfied(now) {
      if (!quietSince || quietObs < 2) return false;
      /* scrollend after the last move is a strong rest signal and
         shortens the window; without it, require a longer
         sustained observed quiet */
      var need = (lastScrollEndT > lastScrollMoveT && lastScrollEndT > 0)
        ? 150 : 280;
      if (now - quietSince < need) return false;
      if (now - lastScrollMoveT < need) return false;
      /* still creeping at speed: not rest, whatever the clock says */
      if (Math.abs(velocity) > 40 && now - lastScrollMoveT < 160) return false;
      return true;
    }
    function observeRest(now) {
      if (now - lastScrollMoveT > 240) velocity = 0; /* samples stale */
      var y = window.scrollY;
      if (Math.abs(y - lastObsY) > 0.5) {
        lastObsY = y; quietSince = now; quietObs = 0;
        restEstablished = false;
        return;
      }
      if (!quietSince) quietSince = now;
      quietObs++;
      /* established rest (for scrollbar-takeover detection) needs
         a longer quiet than settle itself, so a momentum tail can
         never masquerade as rest-then-external-move */
      if (quietSatisfied(now) && now - quietSince >= 450)
        restEstablished = true;
    }

    /* ---- settle arming ---- */
    function disarm() {
      armed = false; armSource = "";
      clearTimeout(settleTimer);
    }
    function armSettle(source) {
      armed = true; armedAt = performance.now();
      armAnchorY = window.scrollY; armSource = source;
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
      if (now - lastInput < 550) return "recent";
      if (!quietSatisfied(now)) return "momentum";
      /* wheel glide not yet rendered (starved rAF): targetY holds
         travel the page hasn't made — settling from scrollY here
         would silently discard it. Wait for the glide, unless it
         is truly stuck. */
      if (armSource === "wheel" &&
          Math.abs(targetY - window.scrollY) > 2 &&
          now - lastInput < 2500) return "glide";
      /* settle from where the page actually came to rest */
      targetY = clampY(window.scrollY);
      var near = nearestStage(targetY);
      if (near.dist <= 0.5) {
        /* already composed — but land EXACTLY on the stage (a
           sub-pixel residual at the hero freezes the bottle
           handoff, so ring means scrollY === 0) */
        if (window.scrollY !== near.stage.y) progScrollTo(near.stage.y);
        targetY = near.stage.y;
        disarm();
        return "done";
      }
      if (near.dist >= vh * 0.32) { disarm(); return "done"; } /* moved on */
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
      var dt = Math.min(100, t - (lastFrame || t)) / 1000;
      lastFrame = t;
      var now = performance.now();
      frameEpisode++;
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

      if (settling) {
        var st = stageById(settleStageId) || nearestStage(targetY).stage;
        settleElapsed += dt; /* frame time, not wall: a hidden tab
                                must not snap/abort the spring */
        targetY += (st.y - targetY) * (1 - Math.exp(-dt / 0.14));
        if (Math.abs(st.y - targetY) < 0.6) targetY = st.y;
        if (settleElapsed > 3) {
          /* hard cap: snap if close, otherwise give the page back */
          if (Math.abs(st.y - window.scrollY) < vh * 0.08) {
            targetY = st.y; progScrollTo(st.y);
          } else targetY = window.scrollY;
          settling = false; disarm();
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
          targetY = cur; settling = false; disarm(); stopLoop();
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
      if (genuine) armSettle(e.type === "touchcancel" ? "touchcancel" : "touch");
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
             the user moved on, drop any pending settle */
          if (armed && wasRest && !touching && !dragScroll() &&
              now - lastInput > 700 &&
              Math.abs(y - armAnchorY) > 24) {
            disarm(); settling = false;
          }
          /* grabbed mid-settle (scrollbar): hand the page back at
             once. A merely LAGGING scroll event (heavy main thread)
             reports a position between the spring origin and the
             last commanded position — that is not a grab and must
             not cancel the spring short of the stage. Only a
             position outside that whole interval is external. */
          if (settling && now - lastProgT < 1200) {
            var lo = Math.min(settleStartY, lastProgY) - 24;
            var hi = Math.max(settleStartY, lastProgY) + 24;
            if (y < lo || y > hi) {
              settling = false; disarm();
              nativeScroll = true; targetY = y;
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
                 pendingResize: pendingResize,
                 nearest: near.stage.id,
                 dist: Math.round(near.dist) };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
