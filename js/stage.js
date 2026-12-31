"use strict";
/* Orra stage — ring-to-pinned-bottle handoff + chapter state scrubbing.
   One object throughout: the ring's front card hands off to the pinned
   centre-stage bottle, then Cold/Hot/Sealed/Held chapters change the
   pigment field and the bottle's state as they scroll past.

   DOM contract (layout builder):
     <div data-stage-fields></div>   fixed inset-0, z below content;
                                     stage builds one layer per chapter
     <div data-acts>                 wraps Act 1 + chapters
       <section data-act1 data-chapter="ring">
         <div data-ring-wrap> ...ring... </div>
       </section>
       <div data-stage>              position:sticky; top:0; height:100svh;
                                     pointer-events:none; bottle centred
         <div data-stage-bottle>     transformed by this module
           <img data-stage-img-a><img data-stage-img-b>   photo bottle, or
           ...inline SVG from Orra.bottleSVG...           state layers scrubbed
         </div>
       </div>
       <section data-chapter="cold">...</section>  hot / sealed / held
     </div>
   Chapter copy sits in normal flow over the field; the stage is sticky
   so the bottle never leaves while chapters pass.

   Motion: scrubbed from scroll position with smoothing (GSAP ScrollTrigger
   scrub 0.6 when the CDN loaded, hand-rolled lerp otherwise — same apply()
   either way, page works with no CDN and on file://). Transform/opacity
   only: fields are stacked layers crossfaded by chapter weight.
   Reduced motion: no handoff theatre, no scrub — bottle appears in its
   finished state per chapter, field switches discretely.

   Event: orra:chapter { id } when the active chapter changes;
   <html data-chapter="..."> mirrors it for CSS theming. */
window.Orra = window.Orra || {};

