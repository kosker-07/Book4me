# STAGING-CHECK-V1 — walk of the 18 pilot scenarios on staging

Scenario S19 (ATLAS chat) was added on 25 Nov at Claude's request (#799), after the 19:31-19:45 walk.

Walk run: **2026-11-25 19:31–19:45 UTC** (LOCK 19:31Z on #753).
Staging: `https://agent.bed4book.com/app/` — `/ready` → `200 {"ok":true,"database":"up"}`.
Deployed web build: `last-modified: Wed, 25 Nov 2026 17:13:00 GMT` (`/app/index.html`, `/app/app.js`).
Base branch: `claude/clever-thompson-awnwcc` @ `86db134`.
Script walked: `docs/analysis/PILOT-ACCEPT.md` (PR #764) §3 scenario index, S01–S18.
Docs-only. No product code, no database, no env change.

## 1. What this run could and could not do

The issue says: use the accounts in the owner pack or the demo accounts in the README, and write
"no account" where none exists. **No password is published anywhere**: `PILOT_DATA_V1.md` §5.7 names
seven pilot logins and states that the demo password is set at load time and is not committed;
`README.md` has no credentials; no issue thread has them. I did not guess or brute-force a password
against a live system.

Consequence, stated plainly: **every screen behind the login form is unverified in this run**. What is
verified is the anonymous surface the pilot hits before and during sign-in — and that surface produced
six findings, two of them pilot-relevant.

Coverage of this run:

| Layer | Coverage |
| --- | --- |
| Login screen, TR/EN/AR, desktop 1440 and mobile 390 | measured, PASS with i18n gap |
| Language switching (in-app) | measured, **FAIL** — see F1 |
| Failed sign-in feedback | measured, PASS with i18n gap |
| Anonymous deep links (`#bookings`, `#voucher`, `#balance`, `#audit`, `#admin`, `#dmc`) | measured, PASS |
| Anonymous API surface (7 routes) | measured, PASS |
| Transport / security headers, static caching | measured, see F4 and F2 |
| Every screen after login (S01–S18) | BLOCKED — no account |

## 2. Method

- Chromium via Playwright (`node_modules/playwright`, not committed), fresh context per case, no
  storage carried between cases.
- Viewports 1440×900 (desktop) and 390×844 (mobile). Locales `en-US`, `tr-TR`, `ar-SA`.
- Console and `pageerror` captured; API traffic recorded per case.
- `curl` for the HTTP/API assertions, `performance.getEntriesByType("resource")` for page weight.
- Screenshots: `docs/qa/staging-check-v1/screens/` (6 files, referenced below).
- Wrong-credential case used `nobody@staging-check.invalid`. Login throttling exists at base
  (`server/app.ts:112-126`, `login_attempts` + `loginThrottled` → `429 TOO_MANY_LOGIN_ATTEMPTS`), so
  the run stopped at one attempt per locale and did **not** exercise the 429 path.
- **Read-only run.** Issue step 4 allows marked test data when a scenario needs a booking. No scenario
  reached that point: no session existed, so nothing was created, changed or cancelled on staging.
  The two failed sign-in attempts are the only writes, and they only add rows to `login_attempts`.

## 3. Login screen and pre-auth surface — measured

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | `/app/` loads, login form renders | PASS | `200`, `#login` visible, `#app` hidden |
| 2 | Default language, English browser | PASS | `documentElement.lang=en`, `dir=ltr`, "Partner sign in" — `01-login-en-desktop-1440.png` |
| 3 | Default language, Turkish browser | PASS | `lang=tr`, "İş ortağı girişi", "Giriş yap" — `03-login-tr-browser-desktop-1440.png` |
| 4 | Default language, Arabic browser | PASS | `lang=ar`, `dir=rtl`, "تسجيل دخول الشركاء" — `06-login-ar-browser-desktop-1440.png` |
| 5 | Mobile 390 layout | PASS | no horizontal scroll (`scrollWidth 390 = innerWidth 390`), email input 312 px, submit 47 px tall — `02-login-en-mobile-390.png` |
| 6 | Console errors on the login page | PASS | 0 console errors, 0 page errors |
| 7 | Static header strings under a TR browser | PASS | `aria-label="Menüyü aç"`, `#headerNav aria-label="Uygulama"`, theme option "Sistemle Aynı" — markup is Turkish and the TR locale matches it |
| 8 | In-app language switch before login | **FAIL** | 4 `[data-testid^=lang-]` nodes exist inside the hidden `#app`, all 0x0, none rendered or clickable; no JS binds them (`grep -rn lang-btn web/*.js` returns 0 hits); `localStorage` empty after load — see F1 |
| 9 | Wrong password, EN UI | PASS (text in TR) | `POST /api/auth/login` → `401`; toast `data-testid=error-message` visible with "E-posta veya şifre hatalı." — `04-login-badcreds-en.png`, see F3 |
| 10 | Wrong password, TR UI | PASS | same 401 and same Turkish toast — `05-login-badcreds-tr.png` |
| 11 | Anonymous deep links do not leak data | PASS | `#bookings`, `#voucher`, `#balance`, `#audit`, `#admin`, `#dmc`: `#app` stays hidden, `#view` innerHTML length 0, 0 table rows in every case |
| 12 | Anonymous API is gated before roles | PASS | `GET /api/auth/session` → `200 {"authenticated":false}`; `GET /api/me`, `GET /api/agency/bookings`, `GET /api/agency/hotels`, `GET /api/agency/bookings/1`, `GET /api/dmc/subagencies`, `GET /api/admin/users`, `POST /api/agency/searches` → `401 {"error":"UNAUTHENTICATED"}` (401, never 403 — no role or tenant hint leaks) |
| 13 | Unknown API paths | `404` Express HTML | `GET /api/bookings`, `/api/v1/search`, `/api/health` return the Express `Cannot GET` page, not the `{error}` envelope — see F5 |
| 14 | HTTP → HTTPS | PASS | `http://agent.bed4book.com/app/` → `301` to `https://…` |
| 15 | `/app` without trailing slash | PASS | `301` → `/app/` |
| 16 | Security headers | PARTIAL | CSP (strict, `default-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` present; **no `Strict-Transport-Security`**, no `Permissions-Policy` — see F4 |
| 17 | Page weight at the login screen | **1.97 MB** | 19 requests; 1.51 MB `bed4book-ai-icon.png` (1 544 002 B on disk), 0.37 MB `header-unified.svg` transferred (513 KB on disk), 31 KB `app.js`, 16 KB `i18n.js`. DCL 832 ms / load 1121 ms desktop, 768/977 ms mobile on this network — see F2 |
| 18 | Static asset caching | **`no-store`** | `Cache-Control: no-store` on `/app/app.js` and on the 1.51 MB PNG, set globally at `server/app.ts:60-66` — every load re-downloads the full 1.97 MB — see F2 |

`/api/health` returning `404` is **not** a defect: the base has no such route; `/ready` is the health
endpoint (`{"ok":true,"database":"up"}`). Recorded so the next reader does not re-file it.

## 4. The 18 pilot scenarios (+ S19) — verdict per scenario

Verdict vocabulary from `PILOT-ACCEPT.md` §1.4: PASS / PARTIAL / FAIL / BLOCKED, plus **NOT BUILT**
where the base has no route or screen and no account could change that.

| # | Scenario | Role needed | Spec IDs | Result | Blocker | Linked issue/PR |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Contract and rate loading | DMCA | S1-021 | BLOCKED | no account | Owner action: pilot logins (#799 §6) |
| S02 | Allotment | DMCA, A1 | S1-021, S1-112 | BLOCKED | no account | Owner action: pilot logins |
| S03 | SPO | DMCA, A1 | S1-021, S1-022 | BLOCKED | no account | Owner action: pilot logins |
| S04 | Stop-sale | DMCA, A1 | S1-021 | BLOCKED | no account | Owner action: pilot logins |
| S05 | Search with filters | A1 | S1-211, S1-213, S1-214 | BLOCKED / NOT BUILT | login for the search form; the filter panel has no UI at base (`grep '"filter\.' web/i18n.js` → 0 keys) | #730, #757 |
| S06 | Booking | A1 | S1-112, S1-211, S1-213 | BLOCKED | no account | Owner action: pilot logins |
| S07 | Voucher | A1, L1 | S1-004, S1-072 | BLOCKED | no account | Owner action: pilot logins |
| S08 | Cancellation | A1, DMCA, BO | S1-112, S4-034 | BLOCKED | no account | Owner action: pilot logins |
| S09 | DMC and sub-agency onboarding | OP, DMCA | S1-040..047 | BLOCKED | no account | Owner action: pilot logins |
| S10 | Credit chain | A2, DMCA | S1-030..035 | BLOCKED | no account | Owner action: pilot logins |
| S11 | Ledger | OP, DMCA | S1-094, S1-103 | BLOCKED | no account | Owner action: pilot logins |
| S12 | Payment schedule | OP | S1-102 | NOT BUILT | `server/payment-schedule.ts:16` has no importer: no route, no screen. An account cannot unblock this | PR #772 |
| S13 | Proforma | A1, BO | S1-071, S1-072 | BLOCKED | no account | Owner action: pilot logins |
| S14 | Permissions | OP, DMCA, A1 | S1-010, S1-011, S1-052, S1-053 | PARTIAL | pre-auth half measured PASS (check 12: every gated route answers 401 before any role check); the per-role matrix is BLOCKED, no account | #799 §6 |
| S15 | Tenant isolation | A1, L1 | S1-002, S1-003, S1-023 | PARTIAL | client half measured PASS (check 11: six anonymous deep links render nothing); the two-tenant 404 test needs A1 and L1 sessions | #799 §6 |
| S16 | 2FA | OP, DMCA | S1-122 | BLOCKED | no account; the enrolment challenge cannot be reached anonymously | #799 §6 |
| S17 | Audit | OP, DMCA, A1 | S1-063, S1-124 | BLOCKED | no account | #799 §6 |
| S18 | ATLAS read + propose | OP | S1-191..194, S1-174 | BLOCKED | no account; the panel is `system_admin`-only at base (`web/app.js:452`) | #799 §6 |
| S19 | ATLAS chat | OP, DMCA, A1 | S1-176b, S1-191..194 | BLOCKED / DESIGN | operator login needed for rows 1-2; the DMC and sub-agency halves are `404 NOT_FOUND` by design (`server/ai/owner-routes.ts:7-9`), so they confirm a rule instead of needing data | #799 §4.1 |

Tally over the 18 walk rows: **0 PASS / 2 PARTIAL / 0 FAIL / 15 BLOCKED / 1 NOT BUILT (S12)**, of
which S05 carries both BLOCKED (login) and NOT BUILT (filter panel). S19 was added after the walk: its
operator rows are BLOCKED (login) and its DMC rows are DESIGN (404 by rule).

This tally is a statement about **access**, not about product quality. It does not say the pilot is
broken; it says the pilot cannot be signed off without the seven logins.

### 4.1 S19 — ATLAS chat on staging (procedure, added 25 Nov)

Ask the owner assistant a real question on the deployed build and record the answer, the error code,
or the absence of a response, plus the time to the first answer. Provider is DeepSeek (owner
decision). Never read, print or paste a key.

| # | Role | Language | Question | Record |
|---|---|---|---|---|
| 1 | operator (`system_admin`) | TR | `Bugünün özeti` | answer text, `status`, `runId`, `error`, seconds to first answer |
| 2 | operator | EN | `Today's summary` | same as row 1 |
| 3 | DMC (`master_agency`) | TR | `Bugünün özeti` | exact body, expected `404 NOT_FOUND` |
| 4 | sub-agency (`sub_agency`) | TR | `Bugünün özeti` | exact body, expected `404 NOT_FOUND` |

Steps, per row:

1. Open `https://agent.bed4book.com/app/`, log in, switch the UI language.
2. Rows 1-2 only: the ATLAS button sits bottom-right and is rendered for `system_admin` only
   (`web/app.js:452`). Click it, type the question, send.
3. Read DevTools -> Network -> `assistant/ask`: request body, HTTP status, response JSON, and the
   timings (`Waiting` + `Content Download` = time to first answer; the route is one synchronous POST,
   there is no streaming).
4. Copy the text the screen shows, then confirm it against the API. `web/owner-assistant.js:37`
   prints `ai.assistant.notConfigured` for every `status === 'failed'` run and `ai.assistant.noResponse`
   otherwise, so **"AI not configured" on screen does not prove a missing key**.
5. On a failed run, operator follow-up: `GET /api/ai/runs/<runId>` (`server/ai/center-routes.ts:100`)
   and copy `error`. That is the only honest code (`AI_NOT_CONFIGURED`, `AI_PROVIDER_400`, ...). The
   23 Nov report pinned in `tests/server/ai-chat-not-configured.test.ts:1-3` was this exact case: the
   key was present, a Claude model id went to `api.deepseek.com`, HTTP 400 came back, and the screen
   said "AI not configured".

Expected at base:

| Half | Expected | Source |
|---|---|---|
| Operator trigger visible | yes | `web/app.js:452` |
| Operator answer | depends on the staging `DEEPSEEK_API_KEY` and the seeded model id | `server/ai/model.ts:35`, `:86` |
| DMC trigger visible | no | `web/app.js:452` |
| DMC / sub-agency API call | `404 {"error":"NOT_FOUND"}` | `server/ai/owner-routes.ts:7-9` |
| Other staff role | `403 {"error":"FORBIDDEN"}` | `server/ai/owner-routes.ts:10-11` |

Rows 1-2 need a password. Until the owner publishes the pilot logins (§6), S19 stays BLOCKED; the
four rows are what to run the moment one operator login exists.

## 5. Findings

Severity here is pilot-facing: **P1** blocks the guide walk or a realistic mobile user, **P2** degrades
it, **P3** cosmetic/inconsistent.

### F1 — P1 — the four language buttons do nothing; the language can never be changed in the UI

Measured: `web/index.html:5` renders `<div class="lang-switch">` with four `button.lang-btn`
(`data-testid` `lang-en|tr|ar|ru`) inside `#sidebar`, which sits inside `#app.hidden`. Before login all
four are 0×0. Reproduction: open `https://agent.bed4book.com/app/`, run
`[...document.querySelectorAll('[data-testid^="lang-"]')].filter(b => b.offsetParent).length` → `0`
(the nodes exist, none is rendered); `grep -rn "lang-btn\|lang-switch\|data-testid=\"lang"
web/*.js` → **no hit**, so no module binds them; `localStorage` is empty after load.

The deeper part: the feature exists on the server and in the client library but the UI never calls it.

- `PATCH /api/me/language` exists (`server/language-routes.ts:12`) and is tested
  (`tests/server/user-language.integration.test.ts`, S1-072a-d).
- `web/i18n.js:1104` `saveLanguage(value, apiRequest)` is the client helper for it — and it has **no
  caller** in `web/` (`grep -rn saveLanguage web/*.js` → only the definition).
- `web/app.js:533` calls `hydrateLanguage()` (browser language) at boot, and `:536`
  `hydrateLanguage(profile.language)` after `/api/me`, so a stored profile language *is* applied. But
  nothing can ever set that value from the panel.

Effect on the pilot: issue #799 step 3 asks for the walk "in TR and EN". Before login the language
follows the browser/OS locale; after login it follows whatever the profile already holds; the operator
has no way to switch. So the walk needs two browser profiles, and a pilot user who reads Turkish on an
English-configured laptop is stuck in English. S1-072 is server-complete but unreachable, which is
worse than missing: the pivot sees "language: tr" in the profile and an English panel.

Suggested fix (owner picks; it is `web/` work): bind the four buttons to
`saveLanguage(value, api)` (fall back to `setLanguage` when signed out), then `hydrateLanguage(value)`;
persist the pre-login choice in `localStorage` and apply it before first paint.

### F2 — P1 — the login screen moves 1.97 MB, and nothing may be cached

Measured on the login page, before any user action: 19 requests, **1972 KB** transferred.
`bed4book-ai-icon.png` alone is **1 544 002 bytes at 1254×1254 px** (96 % of the payload is that one
file plus `header-unified.svg` at 382 KB). The PNG is fetched at module scope:
`web/ai-agent-icons.js:12` `new URL('./assets/bed4book-ai-icon.png', import.meta.url)`, and
`web/app.js:17` imports that module on load — so the login screen pays for the AI Center artwork it
never shows. `server/app.ts:60-66` then sets `Cache-Control: no-store` on every response, including
`/app/assets/*`, so each visit re-downloads the whole 1.97 MB.

On this machine DCL is 832 ms, which hides the cost. At a common 3G budget (~1.6 Mbps) 1.97 MB is
≈ 10 s to the first usable login form, on a screen the user must pass before doing anything.

Suggested fix: render the icon at ≤256 px (and ship WebP/AVIF), or import `ai-agent-icons.js` lazily
only in the AI Center view; and let `/app/assets/*` and the JS bundles carry a real
`Cache-Control: max-age` (hashed filenames preferred). Both touch `web/`/`server/`, so this is a
proposal for the owner, not a SERHAT change.

### F3 — P2 — error messages are Turkish under an English, Arabic or Russian UI

Measured: with `lang=en`, a wrong password renders the toast "E-posta veya şifre hatalı."
(`04-login-badcreds-en.png`). The catalogue is hardcoded Turkish in `web/service.js:3-43` (the `errors` map) and
`errText()` at `:44` builds every message from it, so EN/AR/RU users get Turkish failure text on every error
path, not only at login. Deferred deliberately by the AR/RU pass in `SITE_I18N_AR_RU.md`, but the
login failure is the first error a pilot user sees.
Suggested fix: feed these codes through `web/i18n.js` (`error.*` keys) instead of the local map.

### F4 — P2 — no HSTS header

`http://` → `https://` is a `301`, but no `Strict-Transport-Security` header is sent and none is set
in `server/` (`grep -rn "Strict-Transport" server/` → none). Without it the first request of a session
is downgradeable. `Permissions-Policy` is also absent. The rest of the header set is good (strict CSP,
`frame-ancestors 'none'`, `nosniff`, `no-referrer`).
Suggested fix: `Strict-Transport-Security: max-age=31536000; includeSubDomains` on the HTTPS responses.
Only after confirming no plain-HTTP client depends on the host.

### F5 — P3 — unknown paths return Express HTML, not the JSON envelope

`GET /api/bookings` (the real route is `/api/agency/bookings`), `/api/v1/search`, `/api/health` all
return the default Express `Cannot GET …` HTML page. Every real API error is JSON `{error}`. A client
that always parses JSON sees an HTML body. Low impact for the pilot; worth a JSON 404 handler when the
API contract is next touched.

### F6 — info — `/api/health` does not exist; `/ready` is the health endpoint

Recorded because it has been filed as a defect twice. `PILOT_DATA_V1.md` already says so.

## 6. What the pilot needs to finish this walk

1. The seven logins from `PILOT-ACCEPT.md` §2 (`pilot.operator@`, `pilot.ops@`,
   `admin@aegean.`, `admin@levant.`, `a1..a3@`, `l1..l3@` on `demo.bed4book.test`) **with their
   password**, delivered over a channel that is not a public issue — or a fresh set issued for the
   pilot window.
2. Confirmation that the pilot dataset of `PILOT_DATA_V1.md` §5 is loaded on this staging instance:
   the login names above must exist, and `demo.bed4book.test` mail is never delivered, so a
   password-reset route is not a workaround.
3. If the owner prefers not to hand out logins: a read-only database snapshot plus screenshots taken
   by whoever holds the accounts. The walk then becomes a document review, not a staging run.

4. One operator account whose staging instance has a working `DEEPSEEK_API_KEY` and a model id that
   matches the provider, for S19 (§4.1). A login alone is not enough there: the run needs the key, and
   the screen collapses every failure into one string.

With (1) and (2) the remaining 15 BLOCKED rows and the two PARTIAL rows can be walked in one pass of
about two hours, two browser profiles. S19 adds ~15 minutes once an operator login exists.

## 7. Proposed bugs for #753

Ready to paste. Each one names the evidence and the owning area.

1. **P1 — the language buttons are dead, so the panel language can never be changed.** Four
   `button.lang-btn` nodes exist in `#sidebar` (`web/index.html:5`) and no module binds a handler
   (`grep` for `lang-btn|lang-switch|data-testid="lang"` in `web/*.js` → no hit). `web/i18n.js:1104`
   `saveLanguage()` and `PATCH /api/me/language` (`server/language-routes.ts:12`, tested as S1-072a-d)
   are never called from the UI, so the profile language can be read but not set. Blocks the TR/EN
   walk in issue #799 step 3.
2. **P1 — the login screen transfers 1.97 MB with `Cache-Control: no-store`.** 1.51 MB is a
   1254×1254 PNG imported at module load by `web/ai-agent-icons.js:12` via `web/app.js:17`;
   `server/app.ts:60-66` forbids caching for `/app/assets/*`. ~10 s on 3G before the login form.
3. **P2 — all UI error text is Turkish, including under EN/AR/RU.** Hardcoded map in
   `web/service.js:3-43`; measured toast on the EN login screen.
4. **P2 — no `Strict-Transport-Security` (and no `Permissions-Policy`) on staging responses.**
5. **P3 — unknown paths answer with Express HTML instead of `{error}` JSON.**
6. **Info — S12 payment schedule is NOT BUILT**, not merely untested: `server/payment-schedule.ts`
   exists with no importer, no route, no screen. The acceptance script should say so.

## 8. Evidence index

| Artefact | Where |
| --- | --- |
| Login, EN, desktop 1440 | `docs/qa/staging-check-v1/screens/01-login-en-desktop-1440.png` |
| Login, EN, mobile 390 | `docs/qa/staging-check-v1/screens/02-login-en-mobile-390.png` |
| Login, TR browser, desktop | `docs/qa/staging-check-v1/screens/03-login-tr-browser-desktop-1440.png` |
| Wrong password, EN UI (Turkish toast) | `docs/qa/staging-check-v1/screens/04-login-badcreds-en.png` |
| Wrong password, TR UI | `docs/qa/staging-check-v1/screens/05-login-badcreds-tr.png` |
| Login, AR browser (RTL) | `docs/qa/staging-check-v1/screens/06-login-ar-browser-desktop-1440.png` |
| Walk script, run logs, raw JSON | not committed (temporary `/tmp` files, reproducible from §2) |
