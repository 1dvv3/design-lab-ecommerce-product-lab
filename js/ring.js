"use strict";
/* Orra carousel — depth-of-field colourway picker (Design Lab v2, pass 4).
   Replaces the CSS 3D ring: flat cut-out bottles rotated edge-on read as
   broken slivers, so bottles now always face the viewer on a horizontal
   track. Centre bottle sharp/full-size/full colour; neighbours
   progressively blur, shrink, fade and darken toward the edges, and
   swing out of that blur into focus as you drag. 10 cards
   (5 colourways x 2 sizes), centre card = selected variant.

   DOM contract unchanged from the ring (stage.js/ui.js depend on it):
     <div data-ring tabindex="0"> <div data-ring-track>
       <button data-ring-card data-colour data-size> x10
     </div> <div data-ring-shadow></div> </div>
     <p data-ring-live> announcer
   Events on document (names kept): orra:ring-front / -settle / -activate
   Listens to orra:variant (dock/sheet) and springs to the matching card.

   Mechanics: position p in card units, continuous, wraps mod 10.
   Drag maps px -> cards 1:1 with the track spacing but p chases the
   pointer target through a short lag spring, so the track has weight.
   Release keeps velocity; inertia time constant scales with throw
   speed (a hard flick travels through several colourways, a slow
   drag moves one), then a spring (k=72, c=9, zeta ~0.53) snaps
   to the nearest card with a visible overshoot — overshoot plus a
   velocity lean about a high pivot is the "swing". Per-card style
   is a pure function of signed offset d from centre: x compresses
   toward the edges, scale/blur/brightness/saturation/opacity fall
   off with |d|. Transform/filter/opacity only. (Pass 5 physics.) */
window.Orra = window.Orra || {};

