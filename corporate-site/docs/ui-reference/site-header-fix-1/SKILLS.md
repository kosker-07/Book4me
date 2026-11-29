# SITE-HEADER-FIX-1 (#1546): Skills used

**ui-ux-pro-max** (UX domain): *Accessibility* (the language control is a native `<select>` with a screen-reader label and `lang` on each option), *Navigation Patterns* (one control per job in the header; no second language control lower on the page), *Consistency* (same control, same order as the app top bar, S1-322 / S1-348).
**taste-skill house rules:** one logo, no duplicate brand mark; plain HTML / CSS / JS, no new dependency, no tracking.
**design-motion-principles:** no new motion.
**SEO notes (bed4book-seo skill is not installed on this laptop, so no skill run):** the `<img>` logo stays in the markup with its `alt` (only its paint is off, the header artwork shows the logo), the language switch changes `html[lang]`; no URL, title, heading or link changed.

## What changed
1. **Double logo on the solutions page:** its header background is `header-unified.svg`, which already paints the logo, and the `.brand <img>` painted a second copy. The `<img>` is kept for the link and screen readers but not painted (the same rule the home page already used). Written once in `corporate-site/site-header.css`, linked from both pages and shipped by the Dockerfile.
2. **One language dropdown in the header** on both pages (`data-testid="site-lang"`), TR then EN as in the app, only the languages the site really has; the hero TR/EN buttons (home), the EN/TR buttons (solutions) and the partner panel's own language buttons are gone; the partner panel follows the dropdown.

## Tests
New `corporate-site/tests/site-header-fix-1.spec.cjs` (both pages, desktop + phone project): no painted second logo, one `<select>` in the header with TR / EN, no other language control, switching changes `html[lang]`, no sideways scroll. **CHANGED on purpose (marked):** `site-hero-1.spec.cjs` (header hash pinned again: the header gains the dropdown, the rest is byte-for-byte the same; clicks go through the dropdown; the panel test checks it follows the header), `ai-first-browser.spec.cjs` (two clicks go through the dropdown). All 136 site browser checks pass locally.
Screenshots: `before-` / `after-` header of the home and solutions pages at 1440 and 390.

## Open for the owner
The partner panel still holds its AR / RU texts (#1411), but with one language control and a TR / EN site they are not reachable now. Either the site gets AR / RU content, or those panel texts can go.
