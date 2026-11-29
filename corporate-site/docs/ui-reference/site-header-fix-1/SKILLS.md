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

## REJ-FIX (lead review of @a893e242): four languages + RTL
1. **S1-242 + S1-348:** the one header dropdown has **TR, EN, AR, RU** (app order) on both pages. AR sets `dir="rtl"` on `<html>`; the partner panel follows (`.pt[dir=rtl]`). #1300 item 1 folded in: header, hero, contact (and the solutions page labels and categories) have AR / RU text, translated from the EN copy, so no new claim beyond `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md`. Body sections and the 15 product pages have TR / EN copy only: AR / RU read the EN text there (said, not hidden). The choice is kept across both pages (`b4b-preview-lang`). Arabic gets no letter spacing; the hidden skip link moves to the right edge in RTL (no sideways scroll).
2. **Tests restored, not weakened:** `site-hero-1.spec.cjs` again proves the panel in TR / EN / AR (`dir=rtl`) / RU, now through the dropdown; the final `Become a Partner` assertion is back on its own line. `site-header-fix-1.spec.cjs` expects the four options on both pages and checks AR (rtl) / RU on both pages without sideways scroll. Header hash re-pinned on purpose (marked): with the AR / RU additions removed the header hashes to the previous pin.
Site suite: 140 passed. Screenshots: `after-home-{ar,ru}-{1440,390}`, `after-solutions-{ar,ru}-{1440,390}`.

| Screen | Spec IDs | Test file |
|---|---|---|
| Header, both pages (one logo, one dropdown, 4 languages, RTL) | S1-240, S1-348, S1-242 | `tests/site-header-fix-1.spec.cjs` |
| Partner panel in 4 languages through the dropdown | S1-242 | `tests/site-hero-1.spec.cjs` |
| Solutions pages, language | S1-242 | `tests/ai-first-browser.spec.cjs`, `tests/site-header-fix-1.spec.cjs` |
