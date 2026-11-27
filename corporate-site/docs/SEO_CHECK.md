# SEO / quality check, base site fixes (#1214 A)

**Skill note (said plainly):** the `bed4book-seo` skill is **not installed on this machine**, so it could not be run. This records what was measured and tested on the current base site. If the skill is installed later, run it on top and replace this file.

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Lighthouse mobile **performance >= 90** | **PASS** | home 95 / 95 (before the fix: 60, total blocking time 75 s: the WebGL scene and the removed map's elevation tiles ran on the first screen); solutions 100. LCP 3.0 s, TBT 20 ms / 50 ms, CLS 0 (Lighthouse 12.2.1, mobile preset, local gzip server) |
| 2 | Lighthouse mobile **accessibility >= 95** | **PASS** | home 100, solutions 100; axe WCAG 2.1 A/AA in `ai-first-browser.spec.cjs` passes on both widths (one real violation found and fixed: contrast of the pressed language button) |
| 3 | Lighthouse mobile **SEO >= 95** | **PASS** | home 100, solutions 100 |
| 4 | No sideways overflow at 1440 / 1024 / 390 on every page | **PASS** | `tests/site-fix.spec.cjs` (home and solutions, desktop and mobile projects). Before: the home was 2025 px wide at 1440 and 1425 px at 390 (header ribbon svg) |
| 5 | Lazy-load heavy assets | **PASS** | the globe module starts in idle time, never on phones, with reduced motion or without WebGL (poster `assets/globe-poster.svg` instead); the removed map no longer fetches elevation tiles |
| 6 | Titles / meta / hreflang / sitemap / robots / schema | **NOT CHANGED, NOT RE-AUDITED** | the base site has no sitemap.xml / robots.txt; this task did not add them (the redesign work that did was cancelled). **Open item for the lead: decide whether they belong in this PR** |
| 7 | External hosts | **UNCHANGED** | the home still loads three.js from esm.sh, the country borders from GitHub raw and NASA / AWS imagery as before (self-hosting was part of the cancelled #911); not touched here, said plainly |

Commands: `playwright test --config corporate-site/playwright.config.cjs` (144 tests incl. `site-fix.spec.cjs`, `site-apply.spec.cjs`); Lighthouse: `lighthouse http://127.0.0.1:8766/ --only-categories=performance,accessibility,seo,best-practices` (mobile preset).
