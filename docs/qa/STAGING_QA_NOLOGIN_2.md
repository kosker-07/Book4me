# STAGING_QA_NOLOGIN_2 — public pages and login in TR / EN / AR / RU

Run: **2026-11-26 15:10–15:30 UTC** (LOCK 15:10Z on #753).
Staging: `https://bed4book-api-staging.up.railway.app/app/` (the same build answers on `https://agent.bed4book.com/app/`; both return the same `etag`, so they are one deploy).
Deploy under test: `/app/index.html` `last-modified: Thu, 26 Nov 2026 13:37:25 GMT`, `etag: W/"12cd-1a218134208"`, `cache-control: no-store`.
Base branch: `claude/clever-thompson-awnwcc` @ `a39becf4`.
Scope: no login, no password, no account. Logged-in checks belong to #811 (Claude-PC).
Docs-only deliverable. No product code, no database, no env change.

## 1. Summary

**18 checks: 9 PASS, 9 FAIL.** The translated surface is good; the *wiring* is missing in three places.

The important result for the pilot: a user cannot choose a language before login (F1, unchanged since
#806), and the two places that always show text on the login screen outside the card — the theme
control and every error message — are hardcoded Turkish (F2, F3). So an English, Arabic or Russian
pilot user sees a correctly translated login card with a Turkish theme selector and Turkish errors.

| Layer | Result |
| --- | --- |
| Default language from the browser locale, 4 languages | PASS |
| Arabic right-to-left | PASS |
| Login card text in TR/EN/AR/RU | PASS (complete) |
| 390 px and 1440 px layout, no horizontal overflow | PASS |
| Language switch before login (F1) | **FAIL** — control is inside the hidden app shell |
| Language choice survives a reload | **FAIL** — no choice exists; `localStorage` empty |
| Theme control labels and aria-labels (F2) | **FAIL** — static Turkish in `web/index.html` |
| Login error texts, wrong password and network (F3) | **FAIL** — Turkish catalogue, no locale |

## 2. Method

- Chromium via Playwright (`node_modules/playwright`, not committed). Fresh browser context per case,
  no storage carried between cases, so "language survives a reload" is a clean measurement.
- Viewports 1440x900 and 390x844. Locales `en-US`, `tr-TR`, `ar-SA`, `ru-RU` — the four UI languages
  of S1.8, driven through the real browser language rather than a URL parameter.
- Per case: `document.documentElement.lang` and `dir`, visible text of `#login`, visibility and size of
  every `[data-testid^="lang-"]` node, `localStorage`, `documentElement.scrollWidth` vs `innerWidth`,
  and bounding boxes of `.login-card`, `.logo-link` and the theme control.
- Mixed-language scan: tree-walk the visible text nodes and flag any token containing Turkish letters
  (`c g i o s u` with their diacritics) on a non-Turkish screen.
- Login failure: the real form (`[data-testid=login-email|login-password|login-submit]`) with
  `qa-nologin@example.invalid`, plus a second run with the `/api/auth/login` request aborted to reach
  the network branch. The API answer was confirmed separately: `POST /api/auth/login` -> `401
  {"error":"INVALID_CREDENTIALS"}`.

## 3. Checks

Cell values are the measured value. `PASS` in a language cell means that language behaved as it
should; the row verdict is FAIL when any language is wrong.

| # | Check | TR | EN | AR | RU | Verdict | Screenshot |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Default language from browser locale | `tr` | `en` | `ar` | `ru` | PASS | 01–04 |
| 2 | `documentElement.dir` | `ltr` | `ltr` | `rtl` | `ltr` | PASS | 03, 05 |
| 3 | Login eyebrow / title / subtitle translated | PASS | PASS | PASS | PASS | PASS | 01–04 |
| 4 | Field labels and submit button translated | PASS | PASS | PASS | PASS | PASS | 01–04 |
| 5 | Brand tokens stay Latin inside AR/RU text (`BED4BOOK`, `B2B`) | PASS | PASS | PASS | PASS | PASS | 03, 04 |
| 6 | 1440 px: no horizontal overflow | PASS | PASS | PASS | PASS | PASS | 01–04 |
| 7 | 390 px: no horizontal overflow, card inside viewport | PASS | PASS | PASS | PASS | PASS | 05, 06 |
| 8 | AR header and card mirror (`logo` right, theme control left, text right-aligned) | n/a | n/a | PASS | n/a | PASS | 03, 05 |
| 9 | Language switch visible before login | FAIL | FAIL | FAIL | FAIL | **FAIL** | 01–04 |
| 10 | Clicking a language changes the UI language | FAIL | FAIL | FAIL | FAIL | **FAIL** | — |
| 11 | Chosen language survives a reload | FAIL | FAIL | FAIL | FAIL | **FAIL** | — |
| 12 | Theme control option labels translated | PASS | FAIL | FAIL | FAIL | **FAIL** | 01, 03, 04 |
| 13 | Theme control `aria-label` translated | PASS | FAIL | FAIL | FAIL | **FAIL** | — |
| 14 | Menu button and logo `aria-label` translated | PASS | FAIL | FAIL | FAIL | **FAIL** | — |
| 15 | Wrong-password message translated | PASS | FAIL | FAIL | FAIL | **FAIL** | 07, 08, 09 |
| 16 | Network-failure message translated | PASS | FAIL | FAIL | FAIL | **FAIL** | 10 |
| 17 | No Turkish text on an EN / AR / RU login screen | n/a | FAIL | FAIL | FAIL | **FAIL** | 01, 03, 04 |
| 18 | Empty submit gives a visible message | none | none | none | none | PASS | — |

Measured values behind rows 9–11: four `[data-testid^="lang-"]` nodes exist (`lang-en`, `lang-tr`,
`lang-ar`, `lang-ru`), all report `offsetWidth=0`, `offsetHeight=0`, `offsetParent=null`. No node is
clickable, so rows 10 and 11 cannot even be attempted; `localStorage` is `{}` after load and after a
reload. Row 18: submitting an empty password produces no text in the login card — the input's
`required` attribute blocks the request client-side, so there is no message to translate.

AR geometry, row 8: `logo` x=965 (left-to-right x=43), theme control x=55 (ltr x=1200), login card
stays centred at x=490 of 1440 in both directions, text alignment `start`. No overlap, no clipped text
at 390 px (card x=22, width 346 of 390).

## 4. FAIL list — screen, what is wrong, expected

**F1 — login screen — the four language buttons do nothing, and there is no other way to pick a
language.** The buttons live in `web/index.html:5` inside `<div id="app" class="layout hidden">`, so
before login every one of them is 0x0 and unclickable; no `web/` script binds a click to them
(`grep -rn "lang-btn" web/*.js` -> 0 hits) and `saveLanguage()` (`web/i18n.js:1112`) has no caller.
Expected: a switch on the login card, or a public header, that sets `lang`/`dir`, stores the choice
and keeps it after a reload (S1.8, S1-072). Unchanged since #806 — second run, same result.

**F2 — header, visible on every screen — the theme control is static Turkish.** `web/index.html`
renders `<label ... aria-label="Görünüm teması"><select id="themeMode">` with the options
`Sistemle Aynı` / `Gündüz` / `Gece` as literal text, and no `data-i18n`. On EN, AR and RU the user sees
`Görünüm` next to a Turkish drop-down. The same file hardcodes `aria-label="BED4BOOK ana sayfa"`,
`aria-label="Menüyü aç"` and `aria-label="Uygulama"`. Expected: those five strings keyed in
`web/i18n.js`; the keys `top.appearance`, `top.system`, `top.day`, `top.night` already exist in all
four languages (`web/i18n.js:261, 521, 805–808, 1092–1095`), so only the markup needs `data-i18n`.

**F3 — login form message area — every error is Turkish in all four languages.** Wrong password shows
`E-posta veya şifre hatalı.`; an aborted network request shows `İşlem başarısız: NETWORK_ERROR`. Cause:
`errText()` (`web/service.js:44`) has no locale parameter and returns entries from a 35-code Turkish
catalogue (`web/service.js:3`), with the fallback string built at `:55`; `403` is the literal
`Yetkiniz yok.` at `:45`. Expected: the message follows the UI language, and the code stays the same.
The locked-account text (`TOO_MANY_LOGIN_ATTEMPTS`, `web/service.js:12`) is in the same Turkish
catalogue; it is not triggered in this run (that would spend the login-attempt budget of the shared
staging IP), it is verified by code only.

## 5. What is already right

- Browser-language default works for all four languages, including RU, with no IP detection — exactly
  the priority S1.8 asks for (`user profile -> browser -> English`).
- The login card itself is fully translated in all four languages, no English leftover in AR or RU
  except the brand tokens `BED4BOOK` and `B2B`, which are meant to stay Latin.
- Arabic gets `dir="rtl"`, mirrors the header and right-aligns the card text without breaking the
  layout.
- No horizontal overflow at 390 px or 1440 px in any language; the card scales to 346 px on mobile.

## 6. Code anchors (base `a39becf4`)

| Claim | Anchor |
| --- | --- |
| Language buttons sit inside the hidden app shell | `web/index.html:5` (`<div id="app" class="layout hidden">` wraps `#sidebar` and `.lang-switch`) |
| No click handler for the language buttons | `grep -rn "lang-btn" web/*.js` -> 0 hits |
| Language saver exists but is never called | `web/i18n.js:1112` `saveLanguage(value, apiRequest)`; `grep -rn saveLanguage web/*.js` -> definition only |
| Theme control is static Turkish | `web/index.html` `<select id="themeMode">` with literal `Sistemle Aynı/Gündüz/Gece` |
| Theme keys already translated | `web/i18n.js:261` (en), `:521` (tr), `:805-808` (ar), `:1092-1095` (ru) |
| Error catalogue is Turkish and locale-less | `web/service.js:3` (35 codes), `:11` `INVALID_CREDENTIALS`, `:12` `TOO_MANY_LOGIN_ATTEMPTS`, `:44` `errText`, `:45` `403`, `:55` fallback |
| Server answers with a code, not a sentence | `POST /api/auth/login` -> `401 {"error":"INVALID_CREDENTIALS"}` (measured) |
| No CI gate for Turkish leftovers on the `web/` app | `tests/i18n-leftover.js` scans the legacy `dist/index.html` bundle through `B4M.*` globals, and no workflow or package script runs it (`grep -rn i18n-leftover .github package.json` -> 0 hits) |

That last row is why F2 reached the pilot: the only leftover scanner in the repo looks at the legacy
single-file bundle, not at the `web/` app that staging serves, and CI does not run it anyway.

Follow-up owners: F1 and F2 are `web/` markup and wiring (Claude-PC lane, S1-072); F3 is the
`errText` catalogue rewrite already tracked by `docs/analysis/I18N-ERRTEXT.md` (PR #823, not merged)
and by `docs/analysis/WEB-I18N-STRINGS.md` (PR #862, not merged); the theme-control keys are listed in
`docs/analysis/WEB-I18N-PARITY.md` (PR #853, not merged).

## 7. How to re-run

1. Open `https://bed4book-api-staging.up.railway.app/app/` in a fresh browser context with the browser
   language set to `tr-TR`, `en-US`, `ar-SA`, `ru-RU`.
2. Read `document.documentElement.lang` and `dir`, and
   `[...document.querySelectorAll('[data-testid^="lang-"]')].map(e => [e.dataset.testid, e.offsetWidth])`.
3. Type any password for `qa-nologin@example.invalid` and submit; read the message line.
4. Repeat at 390x844 width and check `scrollWidth === innerWidth`.

## 8. Screenshots

`docs/qa/staging-qa-nologin-2/screens/` — 10 files, 1.9 MB.

| File | Shows |
| --- | --- |
| `01-login-en-1440.png` | English login, theme control in Turkish, F2 |
| `02-login-tr-1440.png` | Turkish login, the only fully Turkish screen |
| `03-login-ar-1440-rtl.png` | Arabic login, `dir=rtl`, mirrored header, Turkish theme control |
| `04-login-ru-1440.png` | Russian login, Turkish theme control |
| `05-login-ar-390-rtl.png` | Arabic at 390 px, no overflow |
| `06-login-ru-390.png` | Russian at 390 px |
| `07-badcreds-en-turkish-error.png` | English screen, Turkish `E-posta veya şifre hatalı.` (F3) |
| `08-badcreds-ar-turkish-error.png` | Arabic screen, same Turkish error (F3) |
| `09-badcreds-ru-turkish-error.png` | Russian screen, same Turkish error (F3) |
| `10-network-fail-en-turkish.png` | Network abort on English screen, `İşlem başarısız: NETWORK_ERROR` (F3) |
