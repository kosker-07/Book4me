# PREVIEW_QA_3_HERO - site hero preview and B2B compact/login preview, no login

Task #1433. A second "PREVIEW-QA-3" run: the SITE-R2 home run of #1348 keeps
`docs/qa/PREVIEW_QA_3.md` (PR #1352), so this file carries the hero and compact-preview rows and does
not overwrite it.

Run: **2026-11-28 13:39-14:00 UTC** (LOCK 13:39Z on #1433).
Previews under test:
- Site: `https://bed4book-site-preview-staging.up.railway.app/` - `etag: "6b0a064e-3c3d"`,
  `last-modified: Fri, 27 Nov 2026 22:38:06 GMT`, `content-length: 15421`.
- App: `https://bed4book-ui-preview-staging.up.railway.app/app/` - `etag: "dn6tjqokwfeo59n"`,
  `last-modified: Sat, 28 Nov 2026 11:48:33 GMT`, `content-length: 6827`.

Base branch: `claude/clever-thompson-awnwcc` @ `165858b8`.
Scope: no login, no password, no account. Logged-in screens are out of scope for this run.
Docs-only deliverable. No product code, no database, no env change.

## 1. Summary

The app preview is current and the compact work can be verified. The **site preview still serves the
SITE-R2 home**, the tree #1348 already reviewed, not the SITE-HERO-1 tree, so none of the hero rows can
be verified on it. I measured the SITE-HERO-1 tree itself as a local static build to give the lead a
usable signal: 8 of 10 measured hero rows pass, and 2 real defects remain.

| Half | Deployed preview | Result |
| --- | --- | --- |
| Site hero (#1411) | SITE-R2 home, pre-base | **8 rows BLOCKED-NOT-DEPLOYED** |
| Site hero (#1411), measured on the SITE-HERO-1 tree `a2345ce7` | local build | 8 PASS, 2 FAIL |
| B2B login (#1342 carry-over) | current build `5b5fe206` | 2 PASS, 3 FAIL, 1 fixed |
| Compact logged-in screens (#1412) | current build `5b5fe206` | BLOCKED-NO-LOGIN |

Two defects for the lead, both in the site tree:

1. **Horizontal scroll on every width.** An `svg.b4b-inline-ribbon` inside the header is 2025 px wide,
   so the page scrolls sideways at 1440 and 1366 (`scrollWidth` 2025 vs 1440 / 1366) and at 390
   (`scrollWidth` 1425 vs 390).
2. **The removed sentence is still on the page.** `Siz onaylayın, BED4BOOK işi yapsın.` is still the
   `#workflows` heading (2 hits on the build vs 4 on base; the other two were removed).

## 2. Previews and build identity

| Item | Evidence |
| --- | --- |
| Site deploy | 15,421 B, `etag "6b0a064e-3c3d"`, `last-modified` 27 Nov 22:38:06 GMT |
| Site deploy DOM | 5 desktop links (`Ana Sayfa`, `Çözümler · Rezervasyon · Finans`, `Yapay Zeka · ATLAS`, `İletişim`, `Hakkımızda`), mobile `Panele giriş yap`; no `#marketplace`; `div.globe.is-live` 820 px with `img.poster` |
| Deploy identity | markers match `site/preview` @ `efcfad69` exactly: 88-line `corporate-site/index.html`, 13,484 B, `Panele giriş yap` x4, `Yapay Zeka` x3, no `B2B Giriş`. The 15,421 B is that page with its assets inlined |
| Base `corporate-site/index.html` | blob `694850db`, 131,639 B: 6-item bar with `B2B Giriş`, `#marketplace` present |
| SITE-HERO-1 tree | `site/preview-base` @ `a2345ce7` and `site/claude-pc-site-hero-1` @ `bd489532` (PR #1415) both carry `corporate-site/index.html` = 144,421 B, sha1 `6ac59e16`: `Partnerimiz Olun` x2, no `Global bağlantılarımız`, no `Talebinizi yazın` |
| App deploy | 6,827 B shell, `app.js` 176,957 B, `i18n.js` 52,847 B; `ui/preview` = `ui/claude-pc-compact-1` @ `5b5fe206` |

So the deploy is the **SITE-R2 home**, not the hero: nav markers match `site/preview` @ `efcfad69`, and
none of the SITE-HERO-1 markers exist (`Global bağlantı` 0, `Siz onaylay` 0, `Partnerimiz Olun` 0,
`Talebinizi yazın` 0, no `#marketplace`). SITE-R2 is itself older than base: it has the 5-item bar and
`Panele giriş yap`, while base has the 6-item bar with `B2B Giriş`. That is the same tree #1348 / PR #1352
reviewed, so its own rows are covered there and are not repeated here.

## 3. Site hero rows on the deployed preview (#1411)

| # | Row | Deployed preview |
| --- | --- | --- |
| S1 | Hero is one screen, globe in the centre | BLOCKED - no `#marketplace` in this build |
| S2 | Headline left, globe centre, `Partnerimiz Olun` right | BLOCKED - panel absent |
| S3 | Top bar identical to live | BLOCKED - deploy bar is pre-base, not the base bar |
| S4 | `Global bağlantılarımız` removed | BLOCKED (string absent, but so is the whole page) |
| S5 | `Siz onaylayın...` removed | BLOCKED |
| S6 | `Talebinizi yazin...` removed | BLOCKED |
| S7 | `Hakkımızda` last section | BLOCKED |
| S8 | No horizontal scroll | BLOCKED |

The deploy cannot answer any of them. Do not read the zeros in S4-S6 as passes: this page has no hero
at all.

## 4. Site hero rows measured on the SITE-HERO-1 tree

Method: `git show a2345ce7:corporate-site/index.html` into a scratch directory, served by
`python3 -m http.server 3933`, Chromium via Playwright, fresh context per width, 2.2 s settle.
The measured file is byte-identical to the branch blob (144,421 B, sha1 `6ac59e16`).

| # | Row | 1440x900 | 1366x768 | 390x844 | Verdict |
| --- | --- | --- | --- | --- | --- |
| S1 | Hero fits one screen | hero bottom 900 = innerHeight 900 | 768 = 768 | 1714 vs 844 | PASS desktop; mobile stacks (see 4.2) |
| S2a | Headline on the left | x 43, w 366, 78 px | x 41, w 347 | x 16, w 358 | PASS |
| S2b | Globe in the centre | canvas 344x344 at x 489, centre 661 vs 720 | same | not rendered | PASS with note (59 px left of centre) |
| S2c | `Partnerimiz Olun` form on the right | `form` 447x385 at x 931, y 361 | same | x 35, y 1057 | PASS |
| S3 | Top bar identical to base | nav item list identical to base, 0 `hdr-lang-btn` | same | same | PASS |
| S4 | `Global bağlantılarımız` removed | base 2 -> build 0 | | | PASS |
| S5 | `Siz onaylayın...` removed | base 4 -> build **2** | | | **FAIL** |
| S6 | `Talebinizi yazın, agent işlemi...` removed | base 2 -> build 0 | | | PASS |
| S7 | `Hakkımızda` last | section order `marketplace`, `v2-solutions`, `workflows`, `roadmap`, `contact`, `about` | | | PASS |
| S8 | No horizontal scroll | **scrollWidth 2025** vs 1440 | **2025** vs 1366 | **1425** vs 390 | **FAIL** |

### 4.1 S8 - the overflow source

```
svg.b4b-inline-ribbon  ->  2025 px wide
parent: header.b4b-site-reactive.b4b-inline-r
```

One decorative ribbon SVG in the header defines the page width. `scrollWidth` therefore equals 2025 at
both desktop widths and 1425 at 390. Nothing else on the page exceeds the viewport, so clipping or
`overflow-x` on the ribbon container is the whole fix.

### 4.2 S1 on mobile 390

The hero is 1637 px tall and the form sits at y 1057, i.e. the hero needs about two screens. The brief
asks for the order (headline, globe, form), not for a one-screen mobile hero, so I record this as an
observation, not a failure. The globe canvas is not present at 390.

### 4.3 S5 - what is left of the removed sentence

```html
<section id="workflows" class="v2-shell b4b-editorial">
  <h2 data-tr="Siz onaylayın, BED4BOOK işi yapsın." ...>Siz onaylayın, BED4BOOK işi yapsın.</h2>
```

The section keeps its heading in both `data-tr` and the text node. Either the section goes, or the
sentence is rewritten; the brief's row stays FAIL until one of those happens.

## 5. B2B login preview (#1342 carry-over rows)

Measured on the live app preview at 1440x900, 1366x768 and 390x844.

| # | Row | Result |
| --- | --- | --- |
| B1 | Login page fits the viewport, no overflow | PASS - `scrollWidth` = `innerWidth` and `scrollHeight` = `innerHeight` at all three |
| B2 | Page title and document language | PASS - `BED4BOOK \| Hotel Wholesale Platform`, `lang=tr`, `dir=ltr` |
| B3 | Language switch visible before login | **FAIL** - 8 controls (4 in the app shell, 4 in the header) measure 0x0 at all three widths |
| B4 | Language switch usable | **FAIL** - a 0x0 control is not clickable; `click` on the Arabic button times out at 5000 ms |
| B5 | `?lang=` deep link honoured | **FAIL** - `?lang=ar` and `?lang=ru` both answer `lang=en`, `dir=ltr`, submit text `Sign in`, `localStorage` empty |
| B6 | `forgot password?` is not a dead link | **FIXED** - it is a `button` ("Forgot password?") that toggles a help panel: "A password is reset by your administrator." No `href="#"`, no ticket number printed |
| B7 | Compact logged-in screens (#1412) | BLOCKED-NO-LOGIN - the preview equals `ui/claude-pc-compact-1` @ `5b5fe206`, but the screens need a session |

B3/B4/B5 are the same defect as #1342 F1 and #1034 F1. Both language groups are rendered only for a
signed-in shell: `#headerNav` is un-hidden by `show("headerNav", ok && ...)` (`web/app.js:586`) and the
second group sits inside `#userMenu`. `saveLanguage()` (`web/i18n.js:1992`) also needs a session,
because it PATCHes `/api/me/language`. No code reads a `lang` query parameter, which is why `?lang=ar`
changes nothing. This is a `web/` fix (Claude-PC lane); this report only records it. B6 is a genuine
improvement since #1342: the dead `href="#"` link is gone.

## 6. Defects for the lead

| ID | Where | Defect | Evidence | Owner |
| --- | --- | --- | --- | --- |
| D1 | site tree | Header ribbon SVG forces horizontal scroll at every width | `svg.b4b-inline-ribbon` 2025 px; `scrollWidth` 2025/2025/1425 vs 1440/1366/390 | SITE-HERO-1 (#1411 / PR #1415) |
| D2 | site tree | Removed sentence still ships as the `#workflows` heading | 2 hits on the build, 4 on base | SITE-HERO-1 (#1411 / PR #1415) |
| D3 | site deploy | Preview still serves the SITE-R2 home (pre-base), so the hero cannot be reviewed | markers match `site/preview` @ `efcfad69`; no `#marketplace`, 0 hero markers | deploy pipeline |
| D4 | app | No language switch before login; `?lang=` ignored; no persistence | 8 controls at 0x0; `?lang=ar` -> `lang=en` | Claude-PC `web/` lane (#1342 F1) |

## 7. Re-run

```bash
# site tree
git show a2345ce7:corporate-site/index.html > /tmp/qasite/index.html
cd /tmp/qasite && python3 -m http.server 3933 &
node /tmp/qa_site.mjs  http://127.0.0.1:3933/index.html build1440 1440x900
node /tmp/qa_extra.mjs http://127.0.0.1:3933/index.html b1440    1440x900

# app preview, language switch and ?lang=
node /tmp/qa_lang.mjs
```

When D3 is fixed, drop section 4 and re-run section 3 against the deploy; the rows are already listed
there.

## 8. Not testable in this run

- Compact logged-in screens (#1412): no credentials.
- Any density or table work that only appears after login.
- Site preview behaviour for a viewer with a smaller phone than 390 px.

## 9. Spec anchors

- Site: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.25 (line 341), data row at 343 with the
  test IDs S1-240 (same design variables and header as the app), S1-241 (SEO tags, hreflang, canonical,
  sitemap, robots), S1-242 (allowed claims only, four languages, RTL, Lighthouse thresholds).
  SITE-HERO-1 change list: issue #1411.
- Login language switch: the same spec file S1.8 (line 120); existing tests
  `tests/e2e/ui-shots.e2e.mjs` (S1-072 UI) and `tests/server/user-language.integration.test.ts`
  (S1-072a-d).
- No new test ID is proposed by this report; it is a QA observation sheet.

## 10. Anchor correction (2026-11-28)

Two line numbers in section 5 were re-checked against base `165858b8` and corrected:
`show("headerNav", ...)` is `web/app.js:586` (was 651) and `saveLanguage()` is `web/i18n.js:1992`
(was 7580; the file is 2,021 lines at this base). No finding changes - `saveLanguage()` still
PATCHes `/api/me/language`, so it still needs a session.
