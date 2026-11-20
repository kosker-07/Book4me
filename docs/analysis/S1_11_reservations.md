# S1.11 — Shared workspace and intervention rights (S1-110 … S1-114)

Analysis only. No product code. Task issue **#207-queue → #208**, lane `analysis/S1_11_reservations`.
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § **S1.11 "Ortak çalışma alanı ve
müdahale yetkileri"** (L129-133), acceptance line and test IDs S1-110…S1-114.
Branch: `analysis/S1_11_reservations`. Base: `claude/clever-thompson-awnwcc` (head `df17a0e` at writing).
Format follows `docs/analysis/O5_admin_gate.md`; overlap with S1-114 is already analysed in
`docs/analysis/R4_dashboard_csv.md` (merged, PR #216) and is **referenced, not re-opened** here.

## Step 1 — source inventory (short)

Spec sentences in play (S1.11, verbatim anchors):

- "Tüm panellerde **bildirim zili, tek global arama, My Work, kayıtlı filtreler/raporlar, sütun seçimi,
  deep link ve ikinci ekran, tıklanabilir dashboard** (detaya iniş, CSV, dönem karşılaştırması) bulunur;
  **tüm sonuçlar tenant ve rol kapsamındadır**." → **S1-110** (search, bell), **S1-111** (My Work,
  filters), **S1-114** (dashboard/CSV → R4 doc).
- "**Tek rezervasyon ekranı** misafirler, hizmet, fiyat, ödeme, iptal, belgeler, notlar ve geçmişi içerir."
  → **S1-112**
- "Rezervasyonu **devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme kullanıcı bazlı açık
  müdahale yetkileri** gerektirir ve **audit'e kaydedilir**; **gizli tedarikçi kimliği DMC'ye açılmaz**."
  → **S1-113**
- Acceptance line: "Ortak gezinme ve rezervasyon ekranı; **yetkisiz müdahale reddi**; rapor/CSV izolasyonu."

Read scope, by name only (no repo-wide scan; CODEMAP read, never regenerated):

| Area | File |
| --- | --- |
| Global search API | `server/workspace-routes.ts` (`/api/search`, `scopeOf`) |
| Header UI (search box, bell) | `web/index.html` (`globalSearchBox`, `bellBtn`/`bellPanel`), `web/header.js` |
| Permission core | `server/permissions.ts` (`INTERVENTION_ACTIONS`, `canIntervene`, `INTERVENTION_SQL`) |
| Intervention API | `server/app.ts` (`POST /api/backoffice/bookings/:id/interventions`, `interventionGrants`, `moneyMinor`) |
| Booking single-screen | `server/app.ts` (`bookingDetail`, `visibleBooking`, `GET /api/agency/bookings/:id`, `GET /api/backoffice/bookings/:id`) |
| Intervention schema | `server/migrations/078_booking_intervention_rights.sql` |
| Ledger on cancel (context) | `server/migrations/050_finance_ledger.sql` (trigger posts reversing entries on cancel) |
| Dashboard/CSV (S1-114) | `docs/analysis/R4_dashboard_csv.md` (already merged — gaps G1…G7 live there) |
| Existing tests | `tests/server/global-search.integration.test.ts`, `booking-history.integration.test.ts`, `booking-intervention.integration.test.ts`, `tenant-404-booking.integration.test.ts` |

Nine facts that drive the table:

1. **Search backend is built and scoped.** `server/workspace-routes.ts:/api/search` searches bookings
   (booking no, guest first/last name), tenant-scoped via `scopeOf` (sub-agency = own; master agency =
   own + direct subs; platform roles = all), `MIN_QUERY=2`, limit capped at 50, LIKE wildcards escaped.
   Supplier columns are never in the SELECT list.
2. **Search frontend is NOT wired.** `web/index.html` search form still says "Kayıtlı bir global arama
   API'si yok" and `web/header.js` submit handler calls only `event.preventDefault()`; no `web/*.js`
   file calls `/api/search`. The API exists with no caller.
