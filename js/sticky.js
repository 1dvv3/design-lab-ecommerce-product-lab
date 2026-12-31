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
    /* document-space top via offset chain: entrance transforms and
       clip-paths never pollute the measurement */
    function docTop(el) {
      var y = 0;
      while (el) { y += el.offsetTop || 0; el = el.offsetParent; }
      return y;
    }
    function computeStages() {
      vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      /* safe area between the fixed header and the fixed dock,
         measured live so every viewport composes */
      var header = document.querySelector(".topbar");
      var dock = document.getElementById("dock");
      var safeTop = (header ? header.getBoundingClientRect().height : 66) + 16;
      var safeBottom = (dock ? dock.getBoundingClientRect().top : vh - 80) - 16;
      var maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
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
        stages.push({ id: id, y: Math.max(0, y) });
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
          : Math.max(0, docTop(reviews) - 66) });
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
    }
    computeStages();
    window.addEventListener("resize", computeStages);
    window.addEventListener("load", computeStages);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(computeStages);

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
    var touching = false;        /* finger down: native scroll owns the page */
    var nativeScroll = false;    /* touch/keyboard momentum: target follows page */
    var lastInput = 0;           /* last wheel/touch/key scroll input */
    var lastScrollEvent = 0;
    var suppressSettleUntil = 0; /* anchor jumps etc. */
    var lastFrame = 0;

    function clampY(y) { return Math.max(0, Math.min(maxScroll(), y)); }

    function frame(t) {
      var dt = Math.min(100, t - (lastFrame || t)) / 1000;
      lastFrame = t;
      var now = performance.now();
      /* native touch/keyboard scroll (incl. momentum): the page is
         the truth, target follows it — NEVER scrollTo against a
         finger. Pass 10 bug: this loop scrolled back to a stale
         targetY during touch, fighting native scroll, firing
         pointercancel and breaking the carousel drag on mobile. */
      if (nativeScroll && !settling) {
        targetY = window.scrollY;
        if (touching || now - lastInput < 4700) {
          requestAnimationFrame(frame);
        } else { animating = false; lastFrame = 0; }
        return;
      }
      /* idle inside the catch radius -> spring into the stage */
      if (!settling && !touching && !reduced.matches &&
          now - lastInput > 600 && now - lastScrollEvent > 110 &&
          now - lastInput < 4500 && now > suppressSettleUntil &&
          !overlayOpen()) {
        var near = nearestStage(targetY);
        if (near.dist > 2 && near.dist < vh * 0.32) settling = true;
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
        if (reduced.matches || overlayOpen() || touching) return;
        if (now - lastScrollEvent < 110 && now - lastInput < 4500) {
          settleTimer = setTimeout(trySettle, 150); return;  /* momentum still running */
        }
        if (now - lastInput < 4500 && now > suppressSettleUntil) {
          targetY = window.scrollY; /* settle from where the finger left it */
          var near = nearestStage(targetY);
          if (near.dist > 2 && near.dist < vh * 0.32) {
            settling = true; nativeScroll = false; kick();
          }
        }
      }, 650);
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
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      lastInput = performance.now();
      settling = false; nativeScroll = false; touching = false;
      var dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= vh;
      targetY = clampY(targetY + resist(targetY, dy));
      kick(); scheduleSettle();
    }, { passive: false });

    /* touch + keyboard: native scroll, settle on release. While a
       finger is down (and through momentum) targetY follows the
       page; the frame loop must not scrollTo against the user. */
    window.addEventListener("touchstart", function () {
      touching = true; nativeScroll = true; settling = false;
      targetY = window.scrollY; lastInput = performance.now(); kick();
    }, { passive: true });
    window.addEventListener("touchmove", function () {
      touching = true; nativeScroll = true;
      lastInput = performance.now(); settling = false; kick();
    }, { passive: true });
    function touchDone() {
      touching = false; lastInput = performance.now();
      targetY = window.scrollY; kick(); scheduleSettle();
    }
    window.addEventListener("touchend", touchDone, { passive: true });
    window.addEventListener("touchcancel", touchDone, { passive: true });
    window.addEventListener("keydown", function (e) {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " ", "Home", "End"]
          .indexOf(e.key) !== -1) {
        nativeScroll = true; targetY = window.scrollY;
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
      if (nativeScroll && !settling) {
        targetY = window.scrollY; /* finger/momentum owns the page */
      } else if (!programmatic && !animating) {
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
