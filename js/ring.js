"use strict";
/* Orra ring — CSS 3D bent-card ring with throw physics (Design Lab v2).
   The ring IS the gallery and the colourway picker: 10 cards
   (5 colourways x 2 sizes), front card = selected variant.

   DOM contract (layout builder):
     <div data-ring tabindex="0">                 stage, perspective in CSS
       <div data-ring-track>                      preserve-3d in CSS
         <article data-ring-card data-colour="clay" data-size="750">
           ...imagery...                          (layout owns card content)
           <div data-ring-shade></div>            optional; added if missing
           <div data-ring-sheen></div>            optional; added if missing
         </article> x10
       </div>
       <div data-ring-shadow></div>               optional floor ellipse
     </div>
     <p data-ring-live aria-live="polite"></p>    optional announcer
   If the track is empty, cards are built from Orra.RING_CARDS.
   Radius: CSS var --ring-z on the stage (px), else derived from card width.
   Optional buttons anywhere: [data-ring-prev] [data-ring-next].

   Events on document:
     orra:ring-front  {index, colour, size}  front card changed (preview)
     orra:ring-settle {index, colour, size}  ring came to rest snapped;
                                             variant state already updated
     orra:ring-activate {index, colour, size} front card clicked/tapped
   Listens to orra:variant (dock/sheet) and springs to the matching card.

   Physics (tuned, see report): velocity sampled over last 100ms;
   inertia = exponential friction, tau 340ms; hand-off to spring at
   |v| < 70deg/s; spring k=180, c=20, m=1 (zeta 0.75, one soft overshoot);
   snap step 36deg. Grabbing mid-flight keeps velocity — never restarts
   from rest. Transform/opacity only in the frame loop. */
window.Orra = window.Orra || {};

