"use strict";
/* Orra chapter weather (Design Lab v2, pass 5).
   Cold: winter arrives — frost creeps over the bottle (procedural
   dendrite texture masked by the cut-out silhouette), snow falls with
   depth and settles on the cap, shoulders and the Cold word.
   Hot: sunflare + the Hot word itself melts (SVG displacement + drip
   clone), progress tied to scroll, recovers scrolling back up.
   Sealed: the bottle is underwater — god rays, caustic tint masked to
   the silhouette, bubbles rising around it, none escaping the cap.
   All amounts are scroll-scrubbed; particles capped; reduced motion
   gets static end states and no particles. */
window.Orra = window.Orra || {};

(function () {
  function clamp01(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(p, a, b) { var t = clamp01((p - a) / (b - a)); return t * t * (3 - 2 * t); }

  function init() {
    var canvas = document.getElementById("weather");
    var coldSec = document.getElementById("cold");
    var hotSec = document.getElementById("hot");
    var sealedSec = document.getElementById("sealed");
    if (!canvas || !coldSec || !hotSec || !sealedSec) return;
    var ctx = canvas.getContext("2d");
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    var frostCanvas = document.querySelector("[data-frost]");
    var tint = document.querySelector("[data-water-tint]");
    var flare = document.querySelector(".sunflare");
    var rays = document.querySelector(".water-rays");
    var snowWord = document.querySelector(".snow-word");
    var meltMain = document.querySelector(".melt-main");
    var meltDrip = document.querySelector(".melt-drip");
    var meltDisp = document.getElementById("melt-disp");
    var stageBottle = document.querySelector("[data-stage-bottle]");
    var coldWord = document.getElementById("cold-word");
    var stageImgs = Array.prototype.slice.call(document.querySelectorAll(".stage-img"));

    var W = 0, H = 0, DPR = 1;
    function resize() {
      DPR = Math.min(1.5, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
    }
    resize();
    window.addEventListener("resize", resize);

    /* ---------- frost texture: dendrites + speckle, masked later ---------- */
    var FW = 440, FH = 980;
    var frostPattern = document.createElement("canvas");
    frostPattern.width = FW; frostPattern.height = FH;
    (function paintFrost() {
      var c = frostPattern.getContext("2d");
      var seed = 1234567;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      /* base washes: heavy at base and cap, thin in the middle */
      var g = c.createLinearGradient(0, FH, 0, FH * 0.34);
      g.addColorStop(0, "rgba(224,240,255,0.40)");
      g.addColorStop(0.55, "rgba(214,234,252,0.18)");
      g.addColorStop(1, "rgba(214,234,252,0)");
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      g = c.createLinearGradient(0, 0, 0, FH * 0.34);
      g.addColorStop(0, "rgba(230,244,255,0.42)");
      g.addColorStop(1, "rgba(230,244,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      /* crystalline dendrites creeping from edges */
      function branch(x, y, ang, len, w, depth) {
        if (depth <= 0 || len < 3) return;
        var steps = 4, cx = x, cy = y, a = ang;
        c.beginPath(); c.moveTo(cx, cy);
        for (var i = 0; i < steps; i++) {
          a += (rnd() - 0.5) * 0.35;
          cx += Math.cos(a) * len / steps;
          cy += Math.sin(a) * len / steps;
          c.lineTo(cx, cy);
        }
        c.strokeStyle = "rgba(240,249,255," + (0.07 + depth * 0.04).toFixed(2) + ")";
        c.lineWidth = w; c.lineCap = "round"; c.stroke();
        var kids = depth > 3 ? 3 : 2;
        for (var k = 0; k < kids; k++) {
          branch(cx, cy, ang + (rnd() - 0.5) * 1.5, len * (0.55 + rnd() * 0.2),
                 Math.max(0.6, w * 0.68), depth - 1);
        }
      }
      var i;
      for (i = 0; i < 26; i++) /* from the base, growing up */
        branch(96 + rnd() * 252, 952, -Math.PI / 2 + (rnd() - 0.5) * 0.9,
               90 + rnd() * 170, 1.7, 5);
      for (i = 0; i < 16; i++) /* from the cap, growing down */
        branch(136 + rnd() * 168, 44, Math.PI / 2 + (rnd() - 0.5) * 0.9,
               60 + rnd() * 115, 1.5, 5);
      for (i = 0; i < 14; i++) { /* in from the sides */
        var left = i % 2 === 0;
        branch(left ? 96 : 348, 240 + rnd() * 640,
               (left ? 0 : Math.PI) + (rnd() - 0.5) * 0.8, 44 + rnd() * 90, 1.3, 4);
      }
      /* speckle, denser low */
      for (i = 0; i < 1500; i++) {
        var y = FH - Math.pow(rnd(), 1.7) * FH;
        var x = 92 + rnd() * 260;
        c.fillStyle = "rgba(238,248,255," + (0.12 + rnd() * 0.5).toFixed(2) + ")";
        c.beginPath(); c.arc(x, y, 0.6 + rnd() * 1.9, 0, 6.283); c.fill();
      }
      for (i = 0; i < 260; i++) { /* cap speckle */
        c.fillStyle = "rgba(240,249,255," + (0.2 + rnd() * 0.55).toFixed(2) + ")";
        c.beginPath(); c.arc(132 + rnd() * 176, 36 + rnd() * 180, 0.6 + rnd() * 1.7, 0, 6.283); c.fill();
      }
    })();

    var silhouette = null, silhouetteSrc = null;
    function loadSilhouette(colour) {
      var src = Orra.imageFor(colour);
      if (!src || src === silhouetteSrc) return;
      silhouetteSrc = src;
      var img = new Image();
      img.onload = function () { silhouette = img; lastFrost = -1; };
      img.src = src;
      if (tint) {
        tint.style.webkitMaskImage = "url(" + src + ")";
        tint.style.maskImage = "url(" + src + ")";
      }
    }
    loadSilhouette(Orra.state ? Orra.state.get().colour : "clay");
    document.addEventListener("orra:variant", function (e) { loadSilhouette(e.detail.colour); });

    var lastFrost = -1;
    function drawFrost(amount) {
      if (!frostCanvas) return;
      if (Math.abs(amount - lastFrost) < 0.004 && amount > 0) return;
      lastFrost = amount;
      var c = frostCanvas.getContext("2d");
      c.clearRect(0, 0, FW, FH);
      if (amount <= 0.003) return;
      c.globalCompositeOperation = "source-over";
      try { c.filter = "blur(1.15px)"; } catch (e) {}
      c.drawImage(frostPattern, 0, 0);
      try { c.filter = "none"; } catch (e) {}
      /* creep fronts: up from the base, down from the cap */
      var capFront = (36 + amount * 250) / FH;
      var baseFront = (FH - amount * 800) / FH;
      var g = c.createLinearGradient(0, 0, 0, FH);
      var mid1 = Math.min(0.97, capFront + 0.1);
      var mid2 = Math.max(mid1 + 0.02, baseFront - 0.16);
      g.addColorStop(0, "rgba(0,0,0,0.96)");
      g.addColorStop(Math.max(0.01, capFront), "rgba(0,0,0,0.92)");
      g.addColorStop(mid1, "rgba(0,0,0,0.20)");
      g.addColorStop(Math.min(0.98, mid2), "rgba(0,0,0,0.20)");
      g.addColorStop(Math.min(0.99, baseFront), "rgba(0,0,0,0.95)");
      g.addColorStop(1, "rgba(0,0,0,1)");
      c.globalCompositeOperation = "destination-in";
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      if (silhouette) c.drawImage(silhouette, 0, 0, FW, FH);
      /* snow settling on cap + shoulders, outside the silhouette */
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "rgba(248,252,255," + (0.82 * amount).toFixed(3) + ")";
      c.shadowColor = "rgba(220,238,255,0.9)"; c.shadowBlur = 9;
      function mound(cx, cy, rx, ry) {
        c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0); c.fill();
      }
      mound(220, 42, 86, 3 + 9 * amount);          /* cap top */
      mound(132, 226, 25, 2.5 + 6 * amount);          /* left shoulder */
      mound(312, 226, 25, 2.5 + 6 * amount);          /* right shoulder */
      c.shadowBlur = 0;
    }

    /* ---------- particles: snow + bubbles ---------- */
    function sprite(soft) {
      var s = document.createElement("canvas"); s.width = s.height = 32;
      var c = s.getContext("2d");
      var g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      if (soft) {
        g.addColorStop(0, "rgba(255,255,255,0.85)");
        g.addColorStop(0.45, "rgba(245,250,255,0.38)");
        g.addColorStop(1, "rgba(245,250,255,0)");
      } else {
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.55, "rgba(250,253,255,0.95)");
        g.addColorStop(1, "rgba(250,253,255,0)");
      }
      c.fillStyle = g; c.fillRect(0, 0, 32, 32);
      return s;
    }
    var flakeSharp = sprite(false), flakeSoft = sprite(true);
    var flakes = [], bubbles = [], stuck = [];
    function newFlake(anywhere) {
      var depth = 0.25 + Math.random() * 0.75;
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : -12,
        depth: depth, r: 0.8 + depth * 2.1,
        vy: 26 + depth * 74, sway: Math.random() * 6.28,
        swayAmp: 8 + Math.random() * 22, swaySpeed: 0.5 + Math.random() * 0.9
      };
    }
    function newBubble(anywhere) {
      var x = Math.random() * W;
      if (Math.abs(x - W / 2) < 86) x += x < W / 2 ? -110 : 110; /* none from the cap */
      return {
        x: x, y: anywhere ? Math.random() * H : H + 14,
        r: 1.6 + Math.random() * 5.2, vy: 34 + Math.random() * 66,
        wob: Math.random() * 6.28
      };
    }
    for (var i = 0; i < 150; i++) flakes.push(newFlake(true));
    for (i = 0; i < 64; i++) bubbles.push(newBubble(true));

    function surfaces() {
      var out = [];
      if (stageBottle) {
        var r = stageBottle.getBoundingClientRect();
        if (r.width > 40 && r.top < H && r.bottom > 0) {
          out.push({ x0: r.left + r.width * 0.32, x1: r.left + r.width * 0.68, y: r.top + r.height * 0.045 });
          out.push({ x0: r.left + r.width * 0.2, x1: r.left + r.width * 0.36, y: r.top + r.height * 0.225 });
          out.push({ x0: r.left + r.width * 0.64, x1: r.left + r.width * 0.8, y: r.top + r.height * 0.225 });
        }
      }
      if (coldWord) {
        var wr = coldWord.getBoundingClientRect();
        if (wr.top > -80 && wr.top < H) out.push({ x0: wr.left, x1: wr.right, y: wr.top + wr.height * 0.06 });
      }
      return out;
    }

    /* ---------- scroll amounts ---------- */
    function growOf(sec, vh) {
      var r = sec.getBoundingClientRect();
      return clamp01((vh * 0.84 - r.top) / (vh * 1.02));
    }
    var lastChill = -1, lastMelt = -1;
    var amounts = { cold: 0, hot: 0, sealed: 0 };

    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      var dbg = Orra.stage && Orra.stage.debug ? Orra.stage.debug() : { weights: {}, handoff: 0 };
      var w = dbg.weights || {};
      var gate = smooth(dbg.handoff || 0, 0.72, 0.98); /* no weather mid-handoff */
      var coldAmt = gate * growOf(coldSec, vh) * clamp01((w.cold || 0) * 2.4);
      var hotAmt = gate * growOf(hotSec, vh) * clamp01((w.hot || 0) * 2.4);
      var sealedAmt = gate * growOf(sealedSec, vh) * clamp01((w.sealed || 0) * 2.4);
      if (reduced.matches) {
        coldAmt = w.cold > 0.5 ? 1 : 0;
        hotAmt = w.hot > 0.5 ? 0.55 : 0;
        sealedAmt = w.sealed > 0.5 ? 1 : 0;
      }
      amounts.cold = coldAmt; amounts.hot = hotAmt; amounts.sealed = sealedAmt;
      var root = document.documentElement.style;
      root.setProperty("--cold-p", coldAmt.toFixed(3));
      root.setProperty("--hot-p", hotAmt.toFixed(3));
      root.setProperty("--sealed-p", sealedAmt.toFixed(3));

      /* cold: frost, settled snow, chilled bottle */
      drawFrost(coldAmt);
      if (snowWord) snowWord.style.opacity = (coldAmt * 0.95).toFixed(3);
      if (Math.abs(coldAmt - lastChill) > 0.01) {
        lastChill = coldAmt;
        var f = "drop-shadow(0 40px 36px rgba(0,0,0,.42)) saturate(" +
          (1 - 0.28 * coldAmt).toFixed(3) + ") brightness(" + (1 + 0.07 * coldAmt).toFixed(3) + ")";
        stageImgs.forEach(function (img) { img.style.filter = f; });
      }

      /* hot: flare + melt, scrubbed both ways */
      if (flare) {
        flare.style.opacity = (clamp01((w.hot || 0) * 1.7) * (0.3 + 0.7 * hotAmt)).toFixed(3);
        flare.style.transform = "translate(" + ((1 - hotAmt) * 4).toFixed(2) + "vw," +
          ((1 - hotAmt) * -3).toFixed(2) + "vh) scale(" + (0.92 + hotAmt * 0.16).toFixed(3) + ")";
      }
      if (Math.abs(hotAmt - lastMelt) > 0.004) {
        lastMelt = hotAmt;
        if (meltDisp) meltDisp.setAttribute("scale", (hotAmt * 30).toFixed(1));
        if (meltMain) meltMain.style.filter = hotAmt > 0.01 ? "url(#melt-filter)" : "";
        if (meltDrip) {
          meltDrip.style.opacity = (hotAmt * 0.65).toFixed(3);
          meltDrip.style.transform = "scaleY(" + (1 + hotAmt * 1.05).toFixed(3) + ")";
        }
      }

      /* sealed: rays + caustic tint */
      if (rays) rays.style.opacity = (sealedAmt * 0.95).toFixed(3);
      if (tint) tint.style.opacity = sealedAmt.toFixed(3);

      /* weather canvas */
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (reduced.matches) return;
      var dt = Math.min(50, t - (frame.last || t)) / 1000;
      frame.last = t;
      var snowI = gate * clamp01((w.cold || 0) * 1.9) * smooth(coldAmt, 0.02, 0.3);
      var bubI = gate * clamp01((w.sealed || 0) * 1.9) * smooth(sealedAmt, 0.02, 0.3);
      if (snowI > 0.01) {
        var surf = surfaces();
        var active = Math.floor(flakes.length * snowI);
        for (var i = 0; i < active; i++) {
          var fl = flakes[i];
          fl.sway += dt * fl.swaySpeed;
          fl.y += fl.vy * dt;
          fl.x += Math.sin(fl.sway) * fl.swayAmp * dt + 7 * dt;
          if (fl.y > H + 14 || fl.x > W + 20) { flakes[i] = newFlake(false); continue; }
          /* land and settle briefly on cap / shoulders / word */
          var landed = false;
          if (fl.depth > 0.55) {
            for (var s = 0; s < surf.length; s++) {
              var sf = surf[s];
              if (fl.x > sf.x0 && fl.x < sf.x1 && Math.abs(fl.y - sf.y) < 4) {
                if (stuck.length < 46) stuck.push({ x: fl.x, y: sf.y - 1, r: fl.r, life: 2.4 + Math.random() * 2 });
                flakes[i] = newFlake(false); landed = true; break;
              }
            }
          }
          if (landed) continue;
          ctx.globalAlpha = (0.16 + fl.depth * 0.62) * snowI;
          var spr = fl.depth > 0.62 ? flakeSharp : flakeSoft;
          var sz = fl.r * (fl.depth > 0.62 ? 2.7 : 4.4);
          ctx.drawImage(spr, fl.x - sz / 2, fl.y - sz / 2, sz, sz);
        }
        for (i = stuck.length - 1; i >= 0; i--) {
          var st = stuck[i];
          st.life -= dt;
          if (st.life <= 0) { stuck.splice(i, 1); continue; }
          ctx.globalAlpha = Math.min(1, st.life) * 0.95 * snowI;
          ctx.drawImage(flakeSharp, st.x - st.r * 1.6, st.y - st.r * 1.6, st.r * 3.2, st.r * 3.2);
        }
        ctx.globalAlpha = 1;
      } else if (stuck.length) stuck.length = 0;

      if (bubI > 0.01) {
        var nB = Math.floor(bubbles.length * bubI);
        for (var j = 0; j < nB; j++) {
          var b = bubbles[j];
          b.wob += dt * 2.4;
          b.y -= b.vy * dt;
          b.x += Math.sin(b.wob) * 14 * dt;
          if (b.y < -16) { bubbles[j] = newBubble(false); continue; }
          ctx.globalAlpha = 0.66 * bubI;
          ctx.strokeStyle = "rgba(205,238,255,0.85)";
          ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.stroke();
          ctx.globalAlpha = 0.75 * bubI;
          ctx.fillStyle = "rgba(240,252,255,0.9)";
          ctx.beginPath();
          ctx.arc(b.x - b.r * 0.34, b.y - b.r * 0.36, Math.max(0.7, b.r * 0.24), 0, 6.283);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    requestAnimationFrame(frame);

    Orra.effects = { amounts: function () { return amounts; } };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
