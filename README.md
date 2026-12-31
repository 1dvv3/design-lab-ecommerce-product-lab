# Orra Bottle One — powder-coat colour lab

Design Lab v2. One fictional steel bottle, one committed style: flat saturated
pigment fields (the colourways deepened to studio strength), Bebas Neue display
type the shape of the bottle, black/bone chrome, and a buy dock bolted to the
bottom of the stage from first paint.

## Format

The bottle never leaves the stage. Act 1 is a depth-of-field carousel of ten bottles (5 colourways × 2 sizes):
the centre bottle is sharp and full-size, neighbours blur, shrink and fade
toward the edges, and dragging swings the next colour out of the blur into
focus with momentum and a spring settle. The centre bottle is the selected
colourway, and the giant solid word high behind the bottles is its name.
(The earlier CSS 3D ring was retired: flat cut-outs rotated edge-on read as
broken slivers.) Scrolling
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

Cut-out product photography in `assets/` (`bottle-<colour>-cut.webp`,
440×980 transparent WebP, 13–73 KB): the bottle only, no background, so it
floats on the pigment fields and the giant colourway name reads behind it.
Made by generating each colourway on a studio field (sage regenerated
without the hand), removing the background with rembg (isnet-general-use,
alpha matting), then normalising every colourway to one canvas, height and
baseline so carousel/stage crossfades never jump. The original field photos
(`bottle-clay`, `bottle-cold`, `bottle-held`, `bottle-bone`, `bottle-ink`)
remain as sources.

## Files

Static, relative paths, works on GitHub Pages and `file://`.
`index.html` / `cart.html` / `checkout.html`, one `css/style.css`,
JS modules under `js/` in load order data → state → cart → ring → stage →
ui (integration: dock, overlays, line/total rendering, reviews, checkout
steps). The pinned stage bottle is always the selected colourway's cut-out;
chapters change its pose and the field behind it, never its identity.
Free only:
Google Fonts (Bebas Neue, Archivo, IBM Plex Mono — all OFL).
