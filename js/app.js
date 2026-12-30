"use strict";
/* Orra Bottle One. Fictional demo store. Cart and votes persist in localStorage. */

var COLOURS = {
  bone:   { name: "Bone",   body: "#e9e2d2", shade: "#cfc3aa", deep: "#a99a7d", cap: "#2b2721", ink: "#2b2721", field: "#efe9da" },
  ink:    { name: "Ink",    body: "#2a2a2e", shade: "#1b1b1f", deep: "#101013", cap: "#c8c8ce", ink: "#f2f2f4", field: "#d9d9de" },
  clay:   { name: "Clay",   body: "#c05f36", shade: "#a04a28", deep: "#7c3819", cap: "#2b1a12", ink: "#fff3ea", field: "#f3ddd0" },
  sage:   { name: "Sage",   body: "#8b9a80", shade: "#71826a", deep: "#55654e", cap: "#232a20", ink: "#f4f7f0", field: "#e2e8dc" },
  cobalt: { name: "Cobalt", body: "#2c4fa3", shade: "#213d80", deep: "#162a5c", cap: "#d7deef", ink: "#eef2fc", field: "#dbe3f4" }
};
var SIZES = {
  "500":  { label: "500 ml", price: 54, height: 300, weight: "310 g", stock: { bone: 14, ink: 9, clay: 0, sage: 6, cobalt: 11 } },
  "750":  { label: "750 ml", price: 64, height: 348, weight: "380 g", stock: { bone: 8, ink: 3, clay: 7, sage: 0, cobalt: 5 } },
  "1000": { label: "1 litre", price: 74, height: 392, weight: "450 g", stock: { bone: 4, ink: 12, clay: 2, sage: 9, cobalt: 0 } }
};
var REVIEWS = [
  { id: "r1", name: "Maren T.", place: "Fremantle", rating: 5, verified: true, date: "12 Nov 2026", colour: "Clay", size: "750 ml", title: "Ice at 4pm, filled at 7am", body: "Filled it with ice and water before a site shift. At knock-off there was still a rattle of ice in it. The cap seal is the first one I trust sideways in a tool bag.", helpful: 41 },
  { id: "r2", name: "Jonah P.", place: "Ballarat", rating: 4, verified: true, date: "28 Oct 2026", colour: "Ink", size: "1 litre", title: "Great bottle, snug in my cage", body: "Keeps tea hot through a two hour ride. The litre size only just fits my bike cage, so measure yours first. Finish has not marked after a month of gravel.", helpful: 27 },
  { id: "r3", name: "Priya N.", place: "Parramatta", rating: 5, verified: true, date: "19 Oct 2026", colour: "Bone", size: "500 ml", title: "The mouth fits ice cubes properly", body: "Wide enough for fridge ice cubes and a bottle brush, narrow enough to drink from on a train without wearing it. Bone colour shows coffee splashes, wipe them early.", helpful: 33 },
  { id: "r4", name: "Callum R.", place: "Hobart", rating: 3, verified: false, date: "2 Oct 2026", colour: "Sage", size: "500 ml", title: "Good, but the cap squeaks", body: "Temperature performance is fine and it feels solid. My cap squeaks for the last quarter turn, which is oddly loud in a quiet office. Support offered a replacement cap.", helpful: 12 },
  { id: "r5", name: "Aiko S.", place: "Adelaide", rating: 5, verified: true, date: "21 Sep 2026", colour: "Cobalt", size: "750 ml", title: "Bought a second for my partner", body: "The grip ring is the detail I did not know I wanted. Wet hands, sunscreen, still secure. Cobalt has not faded in the car window all spring.", helpful: 38 },
  { id: "r6", name: "Doug W.", place: "Toowoomba", rating: 2, verified: true, date: "9 Sep 2026", colour: "Ink", size: "500 ml", title: "Dented on first drop", body: "Dropped it on concrete from ute tray height and it dented near the base. It still seals and insulates, but I expected the powder coat to take more. Size up if you are rough on gear.", helpful: 19 },
  { id: "r7", name: "Lena F.", place: "Geelong", rating: 4, verified: true, date: "30 Aug 2026", colour: "Sage", size: "1 litre", title: "One fill covers my whole shift", body: "Nurse, twelve hour shifts, one fill at the start. Cold at the end. It is heavy when full, that is the trade for a litre of steel and water.", helpful: 24 },
  { id: "r8", name: "Omar H.", place: "Canberra", rating: 5, verified: false, date: "14 Aug 2026", colour: "Bone", size: "750 ml", title: "No metallic taste", body: "Water tastes like water after a week of daily use and one proper wash. The inside has no coating to flake, which is why I picked it over my old bottle.", helpful: 15 },
  { id: "r9", name: "Grace L.", place: "Wollongong", rating: 4, verified: true, date: "27 Jul 2026", colour: "Clay", size: "500 ml", title: "Fits my tote, leaks never", body: "Rides sideways in my tote next to a laptop, which is a trust exercise. Six weeks, no leaks. Docking one star because the clay is more terracotta than the photos suggested.", helpful: 21 },
  { id: "r10", name: "Sam K.", place: "Darwin", rating: 5, verified: true, date: "11 Jul 2026", colour: "Cobalt", size: "1 litre", title: "Survives Territory heat", body: "Left in a hot car through a Darwin afternoon and the water was still cold enough to drink without wincing. That is the whole review.", helpful: 46 },
  { id: "r11", name: "Ruth B.", place: "Launceston", rating: 3, verified: true, date: "24 Jun 2026", colour: "Bone", size: "1 litre", title: "Too tall for my cupboard shelf", body: "My fault for not measuring, the litre is a tall bottle. Swapped to the 750 and it is perfect. Returns process took four days, no fuss.", helpful: 9 },
  { id: "r12", name: "Felix D.", place: "Newcastle", rating: 4, verified: false, date: "3 Jun 2026", colour: "Ink", size: "750 ml", title: "Quiet, solid, a bit plain", body: "Does the job without logos shouting at you. The base ring stops it sliding on the train tray table. Wish the ink finish came with a brighter cap option.", helpful: 7 }
];
var FREE_SHIP = 90, SHIP_COST = 9, EXPRESS_COST = 16;

