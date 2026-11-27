# PREVIEW-QA-2 — app + site preview, no login, after the 27 Nov UI pushes

Task: #1330. Milestone M3/M4. Spec: S1.25 (corporate site) at
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:341`, test IDs S1-240..242 at `:347`;
the "S1.25'e ek" block (Başvuru Paneli, site layout rules) at `:479-487`, test ID S1-331 there.

Measured 2026-11-27 between 20:34Z and 20:52Z. No login was used at any step: the app was
only loaded up to the login screen, and the four languages were exercised by starting a
browser context with a different `locale`, which is how the login screen picks its language.

| Host | Purpose | Served build (proof in §1) |
| --- | --- | --- |
| `https://bed4book-ui-preview-staging.up.railway.app/app/` | B2B app preview | `ui/preview` @ `638bd376`, deployed 2026-11-27 20:00Z |
| `https://bed4book-site-preview-staging.up.railway.app` | corporate site preview | `ui/claude-pc-site-fix` @ `1507f68c`, deployed 2026-11-27 03:50Z |

**Verdict: 26 PASS / 8 FAIL / 1 N/A over 35 checks** (§2, §3, §5-§9), plus 1 layout table that cannot be
judged on the deployed site build (§4) and the three S1.25 gaps carried over from PREVIEW-QA-1.

What changed since PREVIEW-QA-1: the app preview now serves today's bundle, and the login
screen is fully localised in TR/EN/AR/RU with `dir="rtl"` for Arabic (PREVIEW-QA-1 reported a
Turkish-only login). The site preview is still the 03:50Z build, so every S1.25 layout decision
from 27 Nov is missing from the URL the owner will open.

The failures that matter, in order:

1. **The site preview is 17 h stale.** `site/preview` @ `efcfad69` (the S1.25 page, 88 lines)
   is not what the host serves. §4 lists the four S1.25 rules that cannot be tested because of it.
2. **The corporate site has two languages, not four.** TR + EN only; zero `data-ar`/`data-ru`.
   S1-242 ("dört dil ve RTL çalışır") fails on the site chrome. The apply panel does carry
   all four (and AR is RTL there).
3. **The app login has no reachable language switch.** The four TR/EN/AR/RU buttons exist but
   measure 0x0 inside the hidden `#app` shell; `?lang=ar` is ignored. Repeat of #1034 F1.
4. **`ai-first-solutions.html` has 15 dead in-page links** (the 15 product anchors scroll nowhere).
5. **"Forgot password?" is `href="#"`** — the reset flow that exists on the server is unreachable.

## 1. Build identification

Fingerprints taken by diffing the live document against the branch blob (sha256 of the HTML):

