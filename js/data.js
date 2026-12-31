"use strict";
/* Orra Bottle One — product data (Design Lab v2, hard-stuff modules).
   Single source for colourways, sizes, stock, prices. Everything else
   (ring, stage, dock, drawer, checkout) reads from here so image, price,
   weight and stock can never disagree. Values carried over from v1. */
window.Orra = window.Orra || {};

Orra.COLOURS = {
  bone:   { name: "Bone",   body: "#e9e2d2", shade: "#cfc3aa", deep: "#a99a7d", cap: "#2b2721", ink: "#2b2721", field: "#efe9da", stage: "#d8cdb2" },
  ink:    { name: "Ink",    body: "#2a2a2e", shade: "#1b1b1f", deep: "#101013", cap: "#c8c8ce", ink: "#f2f2f4", field: "#d9d9de", stage: "#1b1b1f" },
  clay:   { name: "Clay",   body: "#c05f36", shade: "#a04a28", deep: "#7c3819", cap: "#2b1a12", ink: "#fff3ea", field: "#f3ddd0", stage: "#8f3e1c" },
  sage:   { name: "Sage",   body: "#8b9a80", shade: "#71826a", deep: "#55654e", cap: "#232a20", ink: "#f4f7f0", field: "#e2e8dc", stage: "#46543f" },
  cobalt: { name: "Cobalt", body: "#2c4fa3", shade: "#213d80", deep: "#162a5c", cap: "#d7deef", ink: "#eef2fc", field: "#dbe3f4", stage: "#162a5c" }
};
Orra.COLOUR_ORDER = ["clay", "cobalt", "sage", "bone", "ink"];

Orra.SIZES = {
  "500":  { label: "500 ml",  price: 54, height: 300, weight: "310 g", stock: { bone: 14, ink: 9,  clay: 0, sage: 6, cobalt: 11 } },
  "750":  { label: "750 ml",  price: 64, height: 348, weight: "380 g", stock: { bone: 8,  ink: 3,  clay: 7, sage: 0, cobalt: 5 } },
  "1000": { label: "1 litre", price: 74, height: 392, weight: "450 g", stock: { bone: 4,  ink: 12, clay: 2, sage: 9, cobalt: 0 } }
};
Orra.SIZE_ORDER = ["500", "750", "1000"];

/* The one add-on (plan: spare seal, only offered under free-shipping threshold). */
Orra.ADDON = { id: "seal", name: "Spare cap seal", price: 6 };

Orra.FREE_SHIP = 90;
Orra.SHIP_COST = 9;
Orra.EXPRESS_COST = 16;
Orra.PROMOS = { ORRA10: 0.10 };

/* Ring composition: 10 cards, 5 colourways x 2 sizes alternating (36deg steps).
   The third size lives in the dock. Order starts on the default variant. */
Orra.RING_CARDS = [
  ["clay", "750"], ["cobalt", "500"], ["sage", "1000"], ["bone", "750"], ["ink", "500"],
  ["clay", "1000"], ["cobalt", "750"], ["sage", "500"], ["bone", "1000"], ["ink", "750"]
];

/* Chapter fields (plan section c/d). Stage interpolates between these. */
Orra.CHAPTERS = [
  { id: "ring",   field: null },              /* field = selected colourway stage colour */
  { id: "cold",   field: "#162a5c" },
  { id: "hot",    field: "#8f3e1c" },
  { id: "sealed", field: "#0a2f47" },  /* deep water: bottle submerged, pass 5 */
  { id: "held",   field: "#46543f" }
];

Orra.money = function (n) { return "$" + Number(n).toFixed(2); };
Orra.stockOf = function (colour, size) {
  var s = Orra.SIZES[size];
  return s && s.stock[colour] != null ? s.stock[colour] : 0;
};
Orra.priceOf = function (item) {
  if (item.addon) return Orra.ADDON.price;
  var s = Orra.SIZES[item.size];
  return s ? s.price : 0;
};

/* Generated product imagery (style-lock amendment 11) lives in assets/.
   Layout builder may override any path via window.ORRA_ASSETS before load,
   e.g. ORRA_ASSETS = { "clay": "assets/orra-clay.webp", "clay:cold": "..." }.
   Returns null when no image is registered, so callers fall back to the
   parametric SVG below (cart thumbs, fly-to-cart, no-image states). */
Orra.imageFor = function (colour, state) {
  var map = window.ORRA_ASSETS || {};
  if (state && map[colour + ":" + state]) return map[colour + ":" + state];
  if (map[colour]) return map[colour];
  return null;
};

/* ---------- parametric bottle SVG (v1 architecture, v2 drawing) ----------
   Same signature as v1 plus optional state:
     Orra.bottleSVG(colour, size, view, state)
   view:  "front" | "cap" | "grip" | "base"  (annotation callouts)
   state: "cold" | "hot" | "sealed" | "held" | null
   State groups carry data-state-layer hooks so stage.js can scrub their
   opacity/transform when the stage bottle is this SVG instead of a photo:
     [data-state-layer="condensation"|"frost"|"steam"|"grip"]
     [data-stage-cap]  rotatable cap group (sealed chapter quarter-turn)
   Groups render at opacity 0 unless their state is requested, so a static
   render is always the finished state for that chapter. */