function money(n) { return "$" + n.toFixed(2); }
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

/* ---------- product SVG, drawn per colourway and size ---------- */
var svgUid = 0;
function bottleSVG(colourKey, sizeKey, view) {
  var c = COLOURS[colourKey] || COLOURS.bone;
  var s = SIZES[sizeKey] || SIZES["750"];
  var h = s.height, top = 430 - h, uid = "g" + (++svgUid);
  var detail = "";
  if (view === "cap") detail = '<circle cx="150" cy="' + (top + 26) + '" r="58" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/><text x="150" y="' + (top - 44) + '" text-anchor="middle" font-size="15" fill="currentColor" font-family="Archivo,sans-serif">Quarter-turn cap, silicone seal</text>';
  if (view === "grip") detail = '<circle cx="150" cy="' + (top + h * 0.52) + '" r="66" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/><text x="150" y="' + (top + h * 0.52 + 96) + '" text-anchor="middle" font-size="15" fill="currentColor" font-family="Archivo,sans-serif">Grip ring, wet-hand secure</text>';
  if (view === "base") detail = '<circle cx="150" cy="408" r="60" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/><text x="150" y="462" text-anchor="middle" font-size="15" fill="currentColor" font-family="Archivo,sans-serif">Silicone base ring, no slide</text>';
  return '<svg viewBox="0 0 300 480" role="img" aria-label="Orra Bottle One in ' + c.name + ', ' + s.label + '">' +
    '<defs><linearGradient id="' + uid + '" x1="0" x2="1"><stop offset="0" stop-color="' + c.shade + '"/><stop offset=".28" stop-color="' + c.body + '"/><stop offset=".55" stop-color="' + c.body + '"/><stop offset="1" stop-color="' + c.deep + '"/></linearGradient></defs>' +
    '<ellipse cx="150" cy="438" rx="86" ry="13" fill="rgba(0,0,0,.18)"/>' +
    '<rect x="122" y="' + top + '" width="56" height="34" rx="7" fill="' + c.cap + '"/>' +
    '<rect x="122" y="' + (top + 26) + '" width="56" height="7" fill="' + c.deep + '"/>' +
    '<path d="M118 ' + (top + 38) + ' h64 c16 18 24 34 24 58 v' + (h - 128) + ' a26 26 0 0 1 -26 26 h-60 a26 26 0 0 1 -26 -26 v-' + (h - 128) + ' c0 -24 8 -40 24 -58 z" fill="url(#' + uid + ')"/>' +
    '<rect x="94" y="' + (top + h * 0.44) + '" width="112" height="26" fill="' + c.shade + '" opacity=".85"/>' +
    '<rect x="94" y="' + (top + h * 0.44) + '" width="112" height="4" fill="' + c.deep + '"/>' +
    '<rect x="94" y="' + (top + h * 0.44 + 22) + '" width="112" height="4" fill="' + c.deep + '"/>' +
    '<rect x="108" y="' + (top + 70) + '" width="13" height="' + (h - 170) + '" rx="6" fill="#ffffff" opacity=".28"/>' +
    '<text x="150" y="' + (top + h * 0.72) + '" text-anchor="middle" font-size="21" letter-spacing="6" fill="' + c.ink + '" font-family="Archivo,sans-serif" font-weight="600">ORRA</text>' +
    '<text x="150" y="' + (top + h * 0.72 + 24) + '" text-anchor="middle" font-size="12" letter-spacing="2" fill="' + c.ink + '" opacity=".75" font-family="Archivo,sans-serif">BOTTLE ONE · ' + s.label.toUpperCase() + '</text>' +
    '<path d="M94 404 h112 v10 a16 16 0 0 1 -16 16 h-80 a16 16 0 0 1 -16 -16 z" fill="' + c.cap + '"/>' +
    detail + '</svg>';
}

