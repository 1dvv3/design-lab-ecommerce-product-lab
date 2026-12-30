# Hard-stuff modules — integration notes for layout + polish builders

Load order (plain scripts, file:// safe, auto-init on contract markup):
`js/data.js` → `js/state.js` → `js/cart.js` → `js/ring.js` → `js/stage.js`
→ `js/ui.js` (integration: dock, overlays, line/total rendering, reviews,
checkout steps). `window.ORRA_ASSETS` is registered inline before data.js
on all three pages. No GSAP/CDN dependency ships: stage.js runs its
hand-rolled scroll apply (GSAP scrub path remains if a CDN is ever added).

## Contracts

State (state.js owns variant; nobody else writes it):
- `Orra.state.get() / .set({colour,size}, source) / .stock() / .price()`
- Event `orra:variant` {colour, size, source: ring|dock|sheet|init}
- localStorage `orra-variant`; v1 `orra-theme` cleared on load.

Ring (ring.js): `[data-ring]` stage (perspective + `--ring-z` in CSS) >
`[data-ring-track]` (preserve-3d) > 10× `[data-ring-card][data-colour][data-size]`.
Empty track = cards built from `Orra.RING_CARDS`. Shade/sheen overlays added
if missing — **cards need `overflow:hidden`** or the sheen streaks outside.
Optional `[data-ring-shadow]`, `[data-ring-live]` (aria-live), prev/next buttons.
Events `orra:ring-front` (preview), `orra:ring-settle`, `orra:ring-activate`
(front card tapped — open contact sheet here). Dock/sheet variant changes
spring the ring automatically. Front card sets BOTH colour and size.

[integration note] The layout's sticky grid plate was restructured to this
contract (fixed fields + sticky stage overlay) to preserve the FLIP handoff;
chapter copy/geometry unchanged, body[data-chapter] mirrors <html> for CSS.

Stage (stage.js): `[data-stage-fields]` fixed host (layers built for you),
`[data-acts]` wrapping `[data-act1][data-chapter=ring]` (ring inside
`[data-ring-wrap]`) + `[data-stage]` sticky 100svh pointer-events:none with
`[data-stage-bottle]` centred + `[data-chapter=cold|hot|sealed|held]` sections.
Bottle content: two imgs `[data-stage-img-a/b]` (crossfaded per colour/state
via `window.ORRA_ASSETS`, see data.js `imageFor`) OR inline `Orra.bottleSVG`
(state layers + cap scrubbed). Event `orra:chapter` {id}; `<html data-chapter>`
mirrors it. Re-render bottle SVG on variant change, then `Orra.stage.refresh()`.

Cart (cart.js): `Orra.cart.add/addAddon/setQty/remove/clear/items/count/
totals(delivery)/applyPromo/summary(delivery)`, event `orra:cart`
{items,count,subtotal,totals}. Add is stock-capped, out-of-stock refused
({ok:false,reason:'out-of-stock'}). Promo ORRA10, free ship $90, ship $9,
express $16, spare seal addon $6. `Orra.validate.step({...})` →
{ok, errors{field:message}}; formatCard/formatExpiry for inputs.
`Orra.flyToCart(fromEl,toEl,colour,size,onLand)` — open drawer in onLand.
`Orra.countUp(el,from,to)` for subtotal. Drawer: `[data-drawer]` +
`[data-scrim]`, `.is-open` class both, `[data-open-cart]` /
`[data-drawer-close]` wired; trap/Escape/scroll-lock/focus-return built in.
Line rendering + totals HTML live in js/ui.js; numbers come from the event.

## Physics constants (tuned in harness, trajectory-verified)
Velocity window 100ms; inertia exponential friction τ=340ms; spring hand-off
|v|<70°/s; spring k=180 c=20 m=1 (ζ≈0.75, ~3° overshoot on a hard flick,
settles snapped to 36°); drag 0.34°/px scaled by stage width; velocity bend
0.011°/(°/s) clamped ±6°; idle drift −1.6°/s until first interaction.
Reduced motion: no drift/inertia, 150ms snap, direct selection.
