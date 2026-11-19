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
| 3 | L130 clause 3: "… tüm sonuçlar **tenant ve rol kapsamındadır**." — every dashboard/report/CSV result is tenant- and role-scoped. | **S1-114** | **BUILT for the report API, PARTIAL for the dashboard.** Report: `server/report-routes.ts:salesRows` L25 — platform sees all, a DMC sees `h.owner_agency_id = $2 OR a.parent_agency_id = $2` L37, and identity columns are masked by projection (`buyer`/`seller` → `'Marketplace'`, L33-35). Role scope: `supportManagers` (`server/admin-routes.ts:19`) = `system_admin | back_office | master_agency`; `sub_agency`/`buyer` → 403. Dashboard: `server/app.ts:backofficeScope` L953-955 + `backoffice` L957 scopes `/api/backoffice/bookings` by hotel owner and hides `awaiting_credit_approval`, so the 500-row card is scoped — but the role gate is the same three roles, and the `reports` module row (`server/permissions.ts:MODULES` L7) is never consulted by either route (`effectivePermission` is not called in `server/report-routes.ts`). | **PARTIAL:** `tests/server/reports.integration.test.ts` I2 `:76` proves DMC seller/buyer isolation + masking; I4 `:100` proves integrations are admin-only. The report/CSV routes are **not** in `tests/server/tenant-404-sweep.integration.test.ts` `cases` (L49, three DMC sub-agency routes only). No test asserts the `reports` module is enforced. |
| 4 | L130 clause 4: "Tek rezervasyon ekranı misafirler, hizmet, fiyat, ödeme, iptal, belgeler, notlar ve geçmişi içerir." — the single booking screen holds guests, service, price, payment, cancellation, documents, notes and history. | **S1-112** | **BUILT (reference for drill-down).** `web/app.js:bookingDetail` L668 renders the single screen from `GET /api/backoffice/bookings/:id` (`server/app.ts:972-979`), incl. status change `PATCH … /status` L1020 and interventions `POST … /interventions` L1065. History is `server/app.ts:868` ("S1-112: one timeline"). This is the natural drill-down target for an S1-114 metric tile, and it already carries the tenant/role masking (`visibleBooking`, `server/app.ts:896-902`). | **BUILT:** `tests/server/booking-history.integration.test.ts` S1-112a `:84`, S1-112b `:124`; `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
| 5 | L130 clause 5: "Rezervasyonu devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir ve audit'e kaydedilir." — the four interventions need per-user explicit grants and are audited. | **S1-113** | **BUILT.** `server/permissions.ts:INTERVENTION_ACTIONS` L85, `canIntervene` L99-103 (role must be `system_admin`/`back_office` **and** the per-user row must be `true`), `INTERVENTION_SQL` L106. Route `server/app.ts:POST /api/backoffice/bookings/:id/interventions` L1065, grants loaded by `interventionGrants` L1048. Not a dashboard/CSV surface — listed here because S1.11 lists it in the same sentence and the dashboard must not expose an intervention shortcut that skips this gate. | **BUILT:** `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
| 6 | L130 clause 6 (tail of the intervention sentence): "… **gizli tedarikçi kimliği DMC'ye açılmaz**." — a hidden supplier identity is never opened to a DMC, on any surface, exports included. | **S1-114** (report/CSV surface); neighbours **S1-070** (S1.8 marketplace privacy: "alıcı satıcıyı … görmez") and **S1-121** (S1.12 field-based masking "listelerde ve exportlarda") | **PARTIAL — agency identity is masked, hotel identity is not.** `server/report-routes.ts:salesRows` L30-31 masks the two **agency** identity columns by projection: for a DMC, `buyer` → `'Marketplace'` unless it is the DMC or its own sub-agency, `seller` → `'Own hotel'` / `'Marketplace'`. That holds for JSON and CSV alike because `sales.csv` L61-64 reuses `salesRows`. The same route still ships `h.name AS hotel_name` (L29, and CSV col list L63) on **every** row, including rows where `seller` was masked to `'Marketplace'` — i.e. a DMC whose sub-agency bought a foreign hotel gets the hotel's real name with the supplier name removed. `server/app.ts:964` does the same on the dashboard list (`agency_name` → `'BED4BOOK'`), so the panel cannot leak an agency name either. What is **NOT BUILT**: any rule or test that decides whether `hotel_name` alone counts as the hidden supplier identity on a report/CSV row, no `hotel_id` in the report payload or CSV (cols L63 carry `booking_no` only, no stable ID), and no audit event on export — `audit(` is called in this file only for `integration.created` L84 and `integration.updated` L97, never for a report or CSV read. | **PARTIAL:** `tests/server/reports.integration.test.ts` I2 `:76` asserts the masked `buyer`/`seller` values on JSON, I3 `:89` asserts the CSV header/formula safety but not its masked values. **NONE** for `hotel_name` exposure, for an export audit event, or for S1-070 / S1-121 as test IDs (`grep -c "S1-070\|S1-121" tests/` = 0). |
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