/* ---------- theme ---------- */
function setTheme(name) {
  document.documentElement.setAttribute("data-theme", name);
  try { localStorage.setItem("orra-theme", name); } catch (e) {}
  $$(".theme-btn").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-set-theme") === name)); });
}
(function initTheme() {
  var saved = "luxury";
  try { saved = localStorage.getItem("orra-theme") || "luxury"; } catch (e) {}
  document.documentElement.setAttribute("data-theme", saved);
  document.addEventListener("DOMContentLoaded", function () {
    $$(".theme-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-theme") === saved));
      b.addEventListener("click", function () { setTheme(b.getAttribute("data-set-theme")); toast("Storefront skin: " + b.textContent.trim()); });
    });
  });
})();

/* ---------- cart store ---------- */
function readCart() {
  try { var c = JSON.parse(localStorage.getItem("orra-cart") || "[]"); return Array.isArray(c) ? c : []; }
  catch (e) { return []; }
}
function writeCart(cart) {
  try { localStorage.setItem("orra-cart", JSON.stringify(cart)); } catch (e) {}
  renderCartUI();
}
function cartCount(cart) { return cart.reduce(function (n, i) { return n + i.qty; }, 0); }
function cartSubtotal(cart) {
  return cart.reduce(function (n, i) { return n + (SIZES[i.size] ? SIZES[i.size].price * i.qty : 0); }, 0);
}
function promoRate() {
  try { return localStorage.getItem("orra-promo") === "ORRA10" ? 0.10 : 0; } catch (e) { return 0; }
}
function totals(cart, delivery) {
  var sub = cartSubtotal(cart);
  var discount = Math.round(sub * promoRate() * 100) / 100;
  var ship = 0;
  if (cart.length) ship = delivery === "express" ? EXPRESS_COST : (sub - discount >= FREE_SHIP ? 0 : SHIP_COST);
  return { sub: sub, discount: discount, ship: ship, total: Math.round((sub - discount + ship) * 100) / 100 };
}
function addToCart(colour, size, qty) {
  var cart = readCart(), found = null;
  cart.forEach(function (i) { if (i.colour === colour && i.size === size) found = i; });
  var cap = SIZES[size].stock[colour];
  if (found) found.qty = Math.min(found.qty + qty, Math.max(cap, 1));
  else cart.push({ colour: colour, size: size, qty: Math.min(qty, Math.max(cap, 1)) });
  writeCart(cart);
}
function setQty(idx, qty) {
  var cart = readCart();
  if (!cart[idx]) return;
  if (qty <= 0) cart.splice(idx, 1);
  else cart[idx].qty = Math.min(qty, 20);
  writeCart(cart);
}

/* ---------- toast ---------- */
var toastTimer = null;
function toast(text) {
  var t = $("#toast"); if (!t) return;
  t.textContent = text; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
}

