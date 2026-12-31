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

  /* Pass 11 perf: interaction state shared by init deferral and the
     bake scheduler. Texture bakes used to be forced by
     requestIdleCallback timeouts (900/1600ms) and ran synchronously
     mid-first-drag — a multi-hundred-ms freeze on Android. Nothing
     heavy is forced now: init waits for true idle (or scroll
     approaching the chapters), bakes run in yielded slices and
     pause while a pointer is down. */
  var pointerDown = false, heroPointerDown = false, lastInteract = 0;
  var downPointers = {}, heroPointers = {};
  function refreshPointerState() {
    pointerDown = Object.keys(downPointers).length > 0;
    heroPointerDown = Object.keys(heroPointers).length > 0;
  }
  window.addEventListener("pointerdown", function (e) {
    downPointers[e.pointerId] = 1;
    /* a press on the hero (or anywhere while the hero is the stage)
       is the drag bakes/init must never tax; chapter presses are
       scrolls, and urgent chapter slices may run through those */
    if (window.scrollY < window.innerHeight * 0.55 ||
        (e.target && e.target.closest && e.target.closest("[data-act1]")))
      heroPointers[e.pointerId] = 1;
    refreshPointerState(); lastInteract = performance.now();
  }, { passive: true });
  ["pointerup", "pointercancel"].forEach(function (type) {
    window.addEventListener(type, function (e) {
      delete downPointers[e.pointerId];
      delete heroPointers[e.pointerId];
      refreshPointerState(); lastInteract = performance.now();
    }, { passive: true });
  });
  window.addEventListener("blur", function () {
    downPointers = {}; heroPointers = {}; refreshPointerState();
  });

  /* Round 3B: init is a generator driven in small budgeted chunks
     (see driveInit at the tail) — it used to be one synchronous
     ~300-500ms throttled task that froze a drag starting inside it.
     Yields sit between every heavy phase (DOM inserts, canvas
     allocations, each sprite); the driver pauses between chunks
     while a hero pointer is down. */
  function* initGen() {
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
    var screenFrost = document.querySelector("[data-screen-frost]");
    var haze = document.querySelector("[data-haze]");
    var hazeImg = document.querySelector("[data-haze-img]");
    var hazeDisp = document.getElementById("haze-disp");
    var hazeOffset = document.getElementById("haze-offset");
    var coldWord = document.getElementById("cold-word");
    var stageImgs = Array.prototype.slice.call(document.querySelectorAll(".stage-img"));
    var steamEl = document.querySelector(".steam");
    var hazeTurb = document.querySelector("#haze-filter feTurbulence");

    /* pass 8 heat: seamless rising-cell noise (stitchTiles kills the
       phase-wrap pop; low y-frequency = vertical cells, not bands) */
    if (hazeTurb) {
      hazeTurb.setAttribute("baseFrequency", "0.016 0.007");
      hazeTurb.setAttribute("stitchTiles", "stitch");
    }
    if (meltTurb) {
      meltTurb.setAttribute("baseFrequency", "0.006 0.0016");
      meltTurb.setAttribute("stitchTiles", "stitch");
    }
    /* the air column: fixed layer whose backdrop (field, glow, word)
       refracts through the haze filter — inserted after the flare so
       it warps the sunlight wash too; mask keeps it off the bottle */
    yield;
    var hazeAir = document.createElement("div");
    hazeAir.className = "haze-air";
    hazeAir.setAttribute("aria-hidden", "true");
    if (flare && flare.parentNode) flare.parentNode.insertBefore(hazeAir, flare.nextSibling);
    else document.body.appendChild(hazeAir);
    yield;
    /* melt word split per letter so each glyph sags its own amount */
    function splitLetters(el) {
      if (!el || el.querySelector(".ml")) return [];
      var text = el.textContent, out = [];
      el.textContent = "";
      for (var i = 0; i < text.length; i++) {
        var s = document.createElement("span");
        s.className = "ml"; s.textContent = text[i];
        el.appendChild(s); out.push(s);
      }
      return out;
    }
    var meltLetters = splitLetters(meltMain);
    var dripLetters = splitLetters(meltDrip);
    var MELT_SAG = [0.25, 1, 0.55];      /* H holds, o slumps, t leans */
    var DRIP_STRETCH = [2.6, 1.8, 3.2]; /* per-letter drip length */
    yield;

    var W = 0, H = 0, DPR = 1;
    function resize() {
      /* cap DPR harder on small screens: soft sprites/bubbles gain
         nothing from 1.5x, but the full-screen canvas fill does */
      var cap = Math.min(window.innerWidth, window.innerHeight) < 820 ? 1.25 : 1.5;
      DPR = Math.min(cap, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
      canvas.style.width = W + "px"; canvas.style.height = H + "px";
    }
    resize();
    yield;
    /* Pass 11 resize storm guard: mobile address-bar show/hide fires
       resize with height-only deltas; reallocating three full-screen
       canvases (and rebuilding flake pools) each time janked scroll.
       Debounce, and ignore height-only changes under 120px entirely
       (the slightly stale canvas height still covers the viewport
       the bar reveals/hides over the hero; chapters run bar-hidden). */
    var resizeTimer = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        var nw = window.innerWidth, nh = window.innerHeight;
        if (nw === W && Math.abs(nh - H) < 120) return;
        resize();
        sizeSnowCanvases();
      }, 140);
    }
    window.addEventListener("resize", onResize);

    /* ---------- pointer + scroll velocity (microinteractions) ---------- */
    var pointer = { x: -9999, y: -9999, nx: 0, ny: 0, tx: 0, ty: 0, seen: 0, fine: false };
    /* pass 8: mouse-reactive heat haze. The column is a spring anchored
       at the cap; pointer velocity through it parts the hot air, a
       resting pointer leans it, idle it breathes. Touch drags count. */
    var hazeSpring = { bend: 0, vel: 0, amt: 0, capX: 0, capY: 0 };
    var pvx = 0, lastPX = null, lastPY = 0, lastPT = 0;
    window.addEventListener("pointermove", function (e) {
      var now = performance.now();
      if (lastPX !== null && now > lastPT) {
        var instVx = (e.clientX - lastPX) / ((now - lastPT) / 1000);
        pvx += (instVx - pvx) * 0.45;
      }
      lastPX = e.clientX; lastPY = e.clientY; lastPT = now;
      pointer.x = e.clientX; pointer.y = e.clientY;
      pointer.tx = (e.clientX / Math.max(1, W)) * 2 - 1;
      pointer.ty = (e.clientY / Math.max(1, H)) * 2 - 1;
      pointer.seen = now;
      pointer.fine = e.pointerType === "mouse" || e.pointerType === "pen";
      if (hazeSpring.amt > 0.05 && !reduced.matches) {
        var dx = e.clientX - hazeSpring.capX, dy = e.clientY - hazeSpring.capY;
        var sigma = W < 640 ? 130 : 190;
        var infl = Math.exp(-(dx * dx + dy * dy * 0.55) / (2 * sigma * sigma));
        var vx = Math.max(-900, Math.min(900, pvx));
        hazeSpring.vel += vx * 0.012 * infl * hazeSpring.amt;
        hazeSpring.vel = Math.max(-280, Math.min(280, hazeSpring.vel));
      }
    }, { passive: true });
    yield;
    var lastScrollY = window.scrollY, scrollVel = 0;

    /* ---------- cold helpers: seeded rng, value noise, grown ferns ----------
       Pass 8 snow rebuild (research-snow-realism.md): frost is grown, not
       drawn — a porous thickness-field wash with fern dendrites embedded
       at patch edges, irregular noise-threshold fronts for growth and
       recession, 1px glints instead of sparkle crosses. */
    function mkRng(seed) {
      return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    }
    function clampN(n, a, b) { return Math.max(a, Math.min(b, n)); }
    function sstep(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
    function mkNoise(seed) {
      var p = new Uint8Array(512), i, j, t, r = mkRng(seed);
      for (i = 0; i < 256; i++) p[i] = i;
      for (i = 255; i > 0; i--) { j = (r() * (i + 1)) | 0; t = p[i]; p[i] = p[j]; p[j] = t; }
      for (i = 0; i < 256; i++) p[256 + i] = p[i];
      function hash(ix, iy) { return p[(p[ix & 255] + iy) & 255] / 255; }
      function noise(x, y) {
        var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
        var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        var a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      }
      function fbm(x, y, oct) {
        var v = 0, amp = 0.55, f = 1, tot = 0, o;
        for (o = 0; o < oct; o++) { v += amp * noise(x * f, y * f); tot += amp; amp *= 0.5; f *= 2.13; }
        return v / tot;
      }
      return { noise: noise, fbm: fbm };
    }
    /* One grown fern: tapered spine curving gently, side branches at
       ~60deg shortening toward the tip, one level of sub-barbs, the odd
       starved side skipped. Segment-by-segment so width and alpha taper
       like real frost — root solid, tips feathery. Never a scratch line. */
    function* drawFern(c, rnd, x, y, ang, len, w0, alpha, rgb, curve) {
      var steps = Math.max(6, Math.round(len / 15));
      var px = x, py = y, a = ang, i, s, pts = [[px, py, a]];
      for (i = 1; i <= steps; i++) {
        a += curve / steps + (rnd() - 0.5) * 0.055;
        px += Math.cos(a) * len / steps; py += Math.sin(a) * len / steps;
        pts.push([px, py, a]);
      }
      c.lineCap = "round";
      for (i = 0; i < steps; i++) {
        var t = i / steps;
        c.strokeStyle = "rgba(" + rgb + "," + (alpha * (1 - t * 0.72)).toFixed(3) + ")";
        c.lineWidth = Math.max(0.45, w0 * (1 - t * 0.82));
        c.beginPath(); c.moveTo(pts[i][0], pts[i][1]);
        c.lineTo(pts[i + 1][0], pts[i + 1][1]); c.stroke();
        if (i >= 1 && i < steps) {
          var bl = len * 0.30 * (1 - t) * (0.75 + rnd() * 0.5);
          if (bl > 5) for (s = -1; s <= 1; s += 2) {
            if (rnd() < 0.16) continue; /* vapour-starved side: gaps are real */
            var baa = pts[i][2] + s * (1.02 + rnd() * 0.14); /* 58-66deg */
            var bx = pts[i][0], by = pts[i][1], j;
            for (j = 0; j < 3; j++) {
              var bt = j / 3;
              var nx = bx + Math.cos(baa) * bl / 3, ny = by + Math.sin(baa) * bl / 3;
              c.strokeStyle = "rgba(" + rgb + "," +
                (alpha * 0.82 * (1 - t * 0.6) * (1 - bt * 0.65)).toFixed(3) + ")";
              c.lineWidth = Math.max(0.4, w0 * 0.52 * (1 - t * 0.7) * (1 - bt * 0.7));
              c.beginPath(); c.moveTo(bx, by); c.lineTo(nx, ny); c.stroke();
              if (j > 0 && bl > 26) for (var s2 = -1; s2 <= 1; s2 += 2) {
                var sa = baa + s2 * 1.05, sl = bl * 0.20 * (1 - bt);
                c.lineWidth = 0.45;
                c.beginPath(); c.moveTo(nx, ny);
                c.lineTo(nx + Math.cos(sa) * sl, ny + Math.sin(sa) * sl); c.stroke();
              }
              bx = nx; by = ny; baa += curve * 0.4 / steps + (rnd() - 0.5) * 0.08;
            }
          }
        }
        if ((i & 3) === 3) yield; /* one fern is many strokes: slice inside it */
      }
    }

    /* ---------- bottle frost texture (1.5x pattern, baked lazily) ----------
       Thickness field T: heavy at base and cap, patchy thin middle,
       thicker at silhouette edges; cylindrical shading (light from
       upper-left, blue-grey shadow side, faint rim) so frost reads on
       Bone as cool shadow patches and never washes colourways grey.
       Coverage stages are noise-threshold masks of the same field, so
       growth creeps in fingers and recession clears thin areas first. */
    var FW = 660, FH = 1470;
    if (frostCanvas) { frostCanvas.width = FW; frostCanvas.height = FH; }
    var frostPattern = null, frostStages = null, frostReady = false;
    /* Round 3B: full-canvas bake steps (upscale draws, blur draws,
       putImageData) used to run as single non-yielded steps and blow
       the slice budget by 10-40x under throttle. They now run in
       horizontal bands with a yield per band. Band heights divide
       the 2x wash/mask scales evenly, and blur bands draw with an
       8px source pad under a strip clip, so output is identical to
       the unbanded draw. */
    function* drawBanded(c, src, dw, dh, bands, pad) {
      var strip = Math.ceil(dh / bands), y0, y1, dy0, dy1;
      for (y0 = 0; y0 < dh; y0 += strip) {
        y1 = Math.min(dh, y0 + strip);
        dy0 = Math.max(0, y0 - (pad || 0)); dy1 = Math.min(dh, y1 + (pad || 0));
        c.save(); c.beginPath(); c.rect(0, y0, dw, y1 - y0); c.clip();
        c.drawImage(src, 0, dy0 * src.height / dh, src.width,
                    (dy1 - dy0) * src.height / dh, 0, dy0, dw, dy1 - dy0);
        c.restore(); yield;
      }
    }
    function* putBanded(c, img, w, h, bands) {
      var strip = Math.ceil(h / bands), y0;
      for (y0 = 0; y0 < h; y0 += strip) {
        c.putImageData(img, 0, 0, 0, y0, w, Math.min(strip, h - y0));
        yield;
      }
    }
    /* Pass 11: bakes are generators, driven in <8ms yielded slices
       by the scheduler below — never one synchronous block. */
    function* bakeFrostGen() {
      var nzA = mkNoise(1234567), nzB = mkNoise(7654321);
      /* wash/fields at half res (soft by nature; ferns+grain stay full
         res) — bake must never block a phone for seconds */
      var WW = FW >> 1, WH = FH >> 1;
      var wash = document.createElement("canvas"); wash.width = WW; wash.height = WH;
      var wc = wash.getContext("2d");
      var img = wc.createImageData(WW, WH), px = img.data;
      yield; /* allocations are their own step, never stacked on rows */
      var thick = new Float32Array(WW * WH), field = new Float32Array(WW * WH);
      var x, y, i;
      for (y = 0; y < WH; y++) {
        if ((y & 1) === 0) yield;
        var v = y / WH;
        var vert = Math.max(0.42, sstep(0.58, 0.99, v) * 0.94, (1 - sstep(0.04, 0.30, v)) * 0.96);
        vert = clamp01(vert + Math.exp(-Math.pow(v - 0.20, 2) / 0.004) * 0.22);
        for (x = 0; x < WW; x++) {
          i = y * WW + x;
          var u = clampN((x * 2 - FW / 2) / 205, -1.25, 1.25);
          var edge = sstep(0.60, 1.0, Math.abs(u));
          var fA = nzA.fbm(x / 59, y / 59, 3);
          var fB = nzB.fbm(x / 32, y / 32, 3);
          var T = clamp01(vert * (0.50 + 0.62 * fA) + (fB - 0.5) * 0.20 * vert + edge * 0.16 * fB - 0.04);
          thick[i] = T;
          field[i] = vert * 0.50 + fB * 0.58 + edge * 0.18 - 0.06;
          var shade = 0.88 + 0.15 * Math.exp(-Math.pow(u + 0.32, 2) / 0.34)
                    - 0.11 * sstep(0.42, 1.0, u) + 0.08 * sstep(0.88, 1.05, u)
                    + 0.04 * (1 - v);
          var r = (186 + 60 * T) * shade, g = (213 + 39 * T) * shade,
              b = (238 + 17 * T) * Math.min(1.04, shade + 0.03);
          var o = i * 4;
          px[o] = clampN(r, 0, 255); px[o + 1] = clampN(g, 0, 255);
          px[o + 2] = clampN(b, 0, 255);
          px[o + 3] = 255 * (0.12 + 0.68 * Math.pow(T, 1.15));
        }
      }
      yield* putBanded(wc, img, WW, WH, 6);
      var pat = document.createElement("canvas"); pat.width = FW; pat.height = FH;
      var c = pat.getContext("2d");
      yield;
      yield* drawBanded(c, wash, FW, FH, 7, 0);
      /* ferns embedded in the wash: seeded at base, cap, edges and a few
         interior nucleation points, growing toward the cold */
      function* fernForest(pass) {
        var rnd = mkRng(987654);
        var rgb = pass === 0 ? "118,162,214" : "246,252,255";
        var ox = pass === 0 ? 2.2 : 0, oy = pass === 0 ? 2.6 : 0;
        var am = pass === 0 ? 0.20 : 1, k;
        for (k = 0; k < 12; k++) {
          yield* drawFern(c, rnd, 175 + rnd() * 310 + ox, FH * 0.985 + oy,
                   -Math.PI / 2 + (rnd() - 0.5) * 0.62, 165 + rnd() * 185,
                   2.6 + rnd() * 0.9, 0.20 * am, rgb, (rnd() - 0.5) * 0.7);
          yield;
        }
        for (k = 0; k < 8; k++) {
          yield* drawFern(c, rnd, 215 + rnd() * 230 + ox, FH * 0.045 + oy,
                   Math.PI / 2 + (rnd() - 0.5) * 0.62, 115 + rnd() * 145,
                   2.3 + rnd() * 0.8, 0.19 * am, rgb, (rnd() - 0.5) * 0.7);
          yield;
        }
        for (k = 0; k < 11; k++) {
          var left = k % 2 === 0;
          yield* drawFern(c, rnd, (left ? 152 : FW - 152) + ox, FH * (0.24 + rnd() * 0.62) + oy,
                   (left ? 0 : Math.PI) + (rnd() - 0.5) * 0.85, 90 + rnd() * 130,
                   2.0 + rnd() * 0.7, 0.17 * am, rgb, (rnd() - 0.5) * 0.8);
          yield;
        }
        for (k = 0; k < 6; k++) {
          yield* drawFern(c, rnd, 205 + rnd() * 250 + ox, FH * (0.34 + rnd() * 0.4) + oy,
                   -Math.PI / 2 + (rnd() - 0.5) * 1.5, 75 + rnd() * 105,
                   1.8 + rnd() * 0.6, 0.15 * am, rgb, (rnd() - 0.5) * 0.9);
          yield;
        }
      }
      var fernC = document.createElement("canvas");
      fernC.width = FW; fernC.height = FH;
      yield;
      var fc = fernC.getContext("2d"), mainC = c; c = fc;
      yield* fernForest(0); yield* fernForest(1);
      c = mainC;
      try { c.filter = "blur(1.4px)"; } catch (e) {}
      yield* drawBanded(c, fernC, FW, FH, 7, 8);
      try { c.filter = "none"; } catch (e) {}
      /* multi-scale grain, density follows thickness: fine crystals,
         medium soft clumps, rare 1px glints (never crosses) */
      var rnd = mkRng(24681357), placed = 0, guard = 0, gx, gy;
      while (placed < 11000 && guard++ < 90000) {
        gx = (rnd() * FW) | 0; gy = (rnd() * FH) | 0;
        if (rnd() > thick[(gy >> 1) * WW + (gx >> 1)] * 1.25) continue;
        c.fillStyle = "rgba(242,250,255," + (0.07 + rnd() * 0.19).toFixed(3) + ")";
        c.beginPath(); c.arc(gx, gy, 0.8 + rnd() * 1.3, 0, 6.283); c.fill();
        if ((++placed % 350) === 0) yield;
      }
      placed = 0; guard = 0;
      while (placed < 620 && guard++ < 9000) {
        gx = rnd() * FW; gy = rnd() * FH;
        if (rnd() > thick[((gy | 0) >> 1) * WW + ((gx | 0) >> 1)] * 1.3) continue;
        var cr = 3 + rnd() * 5.5;
        var cg = c.createRadialGradient(gx, gy, 0, gx, gy, cr);
        cg.addColorStop(0, "rgba(240,249,255," + (0.10 + rnd() * 0.13).toFixed(3) + ")");
        cg.addColorStop(1, "rgba(240,249,255,0)");
        c.fillStyle = cg;
        c.beginPath(); c.arc(gx, gy, cr, 0, 6.283); c.fill();
        if ((++placed % 20) === 0) yield;
      }
      for (i = 0; i < 44; i++) {
        gx = 150 + rnd() * 360; gy = FH - Math.pow(rnd(), 1.35) * FH;
        c.fillStyle = "rgba(255,255,255," + (0.55 + rnd() * 0.4).toFixed(2) + ")";
        c.beginPath(); c.arc(gx, gy, 0.7 + rnd() * 0.8, 0, 6.283); c.fill();
      }
      /* thin top wash so ferns sit IN the frost, not drawn on it */
      c.globalAlpha = 0.20; yield* drawBanded(c, wash, FW, FH, 7, 0); c.globalAlpha = 1;
      /* coverage stage masks (half res: soft irregular front).
         Built locally and published atomically with the pattern:
         chunked baking yields between stages, and drawFrost must
         never see a pattern whose masks do not exist yet. */
      var stages = [];
      var MW = FW >> 1, MH = FH >> 1;
      for (var s = 0; s < 5; s++) {
        var thr = 0.80 - (0.2 + s * 0.2) * 0.68;
        var mc = document.createElement("canvas"); mc.width = MW; mc.height = MH;
        yield;
        var mctx = mc.getContext("2d");
        var mimg = mctx.createImageData(MW, MH), mp = mimg.data;
        for (y = 0; y < MH; y++) { if ((y & 7) === 0) yield; for (x = 0; x < MW; x++) {
          var f = field[y * WW + x];
          var a = clamp01((f - (thr - 0.14)) / 0.14);
          var oo = (y * MW + x) * 4;
          mp[oo] = mp[oo + 1] = mp[oo + 2] = 255;
          mp[oo + 3] = 255 * a * a * (3 - 2 * a);
        } }
        yield* putBanded(mctx, mimg, MW, MH, 5);
        stages.push(mc);
      }
      frostPattern = pat;
      frostStages = stages;
    }

    /* ---------- screen frost: frozen window, three growth stages ----------
       Spaced fern dendrites seeded on the perimeter (corners densest and
       longest) over a patchy scattering wash; the clear centre emerges
       from fern length + noise falloff — no ellipse mask, no zoom-fade,
       no backdrop blur. Portrait bake for portrait viewports. Stages
       crossfade by amount, so growth advances and melt retreats. */
    var sfDivs = [], sfReady = false, sfPortrait = null;
    if (screenFrost) {
      sfDivs = [screenFrost];
      for (var sfi = 0; sfi < 2; sfi++) {
        var sfd = document.createElement("div");
        sfd.className = "screen-frost";
        sfd.setAttribute("aria-hidden", "true");
        screenFrost.parentNode.insertBefore(sfd, screenFrost.nextSibling);
        sfDivs.push(sfd);
      }
    }
    yield; /* sfDivs inserts done; bake defs + scheduler next */
    function* bakeScreenFrostGen(portrait) {
      if (!sfDivs.length) return;
      var SW = portrait ? 1000 : 1600, SH = portrait ? 1600 : 1000;
      var nz = mkNoise(31415926);
      var tex = document.createElement("canvas"); tex.width = SW; tex.height = SH;
      var c = tex.getContext("2d");
      /* wash/field at half res, ferns+grain full res (bake cost) */
      var HW = SW >> 1, HH = SH >> 1;
      var washC = document.createElement("canvas"); washC.width = HW; washC.height = HH;
      var wc2 = washC.getContext("2d");
      var img = wc2.createImageData(HW, HH), px = img.data;
      yield;
      var field = new Float32Array(HW * HH);
      var x, y;
      for (y = 0; y < HH; y++) {
        if ((y & 1) === 0) yield;
        var dy = Math.min(y, HH - y) / (HH / 2);
        for (x = 0; x < HW; x++) {
          var dx = Math.min(x, HW - x) / (HW / 2);
          var d = Math.min(dx, dy);
          var corner = sstep(0.58, 0, dx) * sstep(0.58, 0, dy);
          var f = Math.pow(1 - d, 2.6) * 0.95 + corner * 0.30
                + (nz.fbm(x / 105, y / 105, 3) - 0.5) * 0.34
                + (nz.fbm(x / 28.5, y / 28.5, 2) - 0.5) * 0.10;
          var i = y * HW + x;
          field[i] = f;
          var light = 0.90 + 0.10 * (x / HW * 0.45 + (1 - y / HH) * 0.55);
          var T = clamp01((f - 0.10) / 0.75);
          var o = i * 4;
          px[o] = clampN((176 + 68 * T) * light, 0, 255);
          px[o + 1] = clampN((204 + 48 * T) * light, 0, 255);
          px[o + 2] = clampN((233 + 22 * T) * Math.min(1.03, light + 0.02), 0, 255);
          px[o + 3] = 255 * clamp01((f - 0.30) / 0.55) * 0.58;
        }
      }
      yield* putBanded(wc2, img, HW, HH, 6);
      yield* drawBanded(c, washC, SW, SH, 10, 0);
      var unit = Math.min(SW, SH) / 1000;
      function* sfForest(pass) {
        var rnd = mkRng(555111);
        var rgb = pass === 0 ? "122,166,218" : "248,253,255";
        var ox = pass === 0 ? 2.4 * unit : 0, oy = pass === 0 ? 2.8 * unit : 0;
        var am = pass === 0 ? 0.20 : 1;
        /* walk the perimeter with jittered spacing; corners grow longest */
        var edges = [
          { x0: 0, y0: -8, x1: SW, y1: -8, ang: Math.PI / 2 },
          { x0: SW, y0: SH + 8, x1: 0, y1: SH + 8, ang: -Math.PI / 2 },
          { x0: -8, y0: SH, x1: -8, y1: 0, ang: 0 },
          { x0: SW + 8, y0: 0, x1: SW + 8, y1: SH, ang: Math.PI }
        ];
        for (var ei = 0; ei < edges.length; ei++) {
          var e = edges[ei];
          var lenE = Math.hypot(e.x1 - e.x0, e.y1 - e.y0), dist = rnd() * 30;
          while (dist < lenE) {
            var t = dist / lenE;
            var cornerness = Math.pow(Math.abs(t - 0.5) * 2, 2.4);
            if (rnd() < 0.30 + cornerness * 0.7) {
              yield* drawFern(c, rnd,
                e.x0 + (e.x1 - e.x0) * t + ox, e.y0 + (e.y1 - e.y0) * t + oy,
                e.ang + (rnd() - 0.5) * 0.72,
                (80 + rnd() * 120) * (0.45 + cornerness * 0.95) * unit,
                (2.9 + rnd() * 1.2) * unit, (0.25 + cornerness * 0.15) * am,
                rgb, (rnd() - 0.5) * 0.65);
              yield;
            }
            dist += (58 + rnd() * 88) * unit;
          }
        }
        /* second generation, inset, shorter and finer */
        for (var k = 0; k < 30; k++) {
          var edge = k % 4, u = rnd(), inset = (46 + rnd() * 95) * unit;
          var ex = edge === 0 ? u * SW : edge === 1 ? u * SW : edge === 2 ? inset : SW - inset;
          var ey = edge === 0 ? inset : edge === 1 ? SH - inset : u * SH;
          var inward = Math.atan2(SH / 2 - ey, SW / 2 - ex);
          yield* drawFern(c, rnd, ex + ox, ey + oy, inward + (rnd() - 0.5) * 0.95,
                   (42 + rnd() * 68) * unit, 1.9 * unit, 0.21 * am, rgb,
                   (rnd() - 0.5) * 0.8);
          yield;
        }
      }
      var sfFern = document.createElement("canvas");
      sfFern.width = SW; sfFern.height = SH;
      yield;
      var sfc = sfFern.getContext("2d"), sfMain = c; c = sfc;
      yield* sfForest(0); yield* sfForest(1);
      c = sfMain;
      try { c.filter = "blur(0.9px)"; } catch (e) {}
      yield* drawBanded(c, sfFern, SW, SH, 10, 8);
      try { c.filter = "none"; } catch (e) {}
      /* grain graded by the field + pinpoint glints */
      var rnd = mkRng(27182818), placed = 0, guard = 0, gx, gy;
      while (placed < 9000 && guard++ < 80000) {
        gx = (rnd() * SW) | 0; gy = (rnd() * SH) | 0;
        if (rnd() > clamp01((field[(gy >> 1) * HW + (gx >> 1)] - 0.12) / 0.6)) continue;
        c.fillStyle = "rgba(243,250,255," + (0.05 + rnd() * 0.22).toFixed(3) + ")";
        c.beginPath(); c.arc(gx, gy, 0.4 + rnd() * 1.2, 0, 6.283); c.fill();
        if ((++placed % 350) === 0) yield;
      }
      for (var gi = 0; gi < 80; gi++) {
        gx = rnd() * SW; gy = rnd() * SH;
        if (field[(((gy | 0) >> 1) * HW + ((gx | 0) >> 1))] < 0.35) continue;
        c.fillStyle = "rgba(255,255,255," + (0.5 + rnd() * 0.45).toFixed(2) + ")";
        c.beginPath(); c.arc(gx, gy, 0.7 + rnd() * 0.8, 0, 6.283); c.fill();
      }
      /* three growth stages: same texture, noise-thresholded fronts */
      var thresholds = [0.74, 0.56, 0.38];
      for (var s = 0; s < 3; s++) {
        var sc2 = document.createElement("canvas"); sc2.width = SW; sc2.height = SH;
        yield;
        var sctx = sc2.getContext("2d");
        yield* drawBanded(sctx, tex, SW, SH, 10, 0);
        var mimg = sctx.createImageData(HW, HH), mp = mimg.data;
        for (var i2 = 0; i2 < HW * HH; i2++) {
          if ((i2 & 8191) === 0) yield;
          var a = clamp01((field[i2] - (thresholds[s] - 0.13)) / 0.13);
          var oo = i2 * 4;
          mp[oo] = mp[oo + 1] = mp[oo + 2] = 255;
          mp[oo + 3] = 255 * a * a * (3 - 2 * a);
        }
        var mask = document.createElement("canvas"); mask.width = HW; mask.height = HH;
        yield;
        yield* putBanded(mask.getContext("2d"), mimg, HW, HH, 6);
        sctx.globalCompositeOperation = "destination-in";
        yield* drawBanded(sctx, mask, SW, SH, 10, 0);
        /* canvas child, not a data-URL background: no encode/decode */
        sc2.setAttribute("aria-hidden", "true");
        sfDivs[s].textContent = "";
        sfDivs[s].appendChild(sc2);
      }
    }
    /* ---------- bake scheduler (pass 11, round 3B) ----------
       Frost / screen-frost / caustics are generators driven in small
       yielded slices. Round 3B fixes three starvation/tax modes:
       (1) urgent slices pause while a pointer is down on the hero —
           returning from the chapters with bakes queued used to tax
           every hero drag frame until they finished;
       (2) idle slices use requestIdleCallback WITH a timeout, so
           progress is guaranteed even when rAF loops starve idle
           callbacks indefinitely — but a timeout-forced slice still
           refuses to run under any pointer down, deferring instead;
       (3) urgency is chapter-scoped: frame() downgrades it back at
           the hero, where the timeout path drains the queue gently.
       When a chapter actually needs a texture, slices go urgent —
       one small slice per frame — and the texture fades in
       progressively instead of the page freezing to produce it. */
    var bakeJobs = [], bakeRunning = false, bakeUrgent = false;
    var bakePaused = false, bakeSlices = 0, bakeMaxSliceMs = 0;
    var bakeMaxStepMs = 0;
    var frostQueued = false, sfQueued = false;
    var causticsQueued = false, causticsDone = false;
    function queueJob(gen, onDone) {
      bakeJobs.push({ gen: gen, onDone: onDone });
      pumpBakes();
    }
    function queueFrost(urgent) {
      if (urgent) bakeUrgent = true;
      if (frostReady || frostQueued) { pumpBakes(); return; }
      frostQueued = true;
      queueJob(bakeFrostGen(), function () {
        frostReady = true; frostQueued = false;
        lastFrostKey = ""; /* repaint frost even if amount is static */
      });
    }
    function queueScreenFrost(urgent) {
      if (urgent) bakeUrgent = true;
      var portrait = H > W;
      if (sfQueued || (sfReady && sfPortrait === portrait)) { pumpBakes(); return; }
      sfQueued = true;
      queueJob(bakeScreenFrostGen(portrait), function () {
        sfReady = true; sfPortrait = portrait; sfQueued = false;
        if (sfPortrait !== (H > W)) queueScreenFrost(false);
      });
    }
    function queueCaustics(urgent) {
      if (urgent) bakeUrgent = true;
      if (causticsDone || causticsQueued) { pumpBakes(); return; }
      causticsQueued = true;
      queueJob(causticsGen(), function () {
        causticsDone = true; causticsQueued = false;
      });
    }
    function ensureBakes(urgent) {
      queueFrost(urgent); queueScreenFrost(urgent); queueCaustics(urgent);
    }
    function pumpBakes() {
      if (bakeRunning || !bakeJobs.length) return;
      bakeRunning = true;
      scheduleSlice();
    }
    function scheduleSlice() {
      if (bakeUrgent) requestAnimationFrame(runSlice);
      else if (window.requestIdleCallback)
        requestIdleCallback(runSlice, { timeout: 250 });
      else setTimeout(runSlice, 16);
    }
    function runSlice(deadline) {
      if (!bakeJobs.length) {
        bakeRunning = false; bakeUrgent = false; bakePaused = false; return;
      }
      /* pause rules: urgent slices never tax a hero drag; idle and
         timeout-forced slices never run under any pointer. The
         recheck timer keeps the chain alive so progress resumes
         ~120ms after release with no new trigger needed. */
      if (heroPointerDown || (!bakeUrgent && pointerDown)) {
        bakePaused = true; setTimeout(runSlice, 120); return;
      }
      bakePaused = false;
      /* urgent: one small slice per frame. True idle: use the idle
         period (capped, and the loop bails between steps if a hero
         pointer lands). Timeout-forced (main thread busy): small
         slice, just enough to guarantee drain. */
      var budget = bakeUrgent ? 7 : 8; /* timeout-forced: 8ms/250ms drain */
      if (!bakeUrgent && deadline && deadline.timeRemaining &&
          !deadline.didTimeout)
        budget = Math.max(5, Math.min(12, deadline.timeRemaining()));
      var t0 = performance.now(), elapsed = 0;
      while (bakeJobs.length) {
        var job = bakeJobs[0];
        var stepT0 = performance.now();
        var stepDone = job.gen.next().done;
        var stepMs = performance.now() - stepT0;
        if (stepMs > bakeMaxStepMs) bakeMaxStepMs = stepMs;
        if (stepDone) {
          bakeJobs.shift();
          if (job.onDone) job.onDone();
        }
        elapsed = performance.now() - t0;
        if (elapsed >= budget || heroPointerDown) break;
      }
      bakeSlices++;
      if (elapsed > bakeMaxSliceMs) bakeMaxSliceMs = elapsed;
      if (bakeJobs.length) scheduleSlice();
      else { bakeRunning = false; bakeUrgent = false; }
    }
    if (window.requestIdleCallback)
      requestIdleCallback(function () { ensureBakes(false); }, { timeout: 2000 });
    else setTimeout(function () { ensureBakes(false); }, 1200);
    window.addEventListener("scroll", function onScrollBake() {
      if (window.scrollY > window.innerHeight * 0.45) {
        window.removeEventListener("scroll", onScrollBake);
        ensureBakes(false);
      }
    }, { passive: true });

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
      if (hazeImg) hazeImg.src = src;
    }
    loadSilhouette(Orra.state ? Orra.state.get().colour : "clay");
    document.addEventListener("orra:variant", function (e) { loadSilhouette(e.detail.colour); });
    yield;

    /* ---------- settled snow: heightfield piles ----------
       Per-column heights with angle-of-repose relaxation (Fearing's
       fallen-snow model at 1D cost): dome profile, blue-grey front,
       soft contact shadow, crest lumpiness. Piles grow by deposit
       while it snows, slump and grey as they melt at the crossing.
       Cap/shoulder piles live in frost-pattern space so they ride the
       bottle's tilt; the Cold-word pile is drawn in screen space. */
    function mkPile(cols, x0, x1, baseFn, weightFn, maxH, repose) {
      var rnd = mkRng(1000 + cols * 37 + (x0 | 0));
      var p = { cols: cols, x0: x0, x1: x1, maxH: maxH, repose: repose,
                h: new Float32Array(cols), base: new Float32Array(cols),
                weight: new Float32Array(cols), crest: new Float32Array(cols) };
      for (var i = 0; i < cols; i++) {
        var t = cols === 1 ? 0.5 : i / (cols - 1);
        var x = x0 + (x1 - x0) * t;
        p.base[i] = baseFn(x, t);
        p.weight[i] = weightFn(x, t);
        p.crest[i] = (rnd() - 0.5) * 2.2;
      }
      return p;
    }
    var capPile = mkPile(30, 204, 456,
      function (x) { return 57 + 13 * Math.pow(Math.abs((x - 330) / 126), 2.4); },
      function (x, t) { return Math.pow(Math.sin(Math.PI * clampN(t, 0.02, 0.98)), 0.62); },
      34, 0.85);
    var shPileL = mkPile(16, 152, 230,
      function (x, t) { return 328 - t * 74; },
      function (x, t) { return Math.sin(Math.PI * (0.12 + t * 0.72)); },
      11, 0.6);
    var shPileR = mkPile(16, 430, 508,
      function (x, t) { return 254 + t * 74; },
      function (x, t) { return Math.sin(Math.PI * (0.88 - t * 0.72)); },
      11, 0.6);
    var bottlePiles = [capPile, shPileL, shPileR];
    yield;
    var pileLevel = 0; /* 0..1 accumulated depth, chases frost amount */
    function relaxPile(p, reposeScale) {
      var dx = (p.x1 - p.x0) / Math.max(1, p.cols - 1);
      var maxDiff = dx * p.repose * reposeScale, pass, i;
      for (pass = 0; pass < 3; pass++) {
        for (i = 0; i < p.cols - 1; i++) {
          /* surface slope, so piles on the shoulder slope behave */
          var s0 = p.base[i] - p.h[i], s1 = p.base[i + 1] - p.h[i + 1];
          var diff = s1 - s0;
          if (diff > maxDiff) {
            var move = (diff - maxDiff) * 0.28;
            p.h[i] = Math.max(0, p.h[i] - move);
            p.h[i + 1] += move;
          } else if (diff < -maxDiff) {
            var move2 = (-diff - maxDiff) * 0.28;
            p.h[i + 1] = Math.max(0, p.h[i + 1] - move2);
            p.h[i] += move2;
          }
        }
        /* edges taper to nothing: repose against a virtual zero column */
        p.h[0] = Math.min(p.h[0], maxDiff * 1.15);
        p.h[p.cols - 1] = Math.min(p.h[p.cols - 1], maxDiff * 1.15);
      }
    }
    function updatePile(p, dt, level, melting) {
      var growK = 1 - Math.exp(-dt / 1.6);
      var meltK = 1 - Math.exp(-dt / 0.65);
      for (var i = 0; i < p.cols; i++) {
        var target = p.maxH * level * p.weight[i];
        p.h[i] += (target - p.h[i]) * (target > p.h[i] ? growK : meltK);
        if (p.h[i] < 0.01) p.h[i] = 0;
      }
      relaxPile(p, melting ? 0.42 : 1);
    }
    function drawPile(c, p, wet, alpha) {
      var i, x, y, minY = 1e9, maxBase = -1e9, any = false;
      for (i = 0; i < p.cols; i++) {
        if (p.h[i] > 0.4) any = true;
        minY = Math.min(minY, p.base[i] - p.h[i]);
        maxBase = Math.max(maxBase, p.base[i]);
      }
      if (!any || alpha <= 0.01) return;
      function path(dy) {
        c.beginPath();
        for (i = 0; i < p.cols; i++) {
          x = p.x0 + (p.x1 - p.x0) * (p.cols === 1 ? 0.5 : i / (p.cols - 1));
          y = p.base[i] - p.h[i] + p.crest[i] * Math.min(1, p.h[i] / 6) + dy;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        for (i = p.cols - 1; i >= 0; i--) {
          x = p.x0 + (p.x1 - p.x0) * (p.cols === 1 ? 0.5 : i / (p.cols - 1));
          c.lineTo(x, p.base[i] + 4 + dy);
        }
        c.closePath();
      }
      /* soft contact shadow where snow meets the bottle/word */
      c.globalAlpha = alpha;
      path(3.2);
      c.fillStyle = "rgba(64,92,134,0.18)";
      c.fill();
      path(0);
      var g = c.createLinearGradient(0, minY, 0, maxBase + 4);
      if (wet > 0.05) {
        g.addColorStop(0, "rgba(238,246,252,0.96)");
        g.addColorStop(0.55, "rgba(203,220,238,0.96)");
        g.addColorStop(1, "rgba(164,188,218,0.96)");
      } else {
        g.addColorStop(0, "rgba(252,254,255,0.98)");
        g.addColorStop(0.45, "rgba(224,237,250,0.97)");
        g.addColorStop(1, "rgba(172,199,231,0.97)");
      }
      c.fillStyle = g; c.fill();
      /* bright crest line catching the sky */
      var maxHNow = 0;
      for (i = 0; i < p.cols; i++) maxHNow = Math.max(maxHNow, p.h[i]);
      c.beginPath();
      var pen = false;
      for (i = 0; i < p.cols; i++) {
        if (p.h[i] < maxHNow * 0.22) { pen = false; continue; }
        x = p.x0 + (p.x1 - p.x0) * (p.cols === 1 ? 0.5 : i / (p.cols - 1));
        y = p.base[i] - p.h[i] + p.crest[i] * Math.min(1, p.h[i] / 6);
        if (!pen) { c.moveTo(x, y); pen = true; } else c.lineTo(x, y);
      }
      c.strokeStyle = "rgba(255,255,255,0.38)";
      c.lineWidth = 2.0; c.lineCap = "round"; c.stroke();
      c.globalAlpha = 1;
    }

    /* ---------- meltwater drips ----------
       Beaded, wandering, tapering runs: the frost clears in a channel
       where water has run, a dark refraction edge sits beside a bright
       highlight, and the head is a bead with a specular dot — not a
       straight white rain line. Progress is scrubbed by wet amount. */
    var drips = [];
    (function () {
      var rnd = mkRng(13579);
      for (var i = 0; i < 22; i++) {
        var x0 = 182 + rnd() * 296, y0 = 200 + rnd() * 520;
        var len = 280 + rnd() * 520, phase = rnd() * 6.28, drift = (rnd() - 0.5) * 26;
        var pts = [], steps = Math.round(len / 24), s;
        for (s = 0; s <= steps; s++) {
          var t = s / steps;
          pts.push([x0 + Math.sin(phase + t * 5.2) * 5.5 * t + drift * t, y0 + len * t]);
        }
        drips.push({ pts: pts, w: 2.1 + rnd() * 2.5, delay: rnd() * 0.38 });
      }
    })();
    yield;
    function drawDrips(c, wet) {
      var i, s;
      /* pass 1: clear the frost channel where water ran */
      c.globalCompositeOperation = "destination-out";
      c.lineCap = "round";
      drips.forEach(function (d) {
        var p = clamp01(wet * 1.45 - d.delay);
        if (p <= 0.01) return;
        var upto = Math.max(1, Math.round(p * (d.pts.length - 1)));
        c.strokeStyle = "rgba(0,0,0," + (0.42 * wet).toFixed(3) + ")";
        c.lineWidth = d.w * 2.5;
        c.beginPath(); c.moveTo(d.pts[0][0], d.pts[0][1]);
        for (s = 1; s <= upto; s++) c.lineTo(d.pts[s][0], d.pts[s][1]);
        c.stroke();
      });
      /* pass 2: the water itself — refraction edge, body, highlight, bead */
      c.globalCompositeOperation = "source-over";
      drips.forEach(function (d) {
        var p = clamp01(wet * 1.45 - d.delay);
        if (p <= 0.01) return;
        var upto = Math.max(1, Math.round(p * (d.pts.length - 1)));
        for (s = 1; s <= upto; s++) {
          var t = s / (d.pts.length - 1);
          var a = wet * (0.06 + 0.20 * t);
          var wSeg = d.w * (0.5 + 0.55 * t);
          c.strokeStyle = "rgba(24,44,74," + (a * 0.55).toFixed(3) + ")";
          c.lineWidth = wSeg * 0.85;
          c.beginPath();
          c.moveTo(d.pts[s - 1][0] + d.w * 0.95, d.pts[s - 1][1]);
          c.lineTo(d.pts[s][0] + d.w * 0.95, d.pts[s][1]); c.stroke();
          c.strokeStyle = "rgba(214,238,255," + a.toFixed(3) + ")";
          c.lineWidth = wSeg;
          c.beginPath();
          c.moveTo(d.pts[s - 1][0], d.pts[s - 1][1]);
          c.lineTo(d.pts[s][0], d.pts[s][1]); c.stroke();
          c.strokeStyle = "rgba(255,255,255," + (a * 0.85).toFixed(3) + ")";
          c.lineWidth = Math.max(0.6, wSeg * 0.34);
          c.beginPath();
          c.moveTo(d.pts[s - 1][0] - d.w * 0.34, d.pts[s - 1][1]);
          c.lineTo(d.pts[s][0] - d.w * 0.34, d.pts[s][1]); c.stroke();
        }
        /* bead head: wobbles as it runs, specular dot upper-left */
        var head = d.pts[upto];
        var wob = 1 + Math.sin(p * 22 + d.delay * 40) * 0.10;
        var rx = d.w * 1.18 * wob, ry = d.w * 1.55 / wob;
        c.fillStyle = "rgba(222,241,255," + (0.38 * wet).toFixed(3) + ")";
        c.beginPath(); c.ellipse(head[0], head[1] + ry * 0.4, rx, ry, 0, 0, 6.283); c.fill();
        c.strokeStyle = "rgba(24,44,74," + (0.28 * wet).toFixed(3) + ")";
        c.lineWidth = 1;
        c.beginPath(); c.ellipse(head[0], head[1] + ry * 0.4, rx, ry, 0, 0.25, 2.7); c.stroke();
        c.fillStyle = "rgba(255,255,255," + (0.9 * wet).toFixed(3) + ")";
        c.beginPath();
        c.arc(head[0] - rx * 0.36, head[1] - ry * 0.28, Math.max(0.7, d.w * 0.30), 0, 6.283);
        c.fill();
        /* satellite beads left behind on the run */
        for (s = 3; s < upto; s += 4) {
          c.fillStyle = "rgba(228,244,255," + (0.34 * wet).toFixed(3) + ")";
          c.beginPath();
          c.ellipse(d.pts[s][0], d.pts[s][1], d.w * 0.62, d.w * 0.85, 0, 0, 6.283);
          c.fill();
        }
      });
      void i;
    }

    var lastFrostKey = "";
    var frostTemp = document.createElement("canvas");
    frostTemp.width = FW; frostTemp.height = FH;
    yield;
    function compositeFrostStage(c, idx, alpha) {
      var tc = frostTemp.getContext("2d");
      tc.globalCompositeOperation = "source-over";
      tc.globalAlpha = 1;
      tc.clearRect(0, 0, FW, FH);
      tc.drawImage(frostPattern, 0, 0);
      tc.globalCompositeOperation = "destination-in";
      tc.drawImage(frostStages[idx], 0, 0, FW, FH);
      tc.globalCompositeOperation = "source-over";
      c.globalAlpha = alpha;
      c.drawImage(frostTemp, 0, 0);
      c.globalAlpha = 1;
    }
    function drawFrost(amount, wet) {
      if (!frostCanvas) return;
      if (reduced.matches) { /* static end state: piles at full depth */
        pileLevel = amount;
        bottlePiles.forEach(function (p) {
          for (var i = 0; i < p.cols; i++) p.h[i] = p.maxH * amount * p.weight[i];
          relaxPile(p, 1);
        });
      }
      var pileKey = Math.round((capPile.h[15] + shPileL.h[8] + shPileR.h[8]) * 1.2);
      var key = Math.round(amount * 90) + "/" + Math.round(wet * 60) + "/" + pileKey +
                "/" + (silhouette ? 1 : 0);
      if (key === lastFrostKey) return;
      lastFrostKey = key;
      var c = frostCanvas.getContext("2d");
      c.clearRect(0, 0, FW, FH);
      if (amount <= 0.003 && wet <= 0.003) return;
      ensureBakes(true);
      if (amount > 0.003 && frostPattern) {
        if (amount <= 0.2) {
          compositeFrostStage(c, 0, sstep(0.01, 0.2, amount));
        } else {
          var pos = Math.min(3.999, (amount - 0.2) / 0.2);
          var i0 = Math.floor(pos), frac = pos - i0;
          compositeFrostStage(c, i0, 1);
          if (frac > 0.01) compositeFrostStage(c, i0 + 1, frac);
        }
      }
      if (wet > 0.01) drawDrips(c, wet);
      if (silhouette) {
        c.globalCompositeOperation = "destination-in";
        c.drawImage(silhouette, 0, 0, FW, FH);
        c.globalCompositeOperation = "source-over";
      }
      /* settled snow last: it sits on top, outside the silhouette */
      if (amount > 0.003) {
        var pa = clamp01(amount * 2.4);
        bottlePiles.forEach(function (p) { drawPile(c, p, wet, pa); });
      }
    }

    /* ---------- snow sprites: soft irregular aggregate clumps ----------
       Real falling snow is mostly out-of-focus irregular puffballs, not
       crystals (research §1). No star sprite anywhere: each sprite is
       5-8 overlapping soft lobes with an asymmetric silhouette and a
       denser core, blur baked in. Far = dim blue-white atmosphere,
       mid = subject-plane clumps (3 variants), near = huge feathered
       lens flakes at low alpha. */
    function clumpSprite(seed, size, soft, tint) {
      var s = document.createElement("canvas"); s.width = s.height = size;
      var c = s.getContext("2d"), rnd = mkRng(seed);
      var cx = size / 2, cy = size / 2, i;
      var lobes = 5 + Math.floor(rnd() * 4);
      for (i = 0; i < lobes; i++) {
        var ang = rnd() * 6.283, dist = Math.pow(rnd(), 0.7) * size * 0.20;
        var bx = cx + Math.cos(ang) * dist, by = cy + Math.sin(ang) * dist * 0.9;
        var br = size * (0.16 + rnd() * 0.17);
        var core = (0.34 + rnd() * 0.30) * (1 - soft * 0.45);
        var g = c.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, "rgba(" + tint + "," + core.toFixed(3) + ")");
        g.addColorStop(0.45 + soft * 0.2, "rgba(" + tint + "," + (core * 0.42).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + tint + ",0)");
        c.fillStyle = g;
        c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
      }
      /* denser heart, slightly off-centre so silhouettes differ */
      var hx = cx + (rnd() - 0.5) * size * 0.1, hy = cy + (rnd() - 0.5) * size * 0.1;
      var hg = c.createRadialGradient(hx, hy, 0, hx, hy, size * (0.30 + soft * 0.14));
      hg.addColorStop(0, "rgba(" + tint + "," + (0.80 - soft * 0.42).toFixed(3) + ")");
      hg.addColorStop(0.55, "rgba(" + tint + "," + (0.30 - soft * 0.16).toFixed(3) + ")");
      hg.addColorStop(1, "rgba(" + tint + ",0)");
      c.fillStyle = hg;
      c.beginPath(); c.arc(hx, hy, size * (0.30 + soft * 0.14), 0, 6.283); c.fill();
      if (soft < 0.5) { /* one brighter facet speck on subject flakes */
        c.fillStyle = "rgba(255,255,255,0.5)";
        c.beginPath();
        c.arc(hx + (rnd() - 0.5) * size * 0.22, hy + (rnd() - 0.5) * size * 0.22,
              size * 0.035, 0, 6.283);
        c.fill();
      }
      return s;
    }
    /* volumetric steam puff: clustered noise blobs, denser core,
       ragged edge — two tints so it warms as the chapter turns hot */
    function* puffSprite(warm) {
      var S = 160;
      var s = document.createElement("canvas"); s.width = s.height = S;
      var c = s.getContext("2d");
      var seed = warm ? 424243 : 171717;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      var rgb = warm ? "255,238,220" : "214,230,242";
      for (var i = 0; i < 96; i++) {
        var ang = rnd() * 6.283, dist = Math.pow(rnd(), 0.62) * S * 0.3;
        var bx = S / 2 + Math.cos(ang) * dist;
        var by = S / 2 + Math.sin(ang) * dist * 0.86;
        var br = S * (0.07 + rnd() * 0.13) * (1 - dist / (S * 0.62));
        if (br < 3) continue;
        var a = 0.055 + rnd() * 0.095;
        var g = c.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, "rgba(" + rgb + "," + a.toFixed(3) + ")");
        g.addColorStop(0.62, "rgba(" + rgb + "," + (a * 0.45).toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + rgb + ",0)");
        c.fillStyle = g;
        c.beginPath(); c.arc(bx, by, br, 0, 6.283); c.fill();
        if ((i & 15) === 15) yield;
      }
      /* denser heart so the puff has a body, not just haze */
      var hg = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.3);
      hg.addColorStop(0, "rgba(" + rgb + ",0.36)");
      hg.addColorStop(0.6, "rgba(" + rgb + ",0.15)");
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
    var sprFar = clumpSprite(1113, 48, 0.72, "226,239,255"); yield;
    var sprMid = [clumpSprite(2123, 64, 0.30, "250,252,255")]; yield;
    sprMid.push(clumpSprite(3137, 64, 0.38, "247,251,255")); yield;
    sprMid.push(clumpSprite(4159, 64, 0.26, "252,253,255")); yield;
    var sprNear = clumpSprite(5171, 128, 1.0, "240,248,255"); yield;
    var puffCool = yield* puffSprite(false); yield;
    var puffWarm = yield* puffSprite(true); yield;
    var bubbles = [], puffs = [];

    /* ---------- falling snow: three depth layers, meander motion ----------
       Far: dense, tiny, dim, on a canvas BEHIND the stage bottle.
       Mid: subject-plane clumps in front of the bottle, under copy.
       Near: rare huge blurred lens flakes on a front canvas (which also
       carries settled snow on the Cold word). Motion is flutter/tumble
       meander in a spatial wind field — sway and fall speed are coupled
       through one phase, apparent width breathes as flakes tumble, size
       and speed are decorrelated, pointer displaces air (no vortex). */
    var backCanvas = document.createElement("canvas");
    backCanvas.id = "weather-back"; backCanvas.setAttribute("aria-hidden", "true");
    var frontCanvas = document.createElement("canvas");
    frontCanvas.id = "weather-front"; frontCanvas.setAttribute("aria-hidden", "true");
    canvas.parentNode.insertBefore(backCanvas, canvas);
    canvas.parentNode.insertBefore(frontCanvas, canvas.nextSibling);
    var bctx = backCanvas.getContext("2d"), fctx = frontCanvas.getContext("2d");
    yield;
    function sizeSnowCanvases() {
      [backCanvas, frontCanvas].forEach(function (cv) {
        cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
        cv.style.width = W + "px"; cv.style.height = H + "px";
      });
      buildFlakes();
      if (sfReady && sfPortrait !== (H > W)) queueScreenFrost(false);
      wordRuns = null; /* word geometry may have changed */
    }

    var LAYERS = {
      far:  { size: [2.0, 4.6], alpha: [0.22, 0.52], vy: [25, 52],
              sway: [5, 15], period: [2.0, 4.0], windK: 0.55, push: 14 },
      mid:  { size: [5.0, 12.0], alpha: [0.55, 0.95], vy: [50, 112],
              sway: [13, 33], period: [1.4, 3.0], windK: 1.0, push: 34 },
      near: { size: [26, 66], alpha: [0.09, 0.27], vy: [135, 250],
              sway: [18, 42], period: [1.0, 2.2], windK: 1.35, push: 60 }
    };
    function layerCounts() {
      var k = clampN((W * H) / 1296000, 0.5, 1.12);
      return { far: Math.round(clampN(170 * k, 80, 192)),
               mid: Math.round(clampN(70 * k, 34, 80)),
               near: Math.round(clampN(7 * k, 4, 8)) };
    }
    var snowPools = { far: [], mid: [], near: [] };
    function resetFlake(f, anywhere) {
      var L = LAYERS[f.layer], r = Math.random;
      var sizeT = f.layer === "mid" ? Math.pow(r(), 1.55) : r();
      f.size = L.size[0] + (L.size[1] - L.size[0]) * sizeT;
      f.alpha = L.alpha[0] + (L.alpha[1] - L.alpha[0]) * r();
      f.vy = L.vy[0] + (L.vy[1] - L.vy[0]) * r();
      f.swayVel = L.sway[0] + (L.sway[1] - L.sway[0]) * r();
      f.phase = r() * 6.283;
      f.phaseSpeed = 6.283 / (L.period[0] + (L.period[1] - L.period[0]) * r());
      f.tumble = r() * 6.283;
      f.tumbleSpeed = (0.6 + r() * 1.1) * (r() < 0.5 ? -1 : 1);
      f.gate = r();            /* intensity threshold: fades, never pops */
      f.fade = anywhere ? 1 : 0;
      f.px = 0; f.py = 0;
      f.spr = f.layer === "far" ? sprFar
            : f.layer === "near" ? sprNear
            : sprMid[(r() * 3) | 0];
      f.x = r() * W;
      f.y = anywhere ? r() * H : -f.size - 6;
      return f;
    }
    function buildFlakes() {
      var counts = layerCounts();
      ["far", "mid", "near"].forEach(function (name) {
        var pool = snowPools[name];
        while (pool.length < counts[name])
          pool.push(resetFlake({ layer: name }, true));
        pool.length = counts[name];
      });
    }
    buildFlakes();
    yield;
    sizeSnowCanvases();
    yield;

    /* bubble sprite: refractive rim, specular dot, faint body —
       pre-rendered once, drawn at three depth scales */
    function bubbleSprite() {
      var S = 72, s = document.createElement("canvas");
      s.width = s.height = S;
      var c = s.getContext("2d"), cx = S / 2, r = S * 0.42;
      var body = c.createRadialGradient(cx - r * 0.35, cx - r * 0.4, r * 0.1, cx, cx, r);
      body.addColorStop(0, "rgba(220,245,255,0.05)");
      body.addColorStop(0.72, "rgba(190,232,255,0.06)");
      body.addColorStop(0.92, "rgba(205,240,255,0.34)");
      body.addColorStop(1, "rgba(225,248,255,0)");
      c.fillStyle = body;
      c.beginPath(); c.arc(cx, cx, r, 0, 6.283); c.fill();
      c.strokeStyle = "rgba(215,244,255,0.75)"; c.lineWidth = 1.6;
      c.beginPath(); c.arc(cx, cx, r * 0.97, 0, 6.283); c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = 3;
      c.lineCap = "round";
      c.beginPath(); c.arc(cx, cx, r * 0.84, Math.PI * 0.98, Math.PI * 1.5); c.stroke();
      c.strokeStyle = "rgba(170,225,255,0.55)"; c.lineWidth = 2.2;
      c.beginPath(); c.arc(cx, cx, r * 0.86, Math.PI * 0.08, Math.PI * 0.38); c.stroke();
      var dot = c.createRadialGradient(cx - r * 0.42, cx - r * 0.48, 0, cx - r * 0.42, cx - r * 0.48, r * 0.3);
      dot.addColorStop(0, "rgba(255,255,255,0.95)");
      dot.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = dot;
      c.beginPath(); c.arc(cx - r * 0.42, cx - r * 0.48, r * 0.3, 0, 6.283); c.fill();
      return s;
    }
    var bubbleSpr = bubbleSprite();
    yield;
    /* caustic light network tile: periodic warped-sine ridges, so it
       tiles seamlessly at any scale on bottle + field (heat.css) */
    function* causticsGen() {
      var S = 256, s = document.createElement("canvas");
      s.width = s.height = S;
      var c = s.getContext("2d");
      var img = c.createImageData(S, S), d = img.data;
      yield;
      for (var y = 0; y < S; y++) {
        if ((y & 7) === 0) yield;
        for (var x = 0; x < S; x++) {
          var px = x / S * 6.283, py = y / S * 6.283;
          var v = Math.sin(px * 3 + Math.sin(py * 2) * 1.6) +
                  Math.sin(py * 4 + Math.sin(px * 3) * 1.4) +
                  Math.sin((px + py) * 2 + Math.sin(px * 5 - py * 2) * 1.1);
          var ridge = Math.pow(Math.max(0, 1 - Math.abs(v) / 2.6), 7);
          var ridge2 = Math.pow(Math.max(0, 1 - Math.abs(
            Math.sin(px * 6 - Math.sin(py * 5) * 1.8) +
            Math.sin(py * 5 + Math.sin(px * 4) * 1.5)) / 1.9), 9);
          var a = Math.min(1, ridge * 0.95 + ridge2 * 0.55);
          var idx = (y * S + x) * 4;
          d[idx] = 190; d[idx + 1] = 238; d[idx + 2] = 255;
          d[idx + 3] = Math.round(a * 235);
        }
      }
      yield* putBanded(c, img, S, S, 4);
      yield; /* toDataURL encode is its own step, never stacked */
      document.documentElement.style.setProperty(
        "--caustics-url", "url(" + s.toDataURL("image/png") + ")");
    }
    /* bubbles in three depth layers; near ones pass IN FRONT of the
       bottle (no exclusion channel — the bottle is submerged) */
    function newBubble(anywhere) {
      var roll = Math.random();
      var depth = roll < 0.5 ? 0 : roll < 0.85 ? 1 : 2; /* far/mid/near */
      var r = depth === 0 ? 1 + Math.random() * 1.8
            : depth === 1 ? 2.4 + Math.random() * 2.6
            : 5 + Math.random() * 4.5;
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : H + 16,
        r: r, depth: depth,
        vy: (depth === 0 ? 20 : depth === 1 ? 42 : 68) + Math.random() * 34,
        wob: Math.random() * 6.28,
        wobAmp: 6 + depth * 7
      };
    }
    for (var i = 0; i < 84; i++) bubbles.push(newBubble(true));
    yield;

    /* Cold-word settled snow: sample the real glyph tops once, then run
       a heightfield pile per letter run so snow sits only where the
       letterforms can actually hold it. */
    var wordRuns = null, wordRect = null, wordRectAt = 0;
    function buildWordRuns() {
      if (!coldWord) return;
      var r = coldWord.getBoundingClientRect();
      if (r.width < 40 || r.height < 20) return;
      var cs = window.getComputedStyle(coldWord);
      var scale = Math.min(1, 900 / r.width);
      var cv = document.createElement("canvas");
      cv.width = Math.max(2, Math.round(r.width * scale));
      cv.height = Math.max(2, Math.round(r.height * scale));
      var c = cv.getContext("2d");
      var fs = parseFloat(cs.fontSize) * scale;
      c.font = cs.fontWeight + " " + fs + "px " + cs.fontFamily;
      c.textBaseline = "alphabetic";
      var m = c.measureText("Cold");
      var asc = m.actualBoundingBoxAscent || fs * 0.72;
      var desc = m.actualBoundingBoxDescent || 0;
      var baseline = (cv.height - (asc + desc)) / 2 + asc + fs * 0.015;
      c.fillStyle = "#fff";
      c.fillText("Cold", 0, baseline);
      var data;
      try { data = c.getImageData(0, 0, cv.width, cv.height).data; }
      catch (e) { return; }
      var step = 3, tops = [], x, y;
      for (x = 0; x < cv.width; x += step) {
        var top = -1;
        for (y = 0; y < cv.height; y++) {
          if (data[(y * cv.width + x) * 4 + 3] > 40) { top = y; break; }
        }
        tops.push(top < 0 ? -1 : top / cv.height);
      }
      var runs = [], cur = null;
      for (i = 0; i < tops.length; i++) {
        var t = tops[i];
        var jump = cur && t >= 0 && Math.abs(t - cur.tops[cur.tops.length - 1]) > 0.17;
        if (t < 0 || jump) {
          if (cur && cur.tops.length >= 3) runs.push(cur);
          cur = null;
          if (t < 0) continue;
        }
        if (!cur) cur = { start: i, tops: [] };
        cur.tops.push(t);
      }
      if (cur && cur.tops.length >= 3) runs.push(cur);
      runs = runs.filter(function (run) {
        var m = 0; run.tops.forEach(function (t) { m += t; });
        return m / run.tops.length < 0.45;
      });
      wordRuns = runs.map(function (run) {
        var cols = run.tops.length;
        var x0f = (run.start * step) / cv.width;
        var x1f = ((run.start + cols - 1) * step) / cv.width;
        var p = mkPile(cols, x0f, x1f,
          function (fx, tt) { return run.tops[Math.round(tt * (cols - 1))]; },
          function (fx, tt) { return Math.pow(Math.sin(Math.PI * clampN(tt, 0.03, 0.97)), 0.5); },
          0.082, 3.2);
        p.frac = true;
        return p;
      });
    }
    if (document.fonts && document.fonts.ready)
      document.fonts.ready.then(function () { wordRuns = null; });

    var bottleRect = null, surfAt = 0;
    function refreshSurfaces(t) {
      if (t - surfAt < 110 && bottleRect) return;
      surfAt = t;
      bottleRect = stageBottle ? stageBottle.getBoundingClientRect() : null;
      wordRect = coldWord ? coldWord.getBoundingClientRect() : null;
      if (!wordRuns && wordRect && wordRect.top < H && wordRect.bottom > 0)
        buildWordRuns();
    }
    function deposit(pile, fracX, amt) {
      var idx = Math.round(clampN(fracX, 0, 1) * (pile.cols - 1));
      pile.h[idx] = Math.min(pile.maxH * 1.12, pile.h[idx] + amt);
      if (idx > 0) pile.h[idx - 1] += amt * 0.35;
      if (idx < pile.cols - 1) pile.h[idx + 1] += amt * 0.35;
    }
    /* mid flakes landing on cap / shoulders / word join the piles */
    function tryLand(f, prevY) {
      if (bottleRect && bottleRect.width > 40) {
        var r = bottleRect, fx = (f.x - r.left) / r.width;
        if (fx > 0.315 && fx < 0.685) {
          var capY = r.top + r.height * 0.040 - capPile.h[15] * (r.width / FW);
          if (prevY < capY && f.y >= capY) {
            deposit(capPile, (fx - 0.315) / 0.37, 0.55);
            return true;
          }
        } else if (fx > 0.20 && fx < 0.315) {
          var shY = r.top + r.height * (0.232 - (fx - 0.20) / 0.115 * 0.062);
          if (prevY < shY && f.y >= shY) {
            deposit(shPileL, (fx - 0.23) / 0.12, 0.4);
            return true;
          }
        } else if (fx > 0.685 && fx < 0.80) {
          var shY2 = r.top + r.height * (0.170 + (fx - 0.685) / 0.115 * 0.062);
          if (prevY < shY2 && f.y >= shY2) {
            deposit(shPileR, (fx - 0.65) / 0.12, 0.4);
            return true;
          }
        }
      }
      if (wordRect && wordRuns && wordRect.top < H && wordRect.bottom > 0) {
        var wx = (f.x - wordRect.left) / wordRect.width;
        for (var k = 0; k < wordRuns.length; k++) {
          var run = wordRuns[k];
          if (wx < run.x0 || wx > run.x1) continue;
          var col = Math.round((wx - run.x0) / Math.max(0.001, run.x1 - run.x0) * (run.cols - 1));
          var topY = wordRect.top + (run.base[col] - run.h[col]) * wordRect.height;
          if (prevY < topY && f.y >= topY) {
            deposit(run, (wx - run.x0) / Math.max(0.001, run.x1 - run.x0), 0.006);
            return true;
          }
        }
      }
      return false;
    }
    function drawWordPiles(wet) {
      if (!wordRect || !wordRuns) return;
      if (wordRect.bottom < 0 || wordRect.top > H) return;
      fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      wordRuns.forEach(function (run) {
        /* drawPile works in absolute coords: map fractions to screen */
        var p = { cols: run.cols,
                  x0: wordRect.left + run.x0 * wordRect.width,
                  x1: wordRect.left + run.x1 * wordRect.width,
                  h: run.h, crest: run.crest, base: run._screenBase };
        if (!p.base || p.base.length !== run.cols) p.base = new Float32Array(run.cols);
        for (var i = 0; i < run.cols; i++)
          p.base[i] = wordRect.top + run.base[i] * wordRect.height;
        run._screenBase = p.base;
        /* heights are stored as fractions of word height */
        var saved = run.h, scaled = run._scaledH;
        if (!scaled || scaled.length !== run.cols) scaled = new Float32Array(run.cols);
        for (i = 0; i < run.cols; i++) scaled[i] = saved[i] * wordRect.height;
        run._scaledH = scaled;
        p.h = scaled;
        drawPile(fctx, p, wet, 1);
      });
    }
    function updateWordPiles(dt, level, melting) {
      if (!wordRuns) return;
      wordRuns.forEach(function (run) { updatePile(run, dt, level, melting); });
    }
    function setWordPilesStatic(level) {
      refreshSurfaces(performance.now());
      if (!wordRuns) buildWordRuns();
      if (!wordRuns) return;
      wordRuns.forEach(function (run) {
        for (var i = 0; i < run.cols; i++)
          run.h[i] = run.maxH * level * run.weight[i];
        relaxPile(run, 1);
      });
      fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      fctx.clearRect(0, 0, W, H);
      drawWordPiles(0);
    }

    var snowWasActive = false;
    function stepSnow(dt, t, snowI, frostAmt, wetAmt, dtPile) {
      var active = snowI > 0.008 || frostAmt > 0.02;
      if (!active) {
        if (snowWasActive) {
          backCanvas.style.visibility = "hidden";
          frontCanvas.style.visibility = "hidden";
          snowWasActive = false;
          bctx.setTransform(DPR, 0, 0, DPR, 0, 0); bctx.clearRect(0, 0, W, H);
          fctx.setTransform(DPR, 0, 0, DPR, 0, 0); fctx.clearRect(0, 0, W, H);
        }
        return;
      }
      if (!snowWasActive) {
        backCanvas.style.visibility = "visible";
        frontCanvas.style.visibility = "visible";
      }
      snowWasActive = true;
      refreshSurfaces(t);
      /* pile accumulation chases frost; melt slumps fast at the crossing */
      var melting = wetAmt > 0.03 || frostAmt < pileLevel - 0.02;
      var dp = dtPile || dt;
      if (frostAmt > pileLevel)
        pileLevel += (frostAmt - pileLevel) * (1 - Math.exp(-dp / 1.4));
      else
        pileLevel += (frostAmt - pileLevel) * (1 - Math.exp(-dp / 0.8));
      bottlePiles.forEach(function (p) { updatePile(p, dp, pileLevel, melting); });
      updateWordPiles(dp, pileLevel, melting);

      bctx.setTransform(DPR, 0, 0, DPR, 0, 0); bctx.clearRect(0, 0, W, H);
      fctx.setTransform(DPR, 0, 0, DPR, 0, 0); fctx.clearRect(0, 0, W, H);
      if (frostAmt > 0.02) drawWordPiles(wetAmt);
      if (snowI <= 0.008) return;

      /* wandering base wind + spatial field: gusts travel, neighbours
         move similarly but never identically */
      var windBase = 13 * Math.sin(t * 0.00021) + 9 * Math.sin(t * 0.000077 + 1.7);
      var meltShrink = 0.62 + 0.38 * snowI;
      ["far", "mid", "near"].forEach(function (name) {
        var L = LAYERS[name];
        var c = name === "far" ? bctx : name === "near" ? fctx : ctx;
        var pool = snowPools[name];
        for (var i = 0; i < pool.length; i++) {
          var f = pool[i];
          f.phase += dt * f.phaseSpeed;
          f.tumble += dt * f.tumbleSpeed;
          if (f.fade < 1) f.fade = Math.min(1, f.fade + dt / 0.55);
          /* flutter coupling: sliding sideways = catching air = slower
             fall; tipping edge-on = a little drop */
          var vyEff = Math.max(7, f.vy * (1 + 0.36 * Math.sin(f.phase + 1.2)));
          var wind = windBase + 13 * Math.sin(0.0016 * f.x + 0.00021 * t)
                   + 8 * Math.sin(0.0023 * f.y - 0.00017 * t);
          /* pointer displaces air radially, depth-scaled; no vortex */
          if (pointer.fine) {
            var dx = f.x - pointer.x, dy = f.y - pointer.y;
            var d2 = dx * dx + dy * dy;
            if (d2 < 14400 && d2 > 4) {
              var d = Math.sqrt(d2);
              var push = (1 - d / 120) * L.push;
              f.px += dx / d * push * dt * 3.2;
              f.py += dy / d * push * dt * 2.0;
            }
          }
          var decay = Math.exp(-dt * 2.3);
          f.px *= decay; f.py *= decay;
          var prevY = f.y;
          f.y += (vyEff + f.py) * dt;
          f.x += (Math.cos(f.phase) * f.swayVel + wind * L.windK + f.px) * dt;
          if (f.y > H + f.size + 8 || f.x > W + 70 || f.x < -70) {
            resetFlake(f, false);
            continue;
          }
          if (name === "mid" && snowI > 0.25 && tryLand(f, prevY)) {
            resetFlake(f, false);
            continue;
          }
          var a = f.alpha * f.fade * sstep(f.gate - 0.28, f.gate + 0.05, snowI);
          if (a <= 0.004) continue;
          var tumbleK = Math.abs(Math.cos(f.tumble));
          var wdt = f.size * meltShrink * (0.62 + 0.38 * tumbleK);
          var hgt = f.size * meltShrink * (name === "near" ? 1.24 : 1.02);
          c.globalAlpha = a * (0.78 + 0.22 * tumbleK);
          c.drawImage(f.spr, f.x - wdt / 2, f.y - hgt / 2, wdt, hgt);
        }
        c.globalAlpha = 1;
      });
    }

    function growOf(sec, vh) {
      var r = sec.getBoundingClientRect();
      return clamp01((vh * 0.84 - r.top) / (vh * 1.02));
    }
    /* pass 8: chapter presence = entered AND not yet left. growOf alone
       stayed 1 forever past a section, so SEALED was still 0.52 at the
       HELD stop; presence is ~0 there and ramps sequenced between
       chapters instead of stacking every weather at once. */
    function presenceOf(sec, vh) {
      var r = sec.getBoundingClientRect();
      var grow = clamp01((vh * 0.84 - r.top) / (vh * 1.02));
      var leave = smooth(r.bottom / vh, 0.30, 0.92);
      return grow * leave;
    }
    var lastChill = -1, lastMelt = -1, spawnAcc = 0, hazePhase = 0, lastScreenFrost = -1;
    var steamDir = 1, lastShadowP = -1, lastFilterKey = "", frameCount = 0;
    var amounts = { cold: 0, hot: 0, sealed: 0, frost: 0, steam: 0, trans: 0,
                    screenFrost: 0, haze: 0, bend: 0, sealedFx: 0, hotFx: 0 };
    /* Pass 11: invisible full-screen layers leave the compositor
       entirely (visibility:hidden), not just opacity 0. Cached flag
       per element so steady-state frames write no styles. */
    function setVis(el, on) {
      if (!el || el._visShown === on) return;
      el._visShown = on;
      el.style.visibility = on ? "visible" : "hidden";
    }
    var heroCleaned = true; /* layers start hidden; see init tail */
    function amountsQuiet() {
      return amounts.cold < 0.004 && amounts.hot < 0.004 &&
             amounts.sealed < 0.004 && amounts.steam < 0.004 &&
             amounts.screenFrost < 0.004 && amounts.haze < 0.004;
    }

    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      /* Hero is the active stage: no weather can be alive (the gate
         needs handoff > 0.72, i.e. >0.56 hero-heights of scroll), so
         don't burn the main thread on rect reads + canvas work
         competing with the carousel drag — at ANY small residual
         scroll offset, not just scrollY < 2 (pass 11; the old check
         ran the full frame whenever scrollY >= 2). One cleanup frame
         runs on the way back up (heroCleaned) so layers hide. */
      var vh0 = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      if (heroCleaned && amountsQuiet() && window.scrollY < vh0 * 0.55) {
        /* back at the hero: chapter urgency ends here. The queue
           keeps draining via idle/timeout slices (paused under a
           hero pointer), so it can neither tax the drag nor stall. */
        if (bakeUrgent) bakeUrgent = false;
        frame.last = t;
        return;
      }
      var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      var rawDt = t - (frame.last || t);
      var dt = Math.min(50, rawDt) / 1000;
      var dtReal = Math.min(250, rawDt) / 1000;
      var dtP = Math.min(0.1, rawDt / 1000);
      frame.last = t;
      var dbg = Orra.stage && Orra.stage.debug ? Orra.stage.debug() : { weights: {}, handoff: 0 };
      var w = dbg.weights || {};
      var gate = smooth(dbg.handoff || 0, 0.72, 0.98);
      /* deep in the chapters with bakes still queued (idle slices can
         starve when frames are long): finish them urgently */
      if (gate > 0.9 && bakeJobs.length && !bakeUrgent) ensureBakes(true);
      else if (gate < 0.5 && bakeUrgent) bakeUrgent = false;
      var coldAmt = gate * growOf(coldSec, vh) * clamp01((w.cold || 0) * 2.4);
      var hotAmt = gate * presenceOf(hotSec, vh) * clamp01((w.hot || 0) * 2.6);
      var sealedAmt = gate * presenceOf(sealedSec, vh) * clamp01((w.sealed || 0) * 2.6);

      /* cold -> hot crossing (pass 7: VERY quick — Daksh). The whole
         steam-off happens inside 0.34vh of scroll right at the chapter
         boundary: a brief puff, frost gone, bottle clean and warm by
         the time Hot content is on screen. Nothing lingers. */
      var hotTop = hotSec.getBoundingClientRect().top;
      var coldTop = coldSec.getBoundingClientRect().top;
      var cross = clamp01((vh * 0.68 - hotTop) / (vh * 0.34));
      var trans = cross;
      var coldSeen = coldTop < vh * 0.55 ? 1 : 0;
      var sy = window.scrollY;
      var instVel = dt > 0 ? (sy - lastScrollY) / dt : 0;
      lastScrollY = sy;
      scrollVel += (instVel - scrollVel) * Math.min(1, dt * 7);
      /* reverse crossing must not steam into the cold: scrolling up
         through the crossing kills the puff (smoothed, no pop) */
      var dirTarget = scrollVel < -140 ? 0.06 : 1;
      steamDir += (dirTarget - steamDir) * Math.min(1, dt * 5);
      /* frost is gone by mid-crossing — before Hot copy settles */
      var frostAmt = clamp01(coldAmt * 1.12) * (1 - smooth(cross, 0.04, 0.55));
      var steamAmt = gate * coldSeen * smooth(cross, 0.10, 0.40) *
                     (1 - smooth(cross, 0.58, 0.92)) * steamDir *
                     clamp01(0.55 + frostAmt * 1.2);
      var wetAmt = steamAmt * 0.85;
      /* screen frost grows through Cold, melts off at the same quick
         crossing; heat haze rises with the Hot chapter */
      var screenFrostAmt = gate * smooth(coldAmt, 0.22, 0.85) *
                           (1 - smooth(cross, 0.0, 0.42));
      var hazeAmt = gate * smooth(hotAmt, 0.18, 0.72);

      if (reduced.matches) {
        coldAmt = w.cold > 0.5 ? 1 : 0;
        hotAmt = w.hot > 0.5 ? 0.55 : 0;
        sealedAmt = w.sealed > 0.5 ? 1 : 0;
        frostAmt = coldAmt; steamAmt = 0; wetAmt = 0;
        screenFrostAmt = coldAmt * 0.85; hazeAmt = 0;
      }
      /* sequenced transitions: heat fully leaves before underwater
         builds; underwater effects ramp late within sealed presence */
      var sealedFx = smooth(sealedAmt, 0.22, 0.78);
      var hotFx = hotAmt * (1 - smooth(sealedAmt, 0.04, 0.42));
      hazeAmt = reduced.matches ? 0 : gate * smooth(hotFx, 0.18, 0.72);
      amounts.cold = coldAmt; amounts.hot = hotAmt; amounts.sealed = sealedAmt;
      amounts.frost = frostAmt; amounts.steam = steamAmt; amounts.trans = trans;
      amounts.screenFrost = screenFrostAmt; amounts.haze = hazeAmt;
      amounts.sealedFx = sealedFx; amounts.hotFx = hotFx;
      amounts.bend = hazeSpring.bend;
      var root = document.documentElement.style;
      root.setProperty("--cold-p", coldAmt.toFixed(3));
      root.setProperty("--hot-p", hotAmt.toFixed(3));
      root.setProperty("--sealed-p", sealedAmt.toFixed(3));
      /* cap steam: a breath at settled HOT (wisps cycle + dissipate in
         CSS), stronger on fast arrival, gone before SEALED */
      var capSteam = reduced.matches ? 0 :
        smooth(hotFx, 0.3, 0.75) * (1 - sealedFx) *
        clamp01(0.3 + hotFx * 0.22 + Math.min(0.45, Math.abs(scrollVel) / 2600));
      root.setProperty("--steam-p", capSteam.toFixed(3));
      /* floor shadow fades out underwater (heat.css breath reads this) */
      var shadowP = 1 - sealedAmt * 0.96;
      if (Math.abs(shadowP - lastShadowP) > 0.004) {
        lastShadowP = shadowP;
        root.setProperty("--shadow-p", shadowP.toFixed(3));
      }

      /* pointer easing: flare + tilt + haze lean float after the hand.
         Touch drags count; idle drift blends from the last resting
         position instead of overriding it. */
      var idle = performance.now() - pointer.seen > 3200;
      var ptx = pointer.tx, pty = pointer.ty;
      if (idle) {
        ptx = pointer.tx * 0.55 + Math.sin(t * 0.00016) * 0.16;
        pty = pointer.ty * 0.55 + Math.cos(t * 0.00013) * 0.13;
      }
      var easeK = 1 - Math.exp(-dtReal / 0.38);
      pointer.nx += (ptx - pointer.nx) * easeK;
      pointer.ny += (pty - pointer.ny) * easeK;

      /* cold: frost, settled snow, chilled bottle (frost, not chapter) */
      setVis(frostCanvas, frostAmt > 0.003 || wetAmt > 0.003);
      drawFrost(frostAmt, wetAmt);
      /* frozen window: three baked growth stages crossfade as the
         front advances inward; melt at the crossing retreats through
         the same stages. No zoom, no backdrop blur. */
      if (sfDivs.length && Math.abs(screenFrostAmt - lastScreenFrost) > 0.004) {
        lastScreenFrost = screenFrostAmt;
        if (screenFrostAmt > 0.01) ensureBakes(true);
        var sfPos = clamp01(screenFrostAmt) * 2;
        var sfWeights = [
          clamp01(1 - Math.abs(sfPos - 0)) * sstep(0.0, 0.22, screenFrostAmt),
          clamp01(1 - Math.abs(sfPos - 1)),
          clamp01(1 - Math.abs(sfPos - 2))
        ];
        for (var sfi2 = 0; sfi2 < sfDivs.length; sfi2++) {
          sfDivs[sfi2].style.opacity = (sfWeights[sfi2] * 0.96).toFixed(3);
          sfDivs[sfi2].style.visibility = sfWeights[sfi2] > 0.004 ? "visible" : "hidden";
        }
      }
      /* heat haze (pass 8, mouse-reactive): spring column anchored at
         the cap. Pointer sweeps part the air (impulse in pointermove),
         a resting pointer leans it, idle it breathes; disturbed air
         shimmers harder and rises faster, then settles. The clone
         warps cap edges; .haze-air refracts the background itself. */
      hazeSpring.amt = hazeAmt;
      if (stageBottle && hazeAmt > 0.012) {
        var capRect = stageBottle.getBoundingClientRect();
        hazeSpring.capX = capRect.left + capRect.width / 2;
        hazeSpring.capY = capRect.top + capRect.height * 0.06;
      }
      if (!reduced.matches) {
        var bendTarget = idle
          ? Math.sin(t * 0.0004) * 2.5
          : pointer.nx * 9 * hazeAmt;
        var springDt = Math.min(0.05, dtReal);
        hazeSpring.vel += ((bendTarget - hazeSpring.bend) * 14 -
                           hazeSpring.vel * 3.2) * springDt;
        hazeSpring.bend += hazeSpring.vel * springDt;
        hazeSpring.bend = Math.max(-18, Math.min(18, hazeSpring.bend));
        hazeSpring.vel = Math.max(-280, Math.min(280, hazeSpring.vel));
      } else { hazeSpring.bend = 0; hazeSpring.vel = 0; }
      var bend = hazeSpring.bend, bendVel = hazeSpring.vel;
      if (haze && !reduced.matches) {
        if (hazeAmt > 0.012) {
          var turbBoost = Math.min(4, Math.abs(bendVel) * 0.05);
          var phaseMult = 1 + Math.min(1.2, Math.abs(bendVel) * 0.01);
          /* wrap at the stitch tile height so the noise never pops */
          var tileH = Math.max(240, (haze.offsetHeight || 600) * 1.24);
          hazePhase = (hazePhase + dtReal * 46 * (0.35 + hazeAmt) * phaseMult) % tileH;
          setVis(haze, true);
          haze.style.opacity = (hazeAmt * 0.55).toFixed(3);
          haze.style.transform = "translateX(" + (bend * 0.35).toFixed(2) +
            "px) rotate(" + Math.max(-1.1, Math.min(1.1, bend * 0.045)).toFixed(3) + "deg)";
          /* SVG filter repaints are the expensive part: alternate
             frames unless the air is actively disturbed */
          if ((frameCount++ % 2 === 0) || Math.abs(bendVel) > 60) {
            if (hazeDisp) hazeDisp.setAttribute("scale",
              (hazeAmt * 7 + turbBoost * hazeAmt).toFixed(2));
            if (hazeOffset) {
              hazeOffset.setAttribute("dy", (-hazePhase).toFixed(1));
              hazeOffset.setAttribute("dx", (bend * 0.9).toFixed(1));
            }
          }
          hazeAir.style.visibility = "visible";
          hazeAir.style.opacity = (hazeAmt * 0.92).toFixed(3);
          hazeAir.style.transform = "translateX(calc(-50% + " +
            (bend * 1.1).toFixed(2) + "px)) rotate(" +
            Math.max(-1.1, Math.min(1.1, bend * 0.075)).toFixed(3) + "deg)";
          /* cap steam leans with the same air mass */
          root.setProperty("--steam-lean", (bend * 0.22).toFixed(2) + "deg");
          root.setProperty("--steam-x", (bend * 0.5).toFixed(1) + "px");
        } else if (haze.style.opacity !== "0") {
          haze.style.opacity = "0";
          setVis(haze, false);
          hazeAir.style.opacity = "0";
          hazeAir.style.visibility = "hidden";
          if (hazeDisp) hazeDisp.setAttribute("scale", "0");
          root.setProperty("--steam-lean", "0deg");
          root.setProperty("--steam-x", "0px");
        }
      }
      if (sheen) {
        sheen.style.opacity = (wetAmt * 0.85).toFixed(3);
        setVis(sheen, wetAmt > 0.004);
      }
      setVis(steamEl, capSteam > 0.004);
      /* bottle grade: frost chill (snow) + sealed luminance compensation
         so Clay stays clay and Ink keeps surface detail underwater;
         drop-shadow dies with the floor shadow in SEALED */
      var filterKey = frostAmt.toFixed(2) + "/" + sealedAmt.toFixed(2) +
                      "/" + hotFx.toFixed(2);
      if (filterKey !== lastFilterKey) {
        lastFilterKey = filterKey;
        lastChill = frostAmt;
        var f = "drop-shadow(0 " + (40 - 22 * sealedAmt).toFixed(0) + "px " +
          (36 - 14 * sealedAmt).toFixed(0) + "px rgba(0,0,0," +
          (0.42 * (1 - 0.82 * sealedAmt)).toFixed(3) + ")) saturate(" +
          (1 - 0.06 * frostAmt + 0.16 * sealedAmt + 0.05 * hotFx).toFixed(3) +
          ") brightness(" +
          (1 + 0.03 * frostAmt + 0.19 * sealedAmt + 0.03 * hotFx).toFixed(3) +
          ") contrast(" + (1 + 0.08 * sealedAmt).toFixed(3) + ")";
        stageImgs.forEach(function (img) { img.style.filter = f; });
      }

      /* bottle tilts a breath toward the pointer while chapters run
         (damped pass 8 so the float/buoy/tilt stack feels settled) */
      if (bottleTilt && !reduced.matches) {
        var tiltAmt = gate * clamp01(1 - (w.ring || 0));
        bottleTilt.style.transform =
          "translate(" + (pointer.nx * 4.5 * tiltAmt).toFixed(2) + "px," +
          (pointer.ny * 2.5 * tiltAmt).toFixed(2) + "px) rotate(" +
          (pointer.nx * 0.7 * tiltAmt).toFixed(3) + "deg)";
      }

      /* hot: sunlight follows the pointer perceptibly but subtly;
         sequenced out before SEALED builds */
      if (flare) {
        setVis(flare, hotFx > 0.004);
        flare.style.opacity = (smooth(hotFx, 0.04, 0.6) *
          (reduced.matches ? 0.72 : 1)).toFixed(3);
        root.setProperty("--fx", (pointer.nx * 92).toFixed(1) + "px");
        root.setProperty("--fy", (pointer.ny * 52).toFixed(1) + "px");
        flare.style.transform = "translate(" + ((1 - hotFx) * 4).toFixed(2) + "vw," +
          ((1 - hotFx) * -3).toFixed(2) + "vh) scale(" + (0.92 + hotFx * 0.16).toFixed(3) + ")";
      }
      /* melt text: gentle downward sag per letter (readable), low
         displacement with vertical-variation noise, drips attached.
         Reduced motion: no frozen distortion at all. */
      if (Math.abs(hotFx - lastMelt) > 0.004 || (hotFx > 0.02 && !reduced.matches)) {
        lastMelt = hotFx;
        var meltAmt = reduced.matches ? 0 : hotFx;
        if (meltDisp) meltDisp.setAttribute("scale", (meltAmt * 7).toFixed(1));
        if (meltTurb && meltAmt > 0.02) {
          var bf = 0.006 + Math.sin(t * 0.0009) * 0.0008;
          meltTurb.setAttribute("baseFrequency", bf.toFixed(5) + " 0.0016");
        }
        if (meltMain) meltMain.style.filter = meltAmt > 0.01 ? "url(#melt-filter)" : "";
        meltLetters.forEach(function (el, i) {
          var sag = MELT_SAG[i % MELT_SAG.length];
          el.style.transform = "translateY(" + (meltAmt * sag * 13).toFixed(1) +
            "px) scaleY(" + (1 + meltAmt * sag * 0.055).toFixed(3) + ")";
        });
        if (meltDrip) {
          meltDrip.style.opacity = (meltAmt * 0.34).toFixed(3);
          setVis(meltDrip, meltAmt > 0.01);
          dripLetters.forEach(function (el, i) {
            var stretch = DRIP_STRETCH[i % DRIP_STRETCH.length];
            var sag2 = MELT_SAG[i % MELT_SAG.length];
            el.style.transform = "translateY(" + (meltAmt * sag2 * 13).toFixed(1) +
              "px) scaleY(" + (1 + meltAmt * (stretch - 1)).toFixed(3) + ")";
          });
        }
      }

      if (rays) {
        rays.style.opacity = (sealedFx * 0.95).toFixed(3);
        setVis(rays, sealedFx > 0.004);
      }
      if (tint) {
        tint.style.opacity = sealedFx.toFixed(3);
        setVis(tint, sealedFx > 0.004);
      }

      /* weather canvas: hidden (and not cleared) while no snow,
         steam or bubbles can be alive */
      var snowIpre = gate * clamp01((w.cold || 0) * 1.9) *
                     smooth(coldAmt, 0.02, 0.3) * (1 - smooth(cross, 0.0, 0.35));
      var needWeather = snowIpre > 0.008 || steamAmt > 0.02 ||
                        sealedFx > 0.01 || puffs.length > 0;
      if (needWeather || canvas._visShown) {
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        ctx.clearRect(0, 0, W, H);
      }
      setVis(canvas, needWeather);
      if (reduced.matches) {
        setVis(frontCanvas, frostAmt > 0.003);
        setWordPilesStatic(frostAmt);
        heroCleaned = amountsQuiet();
        return;
      }

      /* --- steam-off puffs: brief volumetric moment at the crossing,
         concentrated at cap/shoulders so the peak actually registers,
         still quick — nothing lingers into HOT (pass 7/8) --- */
      if (steamAmt > 0.02 && stageBottle) {
        var br = stageBottle.getBoundingClientRect();
        if (br.width > 40 && br.bottom > 0 && br.top < H) {
          var rate = steamAmt * (40 + Math.min(44, Math.abs(scrollVel) * 0.04));
          spawnAcc += rate * dt;
          while (spawnAcc >= 1 && puffs.length < 84) {
            spawnAcc -= 1;
            var edgeBias = Math.random();
            var px = br.left + br.width * (0.5 + (edgeBias - 0.5) * 0.8);
            var py = br.top + br.height * (0.03 + Math.pow(Math.random(), 1.55) * 0.52);
            puffs.push({
              x: px, y: py,
              r: br.width * (0.1 + Math.random() * 0.13),
              vy: -(46 + Math.random() * 62), vx: (Math.random() - 0.5) * 24,
              rot: Math.random() * 6.28, vrot: (Math.random() - 0.5) * 0.6,
              age: 0, life: 0.6 + Math.random() * 0.55,
              warm: cross
            });
          }
        }
      } else spawnAcc = 0;
      for (var pi = puffs.length - 1; pi >= 0; pi--) {
        var pf = puffs[pi];
        /* once the crossing is past, the cloud dies fast — no lingering */
        pf.age += dtP * (steamAmt > 0.02 ? 1 : 2.6);
        if (pf.age >= pf.life) { puffs.splice(pi, 1); continue; }
        var lp = pf.age / pf.life;
        pf.vy -= 15 * dtP;                    /* buoyancy accelerates */
        pf.vx += Math.sin(pf.age * 1.7 + pf.rot) * 9 * dtP;
        pf.x += pf.vx * dtP; pf.y += pf.vy * dtP;
        pf.rot += pf.vrot * dtP;
        var size = pf.r * (1 + lp * 2.6);
        var alpha = Math.sin(Math.PI * Math.min(1, lp * 1.12)) * 0.66 *
                    clamp01(steamAmt * 2.6);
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

      /* --- snow: three depth layers + settled piles (pass 8) --- */
      var snowI = snowIpre;
      var bubI = gate * sealedFx;
      stepSnow(dt, t, snowI, frostAmt, wetAmt, Math.min(0.25, dtReal));

      /* --- bubbles: far/mid/near depth hierarchy, near ones cross in
         front of the bottle; dimmed over the copy column so text stays
         clean. Drawn far-to-near for correct overlap. --- */
      if (bubI > 0.01) {
        var nB = Math.floor(bubbles.length * bubI);
        var depthAlpha = [0.34, 0.62, 0.92];
        for (var pass = 0; pass < 3; pass++) {
          for (var j = 0; j < nB; j++) {
            var b = bubbles[j];
            if (b.depth !== pass) continue;
            b.wob += dt * (1.6 + b.depth * 0.7);
            b.y -= b.vy * dt;
            b.x += Math.sin(b.wob) * b.wobAmp * dt;
            if (b.y < -18 || b.x < -24 || b.x > W + 24) {
              bubbles[j] = newBubble(false); continue;
            }
            var squash = 1 + Math.sin(b.wob * 1.7) * (0.05 + b.depth * 0.035);
            var copyDim = (b.x > W * 0.6 && b.y > H * 0.26 && b.y < H * 0.8)
              ? 0.32 : 1;
            var bs = b.r * 2.4;
            ctx.save();
            ctx.translate(b.x, b.y);
            ctx.scale(squash, 1 / squash);
            ctx.globalAlpha = depthAlpha[b.depth] * bubI * copyDim;
            ctx.drawImage(bubbleSpr, -bs / 2, -bs / 2, bs, bs);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
      }
      heroCleaned = amountsQuiet();
    }
    yield;
    /* every weather layer starts out of the compositor */
    [canvas, backCanvas, frontCanvas, flare, rays, tint, sheen, haze,
     hazeAir, steamEl, frostCanvas, meltDrip].forEach(function (el) {
      setVis(el, false);
    });
    sfDivs.forEach(function (el) { setVis(el, false); });
    requestAnimationFrame(frame);

    Orra.effects = {
      amounts: function () { return amounts; },
      bakes: function () {
        return { frost: frostReady, screen: sfReady, caustics: causticsDone,
                 queued: bakeJobs.length, urgent: bakeUrgent,
                 paused: bakePaused, slices: bakeSlices,
                 maxSliceMs: Math.round(bakeMaxSliceMs * 10) / 10,
                 maxStepMs: Math.round(bakeMaxStepMs * 10) / 10,
                 initChunks: initChunks,
                 initMaxChunkMs: Math.round(initMaxChunkMs * 10) / 10 };
      }
    };
  }

  /* Chunked init (round 3B): initGen runs in budgeted chunks —
     ~6ms back-to-back timer chunks at the hero, ~14ms once scrolling
     toward the chapters — and pauses between chunks while a hero
     pointer is down, so no chunk can freeze a drag and a drag
     starting mid-init only ever waits out one small chunk.
     Amounts are scroll-derived, so state is correct the first
     frame the weather loop runs either way. */
  var inited = false, initGenObj = null;
  var initChunks = 0, initMaxChunkMs = 0;
  function initOnce() {
    if (inited) return;
    if (heroPointerDown) { setTimeout(initOnce, 250); return; }
    inited = true;
    initGenObj = initGen();
    driveInit();
  }
  function driveInit() {
    if (!initGenObj) return;
    if (heroPointerDown) { setTimeout(driveInit, 150); return; }
    var nearChapters = window.scrollY > window.innerHeight * 0.4;
    var budget = nearChapters ? 14 : 6, t0 = performance.now(), step;
    do {
      step = initGenObj.next();
    } while (!step.done && performance.now() - t0 < budget && !heroPointerDown);
    initChunks++;
    var chunkMs = performance.now() - t0;
    if (chunkMs > initMaxChunkMs) initMaxChunkMs = chunkMs;
    if (step.done) { initGenObj = null; return; }
    /* back-to-back timer chunks: idle callbacks starve under the
       page's own rAF loops, and a 6ms chunk that pauses under a
       hero pointer needs no idle gate to stay drag-safe */
    setTimeout(driveInit, 0);
  }
  function scheduleInit() {
    if (window.requestIdleCallback) requestIdleCallback(initOnce, { timeout: 1500 });
    else setTimeout(initOnce, 1200);
    window.addEventListener("scroll", function onScrollInit() {
      if (window.scrollY > window.innerHeight * 0.4) {
        window.removeEventListener("scroll", onScrollInit);
        initOnce();
      }
    }, { passive: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scheduleInit);
  else scheduleInit();
})();
