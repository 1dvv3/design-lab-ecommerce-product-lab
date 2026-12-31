"use strict";
/* Orra chapter weather (Design Lab v2, pass 6).
   Cold: winter arrives — frost creeps over the bottle (layered dendrite
   texture masked by the cut-out silhouette), snow falls with depth,
   gusts and pointer swirl, settling on cap, shoulders and the Cold word.
   Cold -> Hot: the ice steams off — frost recedes, meltwater streaks
   run, and a puff of volumetric steam rises off the bottle, scrubbed
   by scroll and reversible.
   Hot: sunflare (drifts subtly with the pointer, ghosts counter-move)
   + the Hot word melts with heat shimmer, scrubbed both ways.
   Sealed: underwater — god rays, caustic tint, bubbles with rim light.
   Microinteractions: stage bottle tilts a breath toward the pointer,
   cap steam answers scroll speed. Amounts scroll-scrubbed; particles
   capped; reduced motion gets static end states, no particles. */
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
    var sheen = document.querySelector("[data-wet-sheen]");
    var flare = document.querySelector(".sunflare");
    var rays = document.querySelector(".water-rays");
    var snowWord = document.querySelector(".snow-word");
    var meltMain = document.querySelector(".melt-main");
    var meltDrip = document.querySelector(".melt-drip");
    var meltDisp = document.getElementById("melt-disp");
    var meltTurb = document.querySelector("#melt-filter feTurbulence");
    var stageBottle = document.querySelector("[data-stage-bottle]");
    var bottleTilt = document.querySelector(".bottle-tilt");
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

    /* ---------- pointer + scroll velocity (microinteractions) ---------- */
    var pointer = { x: -9999, y: -9999, nx: 0, ny: 0, tx: 0, ty: 0, seen: 0, fine: false };
    window.addEventListener("pointermove", function (e) {
      pointer.x = e.clientX; pointer.y = e.clientY;
      pointer.tx = (e.clientX / Math.max(1, W)) * 2 - 1;
      pointer.ty = (e.clientY / Math.max(1, H)) * 2 - 1;
      pointer.seen = performance.now();
      pointer.fine = e.pointerType === "mouse" || e.pointerType === "pen";
    }, { passive: true });
    var lastScrollY = window.scrollY, scrollVel = 0;

    /* ---------- frost texture: layered dendrites + sparkle ---------- */
    var FW = 440, FH = 980;
    var frostPattern = document.createElement("canvas");
    frostPattern.width = FW; frostPattern.height = FH;
    (function paintFrost() {
      var c = frostPattern.getContext("2d");
      var seed = 1234567;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      /* base washes: heavy at base and cap, thin in the middle */
      var g = c.createLinearGradient(0, FH, 0, FH * 0.3);
      g.addColorStop(0, "rgba(216,236,255,0.44)");
      g.addColorStop(0.55, "rgba(208,230,252,0.18)");
      g.addColorStop(1, "rgba(208,230,252,0)");
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      g = c.createLinearGradient(0, 0, 0, FH * 0.36);
      g.addColorStop(0, "rgba(224,242,255,0.46)");
      g.addColorStop(1, "rgba(224,242,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, FW, FH);
      /* soft cold bloom patches so the wash isn't a flat gradient */
      for (var i = 0; i < 46; i++) {
        var bx = 90 + rnd() * 260, by = FH - Math.pow(rnd(), 1.5) * FH;
        var br = 26 + rnd() * 74;
        var bg = c.createRadialGradient(bx, by, 0, bx, by, br);
        bg.addColorStop(0, "rgba(226,242,255," + (0.05 + rnd() * 0.1).toFixed(3) + ")");
        bg.addColorStop(1, "rgba(226,242,255,0)");
        c.fillStyle = bg;
        c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
      }
      /* crystalline dendrites: fern fronds with side barbs, two passes —
         a pale blue shadow pass offset for depth, then the bright core */
      function branch(x, y, ang, len, w, depth, pass) {
        if (depth <= 0 || len < 3) return;
        var steps = 5, cx = x, cy = y, a = ang;
        var pts = [[cx, cy]];
        for (var i = 0; i < steps; i++) {
          a += (rnd() - 0.5) * 0.3;
          cx += Math.cos(a) * len / steps;
          cy += Math.sin(a) * len / steps;
          pts.push([cx, cy]);
        }
        c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
        for (i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
        c.strokeStyle = pass === 0
          ? "rgba(140,185,230," + (0.05 + depth * 0.03).toFixed(2) + ")"
          : "rgba(244,251,255," + (0.08 + depth * 0.045).toFixed(2) + ")";
        c.lineWidth = w; c.lineCap = "round"; c.stroke();
        /* barbs along the frond, angled forward like a fern */
        if (depth >= 3) {
          for (i = 1; i < pts.length; i++) {
            var bl = len * 0.16 * (1 - i / (pts.length + 1));
            for (var sgn = -1; sgn <= 1; sgn += 2) {
              var ba = ang + sgn * (0.72 + rnd() * 0.25);
              c.beginPath(); c.moveTo(pts[i][0], pts[i][1]);
              c.lineTo(pts[i][0] + Math.cos(ba) * bl, pts[i][1] + Math.sin(ba) * bl);
              c.lineWidth = Math.max(0.5, w * 0.55); c.stroke();
            }
          }
        }
        var kids = depth > 3 ? 3 : 2;
        for (var k = 0; k < kids; k++) {
          branch(cx, cy, ang + (rnd() - 0.5) * 1.45, len * (0.52 + rnd() * 0.22),
                 Math.max(0.5, w * 0.66), depth - 1, pass);
        }
      }
      function forest(pass, ox, oy) {
        seed = 987654; /* same forest both passes */
        var i;
        for (i = 0; i < 34; i++)
          branch(96 + rnd() * 252 + ox, 952 + oy, -Math.PI / 2 + (rnd() - 0.5) * 0.9,
                 90 + rnd() * 185, 1.6, 5, pass);
        for (i = 0; i < 22; i++)
          branch(136 + rnd() * 168 + ox, 44 + oy, Math.PI / 2 + (rnd() - 0.5) * 0.9,
                 60 + rnd() * 125, 1.4, 5, pass);
        for (i = 0; i < 20; i++) {
          var left = i % 2 === 0;
          branch((left ? 96 : 348) + ox, 230 + rnd() * 660 + oy,
                 (left ? 0 : Math.PI) + (rnd() - 0.5) * 0.8, 44 + rnd() * 95, 1.2, 4, pass);
        }
      }
      forest(0, 1.6, 2.2);
      forest(1, 0, 0);
      /* speckle, denser low + cap */
      seed = 24681357;
      for (i = 0; i < 2100; i++) {
        var y = FH - Math.pow(rnd(), 1.7) * FH;
        c.fillStyle = "rgba(238,248,255," + (0.1 + rnd() * 0.5).toFixed(2) + ")";
        c.beginPath(); c.arc(92 + rnd() * 260, y, 0.5 + rnd() * 1.8, 0, 6.283); c.fill();
      }
      for (i = 0; i < 340; i++) {
        c.fillStyle = "rgba(242,250,255," + (0.18 + rnd() * 0.55).toFixed(2) + ")";
        c.beginPath(); c.arc(132 + rnd() * 176, 36 + rnd() * 190, 0.5 + rnd() * 1.6, 0, 6.283); c.fill();
      }
      /* sparkle glints: tiny four-point stars where crystals catch light */
      for (i = 0; i < 90; i++) {
        var gx = 96 + rnd() * 252, gy = FH - Math.pow(rnd(), 1.4) * FH;
        var gr = 2.5 + rnd() * 5.5;
        c.strokeStyle = "rgba(255,255,255," + (0.35 + rnd() * 0.5).toFixed(2) + ")";
        c.lineWidth = 0.8;
        c.beginPath();
        c.moveTo(gx - gr, gy); c.lineTo(gx + gr, gy);
        c.moveTo(gx, gy - gr); c.lineTo(gx, gy + gr);
        c.stroke();
        c.fillStyle = "rgba(255,255,255,0.9)";
        c.beginPath(); c.arc(gx, gy, 0.9, 0, 6.283); c.fill();
      }
    })();

    var silhouette = null, silhouetteSrc = null;
    function loadSilhouette(colour) {
      var src = Orra.imageFor(colour);
      if (!src || src === silhouetteSrc) return;
      silhouetteSrc = src;
      var img = new Image();
      img.onload = function () { silhouette = img; lastFrostKey = ""; };
      img.src = src;
      [tint, sheen].forEach(function (el) {
        if (!el) return;
        el.style.webkitMaskImage = "url(" + src + ")";
        el.style.maskImage = "url(" + src + ")";
      });
    }
    loadSilhouette(Orra.state ? Orra.state.get().colour : "clay");
    document.addEventListener("orra:variant", function (e) { loadSilhouette(e.detail.colour); });

    /* meltwater drip streaks, fixed set, revealed while steaming off */
    var drips = [];
    (function () {
      var seed = 13579;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (var i = 0; i < 26; i++) {
        drips.push({ x: 108 + rnd() * 228, y0: 120 + rnd() * 420,
                     len: 90 + rnd() * 300, w: 1.4 + rnd() * 2.6 });
      }
    })();

    var lastFrostKey = "";
    function drawFrost(amount, wet) {
      if (!frostCanvas) return;
      var key = amount.toFixed(3) + "/" + wet.toFixed(3);
      if (key === lastFrostKey) return;
      lastFrostKey = key;
      var c = frostCanvas.getContext("2d");
      c.clearRect(0, 0, FW, FH);
      if (amount <= 0.003 && wet <= 0.003) return;
      if (amount > 0.003) {
        c.globalCompositeOperation = "source-over";
        try { c.filter = "blur(0.8px)"; } catch (e) {}
        c.drawImage(frostPattern, 0, 0);
        try { c.filter = "none"; } catch (e) {}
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
      }
      /* meltwater streaks running down as the frost lets go */
      if (wet > 0.01) {
        c.globalCompositeOperation = "source-over";
        drips.forEach(function (d) {
          var len = d.len * wet;
          var dg = c.createLinearGradient(0, d.y0, 0, d.y0 + len);
          dg.addColorStop(0, "rgba(235,248,255,0)");
          dg.addColorStop(0.25, "rgba(235,248,255," + (0.34 * wet).toFixed(3) + ")");
          dg.addColorStop(1, "rgba(240,250,255," + (0.55 * wet).toFixed(3) + ")");
          c.strokeStyle = dg; c.lineWidth = d.w; c.lineCap = "round";
          c.beginPath(); c.moveTo(d.x, d.y0); c.lineTo(d.x, d.y0 + len); c.stroke();
          c.fillStyle = "rgba(245,252,255," + (0.7 * wet).toFixed(3) + ")";
          c.beginPath(); c.arc(d.x, d.y0 + len, d.w * 0.95, 0, 6.283); c.fill();
        });
        if (silhouette) {
          c.globalCompositeOperation = "destination-in";
          c.drawImage(silhouette, 0, 0, FW, FH);
        }
      }
      /* snow settling on cap + shoulders, outside the silhouette */
      if (amount > 0.003) {
        c.globalCompositeOperation = "source-over";
        c.fillStyle = "rgba(248,252,255," + (0.82 * amount).toFixed(3) + ")";
        c.shadowColor = "rgba(220,238,255,0.9)"; c.shadowBlur = 9;
        function mound(cx, cy, rx, ry) {
          c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0); c.fill();
        }
        mound(220, 42, 86, 3 + 9 * amount);
        mound(132, 226, 25, 2.5 + 6 * amount);
        mound(312, 226, 25, 2.5 + 6 * amount);
        c.shadowBlur = 0;
      }
    }

    /* ---------- sprites ---------- */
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
    /* near flakes get a soft six-point crystal, far ones stay bokeh */
    function flakeStar() {
      var s = document.createElement("canvas"); s.width = s.height = 48;
      var c = s.getContext("2d");
      c.translate(24, 24);
      c.strokeStyle = "rgba(252,254,255,0.95)";
      c.lineCap = "round";
      for (var i = 0; i < 6; i++) {
        c.save(); c.rotate(i * Math.PI / 3);
        c.lineWidth = 2.6;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -19); c.stroke();
        c.lineWidth = 1.7;
        [-1, 1].forEach(function (sgn) {
          c.beginPath(); c.moveTo(0, -11);
          c.lineTo(sgn * 6.5, -16.5); c.stroke();
          c.beginPath(); c.moveTo(0, -6);
          c.lineTo(sgn * 4.5, -10); c.stroke();
        });
        c.restore();
      }
      var g = c.createRadialGradient(0, 0, 0, 0, 0, 10);
      g.addColorStop(0, "rgba(255,255,255,0.9)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 10, 0, 6.283); c.fill();
      return s;
    }
    /* volumetric steam puff: clustered noise blobs, denser core,
       ragged edge — two tints so it warms as the chapter turns hot */
    function puffSprite(warm) {
      var S = 160;
      var s = document.createElement("canvas"); s.width = s.height = S;
      var c = s.getContext("2d");
      var seed = warm ? 424243 : 171717;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      var rgb = warm ? "255,240,226" : "238,246,252";
      for (var i = 0; i < 64; i++) {
        var ang = rnd() * 6.283, dist = Math.pow(rnd(), 0.62) * S * 0.3;
        var bx = S / 2 + Math.cos(ang) * dist;
        var by = S / 2 + Math.sin(ang) * dist * 0.86;
        var br = S * (0.09 + rnd() * 0.17) * (1 - dist / (S * 0.62));
        if (br < 3) continue;
        var a = 0.05 + rnd() * 0.11;
        var g = c.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, "rgba(" + rgb + "," + a.toFixed(3) + ")");
        g.addColorStop(0.62, "rgba(" + rgb + "," + (a * 0.45).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + rgb + ",0)");
        c.fillStyle = g;
        c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
      }
      /* denser heart so the puff has a body, not just haze */
      var hg = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.3);
      hg.addColorStop(0, "rgba(" + rgb + ",0.30)");
      hg.addColorStop(0.6, "rgba(" + rgb + ",0.13)");
      hg.addColorStop(1, "rgba(" + rgb + ",0)");
      c.fillStyle = hg;
      c.beginPath(); c.arc(S / 2, S / 2, S * 0.3, 0, 6.283); c.fill();
      /* ragged alpha edge */
      c.globalCompositeOperation = "destination-in";
      var eg = c.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S * 0.5);
      eg.addColorStop(0, "rgba(0,0,0,1)");
      eg.addColorStop(0.78, "rgba(0,0,0,0.72)");
      eg.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = eg; c.fillRect(0, 0, S, S);
      return s;
    }
    var flakeSharp = sprite(false), flakeSoft = sprite(true), flakeNear = flakeStar();
    var puffCool = puffSprite(false), puffWarm = puffSprite(true);
    var flakes = [], bubbles = [], stuck = [], puffs = [];
    function newFlake(anywhere) {
      var depth = 0.25 + Math.random() * 0.75;
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : -12,
        depth: depth, r: 0.8 + depth * 2.1,
        vy: 26 + depth * 74, sway: Math.random() * 6.28,
        swayAmp: 8 + Math.random() * 22, swaySpeed: 0.5 + Math.random() * 0.9,
        rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 0.9,
        px: 0, py: 0 /* pointer-swirl velocity */
      };
    }
    function newBubble(anywhere) {
      var x = Math.random() * W;
      if (Math.abs(x - W / 2) < 86) x += x < W / 2 ? -110 : 110;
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

    function growOf(sec, vh) {
      var r = sec.getBoundingClientRect();
      return clamp01((vh * 0.84 - r.top) / (vh * 1.02));
    }
    var lastChill = -1, lastMelt = -1, spawnAcc = 0;
    var amounts = { cold: 0, hot: 0, sealed: 0, frost: 0, steam: 0, trans: 0 };

    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      var rawDt = t - (frame.last || t);
      var dt = Math.min(50, rawDt) / 1000;
      var dtReal = Math.min(250, rawDt) / 1000;
      var dtP = Math.min(0.1, rawDt / 1000);
      frame.last = t;
      var dbg = Orra.stage && Orra.stage.debug ? Orra.stage.debug() : { weights: {}, handoff: 0 };
      var w = dbg.weights || {};
      var gate = smooth(dbg.handoff || 0, 0.72, 0.98);
      var coldAmt = gate * growOf(coldSec, vh) * clamp01((w.cold || 0) * 2.4);
      var hotAmt = gate * growOf(hotSec, vh) * clamp01((w.hot || 0) * 2.4);
      var sealedAmt = gate * growOf(sealedSec, vh) * clamp01((w.sealed || 0) * 2.4);

      /* cold -> hot transition: 0 deep in Cold, 1 deep in Hot.
         Frost recedes across it; steam puffs peak mid-crossing. */
      var hotTop = hotSec.getBoundingClientRect().top;
      var coldTop = coldSec.getBoundingClientRect().top;
      var trans = clamp01((vh * 0.74 - hotTop) / (vh * 0.98));
      var coldSeen = coldTop < vh * 0.55 ? 1 : 0;
      var sy = window.scrollY;
      var instVel = dt > 0 ? (sy - lastScrollY) / dt : 0;
      lastScrollY = sy;
      scrollVel += (instVel - scrollVel) * Math.min(1, dt * 7);
      var dirBoost = scrollVel >= -40 ? 1 : 0.38; /* gentler re-frosting upward */
      var steamAmt = gate * coldSeen * smooth(trans, 0.16, 0.42) *
                     (1 - smooth(trans, 0.8, 0.99)) * dirBoost;
      /* frost outlives the cold weight so it is still visibly there,
         receding, while the steam puffs off it mid-crossing */
      var frostAmt = clamp01(coldAmt + steamAmt * 0.55) * (1 - smooth(trans, 0.55, 0.95));
      var wetAmt = steamAmt * 0.9;

      if (reduced.matches) {
        coldAmt = w.cold > 0.5 ? 1 : 0;
        hotAmt = w.hot > 0.5 ? 0.55 : 0;
        sealedAmt = w.sealed > 0.5 ? 1 : 0;
        frostAmt = coldAmt; steamAmt = 0; wetAmt = 0;
      }
      amounts.cold = coldAmt; amounts.hot = hotAmt; amounts.sealed = sealedAmt;
      amounts.frost = frostAmt; amounts.steam = steamAmt; amounts.trans = trans;
      var root = document.documentElement.style;
      root.setProperty("--cold-p", coldAmt.toFixed(3));
      root.setProperty("--hot-p", hotAmt.toFixed(3));
      root.setProperty("--sealed-p", sealedAmt.toFixed(3));
      /* cap steam answers heat + how fast you arrived */
      var capSteam = reduced.matches ? 0 :
        smooth(hotAmt, 0.3, 0.75) *
        clamp01(0.55 + hotAmt * 0.45 + Math.min(0.4, Math.abs(scrollVel) / 3000));
      root.setProperty("--steam-p", capSteam.toFixed(3));

      /* pointer easing: flare + bottle tilt float after the hand */
      var idle = performance.now() - pointer.seen > 3200;
      var ptx = pointer.tx, pty = pointer.ty;
      if (idle || !pointer.fine) {
        ptx = Math.sin(t * 0.00016) * 0.38;
        pty = Math.cos(t * 0.00013) * 0.3;
      }
      var easeK = 1 - Math.exp(-dtReal / 0.38);
      pointer.nx += (ptx - pointer.nx) * easeK;
      pointer.ny += (pty - pointer.ny) * easeK;

      /* cold: frost, settled snow, chilled bottle (frost, not chapter) */
      drawFrost(frostAmt, wetAmt);
      if (snowWord) snowWord.style.opacity = (frostAmt * 0.95).toFixed(3);
      if (sheen) sheen.style.opacity = (wetAmt * 0.85).toFixed(3);
      if (Math.abs(frostAmt - lastChill) > 0.01) {
        lastChill = frostAmt;
        var f = "drop-shadow(0 40px 36px rgba(0,0,0,.42)) saturate(" +
          (1 - 0.28 * frostAmt).toFixed(3) + ") brightness(" + (1 + 0.07 * frostAmt).toFixed(3) + ")";
        stageImgs.forEach(function (img) { img.style.filter = f; });
      }

      /* bottle tilts a breath toward the pointer while chapters run */
      if (bottleTilt && !reduced.matches) {
        var tiltAmt = gate * clamp01(1 - (w.ring || 0));
        bottleTilt.style.transform =
          "translate(" + (pointer.nx * 7 * tiltAmt).toFixed(2) + "px," +
          (pointer.ny * 4 * tiltAmt).toFixed(2) + "px) rotate(" +
          (pointer.nx * 1.15 * tiltAmt).toFixed(3) + "deg)";
      }

      /* hot: flare drifts subtly with the pointer; melt shimmers */
      if (flare) {
        flare.style.opacity = (clamp01((w.hot || 0) * 1.7) * (0.3 + 0.7 * hotAmt)).toFixed(3);
        root.setProperty("--fx", (pointer.nx * 34).toFixed(1) + "px");
        root.setProperty("--fy", (pointer.ny * 20).toFixed(1) + "px");
        flare.style.transform = "translate(" + ((1 - hotAmt) * 4).toFixed(2) + "vw," +
          ((1 - hotAmt) * -3).toFixed(2) + "vh) scale(" + (0.92 + hotAmt * 0.16).toFixed(3) + ")";
      }
      if (Math.abs(hotAmt - lastMelt) > 0.004 || (hotAmt > 0.02 && !reduced.matches)) {
        lastMelt = hotAmt;
        if (meltDisp) meltDisp.setAttribute("scale", (hotAmt * 30).toFixed(1));
        if (meltTurb && hotAmt > 0.02 && !reduced.matches) {
          var bf = 0.011 + Math.sin(t * 0.0011) * 0.0016;
          meltTurb.setAttribute("baseFrequency", bf.toFixed(5) + " 0.0022");
        }
        if (meltMain) meltMain.style.filter = hotAmt > 0.01 ? "url(#melt-filter)" : "";
        if (meltDrip) {
          meltDrip.style.opacity = (hotAmt * 0.65).toFixed(3);
          meltDrip.style.transform = "scaleY(" + (1 + hotAmt * 1.05).toFixed(3) + ")";
        }
      }

      if (rays) rays.style.opacity = (sealedAmt * 0.95).toFixed(3);
      if (tint) tint.style.opacity = sealedAmt.toFixed(3);

      /* weather canvas */
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (reduced.matches) return;

      /* --- steam-off puffs: ice evaporating off the bottle --- */
      if (steamAmt > 0.02 && stageBottle) {
        var br = stageBottle.getBoundingClientRect();
        if (br.width > 40 && br.bottom > 0 && br.top < H) {
          var rate = steamAmt * (30 + Math.min(44, Math.abs(scrollVel) * 0.045));
          spawnAcc += rate * dt;
          while (spawnAcc >= 1 && puffs.length < 110) {
            spawnAcc -= 1;
            var edgeBias = Math.random();
            var px = br.left + br.width * (0.5 + (edgeBias - 0.5) * 0.72);
            var py = br.top + br.height * (0.06 + Math.pow(Math.random(), 1.3) * 0.8);
            puffs.push({
              x: px, y: py,
              r: br.width * (0.1 + Math.random() * 0.13),
              vy: -(26 + Math.random() * 46), vx: (Math.random() - 0.5) * 22,
              rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 0.55,
              age: 0, life: 1.5 + Math.random() * 1.5,
              warm: trans
            });
          }
        }
      } else spawnAcc = 0;
      for (var pi = puffs.length - 1; pi >= 0; pi--) {
        var pf = puffs[pi];
        pf.age += dtP;
        if (pf.age >= pf.life) { puffs.splice(pi, 1); continue; }
        var lp = pf.age / pf.life;
        pf.vy -= 15 * dtP;                    /* buoyancy accelerates */
        pf.vx += Math.sin(pf.age * 1.7 + pf.rot) * 9 * dtP;
        pf.x += pf.vx * dtP; pf.y += pf.vy * dtP;
        pf.rot += pf.vrot * dtP;
        var size = pf.r * (1 + lp * 3.1);
        var alpha = Math.sin(Math.PI * Math.min(1, lp * 1.12)) * 0.52 * clamp01(steamAmt * 2.2 + 0.12);
        ctx.save();
        ctx.translate(pf.x, pf.y);
        ctx.rotate(pf.rot);
        ctx.globalAlpha = alpha * (1 - pf.warm * 0.55);
        ctx.drawImage(puffCool, -size, -size, size * 2, size * 2);
        if (pf.warm > 0.04) {
          ctx.globalAlpha = alpha * pf.warm * 0.85;
          ctx.drawImage(puffWarm, -size, -size, size * 2, size * 2);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      /* --- snow --- */
      var snowI = gate * clamp01((w.cold || 0) * 1.9) * smooth(coldAmt, 0.02, 0.3) *
                  (1 - smooth(trans, 0.05, 0.55));
      var bubI = gate * clamp01((w.sealed || 0) * 1.9) * smooth(sealedAmt, 0.02, 0.3);
      if (snowI > 0.01) {
        var surf = surfaces();
        var gust = Math.sin(t * 0.00042) * 16 + Math.sin(t * 0.00131) * 7;
        var active = Math.floor(flakes.length * snowI);
        for (var i = 0; i < active; i++) {
          var fl = flakes[i];
          fl.sway += dt * fl.swaySpeed;
          fl.rot += fl.vrot * dt;
          /* pointer swirl: flakes near the hand curl away from it */
          var dx = fl.x - pointer.x, dy = fl.y - pointer.y;
          var d2 = dx * dx + dy * dy;
          if (pointer.fine && d2 < 19600 && d2 > 1) {
            var d = Math.sqrt(d2), push = (1 - d / 140) * 130 * fl.depth;
            fl.px += (-dy / d * 0.8 + dx / d * 0.55) * push * dt;
            fl.py += (dx / d * 0.8 + dy / d * 0.55) * push * dt;
          }
          fl.px *= Math.exp(-dt * 2.6); fl.py *= Math.exp(-dt * 2.6);
          fl.y += (fl.vy + fl.py) * dt;
          fl.x += (Math.sin(fl.sway) * fl.swayAmp + gust * fl.depth + fl.px) * dt;
          if (fl.y > H + 14 || fl.x > W + 24 || fl.x < -24) { flakes[i] = newFlake(false); continue; }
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
          if (fl.depth > 0.88) {
            ctx.globalAlpha *= 0.5;
            var ns = fl.r * 3.4;
            ctx.save();
            ctx.translate(fl.x, fl.y); ctx.rotate(fl.rot);
            ctx.drawImage(flakeNear, -ns / 2, -ns / 2, ns, ns);
            ctx.restore();
          } else {
            var spr = fl.depth > 0.62 ? flakeSharp : flakeSoft;
            var sz = fl.r * (fl.depth > 0.62 ? 2.7 : 4.4);
            ctx.drawImage(spr, fl.x - sz / 2, fl.y - sz / 2, sz, sz);
          }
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

      /* --- bubbles --- */
      if (bubI > 0.01) {
        var nB = Math.floor(bubbles.length * bubI);
        for (var j = 0; j < nB; j++) {
          var b = bubbles[j];
          b.wob += dt * 2.4;
          b.y -= b.vy * dt;
          b.x += Math.sin(b.wob) * 14 * dt;
          if (b.y < -16) { bubbles[j] = newBubble(false); continue; }
          var squash = 1 + Math.sin(b.wob * 1.7) * 0.09;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.scale(squash, 1 / squash);
          ctx.globalAlpha = 0.6 * bubI;
          ctx.strokeStyle = "rgba(205,238,255,0.85)";
          ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 6.283); ctx.stroke();
          /* rim light: bright arc top-left, faint bounce bottom-right */
          ctx.globalAlpha = 0.9 * bubI;
          ctx.strokeStyle = "rgba(245,253,255,0.95)";
          ctx.lineWidth = Math.max(1, b.r * 0.3);
          ctx.beginPath(); ctx.arc(0, 0, b.r * 0.82, Math.PI * 0.95, Math.PI * 1.55); ctx.stroke();
          ctx.globalAlpha = 0.4 * bubI;
          ctx.strokeStyle = "rgba(190,230,255,0.8)";
          ctx.beginPath(); ctx.arc(0, 0, b.r * 0.82, Math.PI * 0.05, Math.PI * 0.4); ctx.stroke();
          ctx.restore();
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
