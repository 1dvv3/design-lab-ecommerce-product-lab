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
    ring:   { rotate: 0,   scale: 1,    y: 0 },
    cold:   { rotate: 0,   scale: 1,    y: 0 },
    hot:    { rotate: 0,   scale: 1.02, y: -10 },
    sealed: { rotate: -70, scale: 0.92, y: 14 },
    held:   { rotate: 0,   scale: 1.07, y: 0 }
  };
  var LAYER_FOR = { condensation: "cold", frost: "cold", steam: "hot", grip: "held" };

  function init() {
    var stage = document.querySelector("[data-stage]");
    var bottle = document.querySelector("[data-stage-bottle]");
    var act1 = document.querySelector("[data-act1]");
    var sections = Array.prototype.slice.call(document.querySelectorAll("[data-chapter]"));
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
    var imgFront = imgA, currentSrc = null;
    function swapImage(colour, chapterId) {
      if (!imgA || !imgB) return;
      var src = Orra.imageFor(colour, chapterId) || Orra.imageFor(colour);
      if (!src || src === currentSrc) return;
      currentSrc = src;
      var back = imgFront === imgA ? imgB : imgA;
      back.src = src;
      back.style.opacity = "1";
      imgFront.style.opacity = "0";
      imgFront = back;
    }

    var active = null, weights = {}, handoff = 0;
    var flip = { dx: 0, dy: 0, scale: 0.72 };
    function measureFlip() {
      var card = document.querySelector("[data-ring-card].is-front") ||
                 document.querySelector("[data-ring-card]");
      if (!card || !stage) return;
      var cr = card.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      flip.dx = (cr.left + cr.width / 2) - (sr.left + sr.width / 2);
      flip.dy = (cr.top + cr.height / 2) - (sr.top + sr.height / 2);
      var bh = bottle.offsetHeight || 480;
      flip.scale = Math.max(0.4, Math.min(1, (cr.height || 320) / bh));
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

      if (reduced.matches) {
        /* finished states, discretely; no transforms theatre */
        Object.keys(layers).forEach(function (id) {
          layers[id].style.opacity = id === active ? "1" : "0";
        });
        bottle.style.opacity = active === "ring" ? "0" : "1";
        var pose = POSES[active] || POSES.cold;
        bottle.style.transform = "rotate(" + pose.rotate + "deg) scale(" + pose.scale + ")";
        if (ringWrap) { ringWrap.style.transform = ""; ringWrap.style.opacity = ""; }
        applyStateLayers(true);
        return;
      }

      /* fields crossfade by weight */
      Object.keys(layers).forEach(function (id) {
        layers[id].style.opacity = (weights[id] || 0).toFixed(3);
      });

      /* ring folds back as it hands off */
      if (ringWrap) {
        var p = handoff;
        if (p <= 0.001) {
          ringWrap.style.transform = "";
          ringWrap.style.opacity = "";
          ringWrap.style.pointerEvents = "";
        } else {
          ringWrap.style.transform = "rotateX(" + (-16 * p).toFixed(2) + "deg) " +
            "scale(" + (1 - 0.16 * p).toFixed(4) + ") translateY(" + (-7 * p).toFixed(2) + "vh)";
          ringWrap.style.opacity = (1 - smooth(p, 0.45, 1)).toFixed(3);
          ringWrap.style.pointerEvents = p > 0.35 ? "none" : "";
        }
      }

      /* bottle: FLIP from front card into centre, then chapter pose */
      var poseMix = { rotate: 0, scale: 0, y: 0 };
      Object.keys(weights).forEach(function (id) {
        var pose = POSES[id] || POSES.cold, w = weights[id];
        poseMix.rotate += pose.rotate * w;
        poseMix.scale += pose.scale * w;
        poseMix.y += pose.y * w;
      });
      if (!poseMix.scale) poseMix.scale = 1;
      var hp = smooth(handoff, 0, 1);
      var dx = flip.dx * (1 - hp), dy = flip.dy * (1 - hp) + poseMix.y * hp;
      var scale = (flip.scale + (poseMix.scale - flip.scale) * hp);
      bottle.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) " +
        "rotate(" + (poseMix.rotate * hp).toFixed(2) + "deg) scale(" + scale.toFixed(4) + ")";
      bottle.style.opacity = smooth(handoff, 0.02, 0.3).toFixed(3);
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
      window.addEventListener("resize", requestApply);
    } else {
      window.addEventListener("scroll", requestApply, { passive: true });
      window.addEventListener("resize", function () { measureFlip(); requestApply(); });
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
    document.addEventListener("orra:ring-settle", function () {
      if (handoff < 0.05) measureFlip();
    });

    paintRingField();
    measureFlip();
    apply();
    /* fonts/images settle: re-measure the FLIP origin once layout is final */
    window.addEventListener("load", function () { measureFlip(); requestApply(); });

    Orra.stage = {
      debug: function () {
        return { active: active, weights: weights, handoff: handoff, flip: flip };
      },
      refresh: function () { measureFlip(); apply(); }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
