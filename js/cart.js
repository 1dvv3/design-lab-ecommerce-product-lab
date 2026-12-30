"use strict";
/* Orra cart engine (Design Lab v2). Commerce logic kept from v1, restaged
   as a clean module with the plan's contracts:
     Event "orra:cart" on document, detail { items, count, subtotal, totals }
     fired on every mutation and once on load.
   Line item: { colour, size, qty } or { addon: "seal", qty }.
   localStorage keys kept from v1: orra-cart, orra-promo.
   Also owns: promo, checkout validation, summary-first checkout data,
   fly-to-cart, counting figures, drawer dialog mechanics (trap/lock/return).
   Rendering lines/totals HTML is the layout builder's job; this module
   supplies the numbers and the motion primitives. */
window.Orra = window.Orra || {};

(function () {
  var CART_KEY = "orra-cart", PROMO_KEY = "orra-promo";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  function read() {
    try {
      var c = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(c)) return [];
      return c.filter(function (i) {
        return i && i.qty > 0 && (i.addon === Orra.ADDON.id ||
          (Orra.COLOURS[i.colour] && Orra.SIZES[i.size]));
      });
    } catch (e) { return []; }
  }
  function promoCode() {
    try {
      var p = localStorage.getItem(PROMO_KEY);
      return p && Orra.PROMOS[p] ? p : null;
    } catch (e) { return null; }
  }
  function count(items) { return items.reduce(function (n, i) { return n + i.qty; }, 0); }
  function subtotal(items) {
    return items.reduce(function (n, i) { return n + Orra.priceOf(i) * i.qty; }, 0);
  }
  function totals(items, delivery) {
    items = items || read();
    var sub = subtotal(items);
    var rate = promoCode() ? Orra.PROMOS[promoCode()] : 0;
    var discount = Math.round(sub * rate * 100) / 100;
    var ship = 0;
    if (items.length) {
      ship = delivery === "express" ? Orra.EXPRESS_COST
        : (sub - discount >= Orra.FREE_SHIP ? 0 : Orra.SHIP_COST);
    }
    var away = Math.max(0, Math.round((Orra.FREE_SHIP - (sub - discount)) * 100) / 100);
    return {
      sub: sub, discount: discount, ship: ship,
      total: Math.round((sub - discount + ship) * 100) / 100,
      freeShipAway: away,
      freeShipProgress: Math.min(1, (sub - discount) / Orra.FREE_SHIP),
      promo: promoCode()
    };
  }
  function emit() {
    var items = read();
    document.dispatchEvent(new CustomEvent("orra:cart", {
      detail: { items: items, count: count(items), subtotal: subtotal(items), totals: totals(items, "standard") }
    }));
  }
  function write(items) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) {}
    emit();
  }
  function findLine(items, colour, size, addon) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (addon ? it.addon === addon : (it.colour === colour && it.size === size)) return i;
    }
    return -1;
  }

  Orra.cart = {
    items: read,
    count: function () { return count(read()); },
    subtotal: function () { return subtotal(read()); },
    totals: function (delivery) { return totals(read(), delivery); },
    promo: promoCode,

    /* Stock-capped add. Returns { ok, added, capped, stockLeft, reason? }.
       Out-of-stock combinations are refused, never silently substituted. */
    add: function (colour, size, qty) {
      qty = qty || 1;
      var stock = Orra.stockOf(colour, size);
      if (stock === 0) return { ok: false, added: 0, reason: "out-of-stock" };
      var items = read(), idx = findLine(items, colour, size);
      var have = idx >= 0 ? items[idx].qty : 0;
      var next = Math.min(have + qty, stock);
      if (idx >= 0) items[idx].qty = next;
      else items.push({ colour: colour, size: size, qty: next });
      write(items);
      return { ok: true, added: next - have, capped: next - have < qty, stockLeft: stock - next };
    },
    addAddon: function (qty) {
      var items = read(), idx = findLine(items, null, null, Orra.ADDON.id);
      if (idx >= 0) items[idx].qty = Math.min(items[idx].qty + (qty || 1), 20);
      else items.push({ addon: Orra.ADDON.id, qty: qty || 1 });
      write(items);
      return { ok: true };
    },
    /* qty <= 0 removes the line. Bottle lines cap at stock, addon at 20. */
    setQty: function (idx, qty) {
      var items = read();
      if (!items[idx]) return;
      if (qty <= 0) items.splice(idx, 1);
      else {
        var cap = items[idx].addon ? 20 : Math.max(Orra.stockOf(items[idx].colour, items[idx].size), 1);
        items[idx].qty = Math.min(qty, cap);
      }
      write(items);
    },
    remove: function (idx) { Orra.cart.setQty(idx, 0); },
    clear: function () {
      try { localStorage.removeItem(PROMO_KEY); } catch (e) {}
      write([]);
    },

    applyPromo: function (code) {
      code = String(code || "").trim().toUpperCase();
      if (Orra.PROMOS[code]) {
        try { localStorage.setItem(PROMO_KEY, code); } catch (e) {}
        emit();
        return { ok: true, code: code, message: code + " applied, " + Math.round(Orra.PROMOS[code] * 100) + "% off the subtotal." };
      }
      try { localStorage.removeItem(PROMO_KEY); } catch (e) {}
      emit();
      return { ok: false, message: "That code is not valid in this demo. Try ORRA10." };
    },

    /* Summary-first checkout (plan: restate every choice before any form).
       Returns structured data; layout renders it at poster scale. */
    summary: function (delivery) {
      var items = read(), t = totals(items, delivery || "standard");
      return {
        lines: items.map(function (i) {
          if (i.addon) return { name: Orra.ADDON.name, meta: "Fits every Bottle One cap", qty: i.qty, unit: Orra.ADDON.price, lineTotal: Orra.ADDON.price * i.qty, addon: true };
          var c = Orra.COLOURS[i.colour], s = Orra.SIZES[i.size];
          return {
            name: "Orra Bottle One", colour: i.colour, size: i.size,
            meta: c.name + " · " + s.label + " · " + s.weight,
            qty: i.qty, unit: s.price, lineTotal: s.price * i.qty
          };
        }),
        count: count(items),
        delivery: delivery || "standard",
        deliveryLabel: delivery === "express" ? "Express, 1 to 2 business days" : "Standard, 3 to 5 business days",
        ratingLine: "4.1 from 12 reviews",
        totals: t
      };
    }
  };

  /* ---------- checkout validation (v1 logic, kept verbatim in behaviour) ---------- */
  Orra.validate = {
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim()); },
    name: function (v) { return String(v || "").trim().length >= 2; },
    address: function (v) { return String(v || "").trim().length >= 5; },
    city: function (v) { return String(v || "").trim().length >= 2; },
    postcode: function (v) { return /^\d{4}$/.test(String(v || "").trim()); },
    card: function (v) {
      var d = String(v || "").replace(/\D/g, "");
      if (d.length < 15 || d.length > 16) return false;
      var sum = 0;
      for (var i = 0; i < d.length; i++) {
        var n = +d[d.length - 1 - i];
        if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
        sum += n;
      }
      return sum % 10 === 0;
    },
    expiry: function (v) {
      var m = /^(\d{2})\/(\d{2})$/.exec(String(v || "").trim());
      if (!m) return false;
      var mm = +m[1], yy = 2000 + +m[2], now = new Date();
      if (mm < 1 || mm > 12) return false;
      return yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1);
    },
    cvc: function (v) { return /^\d{3,4}$/.test(String(v || "").trim()); },
    /* Validate a whole step at once: fields = { email: value, ... }.
       Returns { ok, errors: { field: message } } with specific messages. */
    step: function (fields) {
      var messages = {
        email: "That email needs an @ and a domain, like you@example.com.",
        name: "Add the name for the delivery label.",
        address: "Add the street address.",
        city: "Add the suburb or city.",
        postcode: "That postcode needs 4 digits.",
        cardname: "Add the name on the card.",
        card: "That card number does not check out. Demo card: 4242 4242 4242 4242.",
        expiry: "Expiry is MM/YY and must be in the future.",
        cvc: "The CVC is the 3 or 4 digit code on the back."
      };
      var errors = {}, ok = true;
      Object.keys(fields).forEach(function (k) {
        var fn = k === "cardname" ? Orra.validate.name : Orra.validate[k];
        if (fn && !fn(fields[k])) { errors[k] = messages[k] || "Check this field."; ok = false; }
      });
      return { ok: ok, errors: errors };
    },
    formatCard: function (v) {
      return String(v || "").replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
    },
    formatExpiry: function (v) {
      var d = String(v || "").replace(/\D/g, "").slice(0, 4);
      return d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d;
    }
  };

  /* ---------- counting figures (subtotal, badge) ---------- */
  Orra.countUp = function (el, from, to, format) {
    if (!el) return;
    format = format || function (n) { return Orra.money(n); };
    if (reduced.matches || from === to) { el.textContent = format(to); return; }
    var start = null, dur = 520;
    function tick(t) {
      if (!start) start = t;
      var p = Math.min(1, (t - start) / dur);
      var eased = 1 - Math.pow(1 - p, 4); /* easeOutQuart */
      el.textContent = format(from + (to - from) * eased);
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = format(to);
    }
    requestAnimationFrame(tick);
  };

  /* ---------- fly-to-cart ----------
     Mini bottle arcs from the Add button to the Cart button; onLand fires
     when it arrives (badge rolls then, not before — research finding).
     Reduced motion: no flight, onLand fires immediately. */
  Orra.flyToCart = function (fromEl, toEl, colour, size, onLand) {
    onLand = onLand || function () {};
    if (!fromEl || !toEl || reduced.matches || !fromEl.animate) { onLand(); return; }
    var a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    var x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
    var x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
    var lift = Math.min(180, Math.abs(x1 - x0) * 0.35 + 60);
    var ghost = document.createElement("div");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.cssText = "position:fixed;left:0;top:0;width:44px;height:70px;z-index:120;" +
      "pointer-events:none;will-change:transform,opacity;";
    var img = Orra.imageFor(colour);
    ghost.innerHTML = img
      ? '<img src="' + img + '" alt="" style="width:100%;height:100%;object-fit:contain">'
      : Orra.bottleSVG(colour, size || "750", "front");
    var svg = ghost.querySelector("svg");
    if (svg) { svg.style.width = "100%"; svg.style.height = "100%"; }
    document.body.appendChild(ghost);
    var frames = [];
    for (var i = 0; i <= 10; i++) {
      var p = i / 10;
      var x = x0 + (x1 - x0) * p;
      var y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * lift;
      var scale = 1 - 0.72 * p;
      frames.push({
        transform: "translate(" + (x - 22) + "px," + (y - 35) + "px) scale(" + scale + ") rotate(" + (p * 14 - 7) + "deg)",
        opacity: p > 0.9 ? 1 - (p - 0.9) * 10 : 1,
        offset: p
      });
    }
    var anim = ghost.animate(frames, { duration: 680, easing: "cubic-bezier(.25,.74,.22,.99)" });
    anim.onfinish = function () { ghost.remove(); onLand(); };
    anim.oncancel = function () { ghost.remove(); };
  };

  /* ---------- drawer dialog mechanics ----------
     Contract: [data-drawer] panel + [data-scrim]; open class "is-open" on
     both (layout CSS owns the slide). Focus trap, Escape, scroll lock,
     focus return — v1 had none of these; the plan calls that a defect. */
  var drawerState = { open: false, returnFocus: null, prevOverflow: "" };
  function focusables(root) {
    return Array.prototype.slice.call(root.querySelectorAll(
      'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
    )).filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
  }
  Orra.drawer = {
    open: function () {
      var d = document.querySelector("[data-drawer]"), s = document.querySelector("[data-scrim]");
      if (!d || drawerState.open) return;
      drawerState.open = true;
      drawerState.returnFocus = document.activeElement;
      drawerState.prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = "hidden";
      d.classList.add("is-open"); if (s) s.classList.add("is-open");
      d.removeAttribute("aria-hidden"); d.removeAttribute("inert");
      var first = d.querySelector("[data-drawer-close]") || focusables(d)[0];
      if (first) first.focus();
      document.dispatchEvent(new CustomEvent("orra:drawer", { detail: { open: true } }));
    },
    close: function () {
      var d = document.querySelector("[data-drawer]"), s = document.querySelector("[data-scrim]");
      if (!d || !drawerState.open) return;
      drawerState.open = false;
      document.documentElement.style.overflow = drawerState.prevOverflow;
      d.classList.remove("is-open"); if (s) s.classList.remove("is-open");
      d.setAttribute("aria-hidden", "true"); d.setAttribute("inert", "");
      if (drawerState.returnFocus && drawerState.returnFocus.focus) drawerState.returnFocus.focus();
      document.dispatchEvent(new CustomEvent("orra:drawer", { detail: { open: false } }));
    },
    isOpen: function () { return drawerState.open; }
  };
  document.addEventListener("keydown", function (e) {
    if (!drawerState.open) return;
    if (e.key === "Escape") { Orra.drawer.close(); return; }
    if (e.key !== "Tab") return;
    var d = document.querySelector("[data-drawer]");
    if (!d) return;
    var f = focusables(d);
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("[data-scrim]")) Orra.drawer.close();
    if (e.target.closest && e.target.closest("[data-drawer-close]")) Orra.drawer.close();
    if (e.target.closest && e.target.closest("[data-open-cart]")) Orra.drawer.open();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", emit);
  } else {
    emit();
  }
})();
