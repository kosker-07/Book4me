# PREVIEW-QA-1 — corporate site + app preview without login

Task: #1283. Milestone M3. Spec: S1.25 (corporate site) at
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:341`, test IDs S1-240..242 at `:346`;
the "S1.25'e ek" block (Başvuru Paneli) at `:479-483`, test ID S1-331 in the same file.

Measured 2026-11-27 between 16:14Z and 16:37Z, no login used at any step.

| Host | Purpose | Served build |
| --- | --- | --- |
| `https://bed4book-site-preview-staging.up.railway.app` | corporate site preview | `ui/claude-pc-site-fix` @ `1507f68c` (PR #1216) — see §1 |
| `https://bed4book-ui-preview-staging.up.railway.app/app/` | B2B app preview | current app bundle; login screen only |

Method: Playwright chromium (`node_modules/playwright`, node 24), viewports 1440x900 and
390x844, DOM reads plus `innerText` sampling. Scripts and JSON dumps are listed in §8.

**Verdict: 22 PASS / 17 FAIL / 1 PARTIAL** over 47 checks in §2-§6, plus 7 S1.25 layout rules
that cannot be judged on this build (§4) and 6 things that were not testable (§7). The two
failures that matter most:

1. **The site preview does not serve the S1.25 build.** It serves the old landing page with
   the application panel bolted on. The S1.25 page (`apply` first, `atlas` section, one `h1`,
   canonical + hreflang) exists only on two other branches (§1).
2. **The site has two languages, not four.** All site copy is TR + EN (`data-tr`/`data-en`
   pairs, zero `data-ar`/`data-ru`). Arabic and Russian exist only inside the apply panel.
   S1-242 ("dört dil ve RTL çalışır") therefore fails on the public surface.

## 1. Build identification — the preview URL is not the S1.25 page

The live document has 6 `<h1>` elements, no `canonical`, no `hreflang`, no `og:`/`twitter:`
tags, and 14 `main > section` blocks in this order:

```
marketplace, about, global-network, v2-solutions,
detail-marketplace, detail-distribution, detail-contracts, detail-technology,
detail-ai, detail-global, workflows, roadmap, apply, contact
```

That fingerprint matches `corporate-site/index.html` on `ui/claude-pc-site-fix` @ `1507f68c`
(PR #1216, open, non-draft — `data-apply` x2, `apply.js`, `apply.css`, `b4b-demo-journey`,
`header-unified.svg`; 1065 lines; 6 `<h1>`; `data-lang` = tr + en only). It also matches
`site/preview-base` exactly. It does **not** match either S1.25 candidate:

| Branch | `index.html` | Sections | `<h1>` | canonical | hreflang | 4 langs |
| --- | --- | --- | --- | --- | --- | --- |
| `ui/claude-pc-site-apply` @ `f827937d` | 78 lines | apply, why, services, how, atlas, contact | 1 | 1 | 7 | no (`data-lang` tr only) |
| `site/preview` @ `efcfad69` | 88 lines | why, services, how, atlas, contact | 1 | 1 | 5 | no |
| **deployed** (`ui/claude-pc-site-fix`) | 1065 lines | pre-S1.25 landing | **6** | **0** | **0** | no |

Consequence for the ticket: the S1.25 layout decisions in §5 (`:479-483`) — "form in the
hero", "remove global-network and sample workflow", "About to the bottom", ATLAS section —
cannot be judged as defects of the S1.25 build, because this build predates them. They are
recorded in §4 as "not in the deployed build", with the branch that does implement them.

The app preview carries no build sha on the page; it serves the login screen with the
language buttons present in the DOM but hidden (§6).

## 2. Site — pages, languages, RTL

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| S01 | Home loads without login | PASS | `200`, load 1107 ms, title "BED4BOOK \| Global Travel Marketplace & Technology" |
| S02 | Second page `/ai-first-solutions.html` | PASS | `200`, one `h1` "You Lead. AI Operates." |
| S03 | Header and footer links resolve | PASS | 18 header links, every hash target exists on the page; external CTA to `agent.bed4book.com/app/` |
| S04 | `robots.txt` served as a file | FAIL | every non-HTML path (`/robots.txt`, `/sitemap.xml`, `/assets/../x`) returns the same HTML document — soft 404, S1-241 |
| S05 | Language switch in the header works | PASS | TR <-> EN replaces every `[data-tr][data-en]` node at runtime |
| S06 | TR/EN/AR/RU on the site | FAIL | `data-ar` = 0, `data-ru` = 0 in the document; the header offers tr + en only; S1.25 "Dil" bullet, S1-242 |
| S07 | Arabic RTL on the site | FAIL | `document.documentElement.dir` stays unset; only the apply panel root gets `direction: rtl`; no Arabic body copy exists to mirror |
| S08 | Language survives a reload | FAIL | reload returns `html[lang="tr"]`; no storage key is written, so a chosen EN is lost; S1-322 order (profile -> browser -> English) is never reached |
| S09 | Arabic and Russian copy written for those markets | FAIL | no AR/RU body copy outside the apply panel (see S06) |