| Page | Lines | sha256 (first 16) | Matches |
| --- | --- | --- | --- |
| site `/` | 1065 | `314ec81a52a82c2b` | `ui/claude-pc-site-fix` @ `1507f68c` (PR #1216) |
| site `/ai-first-solutions.html` | 22 | `d830c272109455a8` | same branch, same commit |
| app `/app/` | 16 | `84bf8cca3410fc2e` | `ui/preview` @ `638bd376` |

Response headers confirm the deploy times: site `last-modified: Fri, 27 Nov 2026 03:50:57 GMT`,
etag `W/"6b08fe21-1ffc4"`; app `last-modified: Fri, 27 Nov 2026 20:00:20 GMT`, etag
`"dn69dqedmubk59n"`. Both are `railway-hikari`, edge `ams1`.

The site branch that holds the S1.25 work is `site/preview` @ `efcfad69` (88-line `index.html`,
`canonical` + 7 `hreflang` + JSON-LD, apply panel in the hero). Its `index.html` sha256 is
`ec77d21fd9c463ad`, which is **not** what the host returns. The other candidate,
`site/preview-base` @ `c55cc600`, is byte-identical to the `site-fix` page and is what is live
under a different name.

The app bundle is current: `web/index.html` (16 lines) and `web/app.js` on `ui/preview`
match the served bytes. The brief's `de27a1b9` is an older commit of that same branch.

## 2. Page load and status codes

Viewport 1440x900, Playwright chromium, cold context, `waitUntil: networkidle`.

| # | Page | Status | Requests | Transfer | FCP | Visible `h1` | Console errors |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | site `/` | 200 | 51 | 6.25 MB | 583 ms | 0 (hero uses `h2`) | 0 |
| L2 | site `/ai-first-solutions.html` | 200 | 3 | 821 KB | 322 ms | 1 | 0 |
| L3 | app `/app/` (login) | 200 | 50 | 2.26 MB | 758 ms | 1 | 0 |
| L4 | site `/no-such-page-xyz` | **200** | - | - | - | - | 0 |
| L5 | app `/no-such-page-xyz` | 404 | - | - | - | - | 0 |

L4 is a real defect: the site host answers every unknown path with the landing page and status
200. `/robots.txt` and `/sitemap.xml` behave the same way — status 200, `content-type: text/html`,
body = the landing page (§7, N5). The app host does it correctly (404 + `Error` page).

The 6 `h1` counted on the site home come from the six hidden `detail-*` panels, one `h1` each;
the landing view itself has no `h1` (hero is `h2`). That matters for S1-241 ("tek `h1`") but it
is the same build as PREVIEW-QA-1, not a 27 Nov regression.

## 3. Language switching

| Surface | TR | EN | AR | RU | How it switches |
| --- | --- | --- | --- | --- | --- |
| site chrome | yes | yes | **no** | **no** | two `[data-lang]` buttons, `data-tr`/`data-en` pairs only |
| site apply panel | yes | yes | yes | yes | `[data-testid=apply-lang-*]`, per-language `dir` |
| app login | yes | yes | yes | yes | `navigator.language`, no in-page control |
| app, in-page switch before login | - | - | - | - | **fails**: buttons are 0x0 |

| # | Check | Result |
| --- | --- | --- |
| G1 | site default language is TR | PASS, `lang="tr"`, heading "Merkezi Pazaryeri" |
| G2 | site TR -> EN | PASS, `lang="en"`, heading "Central Marketplace"; the only Turkish character left in the body is the "ü" in "Türkiye" (proper noun) |
| G3 | site chrome has AR | FAIL, 0 `data-ar` attributes |
| G4 | site chrome has RU | FAIL, 0 `data-ru` attributes |
| G5 | apply panel in TR/EN/AR/RU | PASS, four `apply-lang-*` buttons, 794 Arabic chars for AR, 928 Cyrillic for RU |
| G6 | apply panel AR direction | PASS, inner `div.apply` gets `dir="rtl"` |
| G7 | app login, TR browser | PASS, `lang="tr"`, 18 Turkish characters, 0 Arabic |
| G8 | app login, EN browser | PASS, `lang="en"`, 0 Turkish characters |
| G9 | app login, AR browser | PASS, `lang="ar" dir="rtl"`, 138 Arabic characters |
| G10 | app login, RU browser | PASS, `lang="ru"`, 120 Cyrillic characters |
| G11 | app in-page switch before login | FAIL, the four `TR/EN/AR/RU` buttons all measure 0x0 |
| G12 | app `?lang=ar` override | FAIL, ignored; `lang` stays `tr` for a Turkish browser |

G7-G10 were measured by opening the login screen in four separate browser contexts with
`locale=tr-TR|en-US|ar-SA|ru-RU`; the login screen takes its language from the browser, so no
in-page control was used. Text samples: EN "SECURE B2B ACCESS / Partner sign in / Email / Password /
Remember me", AR `وصول آمن لشركاء الأعمال`, RU `БЕЗОПАСНЫЙ ДОСТУП B2B / Вход для партнёров`.
No English fallback row appeared in any of the three non-English screens.

G11 detail: the buttons are inside `<div id="app" class="layout hidden">` (`web/index.html:5`), so
`offsetParent` is `null` and each button reports a 0x0 box. A user can only get their browser
language, not a choice — the same finding as PREVIEW-QA-1 and #1034 F1.

## 4. Arabic RTL and the S1.25 layout rules

RTL is correct where AR exists: app login `dir="rtl"` with mirrored form, apply panel
`div.apply[dir="rtl"]`. No horizontal overflow appeared in either (§8).

The S1.25'e ek layout rules (`:479-487`) **cannot be judged on this build**, and three of the four
are visibly still in the old shape:

| Rule | Deployed site | Status |
| --- | --- | --- |
| §5.1 apply form inside the hero, globe centred | `#apply` is section 13 of 14, after the roadmap | not in build |
| §5.2 drop "Dönüşü durdur" and the NASA credit | button present but `disabled`; NASA link present with `hidden` | partly done (hidden, not removed) |
| §5.3 drop "Global bağlantı ağı" + "Örnek iş akışı", "Hakkımızda" last | `#global-network` and `#workflows` present, `#about` is section 2 | not in build |
| §5.5 one language selector, top bar only | one selector in the hero strip, TR/EN | shape ok, two languages |

These are build-identification findings, not defects in today's pushes: the branch that
implements them is not deployed (§1).

## 5. Untranslated keys and placeholder text

| # | Check | Result |
| --- | --- | --- |
| K1 | raw dictionary keys in rendered text (`\b[a-z]+\.[a-zA-Z]+\b` names like `hs.perNight`) | none on any of the three pages |
| K2 | `undefined` / `NaN` / `[object Object]` in visible text | none |

The only untranslated surface is the site chrome for AR/RU, which is a missing language, not a
missing key (§3, G3/G4).

## 6. Agent names without the "4"

0 occurrences of `ATLAS`, `GUARD`, `YIELD`, `DESK`, `LEDGER`, `LINK`, `SCOUT`, `CARE` — and 0 of
their `4`-prefixed forms — in the visible text of the site home, the AI-First page and the app
login screen. The only agent word on those pages is the generic "agent" in the hero copy
("Talebinizi yazın, agent işlemi hazırlasın"), which is not a product name. The named agent
cards live in AI Center behind the login, so this check is **N/A** for the public preview, not a
pass on the AI Center surface.

## 7. Links

| # | Surface | Check | Result |
| --- | --- | --- | --- |
| N1 | site home | 34 in-page anchors, 0 targets missing | PASS |
| N2 | ai-first page | 31 anchors, **15 targets missing** | FAIL |
| N3 | app login | "Forgot password?" is `href="#"` | FAIL |
| N4 | external | `https://bed4book.com/` 200, `https://agent.bed4book.com/app/` 200 | PASS |
| N5 | site `/robots.txt`, `/sitemap.xml` | 200 + `text/html` (landing page), not the files | FAIL |

N2's dead list: `#hotel-wholesale`, `#hotel-contracting`, `#dmc-management`, `#b2b-marketplace`,
`#global-distribution`, `#flight-charter`, `#transfer-services`, `#tours-activities`,
`#static-packaging`, `#dynamic-packaging`, `#ai-automation`, `#technology-solutions`,
`#bed4book-vision`, `#technology-licensing`, `#strategic-partnerships`. Both the top menu and the
category cards point at these ids; clicking sets the hash and the page does not move
(`scrollY` stays 0). The page builds its 15 products from inline JS, so the ids were never
rendered — the nav was written against ids the renderer does not emit.

N3: "Forgot password?" / "Şifremi unuttum" is the only anchor on the login screen besides the
apply link, and it is `href="#"`, so a locked-out user has no path to the reset flow
(`server/password-reset-routes.ts` exists on base; the screen never calls it).

## 8. Console, page errors and mobile 375px

| # | Check | Result |
| --- | --- | --- |
| C1-C3 | `console.error` + `pageerror` on site home / AI-First / app login | 0 / 0 / 0 |
| M1 | site home at 375x812: no horizontal overflow | `scrollWidth - innerWidth = 0` |
| M2 | AI-First at 375: no horizontal overflow | 0 |
| M3 | app login at 375: no horizontal overflow | 0 |
| M4 | site mobile menu opens (`details.b4b-menu-group`) | dropdown 300x516, `display: grid`, overflow 0 |

Screenshots: `docs/qa/preview-qa-2/screens/site-home-375.png`, `site-ai-375.png`,
`app-login-375.png`.

## 9. The three #1214 A items

| Item | Evidence | Verdict |
| --- | --- | --- |
| A1 one logo, none cut off | exactly one logo `<img>` in the DOM (`bed4book-logo.png`, 1 hit) and it is `opacity: 0`; the visible mark is drawn by `header-unified.svg`, whose single embedded logo occupies x 0..1600 of a 9600x512 canvas, rendered at height 109 -> 0..341 px, fully inside the viewport | PASS visually, see A1 note |
| A2 no 3D map block | `#global-network` contains eyebrow + `h2` + paragraph + CTA and no grid/canvas; the only `<canvas>` on the page is the hero globe (spec §5.1 keeps that globe) | PASS |
| A3 date | "Pilot hedefi · 12 Ocak 2027" and "Pilota 46 gün kaldı." (46 days from 27 Nov) | PASS, consistent |

A1 note: one logo is visible, but the browser downloads the same logo twice on every site page:
`header-unified.svg` 396 KB (compressed) embeds a base64 copy of `bed4book-logo.png`, which is
also requested separately at 383 KB. That is 779 KB for one mark with `cache-control: no-store`
(§10). Optimisation item, not a visual defect.

## 10. Weight and caching (A3 context, not a Lighthouse run)

Cold first visit, sizes from `request.sizes()`:

| Page | Transfer | Requests | Heaviest resources |
| --- | --- | --- | --- |
| site home | 6.25 MB (4.36 MB on a warm second pass) | 51 | `header-unified.svg` 396 KB, `bed4book-logo.png` 384 KB, `esm.sh/three` 222 KB, S3 terrarium tiles 4x ~100 KB, `world.geojson` 102 KB |
| AI-First | 821 KB | 3 | HTML + `apply.css` + `apply.js` |
| app login | 2.26 MB | 50 | `assets/bed4book-ai-icon.png` 1.55 MB, `assets/header-unified.svg` 385 KB, `i18n.js` 108 KB |

Three things worth a task, in order of size:

1. `bed4book-ai-icon.png` is 1.55 MB and is the hidden 0x0 template icon (the #820 finding, still
   live on the preview). It alone is 68% of the login download.
2. Every response carries `cache-control: no-store`, including `header-unified.svg`, `i18n.js` and
   the icon — so a reload pays the full transfer again.
3. The site globe pulls three third-party assets at runtime: `esm.sh/three@0.160.1` (222 KB), the
   `elevation-tiles-prod` S3 tiles, and `raw.githubusercontent.com/holtzy/D3-graph-gallery/DATA/world.geojson`
   (102 KB). A production page should not depend on another user's raw GitHub file; a rate limit
   or a rename blanks the globe. Vendor or bundle it.

Lighthouse was not run in this pass (no Chrome CI runner here), so the S1-242 threshold line
(mobile SEO >= 95, a11y >= 95, performance >= 90) is **not** verified by this report.

## 11. Defects and owners

| # | Sev | Surface | Defect | Owner |
| --- | --- | --- | --- | --- |
| D1 | High | deploy | site preview serves `ui/claude-pc-site-fix` @ `1507f68c` (03:50Z), not `site/preview` @ `efcfad69`; 4 S1.25 rules untestable | deploy / owner |
| D2 | High | site (web) | site chrome has TR+EN only, no `data-ar`/`data-ru`; S1-242 fails | site branch (web) |
| D3 | High | app (web) | login has no reachable language switch: 4 buttons at 0x0 in hidden `#app`; `?lang` ignored (#1034 F1 repeat) | web app |
| D4 | Med | site (web) | `ai-first-solutions.html`: 15 nav/category anchors point at ids the renderer never emits | site branch (web) |
| D5 | Med | app (web) | "Forgot password?" is `href="#"`; reset flow unreachable from the login screen | web app |
| D6 | Med | deploy | every unknown path returns the landing page with 200, incl. `/robots.txt` and `/sitemap.xml` (S1-241) | deploy / site branch |
| D7 | Low | site (web) | globe depends on `esm.sh`, an S3 demo bucket and a third-party `raw.githubusercontent.com` GeoJSON | site branch (web) |
| D8 | Perf | both | 1.55 MB hidden icon + 385 KB header SVG on the login; duplicated 779 KB logo on the site; `no-store` everywhere | web / #820 |

Positive: D5 is the only login-screen functional gap found. The screen renders correctly in all
four languages, AR mirrors (`dir="rtl"`), the apply link resolves to the live site, and there are
no console errors on any page.

## 12. What this pass did not test

- Anything behind the login: menu, AI Center agent names, dashboards. The lane has no credentials
  (see #776 and `PILOT_DATA_V1.md` §5.7).
- Lighthouse scores (see §10).
- The apply form submit: its endpoint (`https://agent.bed4book.com/api/public/applications`) is the
  deployed app host; PREVIEW-QA-1 measured a 404 + no CORS there and nothing in this pass suggests
  it changed. Not retested to keep the run read-only.
- The S1.25 layout rules, because the build that implements them is not deployed (§4).

## 13. Method and artifacts

Playwright chromium from `node_modules/playwright` on node 24, viewports 1440x900 and 375x812,
`networkidle` + 800-1500 ms settle, DOM reads via `page.evaluate`, transfer via
`request.sizes()`, language via `context.locale`. Scripts: `/tmp/qa1330.mjs` (base sweep),
`qa1330b`-`qa1330k` (anchors, header SVG, apply panel, per-locale login, assets). Every claim
above comes from a JSON dump in this session; the screenshots are the visual record and live
under `docs/qa/preview-qa-2/screens/` (the report itself sits in `docs/analysis/` as the task asked).

| Screenshot | Shows |
| --- | --- |
| `docs/qa/preview-qa-2/screens/site-home-1440.png` | landing page, TR default, one logo, hero globe, no 3D map block |
| `docs/qa/preview-qa-2/screens/site-home-1440-en.png` | same page after clicking EN |
| `docs/qa/preview-qa-2/screens/site-home-375.png` | mobile layout, menu closed |
| `docs/qa/preview-qa-2/screens/site-ai-1440.png` | AI-First page, 15 product cards |
| `docs/qa/preview-qa-2/screens/site-ai-375.png` | AI-First mobile |
| `docs/qa/preview-qa-2/screens/site-apply-ar-1440.png` | apply panel in Arabic, RTL |
| `docs/qa/preview-qa-2/screens/app-login-1440.png` | login screen, TR browser |
| `docs/qa/preview-qa-2/screens/app-login-1440-ar-browser.png` | login screen, AR browser, `dir=rtl` |
| `docs/qa/preview-qa-2/screens/app-login-375.png` | login screen at 375px |
