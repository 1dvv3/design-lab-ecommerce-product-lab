# Ecommerce Product Lab: Orra Bottle One

One fictional product sold through five storefront skins. Same product data, same cart, different register. Part of an overnight design lab, techniques borrowed from reference-site analysis, all copy, branding and imagery original.

## What is here

- `index.html`: product page. Bent-card ring hero, variant gallery, colour-field sticky story stack, specs, accordion details, reviews.
- `cart.html`: full cart page with promo code.
- `checkout.html`: three step checkout mock with validation and order confirmation. Front-end only, clearly labelled demo, takes no payment.
- `404.html`, `css/style.css`, `js/app.js`, `assets/favicon.svg`, `DESIGN.md`.

## Variants (theme switcher, persisted)

1. Luxury minimal (default): warm bone, Cormorant Garamond 300, hairlines, square corners.
2. Streetwear brutalist: white, black, safety orange, Anton, hard shadows, promo strip.
3. Tacky infomercial: red, yellow, royal blue, starburst badge, price slash, pulsing CTA, marquee. Fully committed on purpose.
4. Techy dark: near-black surface ladder, Space Grotesk, one green accent, no glow.
5. Editorial: paper and ink, Newsreader serif, one red for rules and folios.

Switching skin remaps semantic tokens only. Product, prices, stock, cart and reviews never change.

## Features

- Working cart: add, remove, quantity, line totals, subtotal, promo `ORRA10` for 10% off, free standard delivery over $90, drawer plus cart page, persisted in localStorage.
- Variant gallery: five colourways and three sizes change the SVG imagery, price, weight and stock state. Some combinations are sold out or low stock.
- Image zoom: hover magnify following the pointer, plus a lightbox dialog.
- Sticky buy bar after the product section scrolls past.
- Reviews: rating, verified-only and text search filters, four sort orders, rating distribution, helpful votes persisted in localStorage.
- Checkout: details, delivery method, payment with local card checksum and expiry validation, demo card `4242 4242 4242 4242`, order confirmation, cart cleared on completion.

## Techniques borrowed

- Follow.art style bent-card ring: CSS 3D transforms, nine product cards at 40 degree steps around a giant wordmark, slow rotation, drag and arrow-key control, pause on hover, static scroll row under reduced motion. No WebGL.
- Flat colour-field sticky section stack: each chapter sticks while the next slides over, giant word per screen.
- Section theme tokens, rolling state changes, square corners, hairline chrome.
- Product imagery is layered SVG generated per colourway and size in `js/app.js`. No stock photos, no external imagery.

## How to run

Open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Relative paths throughout, so it works from `file://` and from a GitHub Pages project subpath. Only CDN dependency is Google Fonts, pinned families and weights; the site stays usable if fonts fail.