/* ---------- cart rendering (drawer + cart page + checkout summary) ---------- */
function lineHTML(item, idx, editable) {
  var c = COLOURS[item.colour], s = SIZES[item.size];
  return '<div class="cart-line"><div class="thumb-box">' + bottleSVG(item.colour, item.size, "front") + '</div>' +
    '<div><div class="cl-name">Orra Bottle One</div><div class="cl-meta">' + c.name + ' · ' + s.label + ' · ' + money(s.price) + ' each</div>' +
    (editable
      ? '<div class="cl-controls"><span class="mini-qty"><button type="button" data-dec="' + idx + '" aria-label="Decrease quantity">−</button><output aria-label="Quantity">' + item.qty + '</output><button type="button" data-inc="' + idx + '" aria-label="Increase quantity">+</button></span>' +
        '<button type="button" class="link-btn" data-remove="' + idx + '">Remove</button></div>'
      : '<div class="cl-meta">Quantity ' + item.qty + '</div>') +
    '</div><div class="cl-price money"><b>' + money(s.price * item.qty) + '</b></div></div>';
}
function totalsHTML(t, delivery) {
  var away = FREE_SHIP - (t.sub - t.discount);
  return '<div class="totals">' +
    '<div class="row"><span>Subtotal</span><span class="money">' + money(t.sub) + '</span></div>' +
    (t.discount ? '<div class="row save"><span>Promo ORRA10 (10% off)</span><span class="money">−' + money(t.discount) + '</span></div>' : "") +
    '<div class="row"><span>Delivery' + (delivery === "express" ? " (express)" : "") + '</span><span class="money">' + (t.ship === 0 ? "Free" : money(t.ship)) + '</span></div>' +
    (away > 0 && t.sub > 0 && delivery !== "express" ? '<p class="ship-note">Add ' + money(away) + ' more for free standard delivery.</p>' : "") +
    '<div class="row grand"><span>Total (AUD)</span><span class="money">' + money(t.total) + '</span></div></div>';
}
function bindCartControls(root) {
  $$("[data-inc]", root).forEach(function (b) { b.addEventListener("click", function () { var i = +b.getAttribute("data-inc"); setQty(i, readCart()[i].qty + 1); }); });
  $$("[data-dec]", root).forEach(function (b) { b.addEventListener("click", function () { var i = +b.getAttribute("data-dec"); setQty(i, readCart()[i].qty - 1); }); });
  $$("[data-remove]", root).forEach(function (b) { b.addEventListener("click", function () { setQty(+b.getAttribute("data-remove"), 0); toast("Removed from cart"); }); });
}
function renderCartUI() {
  var cart = readCart(), n = cartCount(cart);
  $$(".cart-count").forEach(function (el) { el.textContent = n; });
  var drawerBody = $("#drawer-body"), drawerFoot = $("#drawer-foot");
  if (drawerBody) {
    drawerBody.innerHTML = cart.length
      ? cart.map(function (i, x) { return lineHTML(i, x, true); }).join("")
      : '<div class="empty"><p><b>Your cart is empty.</b></p><p>Pick a colour and size on the product page.</p></div>';
    bindCartControls(drawerBody);
  }
  if (drawerFoot) {
    drawerFoot.innerHTML = cart.length
      ? totalsHTML(totals(cart, "standard"), "standard") +
        '<a class="btn" href="./checkout.html">Go to checkout</a><a class="btn ghost" href="./cart.html">View cart page</a>'
      : '<a class="btn" href="./index.html#product">Shop the bottle</a>';
  }
  var pageLines = $("#cart-lines");
  if (pageLines) {
    pageLines.innerHTML = cart.length
      ? cart.map(function (i, x) { return lineHTML(i, x, true); }).join("")
      : '<div class="empty"><p><b>Your cart is empty.</b></p><p><a href="./index.html#product">Shop the Bottle One</a></p></div>';
    bindCartControls(pageLines);
    var sum = $("#cart-summary");
    if (sum) sum.innerHTML = cart.length ? totalsHTML(totals(cart, "standard"), "standard") : "<p class='ship-note'>Totals appear once something is in the cart.</p>";
    var co = $("#cart-checkout-btn");
    if (co) { co.classList.toggle("is-off", !cart.length); co.setAttribute("aria-disabled", String(!cart.length)); }
  }
  var coLines = $("#checkout-lines");
  if (coLines && window.__checkoutDelivery !== undefined) renderCheckoutSummary();
}

/* drawer open/close */
function openDrawer() {
  var d = $("#drawer"), s = $("#scrim");
  if (!d) return;
  d.classList.add("open"); s.classList.add("show");
  d.setAttribute("aria-hidden", "false");
  var close = $("#drawer-close"); if (close) close.focus();
}
function closeDrawer() {
  var d = $("#drawer"), s = $("#scrim");
  if (!d) return;
  d.classList.remove("open"); s.classList.remove("show");
  d.setAttribute("aria-hidden", "true");
}

