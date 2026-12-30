"use strict";
/* Orra variant state — the single source of truth (plan section f).
   State: { colour, size }. Nobody else writes localStorage for variant.
   Event: "orra:variant" on document, detail { colour, size, source }
   where source is "ring" | "dock" | "sheet" | "init" | "api".
   Subscribers (dock, ring, stage, drawer) re-render from the event;
   the ring ignores events whose source is "ring" (it already knows). */
window.Orra = window.Orra || {};

(function () {
  var KEY = "orra-variant";
  var state = { colour: "clay", size: "750" };
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && Orra.COLOURS[saved.colour] && Orra.SIZES[saved.size]) state = saved;
  } catch (e) {}
  /* v1 skin persistence is dead (deletion list): clear so returning
     visitors are not stuck with a theme attribute nothing reads. */
  try { localStorage.removeItem("orra-theme"); } catch (e) {}

  function emit(source) {
    document.dispatchEvent(new CustomEvent("orra:variant", {
      detail: { colour: state.colour, size: state.size, source: source || "api" }
    }));
  }

  Orra.state = {
    get: function () { return { colour: state.colour, size: state.size }; },
    /* patch: {colour?, size?}. No-op (and no event) if nothing changed. */
    set: function (patch, source) {
      var next = {
        colour: patch.colour && Orra.COLOURS[patch.colour] ? patch.colour : state.colour,
        size: patch.size && Orra.SIZES[patch.size] ? String(patch.size) : state.size
      };
      if (next.colour === state.colour && next.size === state.size) return false;
      state = next;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
      emit(source);
      return true;
    },
    /* Stock honesty in plain words (kept from v1, wording per plan dock). */
    stock: function (colour, size) {
      colour = colour || state.colour; size = size || state.size;
      var n = Orra.stockOf(colour, size);
      var name = Orra.COLOURS[colour].name, label = Orra.SIZES[size].label;
      if (n === 0) return { n: 0, level: "out", text: "Out of stock in " + name + " " + label + " — pick another colour or size." };
      if (n <= 3) return { n: n, level: "low", text: "Only " + n + " left in " + name + " " + label + "." };
      return { n: n, level: "ok", text: "In stock. Ships within 2 business days." };
    },
    price: function () { return Orra.SIZES[state.size].price; }
  };

  /* Announce the restored variant once the DOM can hear it. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { emit("init"); });
  } else {
    emit("init");
  }
})();