var orraSvgUid = 0;
Orra.bottleSVG = function (colourKey, sizeKey, view, state) {
  var c = Orra.COLOURS[colourKey] || Orra.COLOURS.clay;
  var s = Orra.SIZES[sizeKey] || Orra.SIZES["750"];
  var h = s.height, top = 430 - h, uid = "og" + (++orraSvgUid);
  var bodyTop = top + 38, bodyBottom = 430;

  function beads() {
    /* deterministic pseudo-random condensation, denser low on the body */
    var out = "", seed = 7;
    for (var i = 0; i < 46; i++) {
      seed = (seed * 16807) % 2147483647;
      var x = 100 + (seed % 100);
      seed = (seed * 16807) % 2147483647;
      var y = bodyTop + 40 + (seed % Math.max(60, h - 150));
      seed = (seed * 16807) % 2147483647;
      var r = 1.4 + (seed % 26) / 10;
      out += '<circle cx="' + x + '" cy="' + y + '" r="' + r.toFixed(1) + '" fill="#dcebfb" opacity=".75"/>';
    }
    return out;
  }
  function steam() {
    var paths = "";
    [-26, 0, 26].forEach(function (dx, i) {
      var x = 150 + dx;
      paths += '<path d="M' + x + ' ' + (top - 8) + ' c ' + (i % 2 ? 14 : -14) + ' -26, ' +
        (i % 2 ? -14 : 14) + ' -44, 0 -72" fill="none" stroke="#f6efe3" stroke-width="5" ' +
        'stroke-linecap="round" opacity="' + (i === 1 ? ".8" : ".5") + '"/>';
    });
    return paths;
  }

  var detail = "";
  if (view === "cap") detail = '<circle cx="150" cy="' + (top + 26) + '" r="58" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/>';
  if (view === "grip") detail = '<circle cx="150" cy="' + (top + h * 0.52) + '" r="66" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/>';
  if (view === "base") detail = '<circle cx="150" cy="408" r="60" fill="none" stroke="' + c.deep + '" stroke-width="2" stroke-dasharray="5 6"/>';

  var gripY = top + h * 0.44;
  return '<svg viewBox="0 0 300 480" role="img" aria-label="Orra Bottle One in ' + c.name + ', ' + s.label + '" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="' + uid + '" x1="0" x2="1">' +
    '<stop offset="0" stop-color="' + c.shade + '"/><stop offset=".24" stop-color="' + c.body + '"/>' +
    '<stop offset=".52" stop-color="' + c.body + '"/><stop offset="1" stop-color="' + c.deep + '"/></linearGradient></defs>' +
    '<ellipse cx="150" cy="440" rx="84" ry="12" fill="rgba(0,0,0,.20)"/>' +
    /* cap as its own group so the sealed chapter can quarter-turn it */
    '<g data-stage-cap style="transform-origin:150px ' + (top + 17) + 'px">' +
    '<rect x="122" y="' + top + '" width="56" height="34" rx="7" fill="' + c.cap + '"/>' +
    '<rect x="146" y="' + (top + 6) + '" width="8" height="22" rx="3" fill="' + c.ink + '" opacity=".55"/></g>' +
    '<rect x="122" y="' + (top + 26) + '" width="56" height="7" fill="' + c.deep + '"/>' +
    '<path d="M118 ' + bodyTop + ' h64 c16 18 24 34 24 58 v' + (h - 128) + ' a26 26 0 0 1 -26 26 h-60 a26 26 0 0 1 -26 -26 v-' + (h - 128) + ' c0 -24 8 -40 24 -58 z" fill="url(#' + uid + ')"/>' +
    /* grip ring */
    '<rect x="94" y="' + gripY + '" width="112" height="26" fill="' + c.shade + '" opacity=".9"/>' +
    '<rect x="94" y="' + gripY + '" width="112" height="4" fill="' + c.deep + '"/>' +
    '<rect x="94" y="' + (gripY + 22) + '" width="112" height="4" fill="' + c.deep + '"/>' +
    /* narrow specular highlight (v2: powder-coat, not chrome) */
    '<rect x="112" y="' + (top + 72) + '" width="7" height="' + (h - 176) + '" rx="3.5" fill="#ffffff" opacity=".30"/>' +
    '<rect x="124" y="' + (top + 72) + '" width="3" height="' + (h - 176) + '" rx="1.5" fill="#ffffff" opacity=".16"/>' +
    '<text x="150" y="' + (top + h * 0.72) + '" text-anchor="middle" font-size="21" letter-spacing="6" fill="' + c.ink + '" font-family="Archivo,sans-serif" font-weight="600">ORRA</text>' +
    '<text x="150" y="' + (top + h * 0.72 + 24) + '" text-anchor="middle" font-size="12" letter-spacing="2" fill="' + c.ink + '" opacity=".75" font-family="Archivo,sans-serif">BOTTLE ONE · ' + s.label.toUpperCase() + '</text>' +
    '<path d="M94 404 h112 v10 a16 16 0 0 1 -16 16 h-80 a16 16 0 0 1 -16 -16 z" fill="' + c.cap + '"/>' +
    /* state layers — opacity scrubbed by stage.js, finished state when named */
    '<g data-state-layer="condensation" opacity="' + (state === "cold" ? 1 : 0) + '">' + beads() + '</g>' +
    '<ellipse data-state-layer="frost" cx="150" cy="434" rx="76" ry="10" fill="#b9d2f2" opacity="' + (state === "cold" ? .35 : 0) + '"/>' +
    '<g data-state-layer="steam" opacity="' + (state === "hot" ? 1 : 0) + '">' + steam() + '</g>' +
    '<g data-state-layer="grip" opacity="' + (state === "held" ? 1 : 0) + '">' +
    '<line x1="206" y1="' + (gripY + 13) + '" x2="262" y2="' + (gripY + 13) + '" stroke="currentColor" stroke-width="2"/>' +
    '<circle cx="206" cy="' + (gripY + 13) + '" r="4" fill="currentColor"/></g>' +
    detail + '</svg>';
};
