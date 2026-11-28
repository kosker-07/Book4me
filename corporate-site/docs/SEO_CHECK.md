# SEO check, SITE-R1 rework (#911 / #725)

**Skill note (said plainly):** the `bed4book-seo` skill is **not installed on this machine** (searched `~/.claude/skills` and the Windows user folder), so it could not be run. This file is the checklist of the #725 scope comment (section B, items 1-6, plus the lead's 27 Nov list: titles / meta, TR/EN hreflang, sitemap / robots, schema.org, page speed) checked by hand and by tests. Every line names the test or measurement. If the skill is installed later, run it on top and replace this file.

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Unique `<title>` + meta description per page; one `h1`; heading order | **PASS** | `tests/site-seo.test.cjs` section 1: 3 pages, 3 unique titles, 3 unique descriptions, one h1 each, no skipped level |
| 2 | `hreflang` tr/en + x-default (reciprocal), canonical, Open Graph, Twitter card, real share image | **PASS** | section 2: canonical is **www** (`https://www.bed4book.com/`, `/en/`), share image 1200x630 and < 250 KB |
| 2b | hreflang ar / ru | **N/A** | no AR/RU page set exists (lead 00:58: panel strings only); added when the pages exist |
| 3 | `robots.txt` + `sitemap.xml` list every public page | **PASS** | section 3: sitemap lists exactly the 3 public pages (www URLs); robots allows all and names the sitemap |
| 3b | apex -> www | **PASS** (config) | `nginx.conf`: `if ($host = bed4book.com)` returns 301 to `https://www.bed4book.com`; asserted in the test. DNS / host binding is an owner action, not touched |
| 4 | schema.org `Organization` (name, logo, url, contactPoint) on the home pages, claims only from the audit | **PASS** | section 4; urls use www |
| 5a | Lighthouse mobile **SEO >= 95** | **PASS** | TR 100, EN 100 (Lighthouse 12.2.1, mobile preset, local gzip static server, headless Chromium 1148) |
| 5b | Lighthouse mobile **accessibility >= 95** | **PASS** | TR 100, EN 100; axe WCAG 2.1 A/AA in `ai-first-browser.spec.cjs` also passes |
| 5c | Lighthouse mobile **performance >= 90** | **NOT STABLE** | runs: TR 87 / 88 / 86 / 91, EN 92; CLS 0 on every run; LCP 3.2 s. The limit is total blocking time (150-330 ms under 4x CPU throttle in this software-GL sandbox) and the 385 KB gz header artwork (`header-unified.svg`), the app header's own file. The WebGL globe is **not loaded on phones**, so it is not in these mobile numbers. Real-hardware / CI Lighthouse is the right judge; here it is a range, not a pass |
| 5d | images: width/height, alt, lazy below the fold, modern format | **PASS** | section 6: ATLAS icon is the app's file with a `.webp` source (25 KB), `loading="lazy"`; hero poster `fetchpriority=high` with width/height |
| 6 | no analytics / tracking, no Search Console, no DNS | **PASS** | section 5 (no third-party script); nothing set up; the globe loads only our own files (`assets/vendor/`), asserted by `site-seo.test.cjs` and by the globe test in `site-home.spec.cjs` (0 external requests) |

Commands: `node --test corporate-site/tests/site-seo.test.cjs`; `playwright test --config corporate-site/playwright.config.cjs` (132 tests: home, solutions, axe); Lighthouse: `lighthouse http://127.0.0.1:8766/ --only-categories=performance,accessibility,seo,best-practices` (mobile preset).