3. **Bell is a static placeholder.** `web/index.html` `#bellPanel` renders hardcoded "Bildirim yok.";
   `web/header.js` only toggles open/close. There is no notifications table/endpoint for panels —
   `owner_notifications` (`server/migrations/036_owner_notifications.sql`, `server/ai/owner-notify.ts`)
   is the AI-owner digest channel, not the panel bell.
4. **My Work, saved filters/reports, column selection, deep link, second screen: NOT BUILT.** No
   matching route, table, or UI code anywhere (`grep` for `my.?work|saved.?filter|user_filter|
   pushState|location.hash` over `server/` and `web/` returns nothing relevant).
5. **Clickable dashboard / CSV / period comparison = S1-114** is fully analysed in
   `docs/analysis/R4_dashboard_csv.md` (gaps G1…G7, merged). This doc does not duplicate it; the
   S1.11 acceptance line "rapor/CSV izolasyonu" points there.
6. **Booking single-screen (backend) is partial.** `bookingDetail` (`server/app.ts:852`) returns guests,
   services (hotel/room/board), price (nights + snapshot), notes (`operation_note` only), and one merged
   history (status changes + the four audited interventions, `server/app.ts:870-880`). It does **not**
   return payment/ledger rows (`ledger_entries` is only read in `server/finance-routes.ts`), there is no
   per-booking documents collection (no `booking_documents` table), cancellation is a status flag only,
   and there is no note history/table.
7. **Intervention RBAC core is built.** `canIntervene` (`server/permissions.ts:99`) is fail-closed:
   operator roles (`system_admin`/`back_office`) only, plus one explicit `user_intervention_permissions`
   row per action; grants re-read per request (`INTERVENTION_SQL`). The endpoint
   `POST /api/backoffice/bookings/:id/interventions` (`server/app.ts:1064`) checks it, writes the change
   in a transaction, and audits before/after per action (`booking.taken_over` etc.). Migration 078 holds
   the grants table and the three internal `bookings` columns.
8. **There is no way to grant or revoke an intervention right through the app.** No server route writes
   `user_intervention_permissions` — only test fixtures insert rows. The operator UI/API for managing
   these per-user grants does not exist.
9. **Supplier-identity masking is centralised.** `visibleBooking` (`server/app.ts:895`) strips
   `supplier_agency_id`, `taken_over_by`, `penalty_waived_by` from every DMC (agency-role) view, including
   `before`/`after` inside history rows, and hides `seller_legal_name`; proven by
   `booking-intervention.integration.test.ts` S1-113c.

Test IDs and existing coverage: S1-110a/b/c (`global-search.integration.test.ts`),
S1-112a/b (`booking-history.integration.test.ts`), S1-113a/b/b2/c (`booking-intervention.integration.test.ts`),
S1-114 → R4 doc; S1-111 has no tests (feature absent).

## Step 2 — spec sentence → test ID → symbol → test

Spec sentences verbatim from § S1.11 (L129-133); one row per clause. Line numbers are base
`claude/clever-thompson-awnwcc` @ `df17a0e`.