/* ---------- product page ---------- */
var sel = { colour: "clay", size: "750", qty: 1, view: "front" };
function stockState() {
  var n = SIZES[sel.size].stock[sel.colour];
  if (n === 0) return { n: n, cls: "out", text: "Out of stock in " + COLOURS[sel.colour].name + " " + SIZES[sel.size].label + ". Pick another combination." };
  if (n <= 3) return { n: n, cls: "low", text: "Low stock, only " + n + " left in this combination." };
  return { n: n, cls: "ok", text: "In stock, ships within 2 business days (demo)." };
}
function renderProduct() {
  var stage = $("#stage-inner"); if (!stage) return;
  stage.innerHTML = bottleSVG(sel.colour, sel.size, sel.view);
  $("#stage-tag").textContent = COLOURS[sel.colour].name + " · " + SIZES[sel.size].label;
  $("#sel-colour-name").textContent = COLOURS[sel.colour].name;
  $("#sel-size-name").textContent = SIZES[sel.size].label;
  $("#price").textContent = money(SIZES[sel.size].price);
  $("#was-price").textContent = money(SIZES[sel.size].price * 2 - 1);
  var st = stockState(), stockEl = $("#stock");
  stockEl.className = "stock " + st.cls; stockEl.textContent = st.text;
  $("#add-btn").disabled = st.n === 0;
  $("#add-btn").textContent = st.n === 0 ? "Out of stock" : "Add to cart · " + money(SIZES[sel.size].price * sel.qty);
  $("#qty-out").textContent = sel.qty;
  $$(".swatch").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-colour") === sel.colour)); });
  $$(".size-btn").forEach(function (b) {
    var size = b.getAttribute("data-size");
    b.setAttribute("aria-pressed", String(size === sel.size));
    b.disabled = SIZES[size].stock[sel.colour] === 0;
    b.querySelector("span").textContent = money(SIZES[size].price) + (b.disabled ? " · sold out in " + COLOURS[sel.colour].name : " · " + SIZES[size].weight);
  });
  $$(".thumb").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === sel.view)); });
  var bb = $("#buybar-meta");
  if (bb) bb.textContent = COLOURS[sel.colour].name + " · " + SIZES[sel.size].label + " · " + money(SIZES[sel.size].price);
  var bbBtn = $("#buybar-add");
  if (bbBtn) bbBtn.disabled = st.n === 0;
  var lb = $("#lb-stage");
  if (lb) lb.innerHTML = bottleSVG(sel.colour, sel.size, sel.view);
}
function initProduct() {
  if (!$("#stage-inner")) return;
  var sw = $("#swatches");
  sw.innerHTML = Object.keys(COLOURS).map(function (k) {
    return '<button type="button" class="swatch" data-colour="' + k + '" aria-pressed="false" aria-label="Colour ' + COLOURS[k].name + '"><i style="background:' + COLOURS[k].body + '"></i></button>';
  }).join("");
  $$(".swatch", sw).forEach(function (b) { b.addEventListener("click", function () { sel.colour = b.getAttribute("data-colour"); renderProduct(); }); });
  $$(".size-btn").forEach(function (b) { b.addEventListener("click", function () { sel.size = b.getAttribute("data-size"); renderProduct(); }); });
  $$(".thumb").forEach(function (b) { b.addEventListener("click", function () { sel.view = b.getAttribute("data-view"); renderProduct(); }); });
  $("#qty-dec").addEventListener("click", function () { sel.qty = Math.max(1, sel.qty - 1); renderProduct(); });
  $("#qty-inc").addEventListener("click", function () { sel.qty = Math.min(10, sel.qty + 1); renderProduct(); });
  function doAdd(openAfter) {
    addToCart(sel.colour, sel.size, sel.qty);
    toast("Added " + sel.qty + " × Bottle One, " + COLOURS[sel.colour].name + " " + SIZES[sel.size].label);
    if (openAfter) openDrawer();
  }
  $("#add-btn").addEventListener("click", function () { doAdd(true); });
  $("#buy-now-btn").addEventListener("click", function () { doAdd(false); window.location.href = "./checkout.html"; });
  var bbAdd = $("#buybar-add");
  if (bbAdd) bbAdd.addEventListener("click", function () { doAdd(true); });

  /* hover magnify */
  var stage = $("#gallery-stage"), inner = $("#stage-inner");
  var fine = window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  if (fine) {
    stage.addEventListener("mousemove", function (e) {
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100;
      inner.style.transformOrigin = x + "% " + y + "%";
      inner.style.transform = "scale(1.9)";
    });
    stage.addEventListener("mouseleave", function () { inner.style.transform = ""; });
  }
  /* lightbox */
  var dlg = $("#lightbox");
  function openLB() { renderProduct(); if (dlg.showModal) dlg.showModal(); }
  stage.addEventListener("click", openLB);
  stage.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLB(); } });
  $("#lb-close").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });

  /* sticky buy bar after product section */
  var buybar = $("#buybar"), product = $("#product");
  if (buybar && product && "IntersectionObserver" in window) {
    var seen = false;
    new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) seen = true;
        buybar.classList.toggle("show", seen && !en.isIntersecting && en.boundingClientRect.top < 0);
      });
    }, { threshold: 0.05 }).observe(product);
  }
  renderProduct();
}

