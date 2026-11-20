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

Steps 2 (mapping table) and 3 (gaps G1…Gn, build order, questions) follow in later runs.
