---
name: Orra Bottle One, ecommerce product lab
colors:
  canvas: "#f4f1ea"
  surface: "#fffdf8"
  ink: "#1c1a17"
  muted: "#5f594f"
  hairline: "rgba(28,26,23,.16)"
  primary: "#1c1a17"
  on-primary: "#f4f1ea"
  accent: "#b4552d"
  fields: ["#e86a2c", "#7d8b74", "#c08a94", "#7c93a8"]
typography:
  display: { family: "Cormorant Garamond / Anton / Archivo Black register per skin", weight: 300, lineHeight: 0.95, letterSpacing: "-0.02em" }
  body: { family: "Archivo", size: "16px", weight: 400, lineHeight: 1.55 }
  label: { family: "Archivo", size: "12px", weight: 500, letterSpacing: "0.12em" }
  data: { family: "IBM Plex Mono", size: "14px" }
rounded: { luxury: "0px", streetwear: "0px", infomercial: "999px buttons", techy: "10px", editorial: "2px" }
spacing: [4, 8, 12, 16, 24, 32, 48, 64, 96]
---

# Design

## Overview
One fictional product, the Orra Bottle One, sold through five storefront skins. Same data, same cart, different register. The signature is a CSS 3D bent-card ring of product cards orbiting a giant wordmark, followed by a flat colour-field sticky section stack. Square corners in the default skins, hairlines instead of shadows, colour carried by the product and the fields, chrome kept quiet.

## Colors
Default (luxury minimal) is monochrome warm bone and ink. The clay accent has one job: price, stock warnings, focus rings and the selected option. It is never a section background in the default skin. The colour fields (burnt orange, sage, dusty pink, slate blue) are the exception that proves the system: in the sticky stack, fields are the background and chrome goes black and white. Each skin remaps the same semantic tokens: canvas, surface, ink, muted, line, accent, on-accent. Streetwear uses white, black and safety orange. Infomercial uses red, yellow and royal blue, fully committed. Techy dark uses a near-black ladder with one green accent for CTA and focus only. Editorial uses paper, ink and one red used for rules and folios, never fills.

## Typography
Display weight is the signature and it changes by skin on purpose: Cormorant Garamond 300 uppercase for luxury, Anton for streetwear and infomercial, Space Grotesk for techy, Newsreader for editorial. Body stays Archivo 400/500 in every skin so the product information never changes voice. Prices and totals use tabular numerals. Labels are small spaced caps, two or three words at most.

## Layout
Content max 1280px, gutters 20px phone and 48px desktop. Product page is a two column split, gallery left, buying panel right, stacking on phone with the buy panel first after the gallery. Sections differ in rhythm: ring hero, buying panel, colour-field stack, specs table, reviews. Whitespace philosophy: gap and hairline first, surface lift second, shadow almost never.

## Elevation and Depth
Border or shadow, not both. Default skins use hairlines. Streetwear uses 2px black borders and hard offset shadows because that is the genre. Infomercial uses starbursts and dashed coupon borders. Techy uses a surface ladder with hairlines, no glow.

## Shapes
One radius geometry per skin, listed in the frontmatter. Product imagery is layered SVG drawn per colourway and size, so imagery, price and stock always agree.

## Components
Theme switcher (five skins, persisted), bent-card ring (drag to rotate, pause on hover), variant gallery with hover magnify and lightbox, colour and size options with stock states, quantity stepper, cart drawer and cart page sharing one localStorage cart, promo code, review filters with helpful votes, sticky buy bar, three step checkout with validation and a demo order confirmation.

## Do's and Don'ts
Do keep one filled button per view. Do keep the accent on its named jobs. Do label the checkout as a front-end demo. Don't add gradient text, glass panels, icon card grids, stat strips, kickers above headings, or glow in the default skins. Don't use lorem ipsum or real brand names. Tacky and brutalist skins are exempt from the taste bans and commit fully, but never from contrast, focus, overflow or reduced-motion rules.

## Responsive Behavior
Below 860px the buying panel stacks, the ring shrinks and its radius contracts, the sticky buy bar becomes a bottom bar, and the cart drawer goes full width. No horizontal overflow at 320px. Controls are at least 44px tall.

## Known Gaps
Checkout is front-end only and takes no payment. Product photography is SVG illustration by design. Ring cards at the back of the ring are decorative duplicates for screen readers, the front card carries the accessible name.
