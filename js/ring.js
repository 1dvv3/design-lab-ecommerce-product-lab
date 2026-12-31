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
   drag moves one), then a spring (k=105, c=13.5, zeta ~0.66) snaps
   to the nearest card with a visible overshoot — overshoot plus a
   velocity lean about a high pivot is the "swing". Per-card style
   is a pure function of signed offset d from centre: x compresses
   toward the edges, scale/blur/brightness/saturation/opacity fall
   off with |d|. Transform/filter/opacity only. (Pass 5 physics.) */
window.Orra = window.Orra || {};

(function () {
  var SPRING_K = 52, SPRING_C = 6.2; /* zeta ~0.43: long lazy ease-out, breathing overshoot */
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
    stage.style.touchAction = "pan-y"; /* vertical scroll still works over the hero */

    var shadow = stage.querySelector("[data-ring-shadow]");
    var live = document.querySelector("[data-ring-live]");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    var p = 0, velocity = 0;   /* cards, cards/s */
    var mode = "idle";         /* idle | drag | inertia | spring | snap */
    var springTarget = 0, snapFrom = 0, snapTo = 0, snapStart = 0;
    var lean = 0;              /* smoothed velocity lean, deg */
    var energy = 0;            /* smoothed |velocity| for scale pop */
    var front = -1, suppressState = false;
    var visible = true;
    var unit = 235, cardH = 479; /* px per card step, card height */
    var raf = 0, lastT = 0;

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
          if (card.style.opacity !== "0") {
            card.style.opacity = "0";
            card.style.pointerEvents = "none";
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
        var blur = Math.min(18, 2.2 * Math.pow(ad, 1.6));
        blur = Math.round(blur * 4) / 4;
        var bright = Math.max(0.55, 1 - 0.13 * ad);
        var sat = Math.max(0.6, 1 - 0.12 * ad);
        var opacity = ad <= 2 ? 1 : Math.max(0, 1 - (ad - 2) * 0.38);

        card.style.transform =
          "translate(-50%,-50%) translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) " +
          "rotate(" + rot.toFixed(2) + "deg) scale(" + (scale * (1 - squash * 0.6)).toFixed(4) +
          "," + (scale * (1 + squash)).toFixed(4) + ")";
        card.style.filter =
          "blur(" + blur + "px) brightness(" + bright.toFixed(3) + ") " +
          "saturate(" + sat.toFixed(3) + ") " +
          "drop-shadow(0 " + Math.round(34 * frontness) + "px " +
          Math.round(30 * frontness) + "px rgba(0,0,0," + (0.38 * frontness).toFixed(3) + "))";
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(100 - Math.round(ad * 10));
        card.style.pointerEvents = ad > 2.5 ? "none" : "";
      }
      if (shadow) {
        var stretch = 1 + Math.min(0.3, Math.abs(velocity) * 0.09);
        shadow.style.transform = "translateX(-50%) scaleX(" + stretch.toFixed(3) + ")";
        shadow.style.opacity = String(0.55 + Math.min(0.25, Math.abs(velocity) * 0.07));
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
      mode = "idle"; velocity = 0; /* lean/energy decay lazily in the idle loop */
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

    function springTo(target, keepVelocity) {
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
    function goToIndex(i) { springTo(pForIndex(i, p), true); }

    function frame(t) {
      raf = 0;
      var dt = Math.min(250, t - lastT || 16.7);
      lastT = t;
      if (!visible || document.hidden) return; /* IO/visibility restarts us */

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
          p += velocity * h;
          remaining -= h * 1000;
        }
        if (Math.abs(p - springTarget) < 0.0035 && Math.abs(velocity) < 0.05) {
          p = springTarget;
          settle();
          return;
        }
      } else if (mode === "snap") {
        var pr = Math.min(1, (t - snapStart) / 150);
        var eased = 1 - Math.pow(1 - pr, 3);
        p = snapFrom + (snapTo - snapFrom) * eased;
        if (pr >= 1) { p = snapTo; settle(); return; }
      }

      /* velocity lean, smoothed so bottles swing rather than jitter */
      var leanTarget = reduced.matches ? 0 :
        Math.max(-9, Math.min(9, -velocity * 2.4));
      lean += (leanTarget - lean) * Math.min(1, dt / 125);
      energy += (Math.abs(velocity) - energy) * Math.min(1, dt / 110);
      render();
      if (mode !== "idle") startLoop();
      else if (Math.abs(lean) > 0.008 || energy > 0.008) startLoop();
      else { lean = 0; energy = 0; render(); }
    }
    function startLoop() {
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    }

    /* ---------- pointer: drag, throw, click-to-centre ---------- */
    var drag = null;
    var surface = stage.closest("[data-act1]") || stage.parentElement || stage;
    surface.addEventListener("dragstart", function (e) { e.preventDefault(); });
    surface.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("a,input,select,textarea")) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (e.isPrimary === false) return;
      if (drag) return; /* one pointer owns the carousel */
      /* stop focus-scroll / text selection hijacking the drag;
         click still fires, so prev/next buttons keep working */
      if (e.pointerType !== "touch") e.preventDefault();
      document.body.classList.add("has-dragged");
      /* grabbing a moving carousel keeps its velocity */
      drag = {
        id: e.pointerId, x: e.clientX, startX: e.clientX, startY: e.clientY,
        startT: performance.now(), locked: null, /* null | 'x' horizontal owns */
        targetP: p,
        samples: [{ t: performance.now(), p: p }],
        velSamples: [{ t: performance.now(), p: p }],
        card: (function (el) {
          while (el && el !== stage) {
            if (el.hasAttribute && el.hasAttribute("data-ring-card")) return el;
            el = el.parentNode;
          }
          return null;
        })(e.target)
      };
      mode = "drag";
      stage.classList.add("is-moving", "is-dragging");
      try { surface.setPointerCapture(e.pointerId); } catch (err) {}
      startLoop();
    });
    surface.addEventListener("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      /* stuck-drag killer: a missed pointerup (release outside the
         window, dialog, alt-tab) must never leave the carousel
         following a buttonless mouse — that reads as "dragging
         without clicking" and swallows the next real drag */
      if (e.pointerType !== "touch" && e.buttons === 0) { endDrag(e, true); return; }
      /* direction lock: vertical intent belongs to page scroll.
         touch-action:pan-y normally makes the browser take it and
         fire pointercancel; where it doesn't (some Safari paths),
         release cleanly instead of fighting the scroll. */
      if (e.pointerType === "touch" && !drag.locked) {
        var adx = Math.abs(e.clientX - drag.startX);
        var ady = Math.abs(e.clientY - drag.startY);
        if (ady > 24 && ady > adx * 1.4) { endDrag(e, true); return; }
        if (adx > 10 && adx >= ady) drag.locked = "x";
      }
      var dx = e.clientX - drag.x;
      drag.x = e.clientX;
      drag.targetP -= dx / unit; /* drag left -> next colour swings in from the right */
      var now = performance.now();
      drag.velSamples.push({ t: now, p: drag.targetP });
      while (drag.velSamples.length > 2 && now - drag.velSamples[0].t > 170) drag.velSamples.shift();
      startLoop();
    });
    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var travel = Math.abs(e.clientX - drag.startX);
      var duration = performance.now() - drag.startT;
      var clickedCard = drag.card;
      var dragVelSamples = drag.velSamples;
      drag = null;
      stage.classList.remove("is-dragging");

      if (!cancelled && travel < 7 && duration < 500 && clickedCard) {
        var idx = cards.indexOf(clickedCard);
        if (idx === front && Math.abs(p - Math.round(p)) < 0.02) {
          /* tapping the centre bottle does nothing surprising; the
             contact sheet lives behind the Colours header button */
          mode = "idle"; stage.classList.remove("is-moving"); velocity = 0; lean = 0; render();
          return;
        }
        if (idx >= 0) { goToIndex(idx); return; }
      }
      /* throw velocity: the pointer's own speed counts, not just the
         lagging track's — a hard flick must travel */
      if (dragVelSamples && dragVelSamples.length > 1) {
        var v0 = dragVelSamples[0], v1 = dragVelSamples[dragVelSamples.length - 1];
        if (v1.t > v0.t) {
          var pointerVel = (v1.p - v0.p) / (v1.t - v0.t) * 1000 * 1.15;
          if (Math.abs(pointerVel) > Math.abs(velocity)) velocity = pointerVel;
        }
      }
      if (cancelled || reduced.matches || Math.abs(velocity) < INERTIA_MIN) {
        springTo(Math.round(p), !reduced.matches);
      } else {
        velocity = Math.max(-VEL_MAX, Math.min(VEL_MAX, velocity));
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
      if (drag) endDrag({ pointerId: drag.id, clientX: drag.x }, true);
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
        if (visible && mode !== "idle") startLoop();
      }, { threshold: 0.05 }).observe(stage);
    }
    document.addEventListener("visibilitychange", function () {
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
      next: function () { springTo(Math.round(p) + 1, true); },
      prev: function () { springTo(Math.round(p) - 1, true); },
      frontIndex: function () { return front; },
      debug: function () {
        return { p: p, velocity: velocity, mode: mode, front: front, lean: lean, unit: unit };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
