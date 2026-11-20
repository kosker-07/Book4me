# R4 / U6 — Clickable dashboard drill-down + CSV isolation (S1-114)

Analysis only. No product code. Backlog item **U6** (and the dashboard half of **U4**) from
`docs/BED4BOOK_IS_PLANI.md` (IS_PLANI Phase 2, line 24: "**U5** Single booking screen (S1-112) ·
**U6** clickable dashboard + CSV (S1-114)").
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.11 (L129–133), including the
acceptance line "rapor/CSV izolasyonu" and test ID **S1-114** ("dashboard/CSV").
Branch: `analysis/r4-dashboard-csv`. Base: `claude/clever-thompson-awnwcc` (`origin` at run time).
Format follows `docs/analysis/O5_admin_gate.md` (#185).

Step 1 (source inventory, comments 1a–1d) was posted on task issue #186 and is summarised below.
Step 2 is the table. Step 3 (gap list with Given/When/Then) follows it.

## Step 1 — source inventory (short)

Spec sentence in play, S1.11 first paragraph (L130), verbatim clauses:

- "Tüm panellerde bildirim zili, tek global arama, **My Work**, kayıtlı filtreler/raporlar, sütun
  seçimi, deep link ve ikinci ekran, **tıklanabilir dashboard** (detaya iniş, CSV, dönem
  karşılaştırması) bulunur; tüm sonuçlar **tenant ve rol kapsamındadır**." → **S1-110** (bell, search),
  **S1-111** (My Work, saved filters/columns, deep link, second screen), **S1-114** (dashboard,
  drill-down, CSV, period comparison, tenant/role scope).
- S1.11 acceptance (L132): "Ortak gezinme ve rezervasyon ekranı; yetkisiz müdahale reddi; **rapor/CSV
  izolasyonu**." → **S1-114**.
- S1.11 test ID line (L133): "S1-114 dashboard/CSV."

Read scope, by name only (no repo-wide scan):

| Area | File |
| --- | --- |
| Report API + CSV | `server/report-routes.ts` (`salesRows`, `filters`, `totals`, `csvCell`) |
| Report guard | `server/admin-routes.ts` (`managers`, `supportManagers`), `server/support-mode.ts` (`authenticateSupport`) |
| Module list | `server/permissions.ts` (`MODULES`, includes `reports`) |
| Dashboard UI | `web/app.js` (`dashboard`, `metric`, `bookingRows`), `web/reports.js` (`reports`) |
| Booking list + detail | `server/app.ts` (`GET /api/backoffice/bookings`, `:id`), `web/app.js` (`bookings`, `bookingDetail`) |
| Notification bell | `web/index.html` (`bellBtn`, `bellPanel`), `web/header.js` |
| Global search | `server/workspace-routes.ts` (`/api/search`), `web/index.html` (`globalSearchBox`), `web/header.js` |
| Isolation sweep | `tests/server/tenant-404-sweep.integration.test.ts` (`cases`) |
| Existing tests | `tests/server/reports.integration.test.ts`, `global-search.integration.test.ts`, `booking-history.integration.test.ts`, `booking-intervention.integration.test.ts` |
| Demo prototype (dead code for server) | `src/updates/u004e-mywork-ui.js` (My Work, remembered filters, dashboard period) |

Facts that drive the table (from comments 1a–1d):

1. Reports are guarded by `supportManagers` = `authenticateSupport` + `roles("system_admin",
   "back_office", "master_agency")` (`server/report-routes.ts:51`, `:61`;
   `server/admin-routes.ts:18-19`). A `sub_agency` or `buyer` gets **403** on both
   `/api/reports/sales` and `/api/reports/sales.csv`. So no DMC sub-agency and no buyer has a report or
   CSV today, although the spec says "tüm panellerde" (all panels) have a dashboard + CSV.
2. Tenant scope inside `salesRows` is a positive list, not a 404 sweep: platform roles see everything
   (`$1`/`isPlatformWide`); a DMC sees rows where it owns the hotel (`h.owner_agency_id = $2`) or is the
   parent of the buyer (`a.parent_agency_id = $2`). Masking is by projection:
   `buyer` → `'Marketplace'` and `seller` → `'Marketplace'` outside the reader's own chain
   (`server/report-routes.ts:30-31`). So a CSV can carry **no** foreign DMC identity, and it never selects
   a supplier/seller legal name.
3. `reports` is already a module in `server/permissions.ts:7`, but the report routes do not consult
   `effectivePermission` — they check the role only. So the module row is decorative for reports today.
4. Dashboard UI is a single call to `/api/backoffice/bookings` with **no query parameters**
   (`web/app.js:602-604`). The server caps that at 500 rows ordered by `created_at DESC`
   (`server/app.ts:967`). The UI renders one `bookingRows.length` metric plus one metric per status
   (`web/app.js:607-609`); the panel says so plainly ("en fazla 500 rezervasyon", L617). No drill-down,
   no date period, no comparison, no CSV on that screen, and no click target back to a booking.
5. The real report screen `web/reports.js:8` has from/to/status filters, a totals block, and a
   `CSV indir` button that downloads `/api/reports/sales.csv` with the same query string (`web/reports.js:17`).
   `reports` is a nav entry of `adminNav` (`web/app.js:121`, routed at `:449`), and `isAgency()` is true only for
   `sub_agency` (`web/app.js:134`) — so a DMC (`master_agency`) sees the operator menu and has both a scoped
   Panel and a scoped CSV. `navAgency` (`:97-106`) has no `dashboard` entry and lists `soon-reports`
   ("Raporlar · Yakında", `:105`), which `go()` sends to the `soon()` placeholder, and its landing page is
   `search` (`:567`). So it is the **sub-agency** panel that has **no** dashboard and no CSV.
6. Notification bell and global search exist in the shell only as chrome. `bellPanel` renders the static
   text "Bildirim yok." (`web/index.html:3`); no API is called. `globalSearchBox` submit is
   `event.preventDefault()` with the note "Kayıtlı bir global arama API'si yok. Sonuç uydurulmaz."
   (`web/header.js:157-159`, `web/index.html:3`) even though `GET /api/search` exists
   (`server/workspace-routes.ts:24`, tested at S1-110a..c). So the header is not wired to the workspace API.
7. Report/CSV routes are **not** in the tenant 404 sweep. `tests/server/tenant-404-sweep.integration.test.ts`
   `cases` (L49) lists only three DMC sub-agency routes. There is no S1-114 test anywhere; `grep -c S1-114
   tests/ci/ci3-baseline.json` = 0.
8. Existing report coverage is `tests/server/reports.integration.test.ts` I1–I4: I1 platform totals, I2
   DMC isolation + identity masking, I3 CSV header/formula safety, I4 integrations are `system_admin`
   only. These are the nearest thing to S1-114 evidence today.

## Step 2 — spec sentence → test ID → symbol → test

Legend: **BUILT** = a symbol performs this behaviour. **PARTIAL** = the state exists but nothing
exercises or enforces part of the sentence. **NOT BUILT** = no symbol performs it at all.

| # | Spec sentence (§ S1.11) | Test ID | Existing symbol `file:symbol` | Existing test |
| --- | --- | --- | --- | --- |
| 1 | L130 clause 1: "Tüm panellerde bildirim zili, tek global arama, My Work, kayıtlı filtreler/raporlar, sütun seçimi, deep link ve ikinci ekran … bulunur." — every panel has a bell, one global search, My Work, saved filters/reports, column choice, deep link and second screen. | **S1-110**, **S1-111** | **PARTIAL (chrome only).** Bell: `web/index.html:bellBtn`/`bellPanel` static "Bildirim yok."; toggled by `web/header.js:160-164`. Search box: `web/index.html:globalSearchBox`; `web/header.js:157-159` swallows submit with `preventDefault` and a "no API" note. The API side exists: `server/workspace-routes.ts:workspaceRouter.get("/api/search")` L24 (tenant-scoped, S1-110a..c) but **no UI calls it**. My Work: **NOT BUILT** in `server/` or `web/`; only the demo `src/updates/u004e-mywork-ui.js:MW.items` (dead code). Saved filters / column choice: **NOT BUILT**; no `saved_filter`/`user_filters` table in `server/migrations/` and no symbol in `web/`. Deep link: **NOT BUILT**; the only URL read is `location.search`.get("page") for `ai-center` (`web/app.js:2826`). Second screen: **NOT BUILT** in `web/`. | **PARTIAL:** `tests/server/global-search.integration.test.ts` S1-110a `:85`, S1-110b `:105`, S1-110c `:123` cover the API only. No S1-111 test; `grep -c S1-111 tests/ci/ci3-baseline.json` = 0. |
| 2 | L130 clause 2: "… **tıklanabilir dashboard** (detaya iniş, CSV, dönem karşılaştırması) bulunur." — a clickable dashboard with drill-down, CSV and period comparison in every panel. | **S1-114** | **PARTIAL — operator and DMC only, and not clickable.** Dashboard: `web/app.js:dashboard` L602 — one unparametrised `GET /api/backoffice/bookings` (500-row cap, `server/app.ts:959-967`), one count metric + one metric per status (`metric` L626). No drill-down: the metric tiles are plain `div.card` with no handler, and there is no link into `bookings`/`bookingDetail` from the number. No period filter and no period comparison: no `from`/`to` are sent. CSV: only on the report screen `web/reports.js:reports` L8 → `btn('CSV indir', … '/api/reports/sales.csv' …)` L17; the dashboard has no CSV. Reachability: `isAgency()` is `role === "sub_agency"` (`web/app.js:134`), so a **DMC (`master_agency`) gets `adminNav`** — `dashboard` L108 and `reports` L121 — and has a tenant-scoped Panel and a tenant-scoped CSV, neither of them clickable. A **`sub_agency`** gets `navAgency` L97-106: no `dashboard` entry, `soon-reports` (Raporlar · Yakında, `:105`) routed to the `soon()` placeholder, landing page `search` (`:567`) — no dashboard and no CSV, and both APIs would 403 for it anyway. | **NONE** for S1-114. Nearest: `tests/server/reports.integration.test.ts` I3 `:89` (CSV header/formula safety), I1 `:63` (platform totals). No drill-down or period-comparison test exists. |
| 3 | L130 clause 3: "… tüm sonuçlar **tenant ve rol kapsamındadır**." — every dashboard/report/CSV result is tenant- and role-scoped. | **S1-114** | **BUILT for the report API, PARTIAL for the dashboard.** Report: `server/report-routes.ts:salesRows` L25 — platform sees all, a DMC sees `h.owner_agency_id = $2 OR a.parent_agency_id = $2` L37, and identity columns are masked by projection (`buyer`/`seller` → `'Marketplace'`, L33-35). Role scope: `supportManagers` (`server/admin-routes.ts:19`) = `system_admin`, `back_office`, `master_agency`; `sub_agency`/`buyer` → 403. Dashboard: `server/app.ts:backofficeScope` L953-955 + `backoffice` L957 scopes `/api/backoffice/bookings` by hotel owner and hides `awaiting_credit_approval`, so the 500-row card is scoped — but the role gate is the same three roles, and the `reports` module row (`server/permissions.ts:MODULES` L7) is never consulted by either route (`effectivePermission` is not called in `server/report-routes.ts`). | **PARTIAL:** `tests/server/reports.integration.test.ts` I2 `:76` proves DMC seller/buyer isolation + masking; I4 `:100` proves integrations are admin-only. The report/CSV routes are **not** in `tests/server/tenant-404-sweep.integration.test.ts` `cases` (L49, three DMC sub-agency routes only). No test asserts the `reports` module is enforced. |
| 4 | L130 clause 4: "Tek rezervasyon ekranı misafirler, hizmet, fiyat, ödeme, iptal, belgeler, notlar ve geçmişi içerir." — the single booking screen holds guests, service, price, payment, cancellation, documents, notes and history. | **S1-112** | **BUILT (reference for drill-down).** `web/app.js:bookingDetail` L668 renders the single screen from `GET /api/backoffice/bookings/:id` (`server/app.ts:972-979`), incl. status change `PATCH … /status` L1020 and interventions `POST … /interventions` L1065. History is `server/app.ts:868` ("S1-112: one timeline"). This is the natural drill-down target for an S1-114 metric tile, and it already carries the tenant/role masking (`visibleBooking`, `server/app.ts:896-902`). | **BUILT:** `tests/server/booking-history.integration.test.ts` S1-112a `:84`, S1-112b `:124`; `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
| 5 | L130 clause 5: "Rezervasyonu devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir ve audit'e kaydedilir." — the four interventions need per-user explicit grants and are audited. | **S1-113** | **BUILT.** `server/permissions.ts:INTERVENTION_ACTIONS` L85, `canIntervene` L99-103 (role must be `system_admin`/`back_office` **and** the per-user row must be `true`), `INTERVENTION_SQL` L106. Route `server/app.ts:POST /api/backoffice/bookings/:id/interventions` L1065, grants loaded by `interventionGrants` L1048. Not a dashboard/CSV surface — listed here because S1.11 lists it in the same sentence and the dashboard must not expose an intervention shortcut that skips this gate. | **BUILT:** `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
| 6 | L130 clause 6 (tail of the intervention sentence): "… **gizli tedarikçi kimliği DMC'ye açılmaz**." — a hidden supplier identity is never opened to a DMC, on any surface, exports included. | **S1-114** (report/CSV surface); neighbours **S1-070** (S1.8 marketplace privacy: "alıcı satıcıyı … görmez") and **S1-121** (S1.12 field-based masking "listelerde ve exportlarda") | **PARTIAL — agency identity is masked, hotel identity is not.** `server/report-routes.ts:salesRows` L30-31 masks the two **agency** identity columns by projection: for a DMC, `buyer` → `'Marketplace'` unless it is the DMC or its own sub-agency, `seller` → `'Own hotel'` / `'Marketplace'`. That holds for JSON and CSV alike because `sales.csv` L61-64 reuses `salesRows`. The same route still ships `h.name AS hotel_name` (L29, and CSV col list L63) on **every** row, including rows where `seller` was masked to `'Marketplace'` — i.e. a DMC whose sub-agency bought a foreign hotel gets the hotel's real name with the supplier name removed. `server/app.ts:964` does the same on the dashboard list (`agency_name` → `'BED4BOOK'`), so the panel cannot leak an agency name either. What is **NOT BUILT**: any rule or test that decides whether `hotel_name` alone counts as the hidden supplier identity on a report/CSV row, no `hotel_id` in the report payload or CSV (cols L63 carry `booking_no` only, no stable ID), and no audit event on export — `audit(` is called in this file only for `integration.created` L84 and `integration.updated` L97, never for a report or CSV read. | **PARTIAL:** `tests/server/reports.integration.test.ts` I2 `:76` asserts the masked `buyer`/`seller` values on JSON, I3 `:89` asserts the CSV header/formula safety but not its masked values. **NONE** for `hotel_name` exposure, for an export audit event, or for S1-070 / S1-121 as test IDs (each `grep -rc` over `tests/` = 0). |
| 7 | L132 acceptance: "Ortak gezinme ve rezervasyon ekranı; yetkisiz müdahale reddi; **rapor/CSV izolasyonu**." — the report/CSV must be isolated per tenant. | **S1-114** | **BUILT in the query, NOT BUILT as an enforced assertion.** Isolation lives in one `WHERE` clause: `server/report-routes.ts:salesRows` L35 `($1::boolean OR h.owner_agency_id = $2 OR a.parent_agency_id = $2)` plus the credit-hold rule L36, and the shared limit/guard path (`MAX_ROWS` L14 → 413 `REPORT_TOO_LARGE` L41, `supportManagers` on both routes L51/L61). Filters are validated before use (`filters` L17-23), and `hotelId` L38 can only narrow an already-scoped set. The structural gap is the **test surface**: a report is a collection route with no `:id`, so it is not a tenant-404 candidate at all — `tests/server/tenant-404-sweep.integration.test.ts:cases` L49-53 holds three `/api/dmc/subagencies/:id` routes, and `tests/server/tenant-404-route-inventory.md` lists only `/api/integrations/:id` from this file (L50) and explicitly parks role-gated operator routes under "Role-gate exclusions". Proving isolation needs a **row-set** assertion (DMC A's report/CSV never contains a booking belonging to DMC B), which no file does. | **PARTIAL:** I2 `:76` is the only cross-tenant report assertion and it checks one seeded seller/buyer pair plus the masked strings, not a full row-set diff, and not on the CSV bytes. **NONE** for `sales.csv` cross-tenant content, and none in the sweep. |
| 8 | L133 test ID line: "S1-110 global arama ve bildirim; S1-111 My Work/filtreler; S1-112 booking tek ekran; S1-113 müdahale RBAC; **S1-114 dashboard/CSV**." | **S1-114** | **NOT BUILT as a named test family.** Nothing in `tests/` or `web/` carries the string `S1-114` (`grep -rn "S1-114" tests/` → 0 hits), and `grep -c S1-114 tests/ci/ci3-baseline.json` = 0, so the behaviour is outside the CI mutation baseline too — a regression in `salesRows` or in `dashboard()` fails no test today. Neighbour IDs are covered unevenly: S1-110a/b/c exist (row 1), S1-111 has none, S1-112a/b and S1-113a/b/b2/c exist (rows 4–5). | **NONE** for S1-114. The four existing `reports.integration.test.ts` cases are named `I1`–`I4` (L63, L76, L89, L100), i.e. they predate the S1 numbering and cannot be counted as S1-114 evidence by the baseline. |

### Row summary

| Test ID | Status | What exists | Gap lines |
| --- | --- | --- | --- |
| S1-110 | PARTIAL | Tenant-scoped `GET /api/search` + S1-110a/b/c tests | header chrome (bell, search box) is never wired to the API |
| S1-111 | NOT BUILT | nothing in `server/` or `web/` (demo file only) | out of R4 scope — see G-note under Step 3; belongs to a separate item |
| S1-114 dashboard | PARTIAL (operator/DMC only) | `web/app.js:dashboard` L602, `metric` L626, scoped 500-row API | drill-down, period + period comparison, CSV on the panel, sub-agency access, grouping, `data-testid` hooks |
| S1-114 CSV | PARTIAL | `sales.csv` L61-67, `csvCell` L56, `MAX_ROWS` L14 | no `booking_id`/`hotel_id` columns, fixed filename L65, no export audit, no cross-tenant row-set test |
| S1-114 scope | PARTIAL | `salesRows` L35-36, `backofficeScope` (`server/app.ts:953`), `supportManagers` | `reports` module never checked, no report route in any isolation sweep, 413 path untested |
| S1-114 masking | PARTIAL | `buyer`/`seller` projection L30-31, `agency_name` projection `server/app.ts:964`, I2 `:76` | `hotel_name` on masked rows, decision pending (Q1) |
| S1-112 / S1-113 | BUILT | single booking screen, intervention RBAC | reference only — drill-down target and gate the dashboard must not bypass |

## Step 3 — gap list for the coder (what to build, with Given/When/Then)

Analysis only. Nothing below is written yet. Each block names the gap, the smallest shape that closes
it, and the test that proves it. Test naming follows the existing `S1-0NN <letter> <sentence>`
convention so `tests/ci/ci3-baseline.json` (a mutation list: `id`/`what`/`expect`/`tests`/`edits`)
can name them.

**File plan.** G1–G6 extend `tests/server/reports.integration.test.ts` — its `world()` helper (L34)
already seeds DMC A/B, sub A/B and one marketplace booking per sub. G7 is a new
`tests/e2e/dashboard-drilldown.e2e.mjs` on the existing playwright harness
(`tests/e2e/hotel-inventory.e2e.mjs`: `BASE_URL` + `ADMIN_EMAIL`/`ADMIN_PASSWORD`).
Migration note is deferred to step 3b.

**Out-of-scope note (row 1, S1-110/S1-111).** The bell, the header search box, My Work, saved
filters/column choice, deep link and second screen are **not** gaps of R4 — they belong to **U4**
(`docs/BED4BOOK_IS_PLANI.md:22`, "S1-110, S1-111"), while R4 is **U6** (`:24`, "S1-114"). S1-110
already has a tenant-scoped API and three tests; what is missing is the chrome wiring of U4. No G below
covers U4 — claiming it here would make two items own the same test IDs. The `hotel_name` decision
named Q1 in the row summary is question Q1 in step 3b.

### G1 — S1-114: a metric tile drills down into the scoped booking list

**NOT BUILT** (table rows 3, 4). `web/app.js:dashboard` L602 renders `metric()` L626 as a plain `div`
with no click target; the only route to a booking is `bookings()` L632 → "Detay" → `bookingDetail`
L668. The target already exists server-side and is already scoped: `GET /api/backoffice/bookings`
(`server/app.ts:959`, scope `backofficeScope` L953) and `GET /api/backoffice/bookings/:id` (L972).

Build:
1. `GET /api/backoffice/bookings` accepts `status` and `from`/`to` on `check_in`, validated the way
   `server/report-routes.ts:filters` L17-23 validates them → 400 `INVALID_FILTER`.
2. `metric(label, value)` gains an optional click handler; a tile carries
   `data-testid="dash-metric-<status>"` (`el()` already supports `testid`, `web/app.js:32`).
3. A click routes to the booking list with the filter applied — the same `bookingBase()` path the
   "Detay" button uses (`web/app.js:653`). Drill-down therefore reuses the single booking screen
   (S1-112) and cannot bypass the intervention RBAC (S1-113).

```
Given a DMC whose scope holds 3 approved and 2 pending bookings
 When the DMC opens the Panel and clicks the "approved" tile
 Then the list shows exactly those 3 bookings and each row's Detay opens the single booking screen
Given a platform role token and a sub_agency token
 When both call GET /api/backoffice/bookings?status=approved
 Then the platform role gets its scoped rows and the sub_agency gets 403
Given the same route with from=2026-13-45
 Then 400 INVALID_FILTER and no query runs
```

### G2 — S1-114: the Panel carries a period filter and a CSV export

**NOT BUILT** (table row 3; row summary "S1-114 dashboard"). `dashboard()` calls
`api("/api/backoffice/bookings")` with no query string at all, and `adminNav` (`web/app.js:111`) keeps
Panel and `reports` as two separate pages, so the panel user never reaches the CSV button.

Build:
1. Two date inputs (from/to on `check_in`) above the metric grid, reusing the `labelled()`/`input()`
   shape from `web/reports.js:6-7`; the tiles re-render through the G1 filtered call.
2. A "CSV indir" button on the Panel that calls the existing download channel with the same from/to
   (`web/reports.js:17`). No second CSV route — that keeps `supportManagers` and the `salesRows`
   WHERE clause (L35-36) single-sourced.
3. Do not move `salesRows` into `app.ts`; the Panel calls the report route it is already entitled to.

```
Given a DMC with bookings on 2027-01-10 and 2027-03-05
 When the Panel is filtered to from=2027-01-01 to=2027-01-31
 Then every tile counts January only and the March booking is absent from every tile
Given the same filter
 When the DMC presses "CSV indir"
 Then the request is /api/reports/sales.csv?from=2027-01-01&to=2027-01-31
 And the CSV data lines equal the rows behind the tile numbers
Given a sub_agency session on the Panel
 Then no CSV button renders and a direct call to the CSV route stays 403
```

### G3 — S1-114: period comparison (dönem karşılaştırması)

**NOT BUILT** (table row 3). No symbol in `server/` or `web/` computes or renders a second period.

Build:
1. Add `compare=1` to `GET /api/reports/sales`: call `salesRows` L25-40 twice with two `{from,to}`
   pairs and return `{ current: {items,totals}, previous: {items,totals},
   delta: {bookings, countedBookings, totalEur} }`. Keep the flat `{items,totals}` when `compare` is
   absent, so `web/reports.js:render` keeps working untouched.
2. Apply `MAX_ROWS` per period, so `REPORT_TOO_LARGE` L41 is not reachable only on the second call.
3. UI: under each tile show the delta against the previous equal-length period; negative uses the
   existing `danger` class. The numbers come from the server — never a client-side diff of two pages.

```
Given period P1 = 10 bookings / 5000 EUR and P2 = 6 bookings / 3200 EUR
 When the client calls /api/reports/sales?from&to&compare=1
 Then current.totals = P1, previous.totals = P2, delta.bookings = 4, delta.totalEur = "1800.00"
Given a DMC and a period holding a foreign DMC's booking
 Then neither current.items nor previous.items contains that booking_no
Given to < from with compare=1
 Then 400 INVALID_REPORT_FILTER from filters() L20-21, and no second query runs
```

### G4 — S1-114: the CSV is proven a row-set isolation, and carries stable IDs

**PARTIAL** (table rows 6, 7). I2 (`tests/server/reports.integration.test.ts:76`) asserts the masked
`buyer`/`seller` strings on JSON; I3 L89 asserts the CSV header and formula safety but never its
masked values, and no test diffs a CSV between tenants. `sales.csv` cols L63 carry `booking_no` but no
`booking_id`/`hotel_id`, so a CSV row cannot be deep-linked back to a booking.

Build:
1. Test first, no product change: seed two DMCs each owning a hotel, then assert the set difference —
   every `booking_no` in DMC A's CSV is inside A's scope and none of B's appears in any line, and the
   reverse for B.
2. Add `booking_id` and `hotel_id` to `cols` L63 and to the JSON rows; change nothing else about
   column order, so `csvCell` quoting L56 and the BOM/`\r\n` shape L64-66 stay as they are.
3. Filename carries the period (pairs with G2): `bed4book-sales-<from>-<to>.csv`; with no period,
   today's fixed name L65 stands.

```
Given DMC A and DMC B each own a hotel with one booking from their own sub-agency
 When the DMC A token requests /api/reports/sales.csv
 Then every data line carries a booking_no inside A's scope and no line contains B's booking_no
 And the buyer/seller cells of foreign rows read 'Marketplace'
Given the same CSV
 Then the header contains booking_id and hotel_id and both parse as UUIDs
Given a sub_agency or buyer token
 Then both report routes answer 403 — no CSV is produced at all
```

### G5 — S1-114: an export is an auditable act

**NOT BUILT** (table row 6). `audit(` appears in `server/report-routes.ts` only for
`integration.created` L84 and `integration.updated` L97. Downloading a CSV leaves no trace, so the
S1.12 masking intent ("listelerde ve exportlarda") has no export-side evidence.

Build:
1. `audit(...)` with action `report.exported` on the CSV route only — not on the JSON route, so audit
   volume stays at human download frequency.
2. Payload: `{ format: "csv", filters, rows }` — filters and a row count, never row contents, so the
   audit log does not become a second copy of the report.
3. No schema change: `audit_logs` exists and is already truncated in the test `beforeEach` L27.

```
Given a DMC with scoped bookings
 When it downloads /api/reports/sales.csv?from=2027-01-01&to=2027-01-31
 Then one audit_logs row exists with action report.exported, the DMC id, and filters echoing from/to
 And the payload holds a row count but no booking_no string
Given the same DMC calls GET /api/reports/sales (JSON)
 Then no audit_logs row is added
Given an export that answers 413 REPORT_TOO_LARGE
 Then no audit row exists — the response carried no data
```

### G6 — S1-114: role and module scope stated once

**PARTIAL** (table row 3). The Panel (`backoffice`, `server/app.ts:957`) and the report routes
(`supportManagers`, `server/admin-routes.ts:18-19`) admit the same three roles through two separate
constants, and the `reports` module in `MODULES` (`server/permissions.ts:7`) is never consulted —
`effectivePermission` L24 has no caller in `server/report-routes.ts`.

Build:
1. Decide (Q2 in step 3b) whether reports stay role-gated for the R4 slice. If they move onto the
   permission engine, resolve the module through the same F1 inputs used elsewhere (contract ∩
   package ∩ role template ∩ per-user ∩ operator toggle), not a bare role check, and apply the result
   identically to JSON, CSV and the Panel's export button.
2. Either way, single-source it: one guard array shared by the three surfaces.
3. Record the two report routes in `tests/server/tenant-404-route-inventory.md` under an explicit
   "collection routes — row-set tested instead" note, so the sweep's silence is deliberate rather
   than accidental.

```
Given a master_agency user of an agency whose package has reports = false
 When the decision in step 1 is "module engine" and that user calls /api/reports/sales
 Then 403 REPORT_MODULE_DISABLED
 Given the same user under today's role-only gate
 Then 200 — this case marks the decision, it is not a regression claim
Given a back_office token
 Then JSON, CSV and the Panel export answer identically in one request triple
```

### G7 — S1-114: the drill-down path is browser-tested and inside the CI baseline

**NOT BUILT** (table row 8). `grep -rn "S1-114" tests/` = 0 and
`grep -c S1-114 tests/ci/ci3-baseline.json` = 0, so no test name and no mutation entry covers
`salesRows` or `dashboard()` — a regression there fails nothing today.

Build:
1. `tests/e2e/dashboard-drilldown.e2e.mjs` on the existing playwright harness: Panel → tile click →
   booking list → Detay → single booking screen; then Panel → CSV button, asserting the download
   filename and that the CSV data-line count equals the tile number.
2. Stable hooks the tests select on: `dash-metric-<status>`, `dash-from`, `dash-to`, `dash-csv`.
   The report table already exposes `report-table` (`web/reports.js:29`).
3. One baseline entry whose edit replaces the DMC disjunction in `salesRows` L35 with `true` and
   expects the G4 row-set tests to fail — that is what pins isolation into CI.

```
Given an admin session with a DMC booking inside scope
 When the browser loads the Panel and clicks the tile for that status
 Then the booking list renders and the row's Detay opens the single booking screen
Given the same Panel with a period set
 When "CSV indir" is clicked
 Then a file downloads whose data-line count equals the filtered tile number
Given the CI mutation from build step 3 applied to salesRows
 Then at least one S1-114 test fails
```


## Step 3b — build order for the coder

Sequenced so each step lands as an independent, reviewable PR and no step waits on a decision still open
below. Default answers are assumed; if Claude flips one, only the named gap moves.

| Order | Gap | Depends on | Why here |
| --- | --- | --- | --- |
| 1 | **G4** CSV row-set isolation test + `booking_id`/`hotel_id` columns | — | Test-first and product-safe: the row-set diff (G4 build step 1) needs no product change and pins the `salesRows` L35 scope predicate before anything else touches it. The two new columns are additive; `csvCell` L56 and the BOM/`\r\n` shape L64-66 stay untouched. |
| 2 | **G7.1-7.2** e2e file + `data-testid` hooks | G4 | A CI baseline entry needs a test that actually fails on the mutation; after step 1 that test exists, so the `ci3-baseline.json` entry can land now instead of at the end. |
| 3 | **G1** tile drill-down (`status` + `from`/`to` on `GET /api/backoffice/bookings`) | G4 (hooks) | The headline sentence of S1-114. The server change only adds validated filters to an already-scoped route (`server/app.ts:959`, scope `backofficeScope` L953), and the target is the S1-112 screen, so a drill-down cannot bypass the S1-113 intervention gate. |
| 4 | **G2** Panel period + CSV button | G1 | Reuses G1's date validation and points at the existing CSV route — no second export path, so `supportManagers` and the `salesRows` WHERE clause stay single-sourced. |
| 5 | **G5** export audit | G2 | One call on the CSV route; landing it after G2 means the Panel export is covered by the same event. No schema change. |
| 6 | **G4.3** period in the CSV filename | G2 | Cosmetic; ships with the export that generates the period. |
| 7 | **G3** `compare=1` period comparison | G2 | The largest server change and the least-tested sentence. Flat `{items,totals}` remains the default response, so `web/reports.js:render` L23 never breaks. |
| 8 | **G6** one role/module gate | Q2 answered | Deliberately last: the only gap whose shape depends on an open decision. Today's role-only gate already 403s `sub_agency`/`buyer`, so shipping 1-7 does not widen access for anyone. |

Two ordering rules:

1. **A test that can be written against today's code goes first.** G4 step 1 and the G7.3 baseline entry need
   no product change and give every later step a net already inside CI.
2. **One guard change per slice, and it is G6.** G1 and G2 add filters to routes that are already scoped —
   neither may introduce a new role check or a parallel scope expression.

**Migration note.** Highest file in `server/migrations/` at writing: `080_dmc_signatures.sql`. Per
`docs/analysis/O5_admin_gate.md:344`, migration **084** / M-ID **M79** is reserved by O5 and the next free
slot is **085 / M83**. Do not pick a number — take what Claude assigns; `server/migrate.ts` applies `*.sql`
in file-name order, once each, SHA-pinned, so gaps in the numbering are normal and harmless.

**R4 needs no migration.**

- G1, G2, G3 — query parameters and presentation only; no new table or column.
- G4 — `b.id` and `b.hotel_id` already exist on `bookings`; the change is the `salesRows` SELECT list L28 and
  the CSV `cols` array L63.
- G5 — `audit_logs` already has `action`, `entity_type`, `entity_id` (`001_initial.sql:114-122`) plus the
  `before`/`after` jsonb pair (`004_audit_extension.sql:4-10`); `report.exported` is one new action string.
  The table is append-only by trigger (`004_audit_extension.sql:16`), so nothing may rewrite an export row.
- G7 — test files only.
- G6 — even the module-engine answer needs nothing: `agency_module_toggles`, `packages`, `package_modules`,
  `department_permissions` and `user_permissions` all exist since `073_permission_engine.sql`, and
  `user_intervention_permissions` since `078_booking_intervention_rights.sql`.

The one optional schema item is a **report index** (Q6): no index covers the report's driving predicates.
`bookings` has `bookings_agency_idx(agency_id, created_at DESC)` and `bookings_status_idx(status,
created_at DESC)` (`001_initial.sql:101-102`) and `bookings_hotel_idx(hotel_id, created_at DESC)`
(`002_v1_product_rules.sql:105`), but `salesRows` filters on `check_in` L37-38 and reaches the tenant
through a join to `hotels`, and G3 reads that twice per request. Nothing before G3 pays that cost, so it is
a question, not a prerequisite.

## Open questions for Claude

None block the build; each states the default R4 is written against.

1. **Q1 — does `hotel_name` count as the hidden supplier identity?** S1.11 says "gizli tedarikçi kimliği
   DMC'ye açılmaz", yet `salesRows` L29 ships `h.name AS hotel_name` on every row, including rows whose
   `seller` was masked to `'Marketplace'` (L31). **Default:** keep it — the DMC is the buyer of that row and
   needs the hotel to operate the stay — and record the decision in the S1-121 field-mask inventory. If the
   answer is "mask it", G4 build step 2 gains a `CASE` on `hotel_name` and one more assertion.
2. **Q2 — reports: role-only, or through the module engine?** `reports` is listed in `MODULES`
   (`server/permissions.ts:7`) but `effectivePermission` L24 has no caller in `server/report-routes.ts`, so
   an agency whose package has `reports = false` still gets 200. **Default for this slice:** stay role-only,
   single-source the guard array across JSON/CSV/Panel (G6 step 2) and register the routes in
   `tests/server/tenant-404-route-inventory.md`; move to the engine with the item that owns the permission
   engine. Which is it?
3. **Q3 — sub-agency export.** `supportManagers` (`server/admin-routes.ts:18-19`) 403s `sub_agency` on both
   report routes, while S1.11 opens with "tüm panellerde". A read-only own-bookings scope for a sub-agency is
   a scope decision, not a bug fix, and it interacts with `MAX_ROWS` (the same rows would count for the sub
   and for its parent). In R4, or a separate item?
4. **Q4 — what does a tile click filter?** G1 sends the tile's status to the booking list, which counts the
   current 500-row window (`server/app.ts:967`); the report counts the whole period. Above 500 bookings the
   two disagree, and a tile reading 500 can open fewer rows. Acceptable, or must the tile show the report
   total so the drill-down always matches?
5. **Q5 — `MAX_ROWS` under `compare=1`.** G3 applies the limit per period so 413 cannot fire on the second
   call alone. Is a 2 x 5000-row response acceptable, or does compare mode need a lower ceiling?
6. **Q6 — report index.** If Claude wants an index for the `check_in` predicates (L37-38) or the G3 double
   read, that is the only migration R4 would need, and it would sit in the 085 slot. Now, or once row counts
   are real?
7. **Q7 — is 413 in scope?** `REPORT_TOO_LARGE` (L41) has no test today: a grep over `tests/` for
   `REPORT_TOO_LARGE` and `MAX_ROWS` returns 0 hits. Covering it means either seeding 5001 bookings in a
   fixture or injecting a smaller limit. Which does Claude allow, or is the 413 path explicitly out of
   S1-114?

## Verification of the branch

Docs only. `docs/` is not compiled by the build and no test reads this file, so the build and test gates are
unaffected. Every symbol, line number and file name cited in steps 3a and 3b was re-read from the working
tree at `6385ef8`: `server/report-routes.ts` (whole file), `server/permissions.ts:7`,
`server/admin-routes.ts:18-19`, `server/app.ts:959`/`:972`, `server/migrate.ts`, migrations
`001`/`002`/`004`/`073`/`078`/`080`, `docs/BED4BOOK_IS_PLANI.md:22,24`,
`docs/analysis/O5_admin_gate.md:344`, and the `tests/e2e/` harness list. No product code touched —
`server/`, `web/`, `src/` unchanged. `docs/CODEMAP.md` was read only and never regenerated.

Whole-branch evidence for the reviewer: against the merge-base `b8053b5` the branch changes exactly one
path, `docs/analysis/R4_dashboard_csv.md` (`git diff --name-status`), added, no deletions elsewhere. Base is
`claude/clever-thompson-awnwcc`; the base may advance during review, and this analysis cites base symbols as
of `b8053b5`.
