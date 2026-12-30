# Orra Bottle One — powder-coat colour lab

Design Lab v2. One fictional steel bottle, one committed style: flat saturated
pigment fields (the colourways deepened to studio strength), Bebas Neue display
type the shape of the bottle, black/bone chrome, and a buy dock bolted to the
bottom of the stage from first paint.

## Format

The bottle never leaves the stage. Act 1 is a CSS 3D ring of ten cards
(5 colourways × 2 sizes) that you throw — the front card is the selected
colourway, and the giant outlined word behind the ring is its name. Scrolling
pins the bottle centre-stage through four state chapters on changing fields:
Cold (cobalt, condensation), Hot (clay, steam), Sealed (ink, tipped sideways),
Held (sage, in hand). Each chapter carries one fact in prose and one review
quote linked to the full review. Then a bone-paper reviews act (4.1 from 12,
clickable histogram, negatives unhidden), and a poster-scale close.

Specs and a numbered contact sheet of all 15 combinations open as overlays
over the stage. Cart is a drawer (free-delivery meter, promo ORRA10, spare
seal add-on) with `cart.html` as fallback; `checkout.html` restates the whole
order before any form field, then details → delivery → payment with v1's
validation (Luhn, expiry, postcode) and a demo card. No real orders, no real
payment, reviews invented — stated once per transaction surface.

## Imagery

Generated product photography in `assets/` (800×1200 WebP, 5–38 KB each):
`bottle-clay`, `bottle-cold` (cobalt + condensation), `bottle-held` (sage in
hand), `bottle-bone`, and `bottle-ink` derived from the clay shot by
desaturation/darkening so the object stays identical across colourways.

## Files

Static, relative paths, works on GitHub Pages and `file://`.
`index.html` / `cart.html` / `checkout.html`, one `css/style.css`,
JS modules under `js/` in load order data → state → cart → ring → stage →
ui (integration: dock, overlays, line/total rendering, reviews, checkout
steps). Chapter state photos are registered for every colourway in
`window.ORRA_ASSETS` (cold = cobalt condensation, hot = clay, sealed =
ink tipped, held = sage in hand), so the pinned bottle changes state —
not identity — as fields crossfade behind it. Free only:
Google Fonts (Bebas Neue, Archivo, IBM Plex Mono — all OFL).
