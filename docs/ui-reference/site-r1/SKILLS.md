# Skills proof: #911 / #725 corporate site rework (PR #911)
## ui-ux-pro-max
- Commands: `search.py "B2B travel technology marketplace corporate landing page hero globe dark glass" --design-system --persist -p BED4BOOK --page site-r1`; `"hero 3D globe lazy load reduced motion fallback" --domain ux`.
- Persisted: `docs/design/site-r1-ui-ux-pro-max/bed4book/MASTER.md` and `.../pages/site-r1.md` (the older `docs/design/site-r1.md` stays as the first-round note). Applied: reduced-motion check (globe and header wave are off / static, `assets/globe.js`, `assets/header-wave.js`); one primary action per view (`.topright .demo` filled, `.topright .login` outline); dark stage with red glow from the globe only.
## taste-skill (rule, screen, selector)
- Hero alone on the first screen, real product visual: the original WebGL globe replaces the 3.5 KB SVG (`.globe-wrap`, `.b4b-webgl-globe`), the SVG stays as poster and fallback.
- Flat dark ground, no slab: `body` uses the app shell's own stage (`--stage-bg` in `assets/tokens.css`, identical to `body.app-stage` in `web/styles.css`), the maroon gradient is gone (screen: whole page).
- Equal edges: sections keep the `.wrap` width; no change to section widths.
- One button style: header and CTAs use `.btn.primary` / `.btn.ghost` only.
- Plain copy: nav sub-labels are facts that exist on the page ("Rezervasyon · Finans", "ATLAS") (`.b4b-nav a small`).
## design-motion-principles
- Frequency gate: the home is visited rarely, so the globe may move, but only after first paint and only near the viewport (`IntersectionObserver` + `requestIdleCallback` in `assets/globe.js`), paused offscreen and when the tab is hidden; reduced motion and phones never load it.
- Reduced motion: `assets/globe.js` returns before loading anything; `.globe-wrap .globe` transition is off (`@media(prefers-reduced-motion:reduce)`), the header wave paints one static frame; the header wave itself now starts in idle time (`assets/site.js`).
- Tests: `site-home.spec.cjs` globe test (desktop live with 0 external requests, phone and reduced motion keep the poster).
## Top band = the app header (token for token)
- `header.topbar.b4b-header`, `--header-h:92px / --header-h-scrolled:68px`, `76px / 60px` on phones, same `header-unified.svg` artwork and the same wave script as `web/` (asserted in `tests/site-seo.test.cjs`); nav centred with small sub-labels, outline login + filled red demo, language as an icon button (`.lang-menu`), login moves into the menu panel on phones so it never covers the logo.
## bed4book-seo
- Not installed on this machine, said plainly; `corporate-site/docs/SEO_CHECK.md` has the checklist with pass / fail per item and the measured Lighthouse numbers (mobile performance is a range of 86-92, not a stable pass; reason named there).
## Screenshots (TR and EN, 1440 and 390; before = old PR head, after = this head)
`rework-before-{tr,en}-{1440,390}.jpg`, `rework-after-{tr,en}-{1440,390}.jpg`. Older screenshots in this folder are from the first round.