(function () {
  var SPRING_K = 72, SPRING_C = 9.0; /* zeta ~0.53: soft breathing overshoot, but the
                                        tail decays at c/2=4.5/s (was 3.1) so a thrown
                                        2-card drag settles inside ~2s at 60fps */
  var INERTIA_MIN = 1.6;    /* cards/s: below this, release springs directly */
  var SPRING_HANDOFF = 0.9; /* cards/s: inertia hands off to spring below this */
  var VEL_MAX = 7.5;         /* cards/s throw cap */
  function inertiaTau(v) { return 340 + Math.min(540, Math.abs(v) * 72); }

  function init() {
    var stage = document.querySelector("[data-ring]");
    if (!stage || stage.dataset.ringReady) return;
    stage.dataset.ringReady = "1";
    var track = stage.querySelector("[data-ring-track]") || stage;
    var cards = Array.prototype.slice.call(track.querySelectorAll("[data-ring-card]"));
    if (!cards.length) return;
    var N = cards.length;

    cards.forEach(function (card, i) {
      if (!card.id) card.id = "orra-ring-card-" + i;
      card.setAttribute("role", "option");
      var img = card.querySelector("img");
      if (img) img.draggable = false;
    });
    stage.setAttribute("role", "listbox");
    stage.setAttribute("aria-label",
      "Colourway carousel. Drag to swing a colour into focus, or use left and right arrow keys. The centre bottle is the selected colour.");
    if (!stage.hasAttribute("tabindex")) stage.setAttribute("tabindex", "0");
    stage.style.touchAction = "none"; /* band owns the gesture; ring.js axis-locks
                                         and scrolls the page itself on vertical */

    var shadow = stage.querySelector("[data-ring-shadow]");
    var live = document.querySelector("[data-ring-live]");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    var p = 0, velocity = 0;   /* cards, cards/s */
    var mode = "idle";         /* idle | drag | inertia | spring | snap */
    var springTarget = 0, snapFrom = 0, snapTo = 0, snapStart = 0;
    var springVelCap = VEL_MAX; /* dock moves pass a lower cap (see springTo) */
    var lean = 0;              /* smoothed velocity lean, deg */
    var energy = 0;            /* smoothed |velocity| for scale pop */
    var front = -1, suppressState = false;
    var visible = true;
    var unit = 235, cardH = 479; /* px per card step, card height */
    var raf = 0, lastT = 0, loopRunning = false;

    function measure() {
      var w = stage.clientWidth || 900;
      var cw = cards[0].offsetWidth || 215;
      cardH = cards[0].offsetHeight || cw * 2.23;
      unit = Math.min(cw * 1.18, Math.max(120, w * 0.36));
    }
    function wrapIndex(i) { return ((i % N) + N) % N; }
    function frontIndex() { return wrapIndex(Math.round(p)); }
    /* signed offset of card i from centre, in (-N/2, N/2] */
    function offsetOf(i) {
      var d = i - p;
      d = ((d % N) + N) % N;
      if (d > N / 2) d -= N;
      return d;
    }
    /* the p value that centres card i, shortest way round from `from` */
    function pForIndex(i, from) {
      return i + Math.round((from - i) / N) * N;
    }

    function render() {
      for (var i = 0; i < N; i++) {
        var d = offsetOf(i), ad = Math.abs(d), card = cards[i];
        if (ad > 4.6) {
          if (card._rOp !== "0") {
            card._rOp = "0"; card.style.opacity = "0";
            card._rPE = "none"; card.style.pointerEvents = "none";
          }
          continue;
        }
        /* x: linear near centre, compressing toward the edges */
        var ax = ad <= 1 ? ad : 1 + (ad - 1) * 0.82;
        var x = Math.sign(d) * ax * unit;
        var scale = 1.24 / (1 + 0.52 * Math.pow(ad, 1.3));
        /* one shelf line: every base lands on the front bottle's base
           line (0.9 factor = the 50% 10% swing pivot), rising a breath
           with distance for perspective */
        var y = 0.9 * (1.24 - scale) * cardH - 9 * Math.pow(ad, 1.2);
        var frontness = Math.max(0, 1 - ad / 2.2);
        var rot = Math.max(-6, Math.min(6, d * 1.4)) +
                  lean * (0.35 + 0.65 * frontness);
        scale *= 1 + Math.min(0.04, energy * 0.006) * frontness;
        /* squash-and-stretch settle: the bottle compresses as the spring
           overshoots past centre, then breathes back — no hard landing */
        var disp = (mode === "spring") ? (springTarget - p) : 0;
        var squash = Math.max(-0.032, Math.min(0.032, disp * 0.055)) * frontness;
        /* Round 3B filter cost: rewriting blur+brightness+saturate+
           drop-shadow on ~9 cards every frame was the dominant drag
           cost. Now blur/drop-shadow (the convolution filters) live
           only on the front card +-1 (ad <= 1.5), fading to zero by
           ad = 2.2 — where frontness already ends the shadow — so
           there is no pop at the boundary; far cards keep the
           quantised brightness/saturate + opacity/scale falloff.
           Every style string is quantised and cached per card, so
           unchanged values are never rewritten (no raster invalidation
           for a value that did not move). */
        var blurK = ad <= 1.5 ? 1 : Math.max(0, (2.2 - ad) / 0.7);
        var blur = Math.round(Math.min(18, 2.2 * Math.pow(ad, 1.6)) * blurK * 4) / 4;
        var bright = Math.round(Math.max(0.55, 1 - 0.13 * ad) * 100) / 100;
        var sat = Math.round(Math.max(0.6, 1 - 0.12 * ad) * 100) / 100;
        var opacity = Math.round((ad <= 2 ? 1 :
          Math.max(0, 1 - (ad - 2) * 0.38)) * 200) / 200;

        var transform =
          "translate(-50%,-50%) translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) " +
          "rotate(" + rot.toFixed(2) + "deg) scale(" + (scale * (1 - squash * 0.6)).toFixed(4) +
          "," + (scale * (1 + squash)).toFixed(4) + ")";
        if (card._rT !== transform) { card._rT = transform; card.style.transform = transform; }
        var filter = (blur > 0 || frontness > 0.02)
          ? "blur(" + blur + "px) brightness(" + bright + ") saturate(" + sat + ") " +
            "drop-shadow(0 " + Math.round(34 * frontness) + "px " +
            Math.round(30 * frontness) + "px rgba(0,0,0," +
            Math.round(0.38 * frontness * 100) / 100 + "))"
          : "brightness(" + bright + ") saturate(" + sat + ")";
        if (card._rFilter !== filter) {
          card._rFilter = filter; card.style.filter = filter;
        }
        var op = String(opacity);
        if (card._rOp !== op) { card._rOp = op; card.style.opacity = op; }
        var zi = String(100 - Math.round(ad * 10));
        if (card._rZ !== zi) { card._rZ = zi; card.style.zIndex = zi; }
        var pe = ad > 2.5 ? "none" : "";
        if (card._rPE !== pe) { card._rPE = pe; card.style.pointerEvents = pe; }
      }
      if (shadow) {
        var stretch = 1 + Math.min(0.3, Math.abs(velocity) * 0.09);
        var sT = "translateX(-50%) scaleX(" + stretch.toFixed(3) + ")";
        if (shadow._rT !== sT) { shadow._rT = sT; shadow.style.transform = sT; }
        var sO = String(Math.round((0.55 +
          Math.min(0.25, Math.abs(velocity) * 0.07)) * 200) / 200);
        if (shadow._rOp !== sO) { shadow._rOp = sO; shadow.style.opacity = sO; }
      }
      var f = frontIndex();
      if (f !== front) {
        front = f;
        cards.forEach(function (card, i) {
          card.setAttribute("aria-selected", String(i === f));
          card.classList.toggle("is-front", i === f);
        });
        stage.setAttribute("aria-activedescendant", cards[f].id);
        document.dispatchEvent(new CustomEvent("orra:ring-front", {
          detail: { index: f, colour: cards[f].dataset.colour, size: cards[f].dataset.size }
        }));
      }
    }

    function settle() {
      mode = "idle"; velocity = 0; springVelCap = VEL_MAX;
      /* lean/energy decay lazily in the idle loop */
      p = wrapIndex(Math.round(p)); /* keep p bounded across wraps */
      stage.classList.remove("is-moving");
      render();
      if (Math.abs(lean) > 0.01 || energy > 0.01) startLoop();
      var card = cards[front];
      /* centre card owns the colour; the dock owns the size. Settling
         never silently changes size/price (ui.js adjusts + explains
         only when the size is out of stock in the new colour). */
      if (Orra.state) Orra.state.set({ colour: card.dataset.colour }, "ring");
      var cur = Orra.state ? Orra.state.get()
        : { colour: card.dataset.colour, size: card.dataset.size };
      var detail = { index: front, colour: cur.colour, size: cur.size };
      if (live && Orra.COLOURS) {
        var c = Orra.COLOURS[detail.colour], s = Orra.SIZES[detail.size];
        live.textContent = c.name + ", " + s.label + ", " + Orra.money(s.price) + ". " +
          Orra.state.stock(detail.colour, detail.size).text;
      }
      suppressState = false;
      document.dispatchEvent(new CustomEvent("orra:ring-settle", { detail: detail }));
    }

    /* maxVelocity (dock moves): velocity is clamped INSIDE the spring
       integration below, so the cap holds at any frame rate — the
       sub-stepped integrator never sees a frame-rate-dependent target.
       Every other caller omits it and gets the full VEL_MAX. */
    function springTo(target, keepVelocity, maxVelocity) {
      springVelCap = maxVelocity > 0
        ? Math.min(VEL_MAX, maxVelocity) : VEL_MAX;
      velocity = Math.max(-springVelCap, Math.min(springVelCap, velocity));
      if (reduced.matches) {
        snapFrom = p; snapTo = target; snapStart = performance.now();
        mode = "snap"; velocity = 0;
      } else {
        springTarget = target;
        if (!keepVelocity) velocity = 0;
        mode = "spring";
      }
      stage.classList.add("is-moving");
      startLoop();
    }
    function goToIndex(i, opts) {
      springTo(pForIndex(i, p), true, opts && opts.maxVelocity);
    }
    /* Hard-snap to a card and settle there, synchronously. Last-resort
       for a dock move whose spring cannot run (off-screen pause, extreme
       jank): p, front, state colour and the settle event all land on
       the destination at once, so nothing pending can clobber it.
       Refuses while a drag owns the ring. */
    function snapToIndex(i) {
      if (drag) return false;
      springTarget = p = pForIndex(i, p);
      velocity = 0;
      settle();
      return true;
    }

    function frame(t) {
      raf = 0;
      /* dt clamped to [0,250]: under main-thread jank the rAF timestamp
         can predate the previous frame's, and a negative dt ran the drag
         chase backwards and stalled the spring so settle never fired.
         dt<=0 skips integration this frame (render + reschedule only);
         lastT still takes t, so the next frame's dt covers the gap.
         lastT=0 means loop (re)start: init from this frame's timestamp
         with one nominal step instead of a stale-gap jump. */
      var dt = lastT ? t - lastT : 16.7;
      if (!(dt > 0)) dt = 0;
      else if (dt > 250) dt = 250;
      lastT = t;
      if (!visible || document.hidden) { /* IO/visibility restarts us */
        loopRunning = false; lastT = 0;
        return;
      }

      if (mode === "drag" && drag) {
        /* p chases the pointer target: weight + rubber-band feel.
           Velocity is measured off p itself, so a flick throws the
           track's real motion, not the pointer's. */
        var chase = reduced.matches ? 1 : 1 - Math.exp(-dt / 64);
        p += (drag.targetP - p) * chase;
        var now = performance.now();
        drag.samples.push({ t: now, p: p });
        while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift();
        var s0 = drag.samples[0];
        velocity = now > s0.t ? (p - s0.p) / (now - s0.t) * 1000 : 0;
      } else if (mode === "inertia") {
        velocity *= Math.exp(-dt / inertiaTau(velocity));
        p += velocity * dt / 1000;
        if (Math.abs(velocity) < SPRING_HANDOFF) {
          springTarget = Math.round(p + velocity * 0.12);
          mode = "spring";
        }
      } else if (mode === "spring") {
        var remaining = dt;
        while (remaining > 0) {
          var h = Math.min(remaining, 8) / 1000;
          var accel = -SPRING_K * (p - springTarget) - SPRING_C * velocity;
          velocity += accel * h;
          velocity = Math.max(-springVelCap, Math.min(springVelCap, velocity));
          p += velocity * h;
          remaining -= h * 1000;
        }
        if (Math.abs(p - springTarget) < 0.0035 && Math.abs(velocity) < 0.05) {
          p = springTarget;
          settle(); /* may reschedule for lean/energy decay */
          if (!raf) { loopRunning = false; lastT = 0; }
          return;
        }
      } else if (mode === "snap") {
        /* clamp both ends: t can predate snapStart (performance.now)
           under jank, and a negative pr extrapolated p backwards */
        var pr = Math.max(0, Math.min(1, (t - snapStart) / 150));
        var eased = 1 - Math.pow(1 - pr, 3);
        p = snapFrom + (snapTo - snapFrom) * eased;
        if (pr >= 1) {
          p = snapTo;
          settle();
          if (!raf) { loopRunning = false; lastT = 0; }
          return;
        }
      }

      /* velocity lean, smoothed so bottles swing rather than jitter */
      var leanTarget = reduced.matches ? 0 :
        Math.max(-9, Math.min(9, -velocity * 2.4));
      lean += (leanTarget - lean) * Math.min(1, dt / 125);
      energy += (Math.abs(velocity) - energy) * Math.min(1, dt / 110);
      render();
      if (mode !== "idle") startLoop();
      else if (Math.abs(lean) > 0.008 || energy > 0.008) startLoop();
      else { lean = 0; energy = 0; render(); loopRunning = false; lastT = 0; }
    }
    function startLoop() {
      if (raf) return;
      /* Never seed lastT from performance.now(): that clock can run
         ahead of the next rAF timestamp, making the first dt negative.
         On a cold start lastT=0 and frame() inits it from the frame's
         own timestamp; mid-loop calls (end of frame, settle) keep the
         running lastT so real frame spacing is measured. */
      if (!loopRunning) { loopRunning = true; lastT = 0; }
      raf = requestAnimationFrame(frame);
    }

    /* ---------- pointer: axis-locked drag, throw, click-to-centre ----------
       Pass 11: the carousel band is touch-action:none (style.css), so the
       browser never arbitrates the gesture away mid-thumb-arc. We axis-lock
       ourselves: undecided for the first ~12px (movement buffered, nothing
       moves), then horizontal owns the carousel (buffered dx applied on
       lock) or vertical hands off to page scroll, which we drive 1:1 with
       the finger plus decaying momentum on release. No direction-lock kill:
       every touch on the band either drags the carousel or scrolls the page.
       Touches starting outside the band keep native pan-y scroll untouched.

       Scroll-handoff contract for sticky.js: while a vertical handoff (incl.
       its release momentum) is live, window.__orraDragScroll === true and
       an 'orra:drag-scroll' CustomEvent (bubbles, detail {phase:'start'|
       'end', active}) fires on document at each end. During it the page is
       being scrolled programmatically like native touch scroll — sticky
       must treat it as native (target follows scrollY, no scrollTo fight)
       and only settle once the flag clears. */
    var drag = null;
    var scrollMomentum = null; /* {v: px/s, raf, lastT} */
    var watchdog = 0;
    var surface = stage.closest("[data-act1]") || stage.parentElement || stage;
    surface.addEventListener("dragstart", function (e) { e.preventDefault(); });
    /* Android long-press must not raise the context menu (it fires
       contextmenu + pointercancel and kills the drag) */
    surface.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    function setDragScroll(on) {
      window.__orraDragScroll = on;
      document.dispatchEvent(new CustomEvent("orra:drag-scroll", {
        bubbles: true, detail: { phase: on ? "start" : "end", active: on }
      }));
    }
    function stopScrollMomentum() {
      if (scrollMomentum) { cancelAnimationFrame(scrollMomentum.raf); scrollMomentum = null; }
      if (window.__orraDragScroll) setDragScroll(false);
    }
    function momentumFrame(t) {
      var m = scrollMomentum;
      if (!m) return;
      var dt = Math.max(0, Math.min(50, t - m.lastT));
      m.lastT = t;
      if (dt === 0) { m.raf = requestAnimationFrame(momentumFrame); return; }
      var before = window.scrollY;
      window.scrollTo({ top: before + m.v * dt / 1000, behavior: "instant" });
      m.v *= Math.exp(-dt / 360); /* native-feeling decay */
      if (Math.abs(m.v) < 14 || Math.abs(window.scrollY - before) < 0.01) {
        stopScrollMomentum(); /* spent, or resting against a scroll bound */
        return;
      }
      m.raf = requestAnimationFrame(momentumFrame);
    }
    function startScrollMomentum(v) {
      v = Math.max(-4200, Math.min(4200, v));
      if (reduced.matches || Math.abs(v) < 90) { stopScrollMomentum(); return; }
      scrollMomentum = { v: v, raf: 0, lastT: performance.now() };
      scrollMomentum.raf = requestAnimationFrame(momentumFrame);
    }
    /* a fresh touch/wheel anywhere grabs the page: momentum yields, like native */
    window.addEventListener("pointerdown", function () {
      if (scrollMomentum) stopScrollMomentum();
    }, { passive: true });
    window.addEventListener("wheel", function () {
      if (scrollMomentum) stopScrollMomentum();
    }, { passive: true });

    /* self-healing: a drag with no move for 10s (missed pointerup, dialog,
       alt-tab) clears itself instead of locking the carousel until reload */
    function armWatchdog() {
      clearTimeout(watchdog);
      watchdog = setTimeout(function () {
        if (!drag) return;
        var idle = performance.now() - drag.lastMoveT;
        if (idle >= 10000) {
          endDrag({ pointerId: drag.id, clientX: drag.x, clientY: drag.y }, true);
        } else armWatchdog();
      }, 10050);
    }

    function lockX(e) {
      drag.axis = "x";
      document.body.classList.add("has-dragged");
      /* buffered pre-lock dx applies now, so no travel is lost */
      drag.targetP = drag.startP - (e.clientX - drag.startX) / unit;
      /* seed with the press point too: a flick that locks and releases
         inside one coalesced move still has a measurable speed (the
         age filter at release drops the seed if the press was held) */
      drag.velSamples = [{ t: drag.startT, p: drag.startP },
                         { t: e.timeStamp || performance.now(), p: drag.targetP }];
      startLoop();
    }
    function lockY(e) {
      drag.axis = "y";
      stage.classList.remove("is-dragging");
      /* carousel settles where the finger left it; the page takes the gesture */
      springTo(Math.round(drag.targetP), !reduced.matches);
      setDragScroll(true);
      applyScroll(e);
    }
    function applyScroll(e) {
      /* 1:1 finger follow; behavior instant beats html smooth-scroll */
      window.scrollTo({
        top: drag.startScrollY - (e.clientY - drag.startY),
        behavior: "instant"
      });
      var now = e.timeStamp || performance.now();
      drag.scrollSamples.push({ t: now, y: e.clientY });
      while (drag.scrollSamples.length > 2 && now - drag.scrollSamples[0].t > 140) {
        drag.scrollSamples.shift();
      }
    }

    surface.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("a,input,select,textarea")) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.isPrimary === false) return;
      /* touch outside the band: native pan-y scroll owns it, untouched */
      if (e.pointerType === "touch" &&
          !(e.target.closest && e.target.closest(".ring-stage,.ring-hint"))) return;
      /* self-healing: a new pointer always replaces any stale drag —
         one leaked drag must never dead-lock the carousel */
      stopScrollMomentum();
      if (drag) endDrag({ pointerId: drag.id, clientX: drag.x, clientY: drag.y }, true);
      stopScrollMomentum(); /* in case the replaced drag was scroll-momentum */
      /* stop focus-scroll / text selection hijacking the drag;
         click still fires, so prev/next buttons keep working */
      if (e.pointerType !== "touch") e.preventDefault();
      /* sample times come from e.timeStamp (input time), not handler-run
         time: queued/coalesced events under main-thread jank must still
         measure true finger speed, not delivery speed */
      var now = e.timeStamp || performance.now();
      /* grabbing a moving carousel keeps its velocity */
      drag = {
        id: e.pointerId, pointerType: e.pointerType,
        x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
        startT: now, lastMoveT: now,
        axis: e.pointerType === "touch" ? null : "x", /* mouse/pen: drag at once */
        startP: p, targetP: p, startScrollY: window.scrollY,
        samples: [{ t: now, p: p }],
        velSamples: [{ t: now, p: p }],
        scrollSamples: [{ t: now, y: e.clientY }],
        card: (function (el) {
          while (el && el !== stage) {
            if (el.hasAttribute && el.hasAttribute("data-ring-card")) return el;
            el = el.parentNode;
          }
          return null;
        })(e.target)
      };
      if (drag.axis === "x") document.body.classList.add("has-dragged");
      mode = "drag";
      stage.classList.add("is-moving", "is-dragging");
      try { surface.setPointerCapture(e.pointerId); } catch (err) {}
      armWatchdog();
      startLoop();
    });
    surface.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      /* stuck-drag killer: a missed pointerup must never leave the
         carousel following a buttonless mouse */
      if (e.pointerType !== "touch" && e.buttons === 0) { endDrag(e, true); return; }
      /* Replay every coalesced sub-event, not just the delivered one:
         under jank (or on a 120Hz+ digitiser) a whole flick can arrive
         as a single pointermove, and sampling only its endpoint left
         one velocity sample, so the throw read as v=0 and momentum
         died. Each sub-event carries its own position + timeStamp, so
         axis-lock, target and both velocity sample streams (carousel
         throw and vertical scroll handoff) see the true finger path.
         Synthetic events report no coalesced list: fall back to [e]. */
      var subs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!subs || !subs.length) subs = [e];
      for (var i = 0; i < subs.length; i++) {
        var s = subs[i];
        drag.x = s.clientX; drag.y = s.clientY;
        drag.lastMoveT = s.timeStamp || performance.now();
        if (!drag.axis) {
          var dx = s.clientX - drag.startX, dy = s.clientY - drag.startY;
          var adx = Math.abs(dx), ady = Math.abs(dy);
          if (Math.max(adx, ady) < 12) continue; /* undecided: buffer, move nothing */
          /* slight horizontal bias: a thumb arc into a carousel drag starts
             diagonal; only a clearly vertical intent scrolls the page */
          if (adx >= ady * 0.75) lockX(s); else lockY(s);
          continue; /* later sub-events in this batch take the locked path */
        }
        if (drag.axis === "y") { applyScroll(s); continue; }
        drag.targetP = drag.startP - (s.clientX - drag.startX) / unit;
        var now = s.timeStamp || performance.now();
        drag.velSamples.push({ t: now, p: drag.targetP });
        while (drag.velSamples.length > 2 && now - drag.velSamples[0].t > 170) drag.velSamples.shift();
      }
      if (drag.axis === "x") startLoop();
    });
    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      clearTimeout(watchdog);
      stage.classList.remove("is-dragging");
      try {
        if (surface.hasPointerCapture && surface.hasPointerCapture(d.id)) {
          surface.releasePointerCapture(d.id);
        }
      } catch (err) {}

      if (d.axis === "y") {
        /* release momentum from fresh samples only: hold-still = no throw.
           Dividing by time-to-release (not sample span) means a pause
           before letting go dilutes the speed instead of flinging stale. */
        var nowY = e.timeStamp || performance.now();
        /* release point is a sample too: finger travel between the last
           move and pointerup counts toward handoff speed (a hold still
           dilutes via the time-to-release denominator below) */
        if (!cancelled) d.scrollSamples.push({ t: nowY, y: e.clientY });
        var ss = d.scrollSamples.filter(function (s) { return nowY - s.t <= 160; });
        var vScroll = 0;
        if (!cancelled && ss.length > 1 && nowY - ss[ss.length - 1].t <= 160) {
          var s0 = ss[0], s1 = ss[ss.length - 1];
          if (nowY - s0.t >= 20) vScroll = -(s1.y - s0.y) / (nowY - s0.t) * 1000;
        }
        startScrollMomentum(vScroll); /* clears the drag-scroll flag if spent */
        return;
      }

      var travel = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      var duration = (e.timeStamp || performance.now()) - d.startT;
      if (!cancelled && travel < 7 && duration < 500 && d.card) {
        var idx = cards.indexOf(d.card);
        if (idx === front && Math.abs(p - Math.round(p)) < 0.02) {
          /* tapping the centre bottle does nothing surprising; the
             contact sheet lives behind the Colours header button */
          mode = "idle"; stage.classList.remove("is-moving"); velocity = 0; lean = 0; render();
          return;
        }
        if (idx >= 0) { goToIndex(idx); return; }
      }
      /* throw velocity: the pointer's own speed counts, not just the
         lagging track's — a hard flick must travel. Samples pruned by
         age at release, so holding still before letting go kills the
         throw instead of flinging on stale speed. */
      if (!cancelled) {
        var now = e.timeStamp || performance.now();
        /* release point is a sample too (axis x only, so a sub-lock
           near-tap can't manufacture a throw): travel after the last
           move event counts, a hold still dilutes below */
        if (d.axis === "x") {
          d.targetP = d.startP - (e.clientX - d.startX) / unit;
          d.velSamples.push({ t: now, p: d.targetP });
        }
        var vs = d.velSamples.filter(function (s) { return now - s.t <= 170; });
        if (vs.length > 1 && now - vs[vs.length - 1].t <= 160) {
          var v0 = vs[0], v1 = vs[vs.length - 1];
          if (now - v0.t >= 20) {
            /* time-to-release denominator: a hold before release dilutes */
            var pointerVel = (v1.p - v0.p) / (now - v0.t) * 1000 * 1.15;
            if (Math.abs(pointerVel) > Math.abs(velocity)) velocity = pointerVel;
          }
        } else if (now - d.lastMoveT > 200) {
          velocity = 0; /* held still: no throw, settle where it sits */
        }
      }
      velocity = Math.max(-VEL_MAX, Math.min(VEL_MAX, velocity));
      if (cancelled || reduced.matches || Math.abs(velocity) < INERTIA_MIN) {
        /* settle to where the finger left the track (targetP), not the
           lagging p — a cancel past halfway must not snap back */
        springTo(Math.round(d.targetP), !reduced.matches);
      } else {
        mode = "inertia";
        stage.classList.add("is-moving");
        startLoop();
      }
    }
    surface.addEventListener("pointerup", function (e) { endDrag(e, false); });
    surface.addEventListener("pointercancel", function (e) { endDrag(e, true); });
    /* belt and braces: release anywhere ends the drag, even if
       pointer capture failed or the pointer left the window */
    window.addEventListener("pointerup", function (e) { endDrag(e, false); });
    window.addEventListener("pointercancel", function (e) { endDrag(e, true); });
    /* only OUR capture loss ends the drag: touch pointers have
       implicit capture to the tapped card, and transferring it to
       the surface fires lostpointercapture on the card, which
       bubbles here — that must not cancel a just-started drag */
    surface.addEventListener("lostpointercapture", function (e) {
      if (e.target === surface) endDrag(e, true);
    });
    window.addEventListener("blur", function () {
      if (drag) endDrag({ pointerId: drag.id, clientX: drag.x, clientY: drag.y }, true);
    });

    /* ---------- keyboard ---------- */
    stage.addEventListener("keydown", function (e) {
      var dir = 0;
      if (e.key === "ArrowRight") dir = 1;       /* next colour */
      else if (e.key === "ArrowLeft") dir = -1;  /* previous colour */
      else if (e.key === "Home") { e.preventDefault(); goToIndex(0); return; }
      else return;
      e.preventDefault();
      var base = (mode === "spring") ? springTarget : Math.round(p);
      if (!reduced.matches && Math.abs(velocity) < 0.6) velocity = dir * 1.1;
      springTo(base + dir, true);
    });
    document.querySelectorAll("[data-ring-prev]").forEach(function (b) {
      b.addEventListener("click", function () { springTo(Math.round(p) - 1, true); });
    });
    document.querySelectorAll("[data-ring-next]").forEach(function (b) {
      b.addEventListener("click", function () { springTo(Math.round(p) + 1, true); });
    });

    /* ---------- external variant changes (dock swatches, contact sheet) ---------- */
    document.addEventListener("orra:variant", function (e) {
      var d = e.detail || {};
      if (d.source === "ring") return;
      if (drag) return; /* a live gesture owns the carousel; settle re-syncs state */
      var match = -1, colourOnly = -1;
      cards.forEach(function (card, i) {
        if (card.dataset.colour === d.colour) {
          if (card.dataset.size === d.size) match = i;
          else if (colourOnly < 0) colourOnly = i;
        }
      });
      var target = match >= 0 ? match : colourOnly;
      if (target < 0 || target === front) return;
      suppressState = true;
      if (d.source === "init") {
        p = target; velocity = 0; mode = "idle";
        render(); suppressState = false;
      } else {
        goToIndex(target);
      }
    });

    /* ---------- visibility / resize ---------- */
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (!visible) lastT = 0; /* pending frame must not integrate the offscreen gap */
        if (visible && mode !== "idle") startLoop();
      }, { threshold: 0.05 }).observe(stage);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) lastT = 0; /* rAF pauses hidden; don't integrate the gap on return */
      if (document.hidden && drag) {
        endDrag({ pointerId: drag.id, clientX: drag.x, clientY: drag.y }, true);
      }
      if (!document.hidden && mode !== "idle") startLoop();
    });
    var resizeTimer = 0;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { measure(); render(); }, 120);
    });

    measure();
    /* start centred on the restored/default variant, no animation */
    if (Orra.state) {
      var cur = Orra.state.get();
      for (var i = 0; i < N; i++) {
        if (cards[i].dataset.colour === cur.colour && cards[i].dataset.size === cur.size) {
          p = i; break;
        }
      }
    }
    render();

    Orra.ring = {
      throwTo: goToIndex,
      snapTo: snapToIndex,
      next: function () { springTo(Math.round(p) + 1, true); },
      prev: function () { springTo(Math.round(p) - 1, true); },
      frontIndex: function () { return front; },
      debug: function () {
        return { p: p, velocity: velocity, mode: mode, front: front, lean: lean, unit: unit,
                 springTarget: springTarget, velCap: springVelCap,
                 axis: drag ? drag.axis : null,
                 targetP: drag ? drag.targetP : null,
                 dragScroll: !!window.__orraDragScroll };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
