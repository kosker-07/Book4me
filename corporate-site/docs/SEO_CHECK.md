# SEO check, SITE-R2 home (#1211)

**Skill note (said plainly):** the `bed4book-seo` skill is **not installed on this machine** (searched `~/.claude/skills` and the Windows user folder), so it could not be run. This is the #725 section B checklist plus the lead's 27 Nov list (titles / meta, TR/EN hreflang, sitemap / robots, schema.org, page speed), checked by tests and measurements. If the skill is installed later, run it on top and replace this file.

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Unique `<title>` and meta description per page; one `h1`; heading order | **PASS** | `tests/site-r2.test.cjs` section 1: 2 home pages, unique titles (<= 65 chars) and descriptions (70-160), one h1 each, no skipped level |
| 2 | `hreflang` tr / en + x-default, canonical, Open Graph, Twitter card, share image | **PASS** | section 2: canonical **www** (`/`, `/en/`), reciprocal hreflang, OG + Twitter tags, `assets/og-home.jpg` regenerated from the new hero (1200x630) |
| 2b | hreflang ar / ru | **N/A** | no AR/RU page set exists yet (the brief lists AR/RU as a content requirement for the redesign: **open**, needs the audited AR/RU strings) |
| 3 | `robots.txt` + `sitemap.xml` list every public page | **PASS** | section 3: `/`, `/en/`, `/ai-first-solutions.html` (www URLs) |
| 3b | apex -> www | **PASS** (config) | `nginx.conf`: 301 from `bed4book.com`; DNS / host binding stays an owner action |
| 4 | schema.org `Organization` (name, logo, url, contactPoint) | **PASS** | section 4 |
| 5a | Lighthouse mobile **SEO >= 95** | **PASS** | TR 100, EN 100 (Lighthouse 12.2.1, mobile preset, local gzip server) |
| 5b | Lighthouse mobile **accessibility >= 95** | **PASS** | TR 100, EN 100 |
| 5c | Lighthouse mobile **performance >= 90** | **PASS** | TR runs 93 / 94 / 94, EN 93; CLS 0; LCP 3.2 s; TBT 60 ms / 40 ms / 0 ms (the globe is not loaded on phones, the poster is) |
| 5d | images: width/height, alt, modern format, lazy below the fold | **PASS** | section 8; ATLAS icon has a webp source and `loading="lazy"` |
| 6 | no analytics / tracking, no Search Console, no DNS | **PASS** | section 5: only the site, the agent login and schema.org appear; nothing set up |
| 7 | the globe makes no request to another host | **PASS** | section 6 and `tests/site-r2.spec.cjs` (0 external requests) |

Commands: `node corporate-site/tests/site-r2.test.cjs`; `playwright test --config corporate-site/playwright.config.cjs` (site-r2.spec.cjs, desktop and mobile); Lighthouse: `lighthouse http://127.0.0.1:8766/ --only-categories=performance,accessibility,seo,best-practices` (mobile preset).

**Open:** the inner pages (`ai-first-solutions.html`, products) still use the old design; this PR redesigns the home pages only (phase 1).