(function () {
  var STEP = 36;
  var TAU = 340;            /* inertia friction time constant, ms */
  var SPRING_K = 180, SPRING_C = 20;
  var INERTIA_MIN = 55;     /* deg/s: below this a release goes straight to spring */
  var SPRING_HANDOFF = 70;  /* deg/s: inertia hands off to spring below this */
  var BEND_PER_VEL = 0.011; /* deg of card flex per deg/s, clamped +-6 */
  var DRIFT_SPEED = -1.6;   /* deg/s, only until first interaction */

  function init() {
    var stage = document.querySelector("[data-ring]");
    if (!stage || stage.dataset.ringReady) return;
    stage.dataset.ringReady = "1";
    var track = stage.querySelector("[data-ring-track]") || stage;
    var cards = Array.prototype.slice.call(track.querySelectorAll("[data-ring-card]"));

    if (!cards.length && Orra.RING_CARDS) {
      track.innerHTML = Orra.RING_CARDS.map(function (combo) {
        var c = Orra.COLOURS[combo[0]], s = Orra.SIZES[combo[1]];
        var img = Orra.imageFor(combo[0]);
        var visual = img
          ? '<img src="' + img + '" alt="">'
          : Orra.bottleSVG(combo[0], combo[1], "front");
        return '<article data-ring-card data-colour="' + combo[0] + '" data-size="' + combo[1] + '">' +
          '<div data-ring-field style="background:' + c.field + '">' + visual + '</div>' +
          '<div data-ring-name>' + c.name + '</div>' +
          '<div data-ring-meta><span>' + s.label + '</span><span>' + Orra.money(s.price) + '</span></div></article>';
      }).join("");
      cards = Array.prototype.slice.call(track.querySelectorAll("[data-ring-card]"));
    }
    if (!cards.length) return;
    var N = cards.length;
    var step = 360 / N;

    cards.forEach(function (card, i) {
      if (!card.id) card.id = "orra-ring-card-" + i;
      card.setAttribute("role", "option");
      var c = Orra.COLOURS[card.dataset.colour], s = Orra.SIZES[card.dataset.size];
      if (c && s && !card.getAttribute("aria-label")) {
        card.setAttribute("aria-label", c.name + ", " + s.label + ", " + Orra.money(s.price) +
          (Orra.stockOf(card.dataset.colour, card.dataset.size) === 0 ? ", out of stock" : ""));
      }
      ["shade", "sheen"].forEach(function (kind) {
        if (!card.querySelector("[data-ring-" + kind + "]")) {
          var el = document.createElement("div");
          el.setAttribute("data-ring-" + kind, "");
          el.setAttribute("aria-hidden", "true");
          card.appendChild(el);
        }
      });
      card._shade = card.querySelector("[data-ring-shade]");
      card._sheen = card.querySelector("[data-ring-sheen]");
    });
    stage.setAttribute("role", "listbox");
    if (!stage.getAttribute("aria-label")) stage.setAttribute("aria-label", "Colourway ring. Drag, or use arrow keys, to choose a colour.");
    if (!stage.hasAttribute("tabindex")) stage.setAttribute("tabindex", "0");
    stage.style.touchAction = "pan-y"; /* vertical scroll still works over the ring */

    var shadow = stage.querySelector("[data-ring-shadow]");
    var live = document.querySelector("[data-ring-live]");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    var angle = 0, velocity = 0;         /* deg, deg/s */
    var mode = "idle";                   /* idle | drag | inertia | spring | snap | drift */
    var springTarget = 0, snapFrom = 0, snapTo = 0, snapStart = 0;
    var bend = 0;                        /* smoothed velocity flex, deg */
    var front = -1, interacted = false, suppressState = false;
    var visible = true, hovered = false, focused = false;
    var radius = 340, degPerPx = 0.34;
    var raf = 0, lastT = 0;

    function measure() {
      var w = stage.clientWidth || 900;
      degPerPx = 0.34 * Math.max(0.8, Math.min(1.15, 900 / w));
      var cssZ = parseFloat(getComputedStyle(stage).getPropertyValue("--ring-z"));
      if (cssZ > 0) radius = cssZ;
      else {
        var cw = cards[0].offsetWidth || 240;
        radius = Math.round((cw / 2) / Math.tan(Math.PI / N) * 0.82);
      }
    }
    function frontIndex() {
      return ((Math.round(-angle / step) % N) + N) % N;
    }
    function nearestSnap(a) { return Math.round(a / step) * step; }
    function snapForIndex(i, from) {
      /* the snap angle that fronts card i, shortest way round from `from` */
      var base = -i * step;
      var k = Math.round((from - base) / 360);
      return base + k * 360;
    }

    function render() {
      track.style.transform = "rotateY(" + angle.toFixed(3) + "deg)";
      for (var i = 0; i < N; i++) {
        var a = (i * step + angle) * Math.PI / 180;
        var cos = Math.cos(a), sin = Math.sin(a);
        var frontness = (cos + 1) / 2;                       /* 1 front, 0 back */
        var scale = 0.84 + 0.16 * Math.pow(frontness, 1.4);
        var cardBend = bend * (0.35 + 0.65 * frontness);
        var card = cards[i];
        card.style.transform = "rotateY(" + (i * step + cardBend).toFixed(3) + "deg) " +
          "translateZ(" + radius + "px) scale(" + scale.toFixed(4) + ")";
        card.style.zIndex = String(Math.round(cos * 100) + 100);
        card.style.opacity = (0.42 + 0.58 * Math.pow(frontness, 1.3)).toFixed(3);
        if (card._sheen) {
          /* light band sweeps as the card turns; strongest at oblique angles */
          var sheenO = Math.max(0, 1 - Math.abs(Math.abs(sin) - 0.64) * 2.4) * 0.5;
          card._sheen.style.opacity = sheenO.toFixed(3);
          card._sheen.style.transform = "translateX(" + (sin * 62).toFixed(1) + "%)";
        }
      }
      if (shadow) {
        var stretch = 1 + Math.min(0.35, Math.abs(velocity) * 0.00045);
        shadow.style.transform = "translateX(-50%) scaleX(" + stretch.toFixed(3) + ")";
        shadow.style.opacity = String(0.5 + Math.min(0.25, Math.abs(velocity) * 0.0003));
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
      mode = "idle"; velocity = 0; bend = 0;
      stage.classList.remove("is-moving");
      render();
      var card = cards[front];
      var detail = { index: front, colour: card.dataset.colour, size: card.dataset.size };
      if (live) {
        var c = Orra.COLOURS[detail.colour], s = Orra.SIZES[detail.size];
        live.textContent = c.name + ", " + s.label + ", " + Orra.money(s.price) + ". " +
          Orra.state.stock(detail.colour, detail.size).text;
      }
      if (!suppressState && Orra.state) {
        Orra.state.set({ colour: detail.colour, size: detail.size }, "ring");
      }
      suppressState = false;
      document.dispatchEvent(new CustomEvent("orra:ring-settle", { detail: detail }));
    }

    function springTo(target, keepVelocity) {
      if (reduced.matches) {
        snapFrom = angle; snapTo = target; snapStart = performance.now();
        mode = "snap"; velocity = 0;
      } else {
        springTarget = target;
        if (!keepVelocity) velocity = 0;
        mode = "spring";
      }
      stage.classList.add("is-moving");
      startLoop();
    }
    function throwToIndex(i) {
      interacted = true;
      springTo(snapForIndex(i, angle), true);
    }

    function frame(t) {
      raf = 0;
      var dt = Math.min(50, t - lastT || 16.7);
      lastT = t;
      if (!visible || document.hidden) { return; } /* IO/visibility restarts us */

      if (mode === "drift") {
        if (hovered || focused || reduced.matches) { mode = "idle"; }
        else { angle += DRIFT_SPEED * dt / 1000; velocity = DRIFT_SPEED; }
      } else if (mode === "inertia") {
        velocity *= Math.exp(-dt / TAU);
        angle += velocity * dt / 1000;
        if (Math.abs(velocity) < SPRING_HANDOFF) {
          springTarget = nearestSnap(angle);
          mode = "spring";
        }
      } else if (mode === "spring") {
        var remaining = dt;
        while (remaining > 0) {
          var h = Math.min(remaining, 8) / 1000;
          var accel = -SPRING_K * (angle - springTarget) - SPRING_C * velocity;
          velocity += accel * h;
          angle += velocity * h;
          remaining -= h * 1000;
        }
        if (Math.abs(angle - springTarget) < 0.08 && Math.abs(velocity) < 7) {
          angle = springTarget;
          settle();
          return;
        }
      } else if (mode === "snap") {
        var p = Math.min(1, (t - snapStart) / 150);
        var eased = 1 - Math.pow(1 - p, 3);
        angle = snapFrom + (snapTo - snapFrom) * eased;
        if (p >= 1) { angle = snapTo; settle(); return; }
      }

      /* velocity bend, smoothed so it flexes rather than jittering */
      var bendTarget = Math.max(-6, Math.min(6, velocity * BEND_PER_VEL));
      bend += (bendTarget - bend) * Math.min(1, dt / 70);
      render();
      if (mode !== "idle" && mode !== "drag") startLoop();
      else if (Math.abs(bend) > 0.01) startLoop();
      else { bend = 0; render(); }
    }
    function startLoop() {
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    }

    /* ---------- pointer: drag, throw, click-to-front ---------- */
    var drag = null;
    var surface = stage.closest("[data-act1]") || stage.parentElement || stage;
    cards.forEach(function (card) {
      var img = card.querySelector("img");
      if (img) img.draggable = false;
    });
    surface.addEventListener("dragstart", function (e) { e.preventDefault(); });
    surface.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("a,input,select,textarea")) return;
      document.body.classList.add("has-dragged");
      if (e.button !== undefined && e.button !== 0) return;
      interacted = true;
      /* grabbing a moving ring keeps its velocity; samples re-seed from it */
      drag = {
        id: e.pointerId, x: e.clientX, startX: e.clientX, startT: performance.now(),
        samples: [{ t: performance.now(), a: angle }],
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
      var dx = e.clientX - drag.x;
      drag.x = e.clientX;
      angle += dx * degPerPx;
      var now = performance.now();
      drag.samples.push({ t: now, a: angle });
      while (drag.samples.length > 2 && now - drag.samples[0].t > 100) drag.samples.shift();
      /* live velocity so bend/shadow respond during the drag itself */
      var s0 = drag.samples[0];
      velocity = now > s0.t ? (angle - s0.a) / (now - s0.t) * 1000 : 0;
      render();
    });
    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var travel = Math.abs(e.clientX - drag.startX);
      var duration = performance.now() - drag.startT;
      var clickedCard = drag.card;
      drag = null;
      stage.classList.remove("is-dragging");

      if (!cancelled && travel < 7 && duration < 500 && clickedCard) {
        var idx = cards.indexOf(clickedCard);
        if (idx === front && Math.abs(angle - nearestSnap(angle)) < 1) {
          mode = "idle"; stage.classList.remove("is-moving"); velocity = 0; bend = 0; render();
          document.dispatchEvent(new CustomEvent("orra:ring-activate", {
            detail: { index: idx, colour: clickedCard.dataset.colour, size: clickedCard.dataset.size }
          }));
          return;
        }
        if (idx >= 0) { throwToIndex(idx); return; }
      }
      if (cancelled || reduced.matches || Math.abs(velocity) < INERTIA_MIN) {
        springTo(nearestSnap(angle), !reduced.matches);
      } else {
        velocity = Math.max(-1400, Math.min(1400, velocity));
        mode = "inertia";
        stage.classList.add("is-moving");
        startLoop();
      }
    }
    surface.addEventListener("pointerup", function (e) { endDrag(e, false); });
    surface.addEventListener("pointercancel", function (e) { endDrag(e, true); });
    stage.addEventListener("mouseenter", function () { hovered = true; });
    stage.addEventListener("mouseleave", function () { hovered = false; });
    stage.addEventListener("focusin", function () { focused = true; });
    stage.addEventListener("focusout", function () { focused = false; });

    /* ---------- keyboard: arrows throw one card with the same spring ---------- */
    stage.addEventListener("keydown", function (e) {
      var dir = 0;
      if (e.key === "ArrowRight") dir = -1;      /* next card */
      else if (e.key === "ArrowLeft") dir = 1;   /* previous card */
      else if (e.key === "Home") { e.preventDefault(); throwToIndex(0); return; }
      else return;
      e.preventDefault();
      interacted = true;
      var base = (mode === "spring") ? springTarget : nearestSnap(angle);
      if (!reduced.matches && Math.abs(velocity) < 120) velocity = dir * 170;
      springTo(base + dir * step, true);
    });
    document.querySelectorAll("[data-ring-prev]").forEach(function (b) {
      b.addEventListener("click", function () { interacted = true; springTo(nearestSnap(angle) + step, true); });
    });
    document.querySelectorAll("[data-ring-next]").forEach(function (b) {
      b.addEventListener("click", function () { interacted = true; springTo(nearestSnap(angle) - step, true); });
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
        angle = snapForIndex(target, 0); velocity = 0; mode = "idle";
        render(); suppressState = false;
      } else {
        throwToIndex(target);
      }
    });

    /* ---------- visibility / resize / drift ---------- */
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
    /* start fronting the restored/default variant, no animation */
    if (Orra.state) {
      var cur = Orra.state.get();
      for (var i = 0; i < N; i++) {
        if (cards[i].dataset.colour === cur.colour && cards[i].dataset.size === cur.size) {
          angle = snapForIndex(i, 0); break;
        }
      }
    }
    render();
    if (!reduced.matches) {
      setTimeout(function () {
        if (!interacted && mode === "idle") { mode = "drift"; startLoop(); }
      }, 700);
    }

    Orra.ring = {
      throwTo: throwToIndex,
      next: function () { springTo(nearestSnap(angle) - step, true); },
      prev: function () { springTo(nearestSnap(angle) + step, true); },
      frontIndex: function () { return front; },
      debug: function () {
        return { angle: angle, velocity: velocity, mode: mode, front: front, bend: bend, radius: radius };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
