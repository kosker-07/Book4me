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
   `CSV indir` button that downloads `/api/reports/sales.csv` with the same query string. It is reachable
   only as the operator nav entry `reports` (`web/app.js:121`, `:449`); the agency menu lists
   `soon-reports` ("Raporlar · Yakında", `web/app.js:105`) and so does the operator's balance-adjacent
   slot. So DMC panels have **no** dashboard and no CSV.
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
| 2 | L130 clause 2: "… **tıklanabilir dashboard** (detaya iniş, CSV, dönem karşılaştırması) bulunur." — a clickable dashboard with drill-down, CSV and period comparison in every panel. | **S1-114** | **PARTIAL, operator only, and not clickable.** Dashboard: `web/app.js:dashboard` L602 — one unparametrised `GET /api/backoffice/bookings` (500-row cap, `server/app.ts:959-967`), one count metric + one metric per status (`metric` L626). No drill-down: the metric tiles are plain `div.card` with no handler, and there is no link into `bookings`/`bookingDetail` from the number. No period filter and no period comparison: no `from`/`to` are sent. CSV: only on the report screen `web/reports.js:reports` L8 → `btn('CSV indir', … '/api/reports/sales.csv' …)` L16; the dashboard has no CSV. Reachability: `reports` is an operator nav item (`web/app.js:121`, routed at `:449`); agency menu shows `soon-reports` (`:105`), so a DMC panel has no dashboard or CSV at all. | **NONE** for S1-114. Nearest: `tests/server/reports.integration.test.ts` I3 `:89` (CSV header/formula safety), I1 `:63` (platform totals). No drill-down or period-comparison test exists. |
| 3 | L130 clause 3: "… tüm sonuçlar **tenant ve rol kapsamındadır**." — every dashboard/report/CSV result is tenant- and role-scoped. | **S1-114** | **BUILT for the report API, PARTIAL for the dashboard.** Report: `server/report-routes.ts:salesRows` L25 — platform sees all, a DMC sees `h.owner_agency_id = $2 OR a.parent_agency_id = $2` L37, and identity columns are masked by projection (`buyer`/`seller` → `'Marketplace'`, L33-35). Role scope: `supportManagers` (`server/admin-routes.ts:19`) = `system_admin | back_office | master_agency`; `sub_agency`/`buyer` → 403. Dashboard: `server/app.ts:backofficeScope` L953-955 + `backoffice` L957 scopes `/api/backoffice/bookings` by hotel owner and hides `awaiting_credit_approval`, so the 500-row card is scoped — but the role gate is the same three roles, and the `reports` module row (`server/permissions.ts:MODULES` L7) is never consulted by either route (`effectivePermission` is not called in `server/report-routes.ts`). | **PARTIAL:** `tests/server/reports.integration.test.ts` I2 `:76` proves DMC seller/buyer isolation + masking; I4 `:100` proves integrations are admin-only. The report/CSV routes are **not** in `tests/server/tenant-404-sweep.integration.test.ts` `cases` (L49, three DMC sub-agency routes only). No test asserts the `reports` module is enforced. |
| 4 | L130 clause 4: "Tek rezervasyon ekranı misafirler, hizmet, fiyat, ödeme, iptal, belgeler, notlar ve geçmişi içerir." — the single booking screen holds guests, service, price, payment, cancellation, documents, notes and history. | **S1-112** | **BUILT (reference for drill-down).** `web/app.js:bookingDetail` L668 renders the single screen from `GET /api/backoffice/bookings/:id` (`server/app.ts:972-979`), incl. status change `PATCH … /status` L1020 and interventions `POST … /interventions` L1065. History is `server/app.ts:868` ("S1-112: one timeline"). This is the natural drill-down target for an S1-114 metric tile, and it already carries the tenant/role masking (`visibleBooking`, `server/app.ts:896-902`). | **BUILT:** `tests/server/booking-history.integration.test.ts` S1-112a `:84`, S1-112b `:124`; `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
| 5 | L130 clause 5: "Rezervasyonu devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir ve audit'e kaydedilir." — the four interventions need per-user explicit grants and are audited. | **S1-113** | **BUILT.** `server/permissions.ts:INTERVENTION_ACTIONS` L85, `canIntervene` L99-103 (role must be `system_admin`/`back_office` **and** the per-user row must be `true`), `INTERVENTION_SQL` L106. Route `server/app.ts:POST /api/backoffice/bookings/:id/interventions` L1065, grants loaded by `interventionGrants` L1048. Not a dashboard/CSV surface — listed here because S1.11 lists it in the same sentence and the dashboard must not expose an intervention shortcut that skips this gate. | **BUILT:** `tests/server/booking-intervention.integration.test.ts` S1-113a `:92`, S1-113b `:119`, S1-113b2 `:192`, S1-113c `:240`. |