(function () {
  var POSES = {
    ring:   { rotate: 0, scale: 1,    y: 0 },
    cold:   { rotate: 0, scale: 1,    y: 0 },
    hot:    { rotate: 0, scale: 1.01, y: -8 },
    sealed: { rotate: 0, scale: 0.99, y: 6 },  /* upright, submerged (pass 5) */
    held:   { rotate: 0, scale: 1.04, y: 0 }
  };
  var LAYER_FOR = { condensation: "cold", frost: "cold", steam: "hot", grip: "held" };

  function init() {
    var stage = document.querySelector("[data-stage]");
    var bottle = document.querySelector("[data-stage-bottle]");
    var act1 = document.querySelector("[data-act1]");
    /* section only: <body data-chapter> mirrors the active chapter and
       must not enter the weight maths (it double-counted and shrank
       the Held bottle / muddied its field) */
    var sections = Array.prototype.slice.call(document.querySelectorAll("section[data-chapter]"));
    if (!stage || !bottle || !sections.length) return;
    var ringWrap = document.querySelector("[data-ring-wrap]") ||
                   document.querySelector("[data-ring]");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    /* field layers */
    var fieldsHost = document.querySelector("[data-stage-fields]");
    var layers = {};
    if (fieldsHost) {
      Orra.CHAPTERS.forEach(function (ch) {
        var el = document.createElement("div");
        el.setAttribute("data-field-layer", ch.id);
        el.setAttribute("aria-hidden", "true");
        el.style.cssText = "position:absolute;inset:0;opacity:0;pointer-events:none;";
        el.style.background = ch.field || Orra.COLOURS[Orra.state.get().colour].stage;
        fieldsHost.appendChild(el);
        layers[ch.id] = el;
      });
    }
    function paintRingField() {
      if (layers.ring) layers.ring.style.background = Orra.COLOURS[Orra.state.get().colour].stage;
    }

    var imgA = bottle.querySelector("[data-stage-img-a]");
    var imgB = bottle.querySelector("[data-stage-img-b]");
    var imgFront = imgA;
    var currentSrc = imgA ? imgA.getAttribute("src") : null;
    var swapToken = 0;
    function swapImage(colour, chapterId) {
      if (!imgA || !imgB) return;
      var src = Orra.imageFor(colour, chapterId) || Orra.imageFor(colour);
      if (!src || src === currentSrc) return;
      currentSrc = src;
      var back = imgFront === imgA ? imgB : imgA;
      var front = imgFront;
      var token = ++swapToken;
      back.src = src;
      /* decode BEFORE flipping opacity: flipping first showed a blank
         stage bottle while the new colourway decoded (pass 11 fix).
         Token guards against a slower earlier swap landing late. */
      var flipNow = function () {
        if (token !== swapToken) return;
        back.style.opacity = "1";
        front.style.opacity = "0";
        imgFront = back;
      };
      if (back.decode) back.decode().then(flipNow, flipNow);
      else flipNow();
    }

    var active = null, weights = {}, handoff = 0;
    /* One bottle (pass 5): the stage bottle takes over at the front
       card's exact rect the first frame the hero scrolls, and the card
       hides that same frame (body.handoff-on) — no second bottle ever
       fades in beside the first. flip = that takeover transform,
       measured live while handoff < 1. */
    var flip = { dx: 0, dy: 0, scale: 0.72 };
    /* Pass 11 handoff release. The old threshold (handoff > 0.001,
       ~1px of scroll) hid the front card and froze the centre bottle
       at any residual scroll offset: dragging then moved only the
       neighbours behind a frozen stage bottle ("drag does nothing").
       Now: (a) the takeover waits until ~8% of the hero has scrolled
       (handoff 0.10 of the 0.78-hero ramp), so small residual offsets
       keep the real, draggable front card; (b) while the carousel is
       being dragged / thrown / settling, the handoff presentation is
       forced OFF so the visible centre bottle is always the moving
       card; (c) when it re-engages after a settle, the stage bottle
       FLIPs from the card's live rect to its pose instead of popping. */
    var HANDOFF_ON = 0.10;
    var ringActive = false;      /* drag locked, or throw/spring running */
    var takeover = null;         /* { t0 } re-engage FLIP animation */
    var wasHandedOff = false;
    function measureFlip() {
      var card = document.querySelector("[data-ring-card].is-front") ||
                 document.querySelector("[data-ring-card]");
      if (!card) return;
      var img = card.querySelector("img") || card;
      var r = img.getBoundingClientRect();
      var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      var stageTop = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue("--stage-top")) || 50;
      var cy = vh * stageTop / 100;
      flip.dx = (r.left + r.width / 2) - window.innerWidth / 2;
      flip.dy = (r.top + r.height / 2) - cy;
      var bh = bottle.offsetHeight || 480;
      flip.scale = Math.max(0.3, Math.min(1.2, r.height / bh));
    }

    function clamp01(n) { return Math.max(0, Math.min(1, n)); }
    function smooth(p, a, b) { var t = clamp01((p - a) / (b - a)); return t * t * (3 - 2 * t); }

    function apply() {
      /* visualViewport, not innerHeight: mobile browser chrome makes
         innerHeight disagree with the layout viewport (and with svh). */
      var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      /* chapter weights from distance to viewport centre */
      var sum = 0; weights = {};
      sections.forEach(function (sec) {
        var id = sec.getAttribute("data-chapter");
        var r = sec.getBoundingClientRect();
        var dist = Math.abs((r.top + r.height / 2) - vh / 2);
        var w = Math.pow(clamp01(1 - dist / (vh * 0.9)), 1.5);
        weights[id] = Math.max(weights[id] || 0, w);
        sum += weights[id];
      });
      if (sum > 0) Object.keys(weights).forEach(function (k) { weights[k] /= sum; });
      else if (active) weights[active] = 1;

      var best = active, bestW = -1;
      Object.keys(weights).forEach(function (k) {
        if (weights[k] > bestW) { bestW = weights[k]; best = k; }
      });
      if (best && best !== active) {
        active = best;
        document.documentElement.setAttribute("data-chapter", active);
        if (document.body) document.body.setAttribute("data-chapter", active);
        document.dispatchEvent(new CustomEvent("orra:chapter", { detail: { id: active } }));
        swapImage(Orra.state.get().colour, active === "ring" ? null : active);
      }

      /* handoff progress: Act 1 scrolling away, relative to its own
         height so viewport-unit quirks cannot trigger it early */
      if (act1) {
        var ar = act1.getBoundingClientRect();
        handoff = ar.height > 0 ? clamp01(-ar.top / (ar.height * 0.78)) : 0;
      } else handoff = 1;

      /* held -> reviews: the bottle fades/shrinks away before the
         opaque reviews edge can guillotine it */
      var reviewsEl = document.getElementById("reviews");
      var exitP = 0;
      if (reviewsEl) {
        var rTop = reviewsEl.getBoundingClientRect().top;
        exitP = clamp01((vh * 0.94 - rTop) / (vh * 0.42));
      }
      if (reduced.matches) {
        /* finished states, discretely; still one bottle — the front
           card hides whenever the stage bottle is the one showing */
        Object.keys(layers).forEach(function (id) {
          layers[id].style.opacity = id === active ? "1" : "0";
        });
        var showStage = active !== "ring" && exitP < 0.5;
        document.body.classList.toggle("handoff-on", showStage);
        document.body.classList.toggle("chapters-live", showStage);
        bottle.style.opacity = showStage ? "1" : "0";
        var pose = POSES[active] || POSES.cold;
        bottle.style.transform = "translate(-50%,-50%) translateY(" + pose.y + "px) " +
          "rotate(" + pose.rotate + "deg) scale(" + pose.scale + ")";
        if (ringWrap) { ringWrap.style.transform = ""; ringWrap.style.opacity = ""; }
        applyStateLayers(true);
        return;
      }

      /* fields crossfade by weight */
      Object.keys(layers).forEach(function (id) {
        layers[id].style.opacity = (weights[id] || 0).toFixed(3);
      });

      /* hero furniture scrolls away and fades; the front card itself
         is hidden by body.handoff-on because the stage bottle IS it.
         While the ring is active the presentation releases entirely:
         real front card back, ring at full opacity, stage hidden. */
      if (ringActive && handoff > 0.6) ringActive = false; /* hero gone */
      var handedOff = handoff > HANDOFF_ON && !ringActive;
      if (handedOff && !wasHandedOff) {
        /* takeover frame: measure the card where it actually is now
           (residual scroll included) so the bottle lands on it */
        measureFlip();
        if (takeover === "pending" && handoff < 0.45) takeover = { t0: performance.now() };
        else takeover = null;
      }
      if (!handedOff) takeover = ringActive ? "pending" : null;
      wasHandedOff = handedOff;
      document.body.classList.toggle("handoff-on", handedOff);
      document.body.classList.toggle("chapters-live", handoff >= 0.999 && !ringActive);
      if (ringWrap) {
        ringWrap.style.transform = "";
        ringWrap.style.opacity = ringActive ? ""
          : handedOff ? (1 - smooth(handoff, 0.04, 0.55)).toFixed(3) : "";
        /* pointer-events off only once the hero is mostly gone: at
           residual offsets the ring band must stay touchable or the
           carousel drag never starts (target misses .ring-stage) */
        ringWrap.style.pointerEvents = (handoff > 0.55 && !ringActive) ? "none" : "";
      }
      var word = document.getElementById("colourway-word");
      if (word) word.style.opacity = handedOff
        ? (1 - smooth(handoff, 0, 0.4)).toFixed(3) : "";
      var hint = document.getElementById("ring-hint");
      if (hint) hint.style.opacity = handedOff
        ? String(0.45 * (1 - smooth(handoff, 0, 0.25))) : "";

      /* bottle: exact takeover at the front card, then chapter pose.
         flip is measured live while the card is the visible bottle
         (below the threshold / ring active) and frozen once the
         stage bottle owns the centre — measuring live after that
         would drag the bottle up with the scrolling hero. */
      if (!handedOff) measureFlip();
      var poseMix = { rotate: 0, scale: 0, y: 0 };
      Object.keys(weights).forEach(function (id) {
        var pose = POSES[id] || POSES.cold, w = weights[id];
        poseMix.rotate += pose.rotate * w;
        poseMix.scale += pose.scale * w;
        poseMix.y += pose.y * w;
      });
      var poseW = 0;
      Object.keys(weights).forEach(function (id) { poseW += weights[id]; });
      if (poseW > 0) {
        poseMix.rotate /= poseW; poseMix.scale /= poseW; poseMix.y /= poseW;
      }
      if (!poseMix.scale) poseMix.scale = 1;
      var hp = smooth(handoff, 0, 1);
      if (takeover && takeover.t0) {
        /* re-engaging after a drag at residual scroll: glide from the
           card's rect (hp 0) to the scroll pose instead of popping */
        var tp = clamp01((performance.now() - takeover.t0) / 380);
        hp *= tp * tp * (3 - 2 * tp);
        if (tp < 1) requestApply();
        else takeover = null;
      }
      var dx = flip.dx * (1 - hp);
      var dy = flip.dy * (1 - hp) + poseMix.y * hp - 40 * exitP;
      var scale = (flip.scale + (poseMix.scale - flip.scale) * hp) * (1 - 0.06 * exitP);
      bottle.style.transform = "translate(-50%,-50%) translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) " +
        "rotate(" + (poseMix.rotate * hp).toFixed(2) + "deg) scale(" + scale.toFixed(4) + ")";
      bottle.style.opacity = handedOff ? (1 - exitP).toFixed(3) : "0";
      var shadow = bottle.querySelector(".stage-shadow");
      if (shadow) shadow.style.opacity = (0.25 + 0.75 * hp).toFixed(3);
      applyStateLayers(false);
    }

    function applyStateLayers(discrete) {
      bottle.querySelectorAll("[data-state-layer]").forEach(function (el) {
        var chapter = LAYER_FOR[el.getAttribute("data-state-layer")];
        if (!chapter) return;
        el.style.opacity = discrete
          ? (active === chapter ? "1" : "0")
          : (weights[chapter] || 0).toFixed(3);
      });
      var cap = bottle.querySelector("[data-stage-cap]");
      if (cap) {
        var turn = discrete ? (active === "sealed" ? 90 : 0) : (weights.sealed || 0) * 90;
        cap.style.transform = "rotate(" + turn.toFixed(1) + "deg)";
      }
    }

    /* ---------- scroll driving: GSAP scrub if present, else lerped native ---------- */
    var ticking = false;
    function requestApply() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; apply(); });
    }
    /* debounced resize: mobile address-bar show/hide fires resize
       storms; a trailing apply after 140ms is plenty for the stage */
    var resizeTimer = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        measureFlip(); requestApply();
      }, 140);
    }
    if (window.gsap && window.ScrollTrigger && !reduced.matches) {
      window.gsap.registerPlugin(window.ScrollTrigger);
      var proxy = { p: 0 };
      window.gsap.to(proxy, {
        p: 1, ease: "none",
        scrollTrigger: {
          trigger: document.querySelector("[data-acts]") || document.body,
          start: "top top", end: "bottom bottom", scrub: 0.6,
          onUpdate: requestApply, onRefresh: function () { measureFlip(); requestApply(); }
        }
      });
      window.addEventListener("resize", onResize);
    } else {
      window.addEventListener("scroll", requestApply, { passive: true });
      window.addEventListener("resize", onResize);
    }

    document.addEventListener("orra:variant", function (e) {
      paintRingField();
      swapImage(e.detail.colour, active && active !== "ring" ? active : null);
      if (handoff < 0.05) measureFlip();
      requestApply();
    });
    document.addEventListener("orra:ring-front", function (e) {
      if (layers.ring && Orra.COLOURS[e.detail.colour]) {
        layers.ring.style.background = Orra.COLOURS[e.detail.colour].stage;
      }
    });
    /* Carousel interaction tracking (pass 11): arm on hero
       pointerdown, engage only once horizontal intent is clear (so a
       vertical scroll-touch never flashes the presentation), stay
       engaged through throw/spring until the ring settles. */
    var dragArm = null, ringActiveTimer = 0;
    function setRingActive(on) {
      if (ringActive === on) { if (on) requestApply(); return; }
      ringActive = on;
      window.clearTimeout(ringActiveTimer);
      requestApply();
    }
    if (act1) {
      act1.addEventListener("pointerdown", function (e) {
        if (e.button !== undefined && e.button !== 0) return;
        if (e.isPrimary === false) return;
        if (e.target.closest && e.target.closest("a,input,select,textarea")) return;
        dragArm = { id: e.pointerId, x: e.clientX, y: e.clientY,
                    touch: e.pointerType === "touch" };
      }, { passive: true });
      act1.addEventListener("pointermove", function (e) {
        if (!dragArm || e.pointerId !== dragArm.id || ringActive) return;
        var adx = Math.abs(e.clientX - dragArm.x);
        var ady = Math.abs(e.clientY - dragArm.y);
        var need = dragArm.touch ? 9 : 4;
        if (adx > need && adx >= ady * 0.8) setRingActive(true);
        else if (ady > 24 && ady > adx * 1.4) dragArm = null; /* scroll */
      }, { passive: true });
    }
    ["pointerup", "pointercancel"].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (dragArm && e.pointerId === dragArm.id) dragArm = null;
        /* ringActive stays on through inertia/spring; settle ends it.
           Safety timer (armed only after release, so a long held drag
           never re-engages mid-gesture) covers a missed settle. */
        if (ringActive) armRingSafety();
      }, { passive: true });
    });
    window.addEventListener("blur", function () { dragArm = null; });
    function armRingSafety() {
      window.clearTimeout(ringActiveTimer);
      ringActiveTimer = window.setTimeout(function () {
        /* settle missed: release anyway, and sync the stage image to
           the card that actually ended in front */
        ringActive = false;
        var front = document.querySelector("[data-ring-card].is-front");
        if (front) swapImage(front.dataset.colour,
                             active && active !== "ring" ? active : null);
        requestApply();
      }, 6000);
    }
    /* keyboard / prev-next springs get the same release */
    document.addEventListener("keydown", function (e) {
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") &&
          e.target && e.target.closest && e.target.closest("[data-ring]"))
        setRingActive(true); armRingSafety();
    });
    document.querySelectorAll("[data-ring-prev],[data-ring-next]").forEach(function (b) {
      b.addEventListener("click", function () { setRingActive(true); armRingSafety(); });
    });
    document.addEventListener("orra:ring-settle", function () {
      if (handoff < 0.05) measureFlip();
      if (ringActive) setRingActive(false);
    });

    paintRingField();
    measureFlip();
    apply();
    /* fonts/images settle: re-measure the FLIP origin once layout is final */
    window.addEventListener("load", function () { measureFlip(); requestApply(); });

    Orra.stage = {
      debug: function () {
        return { active: active, weights: weights, handoff: handoff, flip: flip,
                 ringActive: ringActive, handedOff: wasHandedOff };
      },
      refresh: function () { measureFlip(); apply(); }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