/* ---------- bent-card ring ---------- */
function initRing() {
  var ring = $("#ring"); if (!ring) return;
  var combos = [["bone","500"],["clay","750"],["ink","1000"],["sage","750"],["cobalt","500"],["bone","1000"],["clay","500"],["ink","750"],["sage","1000"]];
  ring.innerHTML = combos.map(function (combo, i) {
    var c = COLOURS[combo[0]], s = SIZES[combo[1]];
    return '<article class="ring-card" style="transform:rotateY(' + (i * 40) + 'deg) translateZ(var(--ring-z,340px))" ' + (i ? 'aria-hidden="true"' : "") + '>' +
      '<div class="field" style="background:' + c.field + '">' + bottleSVG(combo[0], combo[1], "front") + '</div>' +
      '<div class="rc-name">Bottle One, ' + c.name + '</div>' +
      '<div class="rc-meta"><span>' + s.label + '</span><span class="money">' + money(s.price) + '</span></div></article>';
  }).join("");
  var angle = 0, dragging = false, lastX = 0, paused = false;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var stage = $("#ring-stage");
  function frame() {
    if (!dragging && !paused && !reduced && !document.hidden) angle -= 0.12;
    ring.style.transform = "rotateY(" + angle + "deg)";
    requestAnimationFrame(frame);
  }
  if (!reduced) requestAnimationFrame(frame);
  stage.addEventListener("pointerdown", function (e) { dragging = true; lastX = e.clientX; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", function (e) { if (!dragging) return; angle += (e.clientX - lastX) * 0.35; lastX = e.clientX; ring.style.transform = "rotateY(" + angle + "deg)"; });
  ["pointerup", "pointercancel"].forEach(function (ev) { stage.addEventListener(ev, function () { dragging = false; }); });
  stage.addEventListener("mouseenter", function () { paused = true; });
  stage.addEventListener("mouseleave", function () { paused = false; });
  stage.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") { angle += 40; ring.style.transform = "rotateY(" + angle + "deg)"; }
    if (e.key === "ArrowRight") { angle -= 40; ring.style.transform = "rotateY(" + angle + "deg)"; }
  });
}

/* ---------- accordion ---------- */
function initAccordion() {
  $$(".acc-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      $$(".acc-btn").forEach(function (b) { b.setAttribute("aria-expanded", "false"); $("#" + b.getAttribute("aria-controls")).hidden = true; });
      if (!open) {
        btn.setAttribute("aria-expanded", "true");
        $("#" + btn.getAttribute("aria-controls")).hidden = false;
        var view = btn.getAttribute("data-view");
        if (view) { sel.view = view; renderProduct(); }
      }
    });
  });
}

