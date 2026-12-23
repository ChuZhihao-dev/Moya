# Product Page Redesign (Desktop Reference Parity)

## Intent & Scope
Overhaul the Shopify product page (`templates/product.json`) to match the minimalist desktop design and structure of `https://moya-companion.pages.dev/product`, while keeping native Shopify OS 2.0 editability, real Shopify cart/checkout flows, and the team's Shopify development & SEO standards.

## Goals
- Remove all unused legacy product sections and their dedicated assets (`moya-product-nav`, `moya-selling-points`, `moya-scenarios`, `moya-materials`, `moya-how-carousel`, legacy PDP snippets/SVGs, and GemPages section references in `templates/product.json`).
- Rebuild the product page into 4 clean, responsive OS 2.0 sections matching the desktop reference:
  1. `moya-product-details`: 2-column split (65% single-view gallery with caption pill, thumbnails/dots, lightbox, and Pro Experience gallery toggle; 35% clean purchase panel with single `<h1>`, subtitle, price + compare-at price + `Launch Offer` pill, quantity stepper, `Choose Your AI Plan` cards, `Add to Cart` + `Buy it now`, shipping note).
  2. `moya-product-how`: Light-canvas wide card carousel (`How it works`) showing caption/copy only on the active slide (Materials, Air-powered embrace, An embrace that adjusts, Friend).
  3. `moya-specifications`: 2-column split (`In the Box` cards on light warm gray panel + `Details` 10-row spec table with real Moya S101 specs).
  4. `moya-faq`: Sage-tinted off-white band (`Before you order`) with 2-column category-left / accordion-right layout, green active question highlight, 6 categories / 20 real Q&As, `FAQPage` JSON-LD, and an integrated Early Access Waitlist email form using Shopify native `form 'customer'`.

## Non-Goals
- Mobile-only extra sections from the reference site (`Experience Moments` 4-Tab section, `Customer stories` marquee, `View in 3D` / `Play product film` mobile triggers) are explicitly excluded.
- No fake/static email-only checkout modal; real Shopify `product-form` + Cart Drawer + Checkout are used.
- No third-party apps introduced.

## Approaches Considered
- **Approach A (Selected)**: Delete unused legacy product sections/assets, refactor `moya-product-details`, `moya-specifications`, and `moya-faq` in place, and add `moya-product-how`. Keeps the repo clean and preserves existing Shopify section handles where appropriate.
- **Approach B (Rejected)**: Leave legacy files untouched and create a parallel `moya-pdp-*` set. Rejected because it leaves dead code and contradicts the request to delete unused components.

## Key Technical & SEO Decisions
- **AI Plan Binding (`Lite` / `Pro`)**: If the Shopify product has variants matching the configured plan names/handles (or option values), selecting a plan updates the active variant ID and price; otherwise, it writes `<input type="hidden" name="properties[AI Plan]" value="...">` to the cart line item without breaking standard Shopify checkout. Selecting `Pro` dynamically switches the left gallery to the configurable Pro Experience slides with a `← Back to photos` button.
- **Performance & SEO (`DEV-03`–`DEV-20`, `PDP-01`–`PDP-09`)**:
  - Single visible `<h1>` for product title; clean `<h2>` / `<h3>` hierarchy across all 4 sections.
  - Hero first media image uses `fetchpriority="high"` and eager loading; below-the-fold images use `loading="lazy"`; videos use `preload="none"` with posters.
  - All images fall back to product/block title for `alt` when alt text is missing.
  - Vanilla JS + BEM `.moya-*` CSS classes; OS 2.0 Schema supports motion toggles, durations, and full copy/media editing.
  - Dynamic `Product` and `BreadcrumbList` JSON-LD verified via theme schema, plus `FAQPage` JSON-LD in `moya-faq`.
