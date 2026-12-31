# Orra Bottle One — design system (v2, powder-coat colour lab)

One style, committed. No alternate skins (v1 tagged `v1`).

## Tokens

| Token | Value | Job |
|---|---|---|
| `--clay-field` | `#8f3e1c` | Opening / Hot field, close |
| `--cobalt-field` | `#162a5c` | Cold field |
| `--ink-field` | `#1b1b1f` | Sealed field, footer |
| `--sage-field` | `#46543f` | Held field |
| `--paper` | `#f1ead9` | Reviews, cart, checkout, overlays |
| `--bone` | `#f6efe3` | Text on fields, dock plate |
| `--ink` | `#1c1a17` | Chrome, text on paper/bone, top bar |
| `--clay` | `#a84a24` | Accent with one job: Add buttons, selected swatch ring, focus ring, histogram fill. Nothing else. |
| `--ice` | `#b9d2f2` | Condensation only, never UI |

Fields are the product's colourways deepened; all other colour comes from the
object photography. Grain: none shipped (photography carries the texture).

## Contrast (verified numerically, body ≥ 4.5:1)

bone/clay-field 6.39 · bone/cobalt 12.09 · bone/ink-field 15.02 ·
bone/sage 7.07 · ink/paper 14.48 · ink/bone 15.19 · white/clay-accent 5.72 ·
clay/paper 4.77.

## Type

- **Bebas Neue** — chapter words, colourway word (outlined, cropped by the
  ring), prices, 4.1. Uppercase, line-height .85, tracking +.01em.
- **Archivo** 400/500/600 — body/UI, sentence case, tabular numerals for money.
- **IBM Plex Mono** 400 — real data only: weights, temperatures, order number,
  contact-sheet numerals 01–15. No mono labels.

## Geometry & motion

Square everywhere except swatch dots. The dock is the one elevated object
(2px ink border, hard offset shadow); the top bar is a flat ink plate.
One house ease `cubic-bezier(.25,.74,.22,.99)` for system motion; springs for
user-triggered motion (ring snap, dock press). Pigment fields are fixed
layers crossfaded by chapter weight; the sticky stage bottle FLIP-hands
off from the ring's front card, then takes chapter poses (sealed tips
sideways scrubbed by scroll, steam in Hot, grip note in Held) with state
photos crossfading. Chapter words shove in from their own side, copy
unclips upward — no uniform fade-up. Reduced motion: no drift/inertia/
scrub/entrances, discrete chapter states, ring drags with a short snap,
dock and drawer unchanged.

## Don'ts

No left one-liner hero + small note. No eyebrow labels, chips, badges, star
glyphs, thumbnail rails, accordion stacks, marquees, was-price slashes.
No cream + serif + terracotta cluster. No SVG bottle stand-ins on the page — product
imagery is generated photography; the parametric SVG survives only as
the fly-to-cart fallback, and SVG marks are the favicon.
Copy: numbers inside sentences, buttons name action + object, negatives stay
visible (dented review, squeaky cap, tall litre).

Pass 5 (Daksh feedback): buy dock is now a slim dark-glass pill (backdrop
blur, quiet type, no banner plate). Carousel physics: drag-lag weight,
pointer-velocity throws, velocity-scaled inertia — hard flick spins
through colourways, slow drag moves one. One bottle: stage bottle takes
over at the front card's exact rect and the card hides that frame; no
duplicate. Cold = winter arriving (procedural frost masked to the
cut-out silhouette, snowfall settling on cap/shoulders/COLD word). Hot =
sunflare + the HOT word melts (SVG displacement + drip clone, scroll
scrubbed both ways). Sealed = bottle submerged underwater (god rays,
caustic tint, bubbles around it, none escaping the cap). Effects in
js/effects.js; reduced motion gets static end states, no particles.

Pass 6 (Daksh): carousel stop de-rigidified (spring k=52, zeta ~0.43,
breathing overshoot + squash settle, lean/energy decay instead of
snapping to zero); centre bottle scaled up (1.34, ~1.67x neighbours).
Effects more realistic + microinteractions: layered frost with fern
dendrites/sparkle, snow gusts + pointer swirl, bottle tilts toward
pointer, cap steam answers scroll speed, melt heat-shimmer, bubble
rim light. Cold->Hot: ice steams off — frost recedes, meltwater
streaks, volumetric steam puffs, scroll-scrubbed and reversible.
Sunflare drifts subtly with the pointer (ghosts counter-move,
anamorphic streak); idle drift on touch.