/* ---------- reviews ---------- */
function stars(n) { return "★".repeat(n) + "☆".repeat(5 - n); }
function helpfulVotes() {
  try { return JSON.parse(localStorage.getItem("orra-helpful") || "{}"); } catch (e) { return {}; }
}
function filterReviews(list, f) {
  return list.filter(function (r) {
    if (f.rating && r.rating !== f.rating) return false;
    if (f.verified && !r.verified) return false;
    if (f.q) {
      var hay = (r.title + " " + r.body + " " + r.name + " " + r.colour + " " + r.size).toLowerCase();
      if (hay.indexOf(f.q.toLowerCase()) === -1) return false;
    }
    return true;
  }).sort(function (a, b) {
    if (f.sort === "high") return b.rating - a.rating;
    if (f.sort === "low") return a.rating - b.rating;
    if (f.sort === "helpful") return b.helpful - a.helpful;
    return 0;
  });
}
function initReviews() {
  var list = $("#review-list"); if (!list) return;
  var avg = REVIEWS.reduce(function (n, r) { return n + r.rating; }, 0) / REVIEWS.length;
  $("#avg-score").textContent = avg.toFixed(1);
  $("#avg-stars").textContent = stars(Math.round(avg));
  $("#review-count").textContent = REVIEWS.length + " reviews, fictional demo data";
  $("#dist").innerHTML = [5, 4, 3, 2, 1].map(function (star) {
    var n = REVIEWS.filter(function (r) { return r.rating === star; }).length;
    return '<div class="dist-row"><span>' + star + ' star</span><span class="dist-bar"><i style="width:' + (n / REVIEWS.length * 100) + '%"></i></span><span>' + n + '</span></div>';
  }).join("");
  function render() {
    var f = {
      rating: +$("#f-rating").value || 0,
      verified: $("#f-verified").checked,
      q: $("#f-search").value.trim(),
      sort: $("#f-sort").value
    };
    var rows = filterReviews(REVIEWS.slice(), f);
    var votes = helpfulVotes();
    $("#review-result-count").textContent = "Showing " + rows.length + " of " + REVIEWS.length + " reviews";
    list.innerHTML = rows.length ? rows.map(function (r) {
      var voted = !!votes[r.id];
      return '<article class="review"><div><div class="who">' + esc(r.name) + '</div><div class="meta">' + esc(r.place) + ' · ' + esc(r.date) + '<br>' + esc(r.colour) + ' · ' + esc(r.size) + '</div>' +
        (r.verified ? '<span class="verified">Verified buyer</span>' : '<span class="meta">Unverified</span>') + '</div>' +
        '<div><span class="stars" aria-label="' + r.rating + ' out of 5 stars">' + stars(r.rating) + '</span>' +
        '<h3>' + esc(r.title) + '</h3><p>' + esc(r.body) + '</p>' +
        '<button type="button" class="helpful" data-helpful="' + r.id + '" aria-pressed="' + voted + '">Helpful (' + (r.helpful + (voted ? 1 : 0)) + ')</button></div></article>';
    }).join("") : '<div class="empty"><p><b>No reviews match those filters.</b></p><p>Clear the search or pick a different rating.</p></div>';
    $$("[data-helpful]", list).forEach(function (b) {
      b.addEventListener("click", function () {
        var v = helpfulVotes(), id = b.getAttribute("data-helpful");
        if (v[id]) delete v[id]; else v[id] = true;
        try { localStorage.setItem("orra-helpful", JSON.stringify(v)); } catch (e) {}
        render();
      });
    });
  }
  ["f-rating", "f-verified", "f-sort"].forEach(function (id) { $("#" + id).addEventListener("change", render); });
  $("#f-search").addEventListener("input", render);
  $("#f-clear").addEventListener("click", function () {
    $("#f-rating").value = ""; $("#f-verified").checked = false; $("#f-search").value = ""; $("#f-sort").value = "recent"; render();
  });
  render();
}

/* ---------- promo (cart page) ---------- */
function initPromo() {
  var btn = $("#promo-apply"); if (!btn) return;
  var input = $("#promo-input"), msg = $("#promo-msg");
  if (promoRate()) { input.value = "ORRA10"; msg.textContent = "ORRA10 is applied, 10% off."; msg.className = "msg ok"; }
  btn.addEventListener("click", function () {
    var code = input.value.trim().toUpperCase();
    if (code === "ORRA10") {
      try { localStorage.setItem("orra-promo", code); } catch (e) {}
      msg.textContent = "ORRA10 applied, 10% off the subtotal."; msg.className = "msg ok";
    } else {
      try { localStorage.removeItem("orra-promo"); } catch (e) {}
      msg.textContent = "That code is not valid in this demo. Try ORRA10."; msg.className = "msg err";
    }
    renderCartUI();
  });
}