Live header CTA set: `B2B Giriş -> https://agent.bed4book.com/app/` plus the two language
buttons. S1.25 asks for "ajans girişi **ve kayıt**" in the header; a register/apply CTA is
absent from the header (§4, A06).

## 3. Site — technical SEO (S1-241)

Measured on both served pages:

| Tag | Home `/` | `/ai-first-solutions.html` | S1.25 rule | Result |
| --- | --- | --- | --- | --- |
| `<title>` | 49 chars | 27 chars | at most 60 | PASS |
| `meta description` | 84 chars | 86 chars | at most 155 | PASS |
| `<h1>` count | **6** | 1 | exactly one | FAIL on home |
| `link rel=canonical` | 0 | 0 | required | FAIL |
| `link hreflang` | 0 | 0 | required (4 langs) | FAIL |
| `og:*` | 0 | 0 | card required | FAIL |
| `twitter:*` | 0 | 0 | card required | FAIL |
| schema.org `Organization` | 0 | 0 | home only | FAIL |
| analytics or tracking script | none | none | must not exist | PASS |
| `html[lang]` matches the copy | `tr` + TR copy | **`tr` + English copy** | must match content | FAIL on page 2 |

Robots and sitemap are missing from the source tree too:
`git ls-tree -r origin/claude/clever-thompson-awnwcc corporate-site/` has no `robots.txt`
and no `sitemap.xml`, so the preview cannot serve them (S04).

Lighthouse was not run in this round (no Lighthouse binary in this session); S1-242's
performance and accessibility thresholds stay unverified.

## 4. Site — S1.25 §5 layout rules on the deployed build

| # | Rule (`:479-483`) | Deployed build | Result |
| --- | --- | --- | --- |
| A01 | Apply form inside the top hero, globe centred, small title | apply panel is the 13th of 14 sections, after `roadmap`; the hero holds only the globe and two CTAs | not in build |
| A02 | "Dönüşü durdur" button removed | present — `corporate-site/index.html:304`, re-labelled by the globe script at `:866` | not in build |
| A03 | "NASA Blue Marble" reference removed | credit anchor at `:304` (`data-earth-credit`, read by the script at `:860`), globe texture still loaded from `assets.science.nasa.gov` at `:870` | not in build |
| A04 | "Global bağlantı ağı" and "Örnek iş akışı" sections removed | `#global-network` and `#workflows` ("Örnek iş akışı", 3 example buttons, "Onay sonucunu göster") both render, `index.html:305` | not in build |
| A05 | About moved to the very bottom | `#about` is the 2nd section and `#contact` the last, `index.html:305` | not in build |
| A06 | Header has agency login **and** register, one small language selector | login only; the language switch is 2 buttons in the hero plus a separate 4-language switch inside the apply panel — two selectors, which breaks "tek dil seçici" | not in build |
| A07 | ATLAS section | absent on the served home; present on `ui/claude-pc-site-apply` and `site/preview` | not in build |
| A08 | Agent names written without the "4" prefix | 0 matches for `4ATLAS`/`4SCOUT`/`4DESK`/`4YIELD`/`4GUARD`/`4LEDGER`/`4LINK`/`4CARE` | PASS |

