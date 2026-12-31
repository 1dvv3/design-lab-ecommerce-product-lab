"use strict";
/* Orra UI integration (Design Lab v2, polish builder).
   Wires layout markup to the hard-stuff modules:
   data -> state -> cart -> ring -> stage -> ui (this file).
   Owns: dock rendering, colourway word, overlays (specs/contact sheet),
   cart line + totals rendering (drawer, cart page, checkout summary),
   promo forms, spare-seal offer, reviews filtering, checkout steps,
   toast, chapter entrances. Numbers always come from Orra.cart/state. */
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var money = Orra.money;

  /* preload colourway photos so stage crossfades never flash */
  Object.keys(window.ORRA_ASSETS || {}).forEach(function (k) {
    var i = new Image(); i.src = window.ORRA_ASSETS[k];
  });

  /* Build marker: bumped with the ?v= cache-bust in the HTML.
     Footer shows it; ?debug=1 overlay prints it. Lets Daksh tell
     at a glance which build a phone (or a bfcache restore) runs. */
  var BUILD = "v12";
  window.Orra = window.Orra || {};
  Orra.BUILD = BUILD;
  function dbgLog(msg) { if (Orra.debugLog) Orra.debugLog(msg); }

  /* ---------------- toast ---------------- */
  var toastTimer = 0;
  function toast(msg, loud) {
    var el = $("#toast"); if (!el) return;
    el.textContent = msg;
    /* loud = unmissable (out-of-stock size switch). Inline styles
       because ui.js does not own the stylesheet. */
    el.style.cssText = loud
      ? "font-weight:700;font-size:17px;line-height:1.35;padding:18px 24px;" +
        "border:3px solid currentColor;box-shadow:0 18px 44px rgba(0,0,0,.5);"
      : "";
    el.setAttribute("aria-live", loud ? "assertive" : "polite");
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); },
      loud ? 6500 : 3200);
  }

  /* ---------------- variant -> dock / word / close ----------------
     Motion rules (v12):
     - While the ring moves (drag / inertia / spring) the heavy
       cascade is deferred: ring-front updates ONLY the big word.
       No state.set per centre crossing, so no renderVariant, no
       stage measureFlip, no image swap, no price cycling mid-drag.
       State commits once, on settle.
     - Dock-initiated moves (swatch / contact sheet) paint the
       DESTINATION in word + dock immediately and drive the ring
       there shortest-path with a capped velocity (see dockMove
       controller below); intermediates never cycle the dock.
     - Size/price changes (tapped or out-of-stock auto-switch)
       apply on settle only, never mid-drag/mid-move. */
  var lastWord = "";
  var oosNote = null; /* {colour, text, until} persistent dock note */
  function paintWord(colour) {
    var c = Orra.COLOURS[colour]; if (!c) return;
    var word = $("#colourway-word");
    if (word && word.textContent !== c.name.toUpperCase()) {
      word.textContent = c.name.toUpperCase();
    }
    lastWord = c.name;
  }
  function paintVariant(v, opts) {
    opts = opts || {};
    var c = Orra.COLOURS[v.colour], s = Orra.SIZES[v.size];
    if (!c || !s) return;
    document.body.setAttribute("data-colour", v.colour);
    document.body.setAttribute("data-size", v.size);

    var word = $("#colourway-word");
    if (word && word.textContent !== c.name.toUpperCase()) {
      word.textContent = c.name.toUpperCase();
      if (!reduced.matches && lastWord && opts.pop) {
        word.classList.remove("pop"); void word.offsetWidth; word.classList.add("pop");
      }
    }
    lastWord = c.name;

    var nameEl = $("#dock-colour-name"); if (nameEl) nameEl.textContent = c.name;
    $$(".dock-colours .swatch").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.colour === v.colour));
    });
    $$(".dock-sizes .size-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.size === v.size));
      var out = Orra.stockOf(v.colour, b.dataset.size) === 0;
      b.disabled = out;
      b.title = out ? "Out of stock in " + c.name + " " + Orra.SIZES[b.dataset.size].label : "";
      b.setAttribute("aria-label", Orra.SIZES[b.dataset.size].label + ", " +
        Orra.money(Orra.SIZES[b.dataset.size].price) + (out ? ", out of stock in " + c.name : ""));
    });
    var st = Orra.state.stock(v.colour, v.size);
    var stockEl = $("#dock-stock");
    if (stockEl) {
      stockEl.textContent =
        (oosNote && oosNote.colour === v.colour && Date.now() < oosNote.until)
          ? oosNote.text
          : (st.level === "ok" ? "In stock" : st.text);
    }
    var priceEl = $("#dock-price"); if (priceEl) priceEl.textContent = money(s.price);
    ["#dock-add", "#close-add"].forEach(function (sel) {
      var btn = $(sel); if (!btn) return;
      /* holdAdd: destination painted but not yet committed (dock
         move in flight) — adding now would add the OLD variant
         while the dock shows the new one, so hold until settle. */
      btn.disabled = !!opts.holdAdd || st.n === 0;
      btn.textContent = st.n === 0 && !opts.holdAdd ? "Out of stock"
        : "Add to cart";
    });
    var cv = $("#close-variant"), cp = $("#close-price"), ci = $("#close-img");
    if (cv) cv.textContent = c.name + " · " + s.label;
    if (cp) cp.textContent = money(s.price);
    if (ci && Orra.imageFor(v.colour) && !opts.holdAdd) {
      if (ci.getAttribute("src") !== Orra.imageFor(v.colour)) {
        ci.src = Orra.imageFor(v.colour);
      }
      ci.alt = "Orra Bottle One in " + c.name;
    }
    $$(".sheet-cell").forEach(function (cell) {
      cell.setAttribute("aria-pressed",
        String(cell.dataset.colour === v.colour && cell.dataset.size === v.size));
    });
  }
  function renderVariant(e) {
    /* During a dock move the destination is already painted; a
       variant event here (e.g. ring settle committing colour a
       beat before our settle handler applies size) must not
       repaint the dock back to the pre-move size/price. The
       settle handler renders the final variant once. */
    if (dockMove) return;
    var src = e && e.detail && e.detail.source;
    paintVariant(Orra.state.get(), { pop: !!src && src !== "ring" });
  }
  document.addEventListener("orra:variant", renderVariant);

  /* ---------------- dock-move controller ----------------
     Why: ring.throwTo() springs with velocity kept and no cap;
     a far exact-size card is up to 5 cards away and the spring
     (k=52) builds 10+ cards/s, cycling colours/prices for ~4s.
     ui.js cannot change ring physics, so it drives throwTo()
     closed-loop from Orra.ring.debug():
       - destination = NEAREST card of that colour (colours repeat
         every 5 cards, so <=2.5 cards, always shortest path;
         centre card owns colour, dock owns size);
       - lead target ~0.5 cards ahead, stepped as p moves;
       - if velocity toward the destination exceeds VCAP, brake by
         retargeting the spring at the current card until it drops
         (hysteresis), then resume. Generated velocity stays
         ~<=3.4 cards/s at 60fps, <=4.1 even at 10fps (simulated
       + verified in browser);
       - tapping the swatch of the colour already front during
         inertia still runs the controller, so it brakes and stops
         THERE instead of sailing past (state.set would no-op).
     Grabbing the ring (pointerdown on Act 1, or arrow keys)
     cancels the move instantly; the ring's own drag takes over
     with velocity already capped, so no backwards yank.
     Ring-side ideal (noted for ring owner): throwTo(index,
     {maxVelocity}) or a spring velocity clamp for dock moves. */
  var DOCK_VCAP = 2.2; /* cards/s toward destination */
  var dockMove = null; /* {colour,destIndex,braking,brakedOnce,raf,started,lastTarget} */
  var pendingSize = null; /* size chosen while ring moving; settle applies */
  var pendingFrontColour = null;

  function ringDbg() {
    return (Orra.ring && Orra.ring.debug) ? Orra.ring.debug() : null;
  }
  function ringMoving() {
    var d = ringDbg();
    return !!dockMove || !!(d && d.mode !== "idle");
  }
  function ringCards() { return $$("[data-ring-card]"); }
  function pForIndex(i, from, n) { return i + Math.round((from - i) / n) * n; }
  /* Math.round(-0.5) === 0 would collapse a leftward lead target
     onto the current card; round halves away from zero instead. */
  function symRound(x) { return Math.sign(x) * Math.floor(Math.abs(x) + 0.5); }
  function nearestColourIndex(colour, p, sizePref) {
    var cards = ringCards(), n = cards.length, best = -1, bestDist = 1e9;
    cards.forEach(function (card, i) {
      if (card.dataset.colour !== colour) return;
      var dist = Math.abs(pForIndex(i, p, n) - p);
      if (card.dataset.size === sizePref) dist -= 0.01; /* tie-break only */
      if (dist < bestDist) { bestDist = dist; best = i; }
    });
    return best;
  }
  function frontColour() {
    var cards = ringCards(), d = ringDbg();
    if (d && cards[d.front]) return cards[d.front].dataset.colour;
    return pendingFrontColour || Orra.state.get().colour;
  }
  function nearestAvailableSize(colour, size) {
    return Orra.SIZE_ORDER.filter(function (s) {
      return Orra.stockOf(colour, s) > 0;
    }).sort(function (a, b) {
      return Math.abs(a - size) - Math.abs(b - size);
    })[0] || size;
  }
  /* Out-of-stock size auto-switch: settle-only, loud toast +
     persistent dock note + outlined size button. Never silent,
     never mid-drag (callers only invoke on settle / at rest). */
  function fixOutOfStockSize(context) {
    var v = Orra.state.get();
    if (Orra.stockOf(v.colour, v.size) > 0) return false;
    var size = nearestAvailableSize(v.colour, v.size);
    if (size === v.size) return false;
    var msg = Orra.COLOURS[v.colour].name + " " + Orra.SIZES[v.size].label +
      " is out of stock — switched to " + Orra.SIZES[size].label +
      " (" + Orra.money(Orra.SIZES[size].price) + ") instead.";
    oosNote = {
      colour: v.colour, until: Date.now() + 9000,
      text: Orra.COLOURS[v.colour].name + " " + Orra.SIZES[v.size].label +
        " out of stock — switched to " + Orra.SIZES[size].label
    };
    Orra.state.set({ size: size }, "ring");
    toast(msg, true);
    dbgLog("oos-switch " + v.colour + " " + v.size + "->" + size);
    var btn = $('.dock-sizes .size-btn[data-size="' + size + '"]');
    if (btn) {
      btn.style.outline = "3px solid currentColor";
      btn.style.outlineOffset = "2px";
      setTimeout(function () { btn.style.outline = ""; btn.style.outlineOffset = ""; }, 2200);
    }
    return true;
  }
  function applyPendingSize() {
    if (!pendingSize) return;
    var size = pendingSize; pendingSize = null;
    if (size !== Orra.state.get().size) {
      /* source "ring": size is dock-owned; the ring must not
         spring to the exact-size card for a size-only change. */
      Orra.state.set({ size: size }, "ring");
    }
  }
  function finishDockMove() {
    if (!dockMove) return;
    cancelAnimationFrame(dockMove.raf);
    dbgLog("dock-move finish " + dockMove.colour);
    dockMove = null;
    applyPendingSize();
    fixOutOfStockSize("dock");
    paintVariant(Orra.state.get(), {});
  }
  function cancelDockMove(reason) {
    if (!dockMove) return;
    cancelAnimationFrame(dockMove.raf);
    dbgLog("dock-move cancel (" + reason + ") dest was " + dockMove.colour);
    dockMove = null;
    if (reason === "grab") {
      /* Dock/word snap back to the bottle actually in front;
         pendingSize is kept and still applies on settle. */
      paintVariant({ colour: frontColour(), size: Orra.state.get().size }, {});
    }
  }
  function dockMoveStep(move) {
    if (dockMove !== move) return;
    var d = ringDbg(), cards = ringCards(), n = cards.length;
    if (!d || !n) { finishDockMove(); return; }
    if (d.mode === "drag") { cancelDockMove("grab"); return; }
    if (performance.now() - move.started > 6000) {
      /* Safety net (ring off-screen/paused): commit destination
         rather than leaving the dock painted-but-uncommitted. */
      dbgLog("dock-move timeout, committing " + move.colour);
      Orra.state.set({ colour: move.colour }, "ring");
      finishDockMove();
      return;
    }
    var destP = pForIndex(move.destIndex, d.p, n);
    var dist = destP - d.p;
    if (d.mode === "idle" && d.front === move.destIndex && Math.abs(dist) < 0.02) {
      finishDockMove(); return;
    }
    var target;
    if (reduced.matches) {
      target = destP;
    } else {
      var dir = dist > 0 ? 1 : dist < 0 ? -1 : (d.velocity < 0 ? -1 : 1);
      var vd = d.velocity * dir; /* velocity toward destination */
      if (move.braking && vd < DOCK_VCAP * 0.55) move.braking = false;
      if (!move.braking && vd > DOCK_VCAP &&
          (Math.abs(dist) > 0.25 || !move.brakedOnce)) {
        move.braking = true; move.brakedOnce = true;
      }
      if (move.braking) {
        /* Brake at the current card; if that IS the destination
           (tapped front colour while sailing), brake one card
           behind it so it stops there instead of overshooting. */
        target = Math.abs(dist) <= 0.6 ? destP - dir : symRound(d.p - dir * 0.5);
      } else if (Math.abs(dist) <= 0.75) {
        target = destP;
      } else {
        target = symRound(d.p + dir * 0.5);
      }
    }
    if (target !== move.lastTarget) {
      move.lastTarget = target;
      Orra.ring.throwTo(((target % n) + n) % n);
    }
    move.raf = requestAnimationFrame(function () { dockMoveStep(move); });
  }
  function startDockMove(colour, sizeWanted) {
    var state = Orra.state.get();
    var d = ringDbg(), cards = ringCards();
    if (sizeWanted) pendingSize = sizeWanted;
    if (!d || !cards.length || !Orra.ring.throwTo) {
      /* No ring on this page: commit directly, as before. */
      Orra.state.set({ colour: colour }, "dock");
      applyPendingSize();
      fixOutOfStockSize("dock");
      paintVariant(Orra.state.get(), { pop: true });
      return;
    }
    cancelDockMove("supersede");
    var destIndex = nearestColourIndex(colour, d.p, pendingSize || state.size);
    if (destIndex < 0) return;
    /* Destination painted immediately: word + dock name + swatch
       jump straight there; intermediates never cycle. Price/size
       painted are the destination's only when the user explicitly
       picked a size (contact sheet); a plain swatch keeps the
       current size/price until settle, where an out-of-stock
       switch (if any) applies with the loud toast. */
    paintVariant(
      { colour: colour, size: sizeWanted || state.size },
      { pop: true, holdAdd: true });
    var destP = pForIndex(destIndex, d.p, cards.length);
    dbgLog("dock-move start " + colour + " destIndex=" + destIndex +
      " dist=" + (destP - d.p).toFixed(2) + " mode=" + d.mode +
      " v=" + d.velocity.toFixed(2));
    if (d.mode === "idle" && d.front === destIndex && Math.abs(destP - d.p) < 0.02) {
      /* Already there and at rest: commit now (settle-equivalent).
         Source "ring" so the ring does not spring off to the
         exact-size card of the same colour. */
      if (state.colour !== colour) Orra.state.set({ colour: colour }, "ring");
      applyPendingSize();
      fixOutOfStockSize("dock");
      paintVariant(Orra.state.get(), {});
      return;
    }
    dockMove = {
      colour: colour, destIndex: destIndex, braking: false,
      brakedOnce: false, raf: 0, started: performance.now(), lastTarget: null
    };
    dockMoveStep(dockMove);
  }

  /* Ring front crossing: word only. The cascade (state, dock,
     price, stage measureFlip, image swap) waits for settle. */
  document.addEventListener("orra:ring-front", function (e) {
    if (!e.detail || !e.detail.colour) return;
    pendingFrontColour = e.detail.colour;
    if (dockMove) return; /* word/dock hold the destination */
    paintWord(e.detail.colour);
  });
  document.addEventListener("orra:ring-settle", function (e) {
    pendingFrontColour = null;
    var settled = (e.detail && e.detail.colour) || Orra.state.get().colour;
    if (dockMove && settled === dockMove.colour) {
      finishDockMove();
    } else if (dockMove) {
      /* Intermediate settle at a lead/brake target (low fps can
         let the spring settle there between controller frames):
         not a cancellation — the controller resumes toward the
         destination next frame. Grab/keyboard cancel explicitly.
         No size/price/OOS application until the real settle. */
      dbgLog("dock-move intermediate settle " + settled + ", resuming to " + dockMove.colour);
      return;
    } else {
      applyPendingSize();
      fixOutOfStockSize("ring");
      paintVariant(Orra.state.get(), {});
    }
    var v = Orra.state.get(), live = $("#ring-live");
    if (live) live.textContent = Orra.COLOURS[v.colour].name + ", " +
      Orra.SIZES[v.size].label + ", " + Orra.money(Orra.SIZES[v.size].price) +
      ". " + Orra.state.stock().text;
  });
  /* Grabbing the carousel (or arrow-keying it) cancels a dock
     move at once; the user's hand owns the ring from there. */
  document.addEventListener("pointerdown", function (e) {
    if (dockMove && e.target.closest && e.target.closest("[data-act1]")) {
      cancelDockMove("grab");
    }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (dockMove && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home") &&
        e.target.closest && e.target.closest("[data-ring]")) {
      cancelDockMove("grab");
    }
  }, true);

  $$(".dock-colours .swatch").forEach(function (b) {
    b.addEventListener("click", function () {
      /* Always runs the move, even when this colour is already
         selected/front: during inertia that is a deliberate
         "stop here", not a no-op. */
      startDockMove(b.dataset.colour, null);
    });
  });
  $$(".dock-sizes .size-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      if (ringMoving()) {
        /* Price/size apply on settle, never mid-drag/mid-move;
           pressed state gives immediate feedback. */
        pendingSize = b.dataset.size;
        $$(".dock-sizes .size-btn").forEach(function (x) {
          x.setAttribute("aria-pressed", String(x === b));
        });
        dbgLog("size pending " + pendingSize + " (ring moving)");
        return;
      }
      /* Size-only change, source "ring": dock owns size, the ring
         must not spring to the exact-size card (up to 5 cards). */
      Orra.state.set({ size: b.dataset.size }, "ring");
    });
  });

  /* ---------------- add to cart + fly ---------------- */
  function addCurrent(fromBtn) {
    if (dockMove) {
      toast("One moment — still swinging to " +
        Orra.COLOURS[dockMove.colour].name + ".");
      return;
    }
    var v = Orra.state.get();
    var res = Orra.cart.add(v.colour, v.size, 1);
    if (!res.ok) { toast(Orra.state.stock().text); return; }
    toast(Orra.COLOURS[v.colour].name + " " + Orra.SIZES[v.size].label +
      (res.capped ? " — that is all the stock there is, cart holds the lot."
                  : " added to your cart."));
    var cartBtn = $("#cart-open");
    Orra.flyToCart(fromBtn, cartBtn, v.colour, v.size, function () {
      Orra.drawer.open();
    });
  }
  ["#dock-add", "#close-add"].forEach(function (sel) {
    var btn = $(sel);
    if (btn) btn.addEventListener("click", function () { addCurrent(btn); });
  });

  /* ---------------- overlays: specs + contact sheet ----------------
     Native <dialog> gives trap/Escape; we add scroll lock, backdrop
     click, and exact scroll + focus return to the opener. */
  var overlayReturn = null;
  function overlayScrollState(dlg) {
    var scrollable = dlg.scrollHeight > dlg.clientHeight + 4;
    dlg.classList.toggle("is-scrollable", scrollable);
    dlg.classList.toggle("at-end",
      dlg.scrollTop + dlg.clientHeight >= dlg.scrollHeight - 8);
  }
  function openOverlay(dlg, opener) {
    if (!dlg || dlg.open) return;
    overlayReturn = { el: opener || document.activeElement, y: window.scrollY };
    document.documentElement.style.overflow = "hidden";
    dlg.showModal();
    dlg.scrollTop = 0;
    overlayScrollState(dlg);
    var close = dlg.querySelector("[data-close-overlay]");
    if (close) close.focus({ preventScroll: true });
  }
  function closeOverlay(dlg) {
    if (!dlg || !dlg.open) return;
    dlg.close();
  }
  $$("dialog.overlay").forEach(function (dlg) {
    dlg.addEventListener("scroll", function () { overlayScrollState(dlg); },
      { passive: true });
    dlg.addEventListener("close", function () {
      document.documentElement.style.overflow = "";
      if (overlayReturn) {
        window.scrollTo(0, overlayReturn.y);
        if (overlayReturn.el && overlayReturn.el.focus) overlayReturn.el.focus();
        overlayReturn = null;
      }
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) closeOverlay(dlg); /* backdrop */
      if (e.target.closest && e.target.closest("[data-close-overlay]")) closeOverlay(dlg);
    });
  });
  $$("[data-open-specs]").forEach(function (b) {
    b.addEventListener("click", function () { openOverlay($("#specs-dialog"), b); });
  });
  $$("[data-open-sheet]").forEach(function (b) {
    b.addEventListener("click", function () { openOverlay($("#sheet-dialog"), b); });
  });
  $$(".sheet-cell").forEach(function (cell) {
    cell.addEventListener("click", function () {
      if (cell.disabled) return;
      /* Same capped shortest-path move as a swatch tap; the exact
         size is pending and commits on settle. */
      startDockMove(cell.dataset.colour, cell.dataset.size);
      closeOverlay($("#sheet-dialog"));
      toast(Orra.COLOURS[cell.dataset.colour].name + " " +
        Orra.SIZES[cell.dataset.size].label + " set in the dock.");
    });
  });

  document.addEventListener("orra:drawer", function (e) {
    document.body.classList.toggle("drawer-open", !!(e.detail && e.detail.open));
  });

  /* drawer proof link: close first, then jump */
  var drawerReviews = $("#drawer-reviews-link");
  if (drawerReviews) drawerReviews.addEventListener("click", function (e) {
    e.preventDefault();
    Orra.drawer.close();
    setTimeout(function () {
      var r = $("#reviews");
      if (r) r.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth" });
    }, reduced.matches ? 0 : 120);
  });

  /* ---------------- cart rendering (drawer / cart page / checkout) ---------------- */
  var shownTotal = 0, lastCount = -1;
  function lineHTML(item, idx) {
    var unit = Orra.priceOf(item);
    var thumb, name, meta;
    if (item.addon) {
      thumb = '<span class="addon-thumb" aria-hidden="true">SEAL</span>';
      name = Orra.ADDON.name; meta = "Fits every Bottle One cap";
    } else {
      var c = Orra.COLOURS[item.colour], s = Orra.SIZES[item.size];
      thumb = '<img src="' + Orra.imageFor(item.colour) + '" alt="Bottle One in ' + c.name + '" width="800" height="1200">';
      name = "Orra Bottle One"; meta = c.name + " · " + s.label + " · " + s.weight;
    }
    return '<div class="cart-line" data-line="' + idx + '">' + thumb +
      '<div><p class="line-name">' + name + '</p><p class="line-meta">' + meta + '</p>' +
      '<span class="qty"><button type="button" data-dec="' + idx + '" aria-label="One fewer">−</button>' +
      '<b>' + item.qty + '</b>' +
      '<button type="button" data-inc="' + idx + '" aria-label="One more">+</button></span> ' +
      '<button type="button" class="text-btn line-remove" data-remove="' + idx + '">Remove</button></div>' +
      '<b class="line-price">' + money(unit * item.qty) + '</b></div>';
  }
  function summaryHTML(t, delivery) {
    var rows = '<div><span>Subtotal</span><span>' + money(t.sub) + '</span></div>';
    if (t.discount > 0) rows += '<div class="discount"><span>Promo ' + t.promo +
      ' (−10%)</span><span>−' + money(t.discount) + '</span></div>';
    rows += '<div><span>Delivery' + (delivery === "express" ? " (express)" : "") + '</span><span>' +
      (t.ship === 0 ? "Free" : money(t.ship)) + '</span></div>';
    rows += '<div class="total"><span>Total</span><span data-total>' + money(t.total) + '</span></div>';
    return '<div class="summary-rows">' + rows + '</div>';
  }
  function renderCart(detail) {
    var items = detail.items, t = detail.totals;

    var countEl = $("#cart-count");
    if (countEl) {
      countEl.textContent = detail.count;
      if (lastCount >= 0 && detail.count !== lastCount && !reduced.matches) {
        countEl.classList.remove("roll"); void countEl.offsetWidth; countEl.classList.add("roll");
      }
    }
    lastCount = detail.count;

    /* free-delivery meters (drawer on index, summary on cart page) */
    $$('[id="ship-remaining"]').forEach(function (el) {
      el.textContent = t.freeShipAway > 0 ? money(t.freeShipAway).replace(/\.00$/, "") : "$0";
    });
    $$('[id="ship-remaining-label"]').forEach(function (el) {
      el.textContent = !items.length ? "from free delivery"
        : t.freeShipAway > 0 ? "from free delivery" : "— free delivery unlocked";
    });
    $$('[id="ship-bar"]').forEach(function (el) {
      el.setAttribute("aria-valuenow", String(Math.round(t.freeShipProgress * 90)));
    });
    $$('[id="ship-bar-fill"]').forEach(function (el) {
      el.style.width = (t.freeShipProgress * 100) + "%";
    });

    var linesHTML = items.length ? items.map(lineHTML).join("")
      : '<p class="drawer-empty">Nothing in here yet. The ring up top is the fun part.</p>';
    var hasSeal = items.some(function (i) { return i.addon; });
    if (items.length && t.freeShipAway > 0 && !hasSeal && $("#drawer-body")) {
      linesHTML += '<div class="addon-offer"><span class="addon-thumb" aria-hidden="true">SEAL</span>' +
        '<p><b>Spare cap seal, $6.</b><br>One relevant extra, offered only while you are under free delivery.</p>' +
        '<button type="button" class="add-btn" data-add-seal>Add seal</button></div>';
    }
    var drawerBody = $("#drawer-body"); if (drawerBody) drawerBody.innerHTML = linesHTML;
    var cartLines = $("#cart-lines");
    if (cartLines) cartLines.innerHTML = items.length ? items.map(lineHTML).join("")
      : '<p>Nothing in here yet. <a href="./index.html#ring-act">Throw the ring</a> and pick a colour.</p>';

    var drawerSummary = $("#drawer-summary");
    if (drawerSummary) {
      drawerSummary.innerHTML = items.length ? summaryHTML(t, "standard") : "";
      var totalEl = drawerSummary.querySelector("[data-total]");
      if (totalEl) { Orra.countUp(totalEl, shownTotal, t.total); }
    }
    shownTotal = t.total;
    var cartSummary = $("#cart-summary");
    if (cartSummary) cartSummary.innerHTML = items.length ? summaryHTML(t, "standard") : "";

    $$("[data-hide-when-empty]").forEach(function (el) {
      el.hidden = !items.length;
    });
    document.body.classList.toggle("cart-empty", !items.length);
    var checkoutBtn = $("#drawer-checkout");
    if (checkoutBtn) checkoutBtn.setAttribute("aria-disabled", String(!items.length));
    var cartCheckoutBtn = $("#cart-checkout-btn");
    if (cartCheckoutBtn) cartCheckoutBtn.setAttribute("aria-disabled", String(!items.length));

    renderCheckoutSummary();
  }
  document.addEventListener("orra:cart", function (e) { renderCart(e.detail); });

  /* qty / remove / seal, delegated (drawer + cart page share markup) */
  document.addEventListener("click", function (e) {
    var inc = e.target.closest && e.target.closest("[data-inc]");
    var dec = e.target.closest && e.target.closest("[data-dec]");
    var rem = e.target.closest && e.target.closest("[data-remove]");
    var seal = e.target.closest && e.target.closest("[data-add-seal]");
    if (seal) { Orra.cart.addAddon(1); toast("Spare seal added."); return; }
    var btn = inc || dec || rem;
    if (!btn) return;
    var idx = +(inc ? inc.dataset.inc : dec ? dec.dataset.dec : rem.dataset.remove);
    var items = Orra.cart.items();
    if (!items[idx]) return;
    var focusSel = inc ? '[data-inc="' + idx + '"]' : dec ? '[data-dec="' + idx + '"]' : null;
    function apply() {
      if (rem) Orra.cart.remove(idx);
      else Orra.cart.setQty(idx, items[idx].qty + (inc ? 1 : -1));
      if (focusSel) {
        var again = document.querySelector(
          (Orra.drawer.isOpen() ? "#drawer-body " : "") + focusSel) ||
          document.querySelector(focusSel);
        if (again) again.focus();
      }
    }
    if (rem && !reduced.matches) {
      var row = btn.closest(".cart-line");
      if (row) { row.classList.add("leaving"); setTimeout(apply, 240); return; }
    }
    apply();
  });

  /* promo forms (drawer + cart page) */
  $$("#promo-form").forEach(function (form) {
    var input = form.querySelector("#promo-input");
    if (input && Orra.cart.promo()) input.value = Orra.cart.promo();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var res = Orra.cart.applyPromo(input ? input.value : "");
      $$("#promo-msg").forEach(function (m) { m.textContent = res.message; });
      if (res.ok) toast(res.message);
    });
  });

  /* ---------------- checkout ---------------- */
  var deliveryChoice = "standard";
  function renderCheckoutSummary() {
    var linesEl = $("#checkout-lines"); if (!linesEl) return;
    var s = Orra.cart.summary(deliveryChoice);
    if (!s.lines.length) {
      linesEl.innerHTML = '<p>Your cart is empty. <a href="./index.html#ring-act">Pick a colour first.</a></p>';
      var cs0 = $("#checkout-summary"); if (cs0) cs0.innerHTML = "";
      return;
    }
    linesEl.innerHTML = '<div class="checkout-lines">' + s.lines.map(function (l) {
      return '<p><span>' + l.qty + " × " + l.name + " — " + l.meta + '</span><b>' +
        money(l.lineTotal) + '</b></p>';
    }).join("") + '</div>';
    var cs = $("#checkout-summary");
    if (cs) cs.innerHTML = summaryHTML(s.totals, deliveryChoice);
    var first = s.lines.filter(function (l) { return !l.addon; })[0];
    var img = $("#summary-img"), title = $("#summary-title");
    if (first && img) {
      img.src = Orra.imageFor(first.colour);
      img.alt = "Orra Bottle One in " + Orra.COLOURS[first.colour].name;
      if (title) title.textContent = "Bottle One, " + Orra.COLOURS[first.colour].name;
    }
  }
  $$('input[name="delivery"]').forEach(function (r) {
    r.addEventListener("change", function () {
      deliveryChoice = r.value === "express" ? "express" : "standard";
      renderCheckoutSummary();
    });
  });

  var form = $("#checkout-form");
  if (form) {
    var steps = [$("#step-1"), $("#step-2"), $("#step-3")];
    var progress = $("#progress-fill");
    function showStep(n) {
      steps.forEach(function (s, i) { if (s) s.hidden = i !== n - 1; });
      if (progress) progress.style.width = (n / 3 * 100) + "%";
      var sec = steps[n - 1];
      if (sec) sec.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
    }
    function fieldVal(id) { var el = $(id); return el ? el.value : ""; }
    function errorSummary(sec, errors) {
      if (!sec) return;
      var box = sec.querySelector(".error-summary");
      var msgs = Object.keys(errors).map(function (k) { return errors[k]; });
      if (!msgs.length) { if (box) box.remove(); return; }
      if (!box) {
        box = document.createElement("div");
        box.className = "error-summary";
        box.setAttribute("role", "alert");
        var head = sec.querySelector("h2");
        if (head && head.nextSibling) sec.insertBefore(box, head.nextSibling);
        else sec.appendChild(box);
      }
      box.innerHTML = "<b>" + (msgs.length === 1 ? "One thing to fix:"
        : msgs.length + " things to fix:") + "</b><ul>" +
        msgs.map(function (m) { return "<li>" + m + "</li>"; }).join("") + "</ul>";
    }
    function markErrors(errors, sec) {
      errorSummary(sec, errors);
      var firstBad = null;
      Object.keys(errors).forEach(function (k) {
        var input = $("#co-" + k); if (!input) return;
        var wrap = input.closest(".field");
        if (wrap) {
          wrap.classList.add("invalid");
          var err = wrap.querySelector(".error");
          if (err) err.textContent = errors[k];
        }
        input.setAttribute("aria-invalid", "true");
        if (!firstBad) firstBad = input;
      });
      var box = sec ? sec.querySelector(".error-summary") : null;
      if (box) {
        box.tabIndex = -1;
        box.focus({ preventScroll: true });
        box.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
      } else if (firstBad) firstBad.focus();
      return !firstBad;
    }
    function clearErrors(ids) {
      ids.forEach(function (k) {
        var input = $("#co-" + k); if (!input) return;
        var wrap = input.closest(".field");
        if (wrap) wrap.classList.remove("invalid");
        input.removeAttribute("aria-invalid");
      });
    }
    ["email", "name", "address", "city", "postcode", "cardname", "card", "expiry", "cvc"]
      .forEach(function (k) {
        var input = $("#co-" + k);
        if (input) input.addEventListener("input", function () { clearErrors([k]); });
      });
    var card = $("#co-card"), expiry = $("#co-expiry");
    if (card) card.addEventListener("input", function () {
      card.value = Orra.validate.formatCard(card.value);
    });
    if (expiry) expiry.addEventListener("input", function () {
      expiry.value = Orra.validate.formatExpiry(expiry.value);
    });

    var to2 = $("#to-step-2"), to3 = $("#to-step-3");
    if (to2) to2.addEventListener("click", function () {
      var fields = { email: fieldVal("#co-email"), name: fieldVal("#co-name"),
        address: fieldVal("#co-address"), city: fieldVal("#co-city"),
        postcode: fieldVal("#co-postcode") };
      clearErrors(Object.keys(fields));
      var res = Orra.validate.step(fields);
      if (res.ok) { errorSummary(steps[0], {}); showStep(2); } else markErrors(res.errors, steps[0]);
    });
    if (to3) to3.addEventListener("click", function () { showStep(3); });
    var back1 = $("#back-step-1"), back2 = $("#back-step-2");
    if (back1) back1.addEventListener("click", function () { showStep(1); });
    if (back2) back2.addEventListener("click", function () { showStep(2); });

    /* Enter inside a step advances that step instead of submitting
       the whole form into hidden payment fields */
    form.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || !e.target.matches("input")) return;
      if (steps[0] && !steps[0].hidden) { e.preventDefault(); if (to2) to2.click(); }
      else if (steps[1] && !steps[1].hidden) { e.preventDefault(); if (to3) to3.click(); }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!Orra.cart.count()) { toast("Your cart is empty — pick a colour first."); return; }
      /* validate details first: never land on payment with silent
         errors behind you */
      var detailFields = { email: fieldVal("#co-email"), name: fieldVal("#co-name"),
        address: fieldVal("#co-address"), city: fieldVal("#co-city"),
        postcode: fieldVal("#co-postcode") };
      var detailRes = Orra.validate.step(detailFields);
      if (!detailRes.ok) {
        showStep(1);
        clearErrors(Object.keys(detailFields));
        markErrors(detailRes.errors, steps[0]);
        return;
      }
      errorSummary(steps[0], {});
      if (steps[2] && steps[2].hidden) showStep(3);
      var fields = { cardname: fieldVal("#co-cardname"), card: fieldVal("#co-card"),
        expiry: fieldVal("#co-expiry"), cvc: fieldVal("#co-cvc") };
      clearErrors(Object.keys(fields));
      var res = Orra.validate.step(fields);
      if (!res.ok) { markErrors(res.errors, steps[2]); return; }
      errorSummary(steps[2], {});
      var s = Orra.cart.summary(deliveryChoice);
      var orderNo = "ORRA-" + String(Math.floor(100000 + Math.random() * 900000));
      $("#confirm-order").textContent = orderNo;
      $("#confirm-email").textContent = fieldVal("#co-email");
      $("#confirm-total").textContent = money(s.totals.total);
      $("#confirm-delivery").textContent = s.deliveryLabel;
      form.hidden = true;
      var confirm = $("#confirmation");
      confirm.hidden = false;
      Orra.cart.clear();
      confirm.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
      toast("Demo order " + orderNo + " placed. No real charge.");
    });
  }

  /* ---------------- reviews ---------------- */
  var reviewList = $("#review-list");
  if (reviewList) {
    var reviews = $$(".review", reviewList);
    var starFilter = 0;
    var votes = {};
    try { votes = JSON.parse(localStorage.getItem("orra-helpful") || "{}"); } catch (e) {}
    reviews.forEach(function (r, i) {
      r.dataset.order = i;
      var btn = r.querySelector(".helpful-btn");
      if (btn && votes[r.id]) {
        btn.setAttribute("aria-pressed", "true");
        var n = btn.querySelector("span");
        if (n) n.textContent = +r.dataset.helpful + 1;
      }
    });
    function applyReviews() {
      var sort = $("#f-sort").value;
      var q = $("#f-search").value.trim().toLowerCase();
      var verifiedOnly = $("#f-verified").checked;
      var visible = reviews.filter(function (r) {
        if (starFilter && +r.dataset.stars !== starFilter) return false;
        if (verifiedOnly && r.dataset.verified !== "1") return false;
        if (q && r.textContent.toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      var sorted = visible.slice();
      if (sort === "helpful") sorted.sort(function (a, b) { return b.dataset.helpful - a.dataset.helpful; });
      if (sort === "high") sorted.sort(function (a, b) { return b.dataset.stars - a.dataset.stars; });
      if (sort === "low") sorted.sort(function (a, b) { return a.dataset.stars - b.dataset.stars; });
      if (sort === "recent") sorted.sort(function (a, b) { return a.dataset.order - b.dataset.order; });
      reviews.forEach(function (r) { r.hidden = visible.indexOf(r) < 0; });
      sorted.forEach(function (r) { reviewList.appendChild(r); });
      $("#review-result-count").textContent =
        "Showing " + visible.length + " of 12 reviews" +
        (starFilter ? ", " + starFilter + " star only" : "") +
        (visible.length === 0 ? " — no reviews match. The negatives are still here under Show all." : "");
    }
    $$(".hist-row").forEach(function (row) {
      row.addEventListener("click", function () {
        var stars = +row.dataset.stars;
        starFilter = starFilter === stars ? 0 : stars;
        $$(".hist-row").forEach(function (r2) {
          r2.setAttribute("aria-pressed", String(+r2.dataset.stars === starFilter));
        });
        applyReviews();
      });
    });
    ["#f-sort", "#f-search", "#f-verified"].forEach(function (sel) {
      var el = $(sel);
      if (el) el.addEventListener("input", applyReviews);
    });
    var clear = $("#f-clear");
    if (clear) clear.addEventListener("click", function () {
      starFilter = 0;
      $$(".hist-row").forEach(function (r2) { r2.setAttribute("aria-pressed", "false"); });
      $("#f-sort").value = "recent"; $("#f-search").value = ""; $("#f-verified").checked = false;
      applyReviews();
    });
    reviewList.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest(".helpful-btn");
      if (!btn) return;
      var id = btn.dataset.review, review = document.getElementById(id);
      var n = btn.querySelector("span");
      if (votes[id]) {
        delete votes[id];
        btn.setAttribute("aria-pressed", "false");
        if (n && review) n.textContent = review.dataset.helpful;
      } else {
        votes[id] = 1;
        btn.setAttribute("aria-pressed", "true");
        if (n && review) n.textContent = +review.dataset.helpful + 1;
      }
      try { localStorage.setItem("orra-helpful", JSON.stringify(votes)); } catch (err) {}
    });
    /* chapter proof quotes: make sure the target review is visible */
    $$('.chapter-copy cite a[href^="#r"]').forEach(function (a) {
      a.addEventListener("click", function () {
        var target = document.getElementById(a.getAttribute("href").slice(1));
        if (target && target.hidden && clear) clear.click();
      });
    });
  }

  /* ---------------- chapter entrances ---------------- */
  if (!reduced.matches && "IntersectionObserver" in window) {
    document.documentElement.classList.add("js-anim");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    $$(".chapter").forEach(function (ch) { io.observe(ch); });
  } else {
    $$(".chapter").forEach(function (ch) { ch.classList.add("in"); });
  }

  /* ---------------- debug overlay (?debug=1 only) ----------------
     Invisible without the param. Logs pointer/scroll/handoff/drag
     state so a phone report can be precise: open with ?debug=1,
     reproduce, tap Copy, paste the log back. */
  (function initDebug() {
    var on = false;
    try { on = new URLSearchParams(window.location.search).get("debug") === "1"; }
    catch (e) {}
    if (!on) return;
    var t0 = performance.now();
    var lines = [];
    var panel = document.createElement("div");
    panel.id = "orra-debug";
    panel.style.cssText =
      "position:fixed;top:8px;left:8px;z-index:99999;pointer-events:none;" +
      "max-width:min(94vw,440px);max-height:58vh;overflow:auto;" +
      "background:rgba(8,10,8,.9);color:#c9f7c9;border:1px solid #4a7;" +
      "font:11px/1.45 ui-monospace,Menlo,monospace;padding:8px 10px;" +
      "white-space:pre-wrap;word-break:break-word";
    var head = document.createElement("div");
    var logEl = document.createElement("div");
    var bar = document.createElement("div");
    bar.style.cssText = "pointer-events:auto;margin:6px 0";
    var copyBtn = document.createElement("button");
    copyBtn.type = "button"; copyBtn.textContent = "Copy debug log";
    var clearBtn = document.createElement("button");
    clearBtn.type = "button"; clearBtn.textContent = "Clear";
    [copyBtn, clearBtn].forEach(function (b) {
      b.style.cssText = "font:inherit;margin-right:8px;padding:6px 10px;" +
        "background:#173;color:#fff;border:1px solid #4a7";
      bar.appendChild(b);
    });
    panel.appendChild(head); panel.appendChild(bar); panel.appendChild(logEl);
    document.body.appendChild(panel);
    function stamp() { return ((performance.now() - t0) / 1000).toFixed(2) + "s"; }
    function log(msg) {
      lines.push(stamp() + " " + msg);
      if (lines.length > 160) lines.splice(0, lines.length - 160);
      logEl.textContent = lines.join("\n");
      panel.scrollTop = panel.scrollHeight;
    }
    Orra.debugLog = log;
    function snapshot() {
      var d = ringDbg();
      var st = (Orra.stage && Orra.stage.debug) ? Orra.stage.debug() : null;
      var v = Orra.state.get();
      return "build " + BUILD + "  " + window.location.pathname +
        "\nscrollY=" + Math.round(window.scrollY) +
        "  handoff=" + (st ? Number(st.handoff || 0).toFixed(3) : "?") +
        "  chapter=" + (st && st.active ? st.active : "?") +
        "\nbody.class=" + (document.body.className || "-") +
        "\nring mode=" + (d ? d.mode : "none") +
        " p=" + (d ? d.p.toFixed(2) : "-") +
        " v=" + (d ? d.velocity.toFixed(2) : "-") +
        " front=" + (d ? d.front : "-") + " (" + frontColour() + ")" +
        "\nstate=" + v.colour + "/" + v.size +
        " pendingSize=" + (pendingSize || "-") +
        " dockMove=" + (dockMove ? dockMove.colour + "->idx" + dockMove.destIndex : "-") +
        "\nword=" + (($("#colourway-word") || {}).textContent || "-") +
        " dock=" + (($("#dock-colour-name") || {}).textContent || "-") +
        " price=" + (($("#dock-price") || {}).textContent || "-");
    }
    head.textContent = snapshot();
    setInterval(function () { head.textContent = snapshot(); }, 250);
    copyBtn.addEventListener("click", function () {
      var text = snapshot() + "\n--- log ---\n" + lines.join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { log("copied to clipboard"); },
          function () { log("clipboard failed; long-press to select"); });
      } else log("no clipboard API; long-press to select");
    });
    clearBtn.addEventListener("click", function () {
      lines = []; logEl.textContent = ""; log("cleared");
    });
    function tgt(e) {
      var el = e.target;
      if (!el || !el.tagName) return "?";
      var s = el.tagName.toLowerCase();
      if (el.id) s += "#" + el.id;
      if (el.dataset && el.dataset.colour) s += "[colour=" + el.dataset.colour + "]";
      if (el.dataset && el.dataset.size) s += "[size=" + el.dataset.size + "]";
      return s;
    }
    var lastMove = 0, lastScroll = 0;
    ["pointerdown", "pointerup", "pointercancel", "contextmenu"].forEach(function (type) {
      document.addEventListener(type, function (e) {
        log(type + " " + tgt(e) + " x=" + Math.round(e.clientX || 0) +
          " y=" + Math.round(e.clientY || 0) +
          " ptr=" + (e.pointerType || "-") + " scrollY=" + Math.round(window.scrollY));
      }, true);
    });
    document.addEventListener("pointermove", function (e) {
      var now = performance.now();
      if (now - lastMove < 150) return;
      lastMove = now;
      log("pointermove x=" + Math.round(e.clientX || 0) + " y=" +
        Math.round(e.clientY || 0) + " buttons=" + (e.buttons || 0) +
        " scrollY=" + Math.round(window.scrollY));
    }, true);
    window.addEventListener("scroll", function () {
      var now = performance.now();
      if (now - lastScroll < 200) return;
      lastScroll = now;
      var st = (Orra.stage && Orra.stage.debug) ? Orra.stage.debug() : null;
      log("scroll scrollY=" + Math.round(window.scrollY) +
        " handoff=" + (st ? Number(st.handoff || 0).toFixed(3) : "?"));
    }, { passive: true });
    ["orra:ring-front", "orra:ring-settle", "orra:variant"].forEach(function (type) {
      document.addEventListener(type, function (e) {
        log(type + " " + JSON.stringify(e.detail || {}));
      });
    });
    window.addEventListener("resize", function () {
      log("resize " + window.innerWidth + "x" + window.innerHeight);
    });
    document.addEventListener("visibilitychange", function () {
      log("visibility " + document.visibilityState);
    });
    window.addEventListener("pageshow", function (e) {
      log("pageshow persisted=" + !!e.persisted + " build=" + BUILD);
    });
    window.addEventListener("pagehide", function (e) {
      log("pagehide persisted=" + !!e.persisted);
    });
    window.addEventListener("error", function (e) {
      log("ERROR " + (e.message || e.type));
    });
    log("debug on, build " + BUILD + ", ua=" + navigator.userAgent);
  })();

  /* bfcache/tab-restore can resurrect a stale dock paint; resync
     word+dock from state on restore (build marker in the footer
     shows which version actually came back). */
  window.addEventListener("pageshow", function (e) {
    if (e.persisted && !dockMove) paintVariant(Orra.state.get(), {});
  });

  /* Persisted-variant sync (v12): state.js announces "init" from a
     DOMContentLoaded listener registered before ring.js, so it
     fires before ring init registers its orra:variant listener.
     Ring init then only exact-matches colour+size against its 10
     cards; the 5 combos with no card (bone/500, clay/500,
     sage/750, cobalt/1000, ink/1000) stayed centred on clay/750,
     ring-front painted the word CLAY, and the first drag settled
     onto the wrong colour (silently switching size when that
     colour was out of stock in the persisted size).
     ui.js is the last script, so a DOMContentLoaded listener
     registered here runs AFTER ring/stage init within the same
     dispatch (still before first paint): re-announce "init" and
     the ring's handler centres the restored colour (exact card
     if one exists, else nearest card of that colour — the dock
     keeps owning the size), repainting word/field via ring-front
     and dock/price via renderVariant. Idempotent for the 10
     exact combos (ring already front, handler no-ops).
     One rAF retry covers a ring init deferred past
     DOMContentLoaded; it stops the moment the user grabs the
     ring or a dock move starts, so it can never fight a gesture. */
  function announceInit() {
    if (Orra.state.announce) Orra.state.announce("init");
    else {
      var v = Orra.state.get();
      document.dispatchEvent(new CustomEvent("orra:variant", {
        detail: { colour: v.colour, size: v.size, source: "init" }
      }));
    }
  }
  function syncInitialVariant(retriesLeft) {
    announceInit();
    if (!retriesLeft || !$("[data-ring]")) return;
    requestAnimationFrame(function () {
      if (dockMove || ringMoving()) return; /* user's hand owns it now */
      var ringReady = !!(Orra.ring && Orra.ring.debug);
      if (!ringReady || frontColour() !== Orra.state.get().colour) {
        syncInitialVariant(retriesLeft - 1);
      }
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      syncInitialVariant(120); /* ~2s of frames, only while unsynced */
    });
  } else {
    syncInitialVariant(120); /* ui.js itself loaded after DOMContentLoaded */
  }

  /* initial paint (init re-announced above on DOMContentLoaded) */
  renderVariant();
  renderCart({ items: Orra.cart.items(), count: Orra.cart.count(), totals: Orra.cart.totals("standard") });
})();