/* ---------- checkout ---------- */
window.__checkoutDelivery = undefined;
function renderCheckoutSummary() {
  var cart = readCart();
  var lines = $("#checkout-lines"), sum = $("#checkout-summary");
  if (!lines) return;
  lines.innerHTML = cart.length
    ? cart.map(function (i, x) { return lineHTML(i, x, false); }).join("")
    : '<div class="empty"><p><b>Your cart is empty.</b></p><p><a href="./index.html#product">Shop the Bottle One</a> before checking out.</p></div>';
  if (sum) sum.innerHTML = cart.length ? totalsHTML(totals(cart, window.__checkoutDelivery), window.__checkoutDelivery) : "";
}
function validEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
function validCard(v) {
  var d = v.replace(/\D/g, "");
  if (d.length < 15 || d.length > 16) return false;
  var sum = 0;
  for (var i = 0; i < d.length; i++) {
    var n = +d[d.length - 1 - i];
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
function validExpiry(v) {
  var m = /^(\d{2})\/(\d{2})$/.exec(v.trim());
  if (!m) return false;
  var mm = +m[1], yy = 2000 + +m[2], now = new Date();
  if (mm < 1 || mm > 12) return false;
  return yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1);
}
function setFieldError(id, bad) {
  var input = $("#" + id); if (!input) return !bad;
  input.closest(".field").classList.toggle("invalid", bad);
  input.setAttribute("aria-invalid", String(bad));
  return !bad;
}
function initCheckout() {
  var form = $("#checkout-form"); if (!form) return;
  window.__checkoutDelivery = "standard";
  var step = 1;
  function showStep(n) {
    step = n;
    [1, 2, 3].forEach(function (i) { $("#step-" + i).hidden = i !== n; });
    $$(".step-chip").forEach(function (chip, i) {
      chip.removeAttribute("aria-current");
      chip.classList.toggle("done", i + 1 < n);
      if (i + 1 === n) chip.setAttribute("aria-current", "step");
    });
    if (n > 1) $("#step-" + n).scrollIntoView({ block: "start" });
  }
  function validateStep1() {
    var ok = true;
    ok = setFieldError("co-email", !validEmail($("#co-email").value.trim())) && ok;
    ok = setFieldError("co-name", $("#co-name").value.trim().length < 2) && ok;
    ok = setFieldError("co-address", $("#co-address").value.trim().length < 5) && ok;
    ok = setFieldError("co-city", $("#co-city").value.trim().length < 2) && ok;
    ok = setFieldError("co-postcode", !/^\d{4}$/.test($("#co-postcode").value.trim())) && ok;
    return ok;
  }
  function validateStep3() {
    var ok = true;
    ok = setFieldError("co-cardname", $("#co-cardname").value.trim().length < 2) && ok;
    ok = setFieldError("co-card", !validCard($("#co-card").value)) && ok;
    ok = setFieldError("co-expiry", !validExpiry($("#co-expiry").value)) && ok;
    ok = setFieldError("co-cvc", !/^\d{3,4}$/.test($("#co-cvc").value.trim())) && ok;
    return ok;
  }
  $("#to-step-2").addEventListener("click", function () { if (validateStep1()) showStep(2); else toast("Check the highlighted fields"); });
  $("#back-step-1").addEventListener("click", function () { showStep(1); });
  $("#to-step-3").addEventListener("click", function () { showStep(3); });
  $("#back-step-2").addEventListener("click", function () { showStep(2); });
  $$('input[name="delivery"]').forEach(function (r) {
    r.addEventListener("change", function () { window.__checkoutDelivery = r.value; renderCheckoutSummary(); });
  });
  $("#co-card").addEventListener("input", function (e) {
    var d = e.target.value.replace(/\D/g, "").slice(0, 16);
    e.target.value = d.replace(/(\d{4})(?=\d)/g, "$1 ");
  });
  $("#co-expiry").addEventListener("input", function (e) {
    var d = e.target.value.replace(/\D/g, "").slice(0, 4);
    e.target.value = d.length > 2 ? d.slice(0, 2) + "/" + d.slice(2) : d;
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!readCart().length) { toast("Your cart is empty"); return; }
    if (!validateStep3()) { toast("Check the payment fields. Demo card: 4242 4242 4242 4242"); return; }
    var t = totals(readCart(), window.__checkoutDelivery);
    var orderNo = "ORRA-" + Math.floor(100000 + Math.random() * 900000);
    $("#confirm-order").textContent = orderNo;
    $("#confirm-email").textContent = $("#co-email").value.trim();
    $("#confirm-total").textContent = money(t.total);
    $("#confirm-delivery").textContent = window.__checkoutDelivery === "express" ? "Express, 1 to 2 business days (demo)" : "Standard, 3 to 5 business days (demo)";
    form.hidden = true;
    $("#confirmation").hidden = false;
    $$(".step-chip").forEach(function (c) { c.classList.add("done"); c.removeAttribute("aria-current"); });
    writeCart([]);
    try { localStorage.removeItem("orra-promo"); } catch (err) {}
    $("#confirmation").scrollIntoView({ block: "start" });
  });
  renderCheckoutSummary();
  showStep(1);
}

/* ---------- boot ---------- */
document.addEventListener("DOMContentLoaded", function () {
  $$(".open-cart").forEach(function (b) { b.addEventListener("click", openDrawer); });
  var close = $("#drawer-close"); if (close) close.addEventListener("click", closeDrawer);
  var scrim = $("#scrim"); if (scrim) scrim.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeDrawer(); });
  initRing(); initProduct(); initAccordion(); initReviews(); initPromo(); initCheckout();
  renderCartUI();
});