| # | Spec sentence (§ S1.11) | Test ID | Existing symbol `file:symbol` | Existing test |
| --- | --- | --- | --- | --- |
| 1 | "Tüm panellerde … **tek global arama** … bulunur" — every panel carries one global search. | **S1-110** | **SPLIT.** Backend BUILT: `server/workspace-routes.ts:/api/search` L24 (`MIN_QUERY=2` L10, `MAX_LIMIT=50` L12-30, LIKE wildcards escaped L22, bookings only: booking no + guest first/last L39). Frontend **NOT WIRED**: `web/header.js` L157-159 submit handler is `event.preventDefault()` only; `web/index.html` search form still prints "Kayıtlı bir global arama API'si yok" (header block, L3); no `web/*.js` file calls `/api/search`. The API has zero production callers. | **BACKEND ONLY:** `tests/server/global-search.integration.test.ts:85` S1-110a, `:105` S1-110b, `:123` S1-110c. **NONE** for the UI path (no e2e exercises the search box). |
| 2 | "…tüm sonuçlar **tenant ve rol kapsamındadır**" — search results are tenant- and role-scoped. | **S1-110** | **BUILT.** `server/workspace-routes.ts:scopeOf` L15-20: platform roles → all; `master_agency` → own + direct subs (`b.agency_id = $3 OR a.parent_agency_id = $3`); `sub_agency` → own only. Supplier columns are never in the SELECT list (L34-36), so masking is by omission. Guard: `authenticate` + `requireAgency` (L24). | `global-search.integration.test.ts:85` (S1-110a DMC sees only own), `:105` (S1-110b sub-agency scope + no supplier identity), `:123` (S1-110c 400/limit-cap/401). |
| 3 | "Tüm panellerde **bildirim zili** … bulunur" — every panel carries a notification bell. | **S1-110** | **UI SHELL ONLY, data NOT BUILT.** Bell exists: `web/index.html` `#bellBtn`/`#bellPanel` (L3), toggle in `web/header.js:160-164`. Panel content is hardcoded `<p>Bildirim yok.</p>`; no `GET /api/notifications`-style route for panels and no panel-notification table. `owner_notifications` (`036_owner_notifications.sql`, `server/ai/owner-notify.ts`) is the AI-owner digest channel, not the panel bell. | **NONE** |
| 4 | "**My Work**, kayıtlı filtreler/raporlar … bulunur" — My Work and saved filters/reports. | **S1-111** | **NOT BUILT.** No route, table, or UI: no `my_work`/`user_filter`/saved-report object anywhere in `server/` or `web/`; the reports module (`server/report-routes.ts`) has no persistence of user-run queries. | **NONE** (no test carries S1-111). |
| 5 | "… **sütun seçimi, deep link ve ikinci ekran** … bulunur" — column choice, deep link, second screen. | **S1-111** | **NOT BUILT.** The real app renders screens with an in-memory `page` variable and never touches the URL: `web/app.js:go()` L428-445 has no `location.hash`/`pushState` (hash routing exists only in the demo `src/` prototypes, `src/updates/u005c-routes-ui.js` — not the shipped panel). No column-selection state, no second-screen/peek component. | **NONE** |
| 6 | "… **tıklanabilir dashboard** (detaya iniş, CSV, dönem karşılaştırması) bulunur" — clickable dashboard, drill-down, CSV, period comparison. | **S1-114** | **SEE `docs/analysis/R4_dashboard_csv.md`** (merged, PR #216): gaps G1…G7 live there (`server/report-routes.ts`, `web/app.js:dashboard` L605, `web/reports.js`). Not re-opened here. | R4 doc's inventory; here: **NONE** new. |
| 7 | "**Tek rezervasyon ekranı** misafirler, hizmet, fiyat … içerir" — the single booking screen carries guests, service, price. | **S1-112** | **BACKEND BUILT, UI PARTIAL.** `server/app.ts:bookingDetail` L852 returns guests (`booking_guests` L881-883), service (hotel/room/board L858), price (per-night rows L864-867 + `booking_price_snapshots` L884-889). Routes: `GET /api/agency/bookings/:id` L926, `GET /api/backoffice/bookings/:id` L972. UI `web/app.js:bookingDetail` L671-806 prints occupancy, guests, contract/payment line — but **never renders `b.history`** (zero `\.history` readers in `web/`). | `booking-history.integration.test.ts:84` (S1-112a merged timeline), `:124` (S1-112b no supplier identity / no foreign audit rows). No test names the UI screen. |
| 8 | "Tek rezervasyon ekranı … **ödeme** … içerir" — payment on the same screen. | **S1-112** | **PARTIAL.** Screen-level payment data is the price snapshot only (`payment_amount`/`payment_currency` via `bookingDetail` L884-889; `payment_terms` from the rate plan L858). Real ledger rows exist per booking (`050_finance_ledger.sql:ledger_entries.booking_id` L17, indexed L25) but are read **only** in `server/finance-routes.ts` L38-39/L59-60 — no per-booking payment section in `bookingDetail` or any panel UI. | **NONE** for booking-level payment display. |
| 9 | "Tek rezervasyon ekranı … **iptal** … içerir" — cancellation on the same screen. | **S1-112** | **PARTIAL.** Routes exist: `POST /api/agency/bookings/:id/cancel` L935 (own booking, draft/pending/awaiting-credit only), `PATCH /api/backoffice/bookings/:id/status` L1020 with `CANCEL_NOT_ALLOWED` for non-platform roles L1025; UI buttons `web/app.js:cancel-button` L751 / status select L755. Missing: no cancellation reason field, no fee/penalty display at cancel time, no link from the booking screen to the reversing ledger entries the cancel trigger posts (`050_finance_ledger.sql:106-108`). | Cancel routes are in the tenant sweep `tests/server/tenant-404-booking.integration.test.ts:85-93` (J16, `POST /api/agency/bookings/:id/cancel`). **NONE** for reason/fee behaviour. |
| 10 | "Tek rezervasyon ekranı … **belgeler** … içerir" — documents on the same screen. | **S1-112** | **PARTIAL.** The only documents are the generated PDFs: voucher (`GET .../voucher` L1138/L1142) and proforma (`GET .../proforma` L1228/L1233), both wired as buttons in `web/app.js:bookingDetail` L736-737. There is **no per-booking document collection** (no `booking_documents` table in any migration) for uploads or supplier documents. | Voucher/proforma functional + tenant checks: `tenant-404-booking.integration.test.ts:75-81`, routes L85-93. **NONE** for a documents list. |
| 11 | "Tek rezervasyon ekranı … **notlar ve geçmişi** içerir" — notes and history on the same screen. | **S1-112** | **HISTORY BUILT, NOTES NOT BUILT.** History: single merged timeline `bookingDetail` L870-881 (`booking_status_history` UNION audited interventions, ordered). Notes: the **single scalar column** `bookings.operation_note` (L857; set at booking creation `web/app.js:1593-1657`) — no notes table, no note history, not editable after creation on the detail screen. | S1-112a/S1-112b (row 7) cover history. **NONE** for notes. |
| 12 | "Rezervasyonu devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir" — the four interventions need explicit per-user rights. | **S1-113** | **BUILT (enforcement).** `server/permissions.ts:canIntervene` L99-103 (fail-closed: operator role **and** an explicit `grants[action] === true`), `INTERVENTION_ACTIONS` L85, `INTERVENTION_SQL` L106 re-read per request; endpoint `POST /api/backoffice/bookings/:id/interventions` (`server/app.ts:1065`) → 403 `INTERVENTION_PERMISSION_REQUIRED` L1070-1071; grants table `078_booking_intervention_rights.sql:5-11`. **Hole:** nothing in `server/` ever INSERTs/UPDATEs that table — grants are DBA/test-fixture only (Step 1 fact 8). | `booking-intervention.integration.test.ts:92` (S1-113a refusal on all four actions). Grant-management itself: **NONE** (no route to manage it). |
| 13 | "… ve **audit'e kaydedilir**" — every intervention is audited. | **S1-113** | **BUILT.** In-transaction audit writes `server/app.ts:1082-1109`: `booking.taken_over` / `.price_corrected` / `.penalty_waived` / `.supplier_changed`, each with actor + real before/after (L1079-1080 note: empty `before` would hide the previous holder). Money path is exact-minor: `moneyMinor` L1059 with `MONEY_RE` ≤2 decimals L1057. | `:119` S1-113b (all four actions audited with actor and before/after), `:192` S1-113b2 (two-decimal rejection, exact minor units). |
| 14 | "… **gizli tedarikçi kimliği DMC'ye açılmaz**" — hidden supplier identity is never exposed to the DMC. | **S1-113** | **BUILT.** `server/app.ts:visibleBooking` L895-925: strips `supplier_agency_id`, `taken_over_by`, `penalty_waived_by` + `seller_legal_name`; on a marketplace sale also drops `contract_code`/`contract_name` when the hotel owner ≠ viewer's DMC; sanitises `before`/`after` inside history rows L905-913. Search never selects supplier columns (row 2). | `:240` S1-113c (DMC detail exposes no hidden supplier identity), S1-110b (search), S1-112b (history). |
| 15 | Acceptance: "**yetkisiz müdahale reddi**" + cross-tenant refusal on the intervention route. | **S1-113** | **PARTIAL.** Permission refusal BUILT (row 12). Cross-tenant: the endpoint scopes the booking via `backofficeScope` L963-966 (`404 BOOKING_NOT_FOUND` for out-of-scope, L1077) — correct, but the intervention route is **not** in the tenant-404 sweep `tests/server/tenant-404-booking.integration.test.ts:85-93` (routes list covers agency booking routes only). | Sweep covers `GET/cancel/submit/voucher/proforma` agency routes (J16). **NONE** named S1-113 for cross-tenant intervention. |

### Row summary

| Test ID | Status | What exists | Gap lines (→ step 3) |
| --- | --- | --- | --- |
| S1-110 | PARTIAL | scoped search API + 3 tests; bell/search UI shell | search box unwired (row 1), bell has no data source (row 3) |
| S1-111 | NOT BUILT | nothing | My Work + saved filters (row 4), column choice/deep link/second screen (row 5) |
| S1-112 | PARTIAL | detail API with guests/service/price/history + masking; cancel + PDF routes | payment section (row 8), cancel reason/fee (row 9), documents collection (row 10), notes (row 11), UI renders no history (row 7) |
| S1-113 | PARTIAL | fail-closed RBAC + audit + masking, 4 tests | no grant/revoke route or UI (row 12), intervention route missing from tenant sweep (row 15) |
| S1-114 | SEE R4 | `docs/analysis/R4_dashboard_csv.md` (merged) | nothing new here |

## Step 3 — gap list for the workers (what to build, with Given/When/Then)

Analysis only. Nothing below is written yet. Each block names the gap, the smallest shape that closes it,
and the test that proves it. Test naming follows the existing `S1-1NN <letter> <sentence>` convention so
`tests/ci/ci3-baseline.json` (a mutation list: `id`/`what`/`expect`/`tests`/`edits`) can name them.

**Ownership boundary.** `docs/BED4BOOK_IS_PLANI.md:22,24` splits S1.11 across three work items:
**U4** = S1-110 + S1-111 (bell, search, My Work, saved filters, column choice, deep links),
**U5** = S1-112 (single booking screen), **U6/R4** = S1-114 (dashboard + CSV). Gaps below are labelled with
the item that owns them so no test ID gets claimed twice. **S1-114 has no gap here** — it is fully covered
by G1…G7 of `docs/analysis/R4_dashboard_csv.md` (merged, PR #216); this doc only points at it.

**Migration note (do not pick numbers).** Highest file in `server/migrations/` at writing:
`080_dmc_signatures.sql`. Per `docs/analysis/O5_admin_gate.md:344`, migration **084** / M-ID **M79** is
reserved by O5 and the next free slot is **085 / M83**. `server/migrate.ts` applies `*.sql` in file-name
order, once each, SHA-pinned, so numbering gaps are normal and harmless. **G1, G5, G6, G10 and G11 need no
schema change.** G2, G3, G4, G7, G8 and G9 each want a new table or column — take whatever slots Claude
assigns, and prefer one migration per table over one per gap (G3 and G4 can share a user-preferences
migration; G8 and G9 are two tables but can ship as one file).

### G1 — S1-110 (U4): wire the header search box to `/api/search`
