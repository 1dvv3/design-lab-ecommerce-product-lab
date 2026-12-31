"use strict";
/* Orra sticky stages (pass 7, Daksh): each section has a "perfect
   stage" scroll position where its effect is fully composed. Near a
   stage, scrolling meets rubber-band resistance — wheel deltas are
   scaled down as you pull away from the stage, so it catches — and
   when input stops inside the catch radius the page gently settles
   into the stage instead of stopping wherever it was left.
   Continued scrolling accumulates and breaks through; nothing traps.
   Wheel gets the full virtual-scroll treatment (target + lerp);
   touch and keyboard stay native and get the settle on release.
   Anchors, find-in-page, scrollbar drags and open overlays are never
   fought. Reduced motion: plain native scroll, no resistance. */
window.Orra = window.Orra || {};

(function () {
  function init() {
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    var vh = window.innerHeight;
    var stages = [];
    function computeStages() {
      vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      stages = [{ id: "ring", y: 0 }];
      ["cold", "hot", "sealed", "held"].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        var top = el.getBoundingClientRect().top + window.scrollY;
        /* section centre on viewport centre = effect fully composed */
        stages.push({ id: id, y: Math.max(0, top + el.offsetHeight / 2 - vh / 2) });
      });
      var reviews = document.getElementById("reviews");
      if (reviews) stages.push({ id: "reviews",
        y: Math.max(0, reviews.getBoundingClientRect().top + window.scrollY - 56) });
      var close = document.querySelector(".close");
      if (close) stages.push({ id: "close",
        y: Math.max(0, close.getBoundingClientRect().top + window.scrollY) });
      stages.sort(function (a, b) { return a.y - b.y; });
    }
    computeStages();
    window.addEventListener("resize", computeStages);
    window.addEventListener("load", computeStages);

    function maxScroll() {
      return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    }
    function nearestStage(y) {
      var best = stages[0], bd = Infinity;
      stages.forEach(function (s) {
        var d = Math.abs(y - s.y);
        if (d < bd) { bd = d; best = s; }
      });
      return { stage: best, dist: bd };
    }
    function overlayOpen() {
      return !!document.querySelector("dialog[open]") ||
             !!document.querySelector(".drawer.is-open");
    }

    var targetY = window.scrollY;
    var animating = false;       /* rAF loop running */
    var programmatic = false;    /* scroll events are ours */
    var settling = false;        /* springing into a stage */
    var lastInput = 0;           /* last wheel/touch/key scroll input */
    var lastScrollEvent = 0;
    var suppressSettleUntil = 0; /* anchor jumps etc. */
    var lastFrame = 0;

    function clampY(y) { return Math.max(0, Math.min(maxScroll(), y)); }

    function frame(t) {
      var dt = Math.min(100, t - (lastFrame || t)) / 1000;
      lastFrame = t;
      var now = performance.now();
      /* idle inside the catch radius -> spring into the stage */
      if (!settling && !reduced.matches &&
          now - lastInput > 600 && now - lastScrollEvent > 110 &&
          now - lastInput < 4500 && now > suppressSettleUntil &&
          !overlayOpen()) {
        var near = nearestStage(targetY);
        if (near.dist > 2 && near.dist < vh * 0.38) settling = true;
      }
      if (settling) {
        var st = nearestStage(targetY).stage;
        targetY += (st.y - targetY) * (1 - Math.exp(-dt / 0.14));
        if (Math.abs(st.y - targetY) < 0.6) { targetY = st.y; settling = false; }
      }
      var cur = window.scrollY;
      var diff = targetY - cur;
      if (Math.abs(diff) > 0.4) {
        var step = diff * (1 - Math.exp(-dt / 0.085));
        programmatic = true;
        window.scrollTo({ top: cur + step, behavior: "instant" });
        programmatic = false;
        requestAnimationFrame(frame);
      } else {
        if (Math.abs(diff) > 0.01) {
          programmatic = true;
          window.scrollTo({ top: targetY, behavior: "instant" });
          programmatic = false;
        }
        if (settling || performance.now() - lastInput < 4700) {
          requestAnimationFrame(frame);
        } else {
          animating = false; lastFrame = 0;
        }
      }
    }
    function kick() {
      if (!animating) { animating = true; lastFrame = 0; requestAnimationFrame(frame); }
    }
    /* settle trigger on a timer, not only in the frame loop, so a
       starved paint pipeline can't miss the catch window */
    var settleTimer = 0;
    function scheduleSettle() {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function trySettle() {
        var now = performance.now();
        if (reduced.matches || overlayOpen()) return;
        if (now - lastScrollEvent < 110 && now - lastInput < 4500) {
          settleTimer = setTimeout(trySettle, 150); return;  /* momentum still running */
        }
        if (now - lastInput < 4500 && now > suppressSettleUntil) {
          var near = nearestStage(targetY);
          if (near.dist > 2 && near.dist < vh * 0.38) { settling = true; kick(); }
        }
      }, 650);
    }

    /* rubber band: pulling away from a stage inside its zone is
       resisted, hardest right at the stage, easing off with distance
       so continued scrolling breaks through */
    function resist(y, dy) {
      var near = nearestStage(y);
      var R = vh * 0.40;
      if (near.dist > R) return dy;
      var d = y - near.stage.y;
      var movingAway = d === 0 || (dy > 0) === (d > 0);
      if (!movingAway) return dy;               /* toward the stage: free */
      var f = 0.30 + 0.70 * Math.pow(near.dist / R, 1.3);
      return dy * f;
    }

    window.addEventListener("wheel", function (e) {
      if (reduced.matches || e.ctrlKey || overlayOpen()) return;
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      lastInput = performance.now();
      settling = false;
      var dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= vh;
      targetY = clampY(targetY + resist(targetY, dy));
      kick(); scheduleSettle();
    }, { passive: false });

    /* touch + keyboard: native scroll, settle on release (frame loop) */
    window.addEventListener("touchmove", function () {
      lastInput = performance.now(); settling = false; kick(); scheduleSettle();
    }, { passive: true });
    window.addEventListener("keydown", function (e) {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"]
          .indexOf(e.key) !== -1) {
        lastInput = performance.now(); settling = false; kick(); scheduleSettle();
      }
    });
    /* anchor clicks: let the jump land, don't settle it away */
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (a) { suppressSettleUntil = performance.now() + 1600; settling = false; }
    });
    window.addEventListener("scroll", function () {
      if (!programmatic) lastScrollEvent = performance.now();
      if (!programmatic && !animating) {
        /* scrollbar drag / find-in-page / anchor: sync, never fight */
        targetY = window.scrollY;
      } else if (!programmatic && animating &&
                 Math.abs(window.scrollY - targetY) > vh * 0.6) {
        targetY = window.scrollY; settling = false;  /* user grabbed it */
      }
    }, { passive: true });

    Orra.sticky = {
      stages: function () { return stages.slice(); },
      debug: function () {
        return { targetY: Math.round(targetY), scrollY: Math.round(window.scrollY),
                 settling: settling,
                 nearest: nearestStage(window.scrollY).stage.id,
                 dist: Math.round(nearestStage(window.scrollY).dist) };
      }
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