Note for the owner: S1.25 says the form sits **inside** the hero (`:480`, "hero
içindedir"), while test ID S1-331 says "form hero'nun üstünde" (`:491`). The two readings
differ. Flagged, not decided here.

For comparison, `ui/claude-pc-site-apply` renders `apply, why, services, how, atlas, contact`
— the shape §5 asks for.

## 5. Başvuru Paneli — 3 steps, 4 languages

Source on the preview build: `corporate-site/assets/apply.js` (112 lines,
`ui/claude-pc-site-fix`). Stable test ids: `apply-lang-{tr,en,ar,ru}`,
`apply-type-{booking,tech,both}`, `apply-step-{1,2,3}`, `apply-next`, `apply-back`,
`apply-send`, `apply-error`, `apply-thanks`, `apply-fallback`, `apply-mailto`, `apply-pref`.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| P01 | Panel exists and is reachable at `#apply` | PASS | 13th of 14 sections; 4 language buttons visible |
| P02 | Three steps, click-only | PASS | step 1 type -> step 2 details -> step 3 contact; `apply.js:47-88` |
| P03 | Step 1 heading translated in all four languages | PASS | TR "Ne arıyorsunuz?", EN "What are you looking for?", AR "ماذا تبحث عنه؟", RU "Что вы ищете?" |
| P04 | Steps 2 and 3 translated | PASS in TR | TR "Ayrıntılar" then "İletişim"; AR/RU strings ship in `apply.js:40-42` but those steps were not walked in AR/RU this round |
| P05 | AR panel direction | PASS | the panel root reports `direction: rtl` after the AR button; `apply.js:41` sets `dir` per language |
| P06 | Required-field validation | PASS | an empty submit stays on step 3 and prints the localised `need` sentence; `apply.js:91` |
| P07 | Values survive Back | PASS | inputs re-render from `state`; `apply.js:88` states it |
| P08 | Submit reaches the operator queue | **FAIL — endpoint absent** | the panel posts to `data-endpoint="https://agent.bed4book.com/api/public/applications"` (`index.html:305`); that route answers `404 Cannot POST /api/public/applications` on the preview app host, and the CORS preflight gets no `Access-Control-Allow-*` headers. Both submissions therefore ended in the fallback state (step 5) and `apply-thanks` was never reached; `apply.js:96` falls back |
| P09 | Fallback keeps the request | PASS | step 5 prints "Talebiniz şu an sisteme kaydedilemedi" plus a `mailto:founder@bed4book.com` prepared with every entered value (`apply.js:104-108`) |
| P10 | No network request on page load | PASS | stated at `apply.js:2`; no XHR before the first submit |

P08 is the honest state of the feature, not a defect in the panel: the panel is designed to
fall back when the endpoint is missing or blocked (`apply.js:2-3`), and the operator queue is
PR #1261, still unmerged. The panel cannot be signed off as "application received" until that
endpoint is deployed.

## 6. App / B2B preview

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| B01 | Login screen renders without a session | PASS | `#login` at `web/index.html:14` with email, password and submit; no redirect loop |
| B02 | App header hidden before login | PASS | `#headerNav` and `#userMenu` carry `hidden` in `web/index.html:3` |
| B03 | Language switch reachable before login | FAIL | 8 language buttons exist but measure 0x0 — they sit inside the hidden header block; `web/i18n.js:1978-1980` takes the browser language only, and `saveLanguage` (`:1992`) needs a session. Second report of this finding (#1034 F1) |
| B04 | Login copy follows the browser language | PARTIAL | EN browser gives "Partner sign in"; TR gives TR; AR/RU first paint depends on the browser, not a stored choice |
| B05 | Error text localised | FAIL | `web/service.js` keeps a Turkish-only catalogue; `INVALID_CREDENTIALS` prints "E-posta veya şifre hatalı." on EN/AR/RU screens (same as #1034 F3) |
| B06 | Login API answers | PASS | `POST /api/auth/login` -> `401 {"error":"INVALID_CREDENTIALS"}`; the `{ error }` envelope matches base |
| B07 | `/api/ai/agents` on the login screen | FAIL (known) | `404` for an anonymous caller; the fetch runs for every role (#781 row 8) |
| B08 | Agent card names without the "4" prefix | PASS | only "ATLAS" appears; no `4*` prefix on the served app |
| B09 | Mobile 390px: no horizontal overflow | PASS | `scrollWidth` 375 at a 375px viewport on the site; the app login card fits |
| B10 | Mobile 390px: decorative globe stays inside the viewport | FAIL (cosmetic) | the WebGL globe and its SVG fallback paint outside the viewport box; no horizontal scroll, but the element clips |

## 7. Not testable in this round

1. **Operator application queue** — PR #1261 unmerged (P08).
2. **Any authenticated app screen** — no credentials; #776 still has no published pilot logins.
3. **Lighthouse SEO, accessibility and performance thresholds (S1-242)** — Lighthouse not installed here.
4. **AR/RU body copy review** — the copy does not exist yet (S06/S09); only the panel strings exist.
5. **S1-115 (report and list download)** — needs a login; nothing on the public surface downloads.
6. **hreflang and sitemap validation** — the files are absent (S04), so there is nothing to validate.

## 8. Reproduction

```bash
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
node /tmp/qa_meta.mjs      # metadata, section order, h1/hreflang/canonical counts -> /tmp/qa-meta.json
node /tmp/qa_panel.mjs     # apply panel, four languages, three steps -> /tmp/qa-panel.json
```

Both scripts read only the two preview hosts. Selector note: `#apply [data-lang=...]` is the
wrong target — the panel switch is `[data-testid="apply-lang-<code>"]`; the header switch is
the only `[data-lang]` pair on the page (tr, en).

## 9. Requested actions

| Action | Owner | Why |
| --- | --- | --- |
| Point the site preview at an S1.25 build (`ui/claude-pc-site-apply` or `site/preview`), or state that #1216 is the intended build | Claude / owner | §1 — the QA target and the spec target differ |
| Decide "form inside the hero" vs "form above the hero" (S1.25 text vs S1-331) | Claude | §4 note |
| Add AR/RU to the site chrome, or accept two languages for the preview | Claude-PC web lane | S06/S07/S09 — S1-242 |
| Ship `robots.txt`, `sitemap.xml`, canonical, hreflang, OG/Twitter and JSON-LD Organization | Claude-PC web lane | §3, S1-241 |
| Reveal the language switch before login | Claude-PC web lane | B03, second report |
| Deploy PR #1261 so the panel submit can be verified end to end | Claude-PC / server lane | P08 |
