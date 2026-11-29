# SITE-HOME-2 (#1560, owner decision 29 Nov, S1.30 §5 items 6-9, S1-365..367): Skills used

**ui-ux-pro-max** (UX domain): *Content-first landing* (one feature strip of six plain capabilities instead of counts), *Empty states* (the video area says "coming soon", with no dead player or play button), *Contact affordance* (`tel:` / `mailto:` / site link, readable at 390, inside an `<address>` element).
**taste-skill house rules:** nothing invented (no numbers the site cannot prove; claims only from `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md`), equal edges, no caption under visuals. **design-motion-principles:** no new motion.
**bed4book-seo skill: not installed on this machine.** SEO done by hand (below).

## What changed (`corporate-site/index.html` only; nothing in the app)
1. **Feature strip under the hero, no numbers:** Central Marketplace, Smart Distribution, Contract & Price Management, API & Integration, AI & Automation (approval flows), 24/7 Operations (TR / EN). The hero itself is unchanged; "Pilot target · December 2026" is a date, not a count, and stays.
2. **Video area:** "Tanıtım videosu / Product video" with a "Yakında / Coming soon" frame; no `<video>`, iframe or button until the owner sends a video.
3. **Brand:** the original `bed4book-logo.png` only; no ® anywhere on either page (there was none on this base; the test keeps it that way).
4. **Contact section + footer:** Isa Köşker, Founder · +90 532 725 31 07 (`tel:`) · founder@bed4book.com (`mailto:`) · www.bed4book.com. The site has TR / EN only (four languages is the open NEEDS_TASK row of the conformance suite).
5. Sections removed on 27 Nov stay removed.

## SEO (by hand, skill not installed)
schema.org `Organization` JSON-LD in the head (name, url, logo, email, telephone, founder, contactPoint). Title and description unchanged (both within limits). New headings are h2, so the h1 count does not grow.

## Tests
New `corporate-site/tests/site-home-2.spec.cjs` (S1-365..367, desktop + mobile, TR + EN): no ®, no "number + hotels / DMC / countries / contracts", six strip items without digits, video "coming soon" with no player, contact + footer links, JSON-LD values, original logo, phone not in `web/`.
**CHANGED on purpose (marked):** `site-hero-1.spec.cjs` 28 Nov contact rule: the 29 Nov owner decision adds the phone and site address to İletişim; the "one e-mail address only" part still holds.
Full site suite: 143 passed. Screenshots: `before-` / `after-` home and contact at 1440 and 390.

## REJ-FIX (lead review of @36db2ff6): S1-366 in four languages
- Merged the #1551 REJ-FIX in (through `site/claude-pc-conform-1`, normal merges): one dropdown TR / EN / AR / RU, AR right to left. The minified `index.html` conflicted as one line, so the conform-1 version was taken and this PR's additions were applied again on top (same markup as before plus AR / RU text).
- Feature strip, video area and contact now have AR / RU text; phone, e-mail and site links are pinned left to right (`dir="ltr"`) so the number reads "+90 532 725 31 07" in Arabic too. JSON-LD `availableLanguage` lists the four languages.
- `site-home-2.spec.cjs` loops TR / EN / AR / RU (CHANGED on purpose, marked): contact texts + links, video "coming soon" per language, `dir=rtl` for AR; time limit raised to 120 s for four rounds on the globe page (no assertion changed).
- Site suite: 147 passed on a private port. Screenshots: `after-home-{ar,ru}-{1440,390}`, `after-contact-{ar,ru}-{1440,390}`.

| Screen | Spec IDs | Test file |
|---|---|---|
| Home: feature strip, video, contact, footer, 4 languages | S1-365, S1-366, S1-367 | `tests/site-home-2.spec.cjs` |
| Header + language dropdown | S1-240, S1-242, S1-348 | `tests/site-header-fix-1.spec.cjs` |
| Site rules table | S1-240..242, S1-348 | `tests/site-conformance.spec.cjs` |
