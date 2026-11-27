# Site specs ported to the SITE-R2 home (lead's order, 27 Nov 00:32 TRT: "moved to the new home, not dropped")
- **site-fix.spec.cjs** keeps its intent: no sideways overflow on `/`, `/en/` and the solutions page at 1440 / 1024 / 390; one logo; no 3D map block and (S1.25 §5.3) no network or sample-workflow section; no December 2026 pilot and any pilot date is 12 January 2027; the globe stays off phones and reduced motion (poster stays), a canvas on desktop.
- **site-apply.spec.cjs** runs unchanged against the home: the application panel (#912) is mounted in `#apply` right under the hero on `/` (TR) and `/en/` (EN); the panel has its own four-language switch (TR / EN / AR / RU, Arabic right to left). S1.25 §5.1 asks for the panel INSIDE the hero beside the globe; here it sits directly below the hero (the hero already holds SITE-R2's quick search). Say if it must move into the hero.
- **Found by the ported overflow check:** at 1024 px the SITE-R2 header was 42 px wider than the screen. Fixed with tighter nav spacing between 981 and 1180 px (`assets/r2/site-r2.css`); nothing else in SITE-R2 changed.
- **Result:** the whole corporate suite, 172 specs on desktop and mobile Chromium, passes.
- Screenshots: `home-apply-1440.jpg`, `home-apply-390.jpg` (full pages; the empty bands are scroll-reveal sections that do not animate in a full-page capture).
- Skills used: ui-ux-pro-max, taste-skill, design-motion-principles (no new motion). `bed4book-seo` is not installed on this machine, said plainly.

## #1300 SITE-QA-FIX-1, first part (PREVIEW-QA-3 findings 1, 3, 4, 5; the AR / RU pages follow)
- **Unknown paths are a 404** (nginx `try_files $uri $uri/ =404`, branded `404.html`, `noindex`); no fallback to the home page. Test: `tests/site-404.test.cjs`. `/ar/`, `/ru/` and `/en/ai-first-solutions.html` answer 404 until they are built.
- **15 product anchors**: each product detail is the element with its own id and is scrolled into view (`ai-first-solutions.html` `route()`); `tests/site-anchors.spec.cjs` clicks all 15.
- **Application panel in the hero beside the globe** (S1.25 Ek 5.1): `.hero #apply`; the quick search moved to the section directly below the hero. Screenshots `hero-apply-1440.png`, `hero-apply-390.png` (first screen).
- **Layout 5.3**: roadmap block back (pilot 12 Ocak 2027 / 12 January 2027, planning targets), About (`#why`) is the last section and last in the nav; section order asserted in `tests/site-layout.spec.cjs`. The roadmap's "Ocak 2027 · İlk ticari açılış" date is still the open question to the owner.
- `contactPoint` in the Organization JSON-LD is an array (schema.org allows both; the SEO test reads `[0].email`).
- Known and not mine: `tests/site-seo.test.cjs` (SITE-R1) fails on the SITE-R2 home before and after this change (it expects the old `header.topbar`); it is not in the corporate QA workflow.
