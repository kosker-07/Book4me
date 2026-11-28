# EXPORT-MATRIX - every list/report screen, its format, columns, filters and masking

Task: #892 EXPORT-MATRIX. Docs only. Feeds #888 (REP-EXPORT-1, server export layer) and
#889 (UI-EXPORT-1, download buttons).

Base: `claude/clever-thompson-awnwcc` @ `5480c482` (checked 2026-11-26 01:15Z; the only
`server/`/`web/` change since `b1ff413d` is `web/owner-assistant.js` + `web/styles.css` from
#647, which this doc does not cite, and `server/migrations` is unchanged).

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` line 159-160 (S1.11, owner
decision 26 Nov 2026) and S1.2b line 45-51. The contract lines live on PR #881
(`docs/spec-owner-decisions-26nov`); base does not carry them yet. Quoted tasks below are
from that branch.

## 0. Owner decision, restated

> Her rapor ve her liste ekrani indirilebilir: rezervasyonlar, satis ve karlilik, acente
> karliligi, talep analizi, tedarikci performansi, hizmet raporlari, AI maliyeti, defter,
> bakiyeler, cari ekstre, kredi limitleri, CRM satis hatti ve vakalar, audit log, sorgu
> kayitlari ve sonradan eklenen her rapor. Bicimler: **Excel (.xlsx) ve CSV** her listede;
> **PDF** raporlarda ve belgelerde.
>
> Indirme ekrandaki filtreleri, siralamayi ve secili sutunlari aynen uygular; dosyada rapor
> adi, filtre ozeti, olusturma zamani ve kullanici yazar. Indirme ekranla **ayni tenant ve
> rol kapsamindadir**; maskeleme kurallari (S1-121, S1-073) ve kimlik gizligi dosyada da
> gecerlidir. Indirme departman sablonundaki **disa aktar** yetkisine baglidir (S1.2b) ve
> her indirme audit'e yazilir. Cok buyuk dosyalar arka planda hazirlanir.

Test IDs: **S1-115** (every list/report has Excel/CSV, PDF on reports; same rows as screen),
**S1-116** (same tenant/role scope and masking as screen; no foreign tenant row, no hidden
supplier identity, no net price or margin), **S1-117** (no export permission means no
download; every download is audited).

Three consequences for the build that the tables below make concrete:

1. Only **one list/report download** ships at base: `GET /api/reports/sales.csv`
   (`server/report-routes.ts:81`). The only other two files are the voucher and proforma PDFs
   (`server/app.ts:1439`, `:1529`), which are documents, not lists. Every other screen in
   Table A is a JSON list with no export path.
2. **The `export` action does not exist in code.** `MODULES`
   (`server/permissions.ts:7`) is
   `hotel, transfer, flight, tour, finance, reservations, reports, agent, crm` - no export
   verb. `department_permissions` (`server/migrations/073_permission_engine.sql:42-46`) is
   `(role, module)` only, with no action column. S1.2b step 2 asks for per-module actions
   (view/create/edit/approve/export), so this is a schema gap, not a wiring gap.
3. **No masking module exists at base.** `grep -rln "mask" server/` returns nothing. The
   helpers are on PR #469 (`feature/sec1-field-masking` @ `621fc320`, CONFLICTING): pure
   `maskEmail` / `maskPhone` / `maskDocument` / `maskDateOfBirth` / `maskGuestPii` in
   `server/masking.ts` (a **new file on that PR** - it does not exist at base), wired into
   `server/report-routes.ts` (`salesRows`, #469 head `:44`) and `server/app.ts` (#469 head:
   backoffice list `:1159`, sub-agency detail `:1099`). Those three line numbers are read on
   the #469 head, not on base. It is **not** wired into
   `server/crm-routes.ts`, so CRM contact columns stay raw (see section 4.3). Treat that PR
   as the S1-121 dependency for S1-116.

## 1. Format support per screen

| Format | Where the owner requires it | Built at base |
|---|---|---|
| CSV | every list and report | one route only (`sales.csv`) |
| XLSX | every list and report | nothing |
| PDF | reports and documents | voucher + proforma only (`bookingBase() + "/voucher"` / `"/proforma"`, `web/app.js:1358-1361`) |

There is no spreadsheet **writer** in the repo, but there is a hand-written **reader**:
`server/contract-import/excel-reader.ts:4` `zipMember` plus `server/contract-import/grid-reader.ts`
inflate a real `.xlsx` (zip + deflate, zero dependencies; `package.json:21-25` is express +
pdfkit + pg only). So XLSX output does not need a new dependency - the same `PK`/deflate
approach can write a sheet, and the existing reader is the regression test for it. The single
CSV writer is a five-line helper (`server/report-routes.ts:76-80`, `csvCell` also strips
leading `=+-@` so a hotel name cannot become a formula). S1-115 still needs the shared
download envelope - that is #888, not a UI task.

The client already has the one primitive the UI needs: `download(url, name)`
(`web/service.js:157-182`) fetches with `X-Requested-With: bed4book`, same-origin
credentials, turns a non-2xx body into `e.code = data.error`, then saves a blob. Three call
sites today: the dashboard sales CSV (`web/app.js:945`), the reports screen CSV
(`web/reports.js:18`) and the voucher/proforma PDFs (`web/app.js:1360`, inside `pdf()` at `:1358`).

## 2. Table A - screens x formats x columns x filters x masking

`Fmt` = formats required. `Cols` = columns the screen renders today (the set the file must
reproduce). `Filters` = the screen's filter state that must carry into the file. `Mask` =
fields that S1-116 requires masked in the file (and S1-073 for the marketplace rules).

| # | Screen (TR label) | UI | Base endpoint | Fmt | Cols (screen) | Filters | Mask |
|---|---|---|---|---|---|---|---|
| A1 | Rezervasyon kayitlari (alt acente) | `web/app.js:1064` (`bookingBase()` `:173`) | `app.ts:992` | CSV+XLSX | booking_no, hotel_name, check_in, check_out, status, total, currency, created_at | none (server ignores filters) | none selected; keep guest PII out of the file |
| A2 | Rezervasyon kayitlari (back office) | `web/app.js:1064` via `bookingBase()` `:173` | `app.ts:1143` | CSV+XLSX | booking_no, status, check_in, check_out, total, currency, created_at, hotel_name, agency_name | status, from, to | agency_name hidden for foreign agency; guest PII |
| A3 | Otellerim | `web/app.js:2600` | `app.ts:1169` | CSV+XLSX | name, location, category, status, owner_agency_name | none | owner identity (S1.1) |
| A4 | Acenteler | `web/app.js:3394` | `admin-routes.ts:648` | CSV+XLSX | name, type, parent_agency_name, active, suspension_reason, suspended_at, marketplace_markup_percent, platform_fee_percent | none | markup/fee of a foreign agency (server already NULLs them) |
| A5 | Kullanicilar (Acenteler tab) | `web/app.js:3410` | `admin-routes.ts:728` | CSV+XLSX | id, email, role, active + agency name (the API returns `agency_id` only; the screen resolves the name client-side from `/api/admin/agencies`, `web/app.js:3420`) | none | email is staff PII |
| A6 | Sorgu kayitlari | `web/query-log.js` | `query-log.ts:78` | CSV+XLSX | query_log row (see B6) | from, to, actorKind, zeroResult, limit/offset | agency_id of a foreign tenant |
| A7 | Satis raporu | `web/reports.js:16-18`, `web/app.js:945` | `report-routes.ts:66` (JSON), `:81` (CSV) | CSV+XLSX+PDF | booking_no, status, check_in, check_out, room_count, hotel_name, seller, buyer, total, currency, total_eur, created_at | from, to, status, hotelId, compare | seller/buyer identity, total_eur for foreign rows |
| A8 | Defter (ledger) | `web/finance.js:43,54` | `finance-routes.ts:33` | CSV+XLSX | date, booking_no, description, party_name, debit, credit | from, to, party | party identity of a foreign tenant |
| A9 | Bakiyeler | `web/finance.js:43,47` | `finance-routes.ts:53` | CSV+XLSX | party_name, currency, debit, credit, balance | party | party identity |
| A10 | Audit log | none in `web/` | `audit-read-routes.ts:31` (operator), `:32` (DMC), `:33` (agency) | CSV+XLSX | created_at, actor_id, agency_id, action, entity_type, entity_id, target_agency_id, before, after | from, to, actor, action, entity | `before`/`after` JSON may hold PII; support rows must not appear |
| A11 | CRM satis hatti | none in `web/` | `crm/pipeline.ts:94` | CSV+XLSX | stage, agency, contact, value, currency, stage_since, stalled (see B14) | none (operator sees all) | contact PII |
| A12 | CRM hatirlatici kurallari | none | `crm-routes.ts:32` | CSV+XLSX | trigger, daysBefore, active, created_at | none | none |
| A13 | AI ajanlari / kosular / onaylar | `web/ai-center.js:199/226/90` | `ai/center-routes.ts:29/91/60` | CSV+XLSX | agent id, name, enabled, model, daily_token_budget, tokens_today, last_run_* | state=pending (approvals) | none |
| A14 | AI maliyeti | none | **no route** (`server/ai/cost.ts:40` `listAiCosts` only) | CSV+XLSX+PDF | function, model, tokens, cost_eur | scope (operator only) | none |
| A15 | Alt acentelerim | `web/dmc-panel.js:21` | `dmc-routes.ts:14` | CSV+XLSX | id, name, active, parent_agency_id, can_load_products, credit_limit_eur (no markup column) | search | none |
| A16 | Kredi onaylari | `web/dmc-panel.js:49` | `app.ts:931` | CSV+XLSX | id, booking_no, check_in, check_out, total, currency, created_at, hotel_name, agency_name | none | none |
| A17 | Kredi limitleri | none | **no list route** (limit read/written via `dmc-routes.ts:84`) | CSV+XLSX | agency, credit_limit_eur, used, available | none | none |
| A18 | Dagitim kurallari | `web/app.js:176,209` | `distribution-routes.ts:38` | CSV+XLSX | supplier, hotel, date range, rule | none | supplier identity |
| A19 | Pazar gruplari | `web/app.js:3247` (inside contract detail; no standalone list) | `contract-routes.ts:208` | CSV+XLSX | market group, agencies | none | none |
| A20 | Cari ekstre (statement) | none | **no route** | CSV+XLSX+PDF | agency, period, opening, movements, closing | from, to, party | party identity |
| A21 | Acente karliligi / talep analizi / tedarikci performansi / hizmet raporlari | none | **no route** | CSV+XLSX+PDF | to be defined by #888 | to be defined | margin/net price must not appear (S1.1) |
| A22 | Contract import preview | `web/contract-import.js:10,38` | `contract-import-routes.ts:40` (POST) | CSV+XLSX | hotel, region, concept, currency, rooms, nights, price range, warnings | file-implied | none |

Notes on Table A:

- A1 and A2 are the same screen with a different base path: `bookingBase()` picks
  `/api/agency/bookings` for a sub-agency and `/api/backoffice/bookings` otherwise
  (`web/app.js:1062-1064`). A1 accepts **no** filters server-side
  (`app.ts:992-998`: fixed `LIMIT 500`, no WHERE beyond `agency_id`); A2 does
  (`bookingListFilters`, `app.ts:1135-1141`). S1-115 says "the file matches the screen" - for
  A1 that is trivially true, for A2 the three filters must be forwarded.
- A7 has two server shapes: `?compare=1` returns `{current, previous, delta}`
  (`report-routes.ts:71-73`). A CSV of a comparison needs a decision (#888): three sheets,
  or two with a delta column. Same for A8/A9 which the UI requests together
  (`web/finance.js:42-43`) but shows as two tables.
- A10 `before`/`after` are `jsonb` (`server/migrations/004_audit_extension.sql:4-10`). A CSV
  cell of raw JSON is unreadable; #888 should flatten to `before.<key>` or ship the JSON as
  one escaped cell. Say which, do not leave it to the UI.
- A14 cannot be exported today because the route does not exist. `listAiCosts` throws
  `OPERATOR_ONLY` for a DMC scope (`server/ai/cost.ts`), so the file for a DMC is empty by
  rule, not by bug.
- A16 is a *queue*, not a list: rows leave when the DMC approves or rejects
  (`app.ts:942`/`:976`). It is still a list screen for S1-115.
- A22 is a POST that takes the uploaded file as a raw octet-stream body
  (`contract-import-routes.ts:40`, client side `web/contract-import.js:10-16`, 10 MB limit), so
  it has no list-plus-filters state to replay. Exporting the preview means exporting the parsed
  result the screen already holds in memory, so a client-side CSV of `hotels[]` needs no #888
  route. Say so explicitly, or the export layer will try to serialise an upload.

## 3. Table B - existing server endpoint per screen, `file:line`, cap/paging

"Caps" = hard server limits. Every route below is a `SELECT`; **none of them streams**, and
none sets `Content-Disposition` except the sales CSV.

| # | Endpoint | Declared at | SQL at | Roles | Cap / paging |
|---|---|---|---|---|---|
| B1 | `GET /api/agency/bookings` | `server/app.ts:992` | `:994-997` | `sub_agency` + `requireAgency` | `LIMIT 500`, no paging |
| B2 | `GET /api/backoffice/bookings` | `server/app.ts:1143` | `:1147-1155` | `...backoffice` | `LIMIT 500`, no paging; filters status/from/to |
| B3 | `GET /api/backoffice/hotels` | `server/app.ts:1169` | `:1172-1176` | `...backoffice` | `LIMIT 1000`, no paging |
| B4 | `GET /api/admin/agencies` | `server/admin-routes.ts:648` | `:650-658` | `...supportManagers` | none (whole scope) |
| B5 | `GET /api/admin/users` | `server/admin-routes.ts:728` | `:730-734` | `...managers` | none |
| B6 | `GET /api/admin/query-log` | `server/query-log.ts:78` | `:69` `listQueryLog` | `system_admin` | `limit` 1..100 default 50, `offset`; returns `{items,total}` |
| B7 | `GET /api/reports/sales` | `server/report-routes.ts:66` | `:27-40` `salesRows` | `...supportManagers` | `MAX_ROWS = 5000` (`:14`), `413 REPORT_TOO_LARGE` at `:41` |
| B8 | `GET /api/reports/sales.csv` | `server/report-routes.ts:81` | same `salesRows` | `...supportManagers` | same 5000 cap; 12 fixed columns (`:83`) |
| B9 | `GET /api/finance/ledger` | `server/finance-routes.ts:33` | `:35-40` | `...managers` | none (whole scope) |
| B10 | `GET /api/finance/balances` | `server/finance-routes.ts:53` | `:55-60` | `...managers` | none |
| B11 | `GET /api/admin/audit` | `server/audit-read-routes.ts:31` | shared `get("operator")` `:9-29` | `system_admin`, `back_office` | `limit` 1..100, `offset` <= 1e6, `{items,total}` |
| B12 | `GET /api/dmc/audit` | `server/audit-read-routes.ts:32` | same `get("dmc")` | `master_agency` | same |
| B13 | `GET /api/agency/audit` | `server/audit-read-routes.ts:33` | same `get("agency")` | `sub_agency` | same |
| B14 | `GET /api/crm/opportunities` | `server/crm/pipeline.ts:94` | `:51` `ITEM_SQL`, list SQL `:101` | `master_agency`, `system_admin`, `back_office` | none (operator: all rows) |
| B15 | `GET /api/crm/reminder-rules` | `server/crm-routes.ts:32` | `:33-35` | operator + `master_agency` | none |
| B16 | `GET /api/ai/agents` | `server/ai/center-routes.ts:29` | `:31-40` | `system_admin`, `back_office` | none |
| B17 | `GET /api/ai/runs` | `server/ai/center-routes.ts:91` | in handler | same | `limit` query, UI uses 100 (`web/ai-center.js:226`) |
| B18 | `GET /api/ai/approvals` | `server/ai/center-routes.ts:60` | in handler | same | `state` filter, no cap |
| B19 | `GET /api/dmc/subagencies` | `server/dmc-routes.ts:14` | `:16-18` | `master_agency` + `authenticateSupport` | none; `search` ILIKE filter |
| B20 | `GET /api/dmc/credit-approvals` | `server/app.ts:931` | `:933-937` | `master_agency` + `requireAgency` | none |
| B21 | `GET /api/admin/distribution-rules` | `server/distribution-routes.ts:38` | `:39` `RULE_SQL` | `...operators` | none |
| B22 | `GET /api/admin/market-groups` | `server/contract-routes.ts:208` | in handler | `...managers` | none |
| B23 | `POST /api/contracts/import/preview` | `server/contract-import-routes.ts:40` | `grid-reader.ts:228` | `...managers` | 10 MB body, no paging (upload, not a list) |

Reusable facts for #888:

- **Paging exists in exactly three places**: `query-log` (offset), the three audit routes
  (offset + total), and `ai/runs` (limit). Every other list is a truncating `LIMIT` with no
  total, so an export cannot prove "same rows as the screen" once the cap is hit. S1-115
  wants equality, so the export must re-run the **same** SQL with the same scope and either
  raise or stream past 500/1000/5000.
- **Sales CSV is the only file route and it is the pattern to copy**: same
  `salesRows(req, filters(req.query))` call as the JSON view (`:82` vs `:70`), so filters
  cannot drift between screen and file. #888 should expose `<list>.csv` next to each JSON
  route rather than build a generic exporter that re-implements the WHERE clause.
- `csvCell` (`server/report-routes.ts:76-80`, used at `:84`) is the only injection guard in
  the repo. A new
  XLSX writer must keep the same `=+-@` prefix rule.
- The scope for each route is computed **inside** the handler from `req.auth` (for example
  `backofficeScope(req)` at `app.ts:1145`, `scopeOf(req)` in `finance-routes.ts`, the
  hard-coded `scopeSql` in `audit-read-routes.ts:25-27`). An export route must call the same
  helper, never accept a scope parameter. This is what makes S1-116 cheap: no new
  authorisation code, only reuse.
- `audit-read-routes.ts:9` recomputes scope **before** pagination and the comment at `:2`
  says filters cannot widen it. Any audit export inherits that guarantee for free.

### 3.1 Row-cap proposal per screen (answers step 3 "must paging be lifted?")

The screen caps stay as they are. Every export route gets its **own** cap, set by how fast the
underlying table grows and whether the row shape is narrow enough to stream. Three tiers:

| Tier | Cap | Mechanism | Why this number |
|---|---|---|---|
| T1 narrow, bounded | **5,000 rows** | synchronous stream (same as `MAX_ROWS`, `report-routes.ts:14`) | matches the only cap the owner already accepts; a year of one agency's sales is far below it |
| T2 high-volume, still narrow | **50,000 rows** | synchronous stream with `LIMIT 50001` probe -> `413` above the cap | ledger/audit/query-log grow with time; 50k x ~120 B is ~6 MB, still one response |
| T3 unbounded | **no cap** | background job, notify when ready (S1-115 last sentence) | cari ekstre, audit for a long period, any future report; a cap would silently truncate, which breaks S1-115 |

| # | Screen | Base cap today | Tier | Export cap | Paging today in the screen |
|---|---|---|---|---|---|
| A1 | Rezervasyon (alt acente) | 500 (`app.ts:997`) | T1 | 5,000 | none |
| A2 | Rezervasyon (back office) | 500 (`app.ts:1147-1155`) | T1 | 5,000 | none |
| A3 | Otellerim | 1,000 (`app.ts:1176`) | T1 | 5,000 | none |
| A4 | Acenteler | none (`admin-routes.ts:650-658`) | T1 | 5,000 | none |
| A5 | Kullanicilar | none (`admin-routes.ts:730-734`) | T1 | 5,000 | none |
| A6 | Sorgu kayitlari | limit 100 / offset (`query-log.ts:69`) | T2 | 50,000 | yes (offset) |
| A7 | Satis raporu | 5,000 (`report-routes.ts:14`, `:41`) | T1 | 5,000 (unchanged) | none |
| A8 | Defter | 5,000 (`finance-routes.ts:42`) | T2 | 50,000 (lifts the 5,000) | none |
| A9 | Bakiyeler | none, grouped (`finance-routes.ts:55-60`) | T1 | 5,000 | none |
| A10 | Audit log | limit 100 / offset (`audit-read-routes.ts:11-12`) | T3 | none (job) | yes (offset) |
| A11 | CRM satis hatti | none (`crm/pipeline.ts:101`) | T1 | 5,000 | none |
| A12 | CRM hatirlatici kurallari | none (`crm-routes.ts:33-35`) | T1 | 5,000 | none |
| A13 | AI ajanlari / kosular / onaylar | 100 runs (`ai/center-routes.ts:97`), 100 approvals (`:66`) | T2 | 50,000 (runs only; agents and approvals stay T1) | runs: limit 1..100 |
| A14 | AI maliyeti | no route | T1 | 5,000 | n/a |
| A15 | Alt acentelerim | none (`dmc-routes.ts:16-18`) | T1 | 5,000 | none |
| A16 | Kredi onaylari | none (`app.ts:933-937`) | T1 | 5,000 | none |
| A17 | Kredi limitleri | no list route | T1 | 5,000 | n/a |
| A18 | Dagitim kurallari | none (`distribution-routes.ts:39`) | T1 | 5,000 | none |
| A19 | Pazar gruplari | none (`contract-routes.ts:208`) | T1 | 5,000 | none |
| A20 | Cari ekstre | no route | T3 | none (job) | n/a |
| A21 | Karlilik / talep / tedarikci performansi | no route | T3 | none (job) | n/a |
| A22 | Contract import preview | 10 MB body (`contract-import-routes.ts:40`) | T1 | 5,000 | client-side result, no route |

Two rules that keep the proposal cheap for #888:

- **The export cap must never be lower than the screen cap.** If a screen shows 1,000 rows and the
  file stops at 500, S1-115 fails silently. So each tier above starts at or above the screen cap.
- **A `413` must name the cap and the tier**, e.g. `EXPORT_TOO_LARGE:5000`, so #889 can offer the
  background job instead of a dead button. `REPORT_TOO_LARGE` (`report-routes.ts:41`) is the
  existing spelling for T1; keep the same prefix and add the number.

## 4. Table C - audit fields and export permission per role (S1.2b)

### 4.1 What an export must write to `audit_logs`

Columns at base: `id, actor_id, agency_id, action, entity_type, entity_id, created_at`
(`server/migrations/001_initial.sql:114`), plus
`target_agency_id, before, after, ip, user_agent, request_id`
(`server/migrations/004_audit_extension.sql:4-10`). The table is append-only by trigger
(`004:15-21`). Index on `(agency_id, created_at DESC)` (`001:123`).

The single write helper is `audit(client, actorId, agencyId, action, entityType, entityId,
detail)` (`server/http.ts:161-173`); it fills `ip`, `user_agent`, `request_id` from
`currentContext()`, and moves support-session rows out of the tenant scope
(`:164-165`, `:169`).

Proposed shape for S1-117 (one row per download, no schema change needed - everything fits
in the existing columns):

| Field | Value for an export |
|---|---|
| `action` | `export.<screen-id>`, e.g. `export.sales`, `export.bookings`, `export.audit` |
| `entity_type` | the listed entity, e.g. `booking`, `ledger_entry`, `audit_log` |
| `entity_id` | the request/session id or the file id once async files exist |
| `after` | `{format, filters, columns, rowCount, reportName}` - the file envelope the owner asks for |
| `before` | `null` (nothing existed before a read) |
| `target_agency_id` | set when an operator exports **another** agency's data |

`rowCount` in `after` is the cheap proof that the file matched the screen (S1-115), and
`filters`/`columns` are the same values the doc header must print.

Gap: nothing writes `export.*` today, and there is no `export` verb in `MODULES` or in
`department_permissions`. S1-117 therefore needs (a) the action column from S1.2b step 2 and
(b) one `audit()` call in the export handler.

### 4.2 Export permission per role

S1.2b step 2: each department has a per-module action template `view, create, edit, approve,
export`, edited on Management -> Users and permissions. S1.2b step 3: a per-user row can add
or remove one of those; **removal wins**. Step 4: the check runs on every request, never
cached. S1.2b step 6: the DMC uses the same model with the S1.3 departments.

So the matrix is `department x module -> export allowed`, and the roles in the code today are
only four (`server/permissions.ts` `TOGGLE_GATED` at `:43`, roles seeded at
`073_permission_engine.sql:42-46`: `master_agency` 7 modules, `sub_agency` 2).

| Role | Relevant screens (Table A) | Export now | Export after S1.2b |
|---|---|---|---|
| `system_admin` (owner) | all rows | sales CSV only (A7) | every screen; full departments by S1.2b step 1 |
| `back_office` (operator staff) | A2, A3, A4, A7, A8, A9, A10, A11, A13 | sales CSV only | per department template; A10 audit export needs Management or a department with `export` on `audit` |
| `master_agency` (DMC admin) | A1, A4, A8, A9, A12, A14 (empty by rule), A15, A16 | none (A1 has no CSV route) | own scope only; S1.2b step 6 maps S1.3 departments onto the same template |
| `sub_agency` | A1 | none | own bookings only; `contract_services` + package + toggle must all allow the module first |

Two rules the table must not lose:

- **Scope does not ride on the export permission.** A user with `export` on `reports` still
  gets only the rows the screen showed (S1-116). `export` decides *whether*, the handler's
  scope helper decides *which rows*.
- **Absent permission means no file, not an empty file.** S1-117 says "indiremez". The
  handler should answer `403 EXPORT_NOT_ALLOWED` before running the query, so the audit row
  records an attempt only if #888 chooses to audit denials too. Recommendation: audit
  successes only, and log denials through the normal request log - the spec asks for "her
  indirme audit'e yazilir", i.e. per download, not per refusal.

### 4.3 Masking matrix per role (answers step 2 "what masking per role")

The mask is decided by **three** independent rules. A file must apply all three; missing one
is the S1-116 failure mode. `F` = full value, `M` = masked, `-` = field absent from that
screen, `n/a` = viewer cannot reach the screen (403 before any row).

| Field group | Rule source | `system_admin` | `back_office` | `master_agency` | `sub_agency` |
|---|---|---|---|---|---|
| guest e-mail / phone in a **list** (A2, A7) | S1-121a, S1-121b | M | M | M | M |
| guest e-mail / phone on **detail** | S1-121c, S1-121d | F | F | F for own hierarchy, M for a sub's booking | M (even own booking) |
| guest document no. / date of birth | S1-121 helpers exist, **no column at base** | - | - | - | - |
| guest first / last name | not masked by any rule | F | F | F | F |
| seller identity (A7 `seller`) | S1.8 `S1-070`, `S1-073` | F | F | `Own hotel` or `Marketplace` | `Own hotel` or `Marketplace` |
| buyer identity (A7 `buyer`) | S1-073 | F | F | own hierarchy name, else `Marketplace` | own name only |
| `net`, `margin`, `markup`, `platform_fee`, `supplier*` | S1.8 `S1-070` | F | F | own numeric only (`marketplace_markup_percent`, `platform_fee_percent`) | - |
| `total_eur` on a foreign row (A7) | S1-073 | F | F | null when the row is not own-hierarchy | null |
| actor identity on A10 `before`/`after` | S1-112, S1-113 | F | F | actor stripped, supplier never present | actor stripped |
| support-session rows (A10) | S1-063, `http.ts:164-169` | excluded from tenant scope | excluded | excluded | excluded |
| AI cost per function (A14) | `server/ai/cost.ts` `OPERATOR_ONLY` | F | F | n/a (`403`) | n/a |
| staff e-mail (A5) | not a spec rule, an owner decision | F | F | n/a | n/a |
| party identity on A8/A9/A20 | S1-116 tenant scope | F | F | own hierarchy only | own agency only |

On the #469 head only **A2** and **A7** select guest contact columns at all: the backoffice
list adds `b.guest_email, b.guest_phone` to its `SELECT` and then masks them (`app.ts:1151`,
`:1159`), and `salesRows` masks the pair it already selects (`report-routes.ts:44`). The
sub-agency list (**A1**) never selects them, at base or on #469, so its mask column is
"absent, not masked" - the S1-121a2 case in `tests/server/masking.integration.test.ts`
passes because the columns are missing, not because a mask ran. A1's file must therefore keep
them out, not mask them.

What the export layer may assume, and what it must not:

- **Do not write masking into the export handler.** #888 should call the *same* row function
  the screen calls, and that function returns masked values once #469 lands: on the PR #469
  head `report-routes.ts:44` maps every row through `maskEmail`/`maskPhone`, `app.ts:1159`
  does the same for the backoffice list, and `app.ts:1099` masks the sub-agency detail. Those
  three line numbers are the **#469 head**, not base - at base the rows are raw. A second
  mask step in the CSV writer would double-mask and, because the helpers are idempotent,
  look correct in tests while diverging from the screen.
- **`maskDocument` / `maskDateOfBirth` are unused at base.** `booking_guests`
  (`006_contracts_nationality.sql:150-161`) stores `first_name, last_name, guest_type, age,
  nationality, is_lead` - no passport number and no birth date. So no screen can leak them
  today. #888 must still call `maskGuestPii` rather than the four helpers, so the day a
  document column arrives the file masks it without a second change.
- **CRM (A11) has no masking on PR #469.** `server/crm-routes.ts` does not import
  `masking.ts`, and `publicItem` (`crm/pipeline.ts:64-74`) returns the contact columns as
  stored. So an A11 export ships contact PII for every role that can read CRM. That is a
  pre-existing gap, not an export bug: #889's A11 button must wait for the same decision as
  the screen, and #888 should not add a file-only mask that the screen does not apply.
- **A5 staff e-mail is not covered by S1-121.** S1-121 names the guest, not the staff user.
  Recommendation: no mask in the file, because the screen shows the full address to the same
  role; masking only the file would make the export disagree with the screen, which S1-115
  forbids.

## 5. Ordering and open questions for #888 / #889

1. **Shared envelope first** (#888): file name, header block (report name, filter summary,
   generated at, user), then rows. Both formats read the same envelope, so the UI never
   formats a header itself.
2. **Then one `.csv` route per list**, copying the `sales.csv` pattern (reuse the handler's
   own row function). Do not build a generic exporter that re-derives the WHERE clause - it
   would silently lose `backofficeScope`, `scopeOf` and the audit `scopeSql`.
3. **Then XLSX** (reuse the `PK`/deflate approach the reader already proves, per section 1;
   no new package) and **PDF for reports only** (extend the existing voucher/proforma PDF
   path, not a second library).
4. **Then the `export` action** in the permission schema (S1.2b step 2) and the `audit()`
   call in each export handler (S1-117).
5. **Then the buttons** (#889) on the screens in Table A that have a UI today: A1, A2, A3,
   A4, A5, A6, A7, A8, A9, A13, A15, A16, A18, A22. A19 can take a button inside the
   contract-detail editor. The other seven (A10, A11, A12, A14, A17, A20, A21) have no UI at
   base, so a download button there is blocked on the screen, not on the export layer.

Open questions, each needs one answer before #888 starts:

- **Async threshold.** S1-115 says "cok buyuk dosyalar arka planda hazirlanir". Pick a row
  count (5000 matches `MAX_ROWS`, so a file above 5000 rows is already the report cap) and
  decide whether the job result is a stored file or a re-run link. There is no job queue at
  base for files - `server/booking-reminders.ts` and the CRM workers are the only cron
  style workers.
- **A7 `?compare=1` shape** (section 2, note 2).
- **A10 `before`/`after` flattening** (section 2, note 3).
- **A1 filters.** Should the sub-agency booking list gain status/date filters (and the CSV
  follow), or does it stay "last 500"? The screen currently shows no filter bar for a
  sub-agency; S1-115 only requires the file to match the screen, so "no filters" is valid
  but weak.
- **Masking wiring.** S1-116 cannot be met until PR #469 lands; decide whether #888 waits or
  ships the export layer with a `maskGuestPii` import stub.

## 6. Evidence

| Claim | Where |
|---|---|
| exactly three download routes exist, one of them a list | `server/report-routes.ts:85` (sales CSV), `server/app.ts:1439` (voucher PDF), `:1529` (proforma PDF) - `grep -rn 'Content-Disposition' server/` = 3 |
| client download primitive | `web/service.js:157-182`; callers `web/app.js:945`, `web/app.js:1360` (voucher/proforma), `web/reports.js:18` |
| no export verb in permissions | `server/permissions.ts:7`, `:43`; `server/migrations/073_permission_engine.sql:42-46` |
| no masking module at base | `grep -rln "mask" server/` = 0; the whole module (`server/masking.ts`) is a new file on PR #469 head and does not exist at base |
| XLSX read path already exists, write path does not | `server/contract-import/excel-reader.ts:4,29`; `server/contract-import/grid-reader.ts:228`; `package.json:21-25` |
| audit schema and append-only | `server/migrations/001_initial.sql:114`, `:123`; `004_audit_extension.sql:4-21` |
| audit write helper | `server/http.ts:161-173` |
| audit scope fixed before paging | `server/audit-read-routes.ts:2`, `:25-27` |
| list caps 500 / 1000 / 5000 / 100 | `server/app.ts:997`, `:1155` (500); `:1176` (1000); `server/report-routes.ts:14` (5000); `server/finance-routes.ts:42` (5000); `server/ai/center-routes.ts:93`, `:97` (100) |
| paging only on query-log, audit, ai runs | `server/query-log.ts:69-71`; `server/audit-read-routes.ts:11-12`; `server/ai/center-routes.ts:93` |
| CSV injection guard | `server/report-routes.ts:76-80` (`csvCell`), used at `:84` |
| masking wired to the list rows | PR #469 head only: `server/report-routes.ts:44` (`salesRows` map), `server/app.ts:1159` (backoffice list), `server/app.ts:1099` (sub-agency detail); 0 hits at base |
| CRM contact columns are NOT masked on PR #469 | `server/crm-routes.ts:1-10` (no `masking` import); `server/crm/pipeline.ts:64-74` (`publicItem`) |
| guest table has no document number or birth date | `server/migrations/006_contracts_nationality.sql:150-161` |
| `department_permissions` is (role, module) only | `server/migrations/073_permission_engine.sql:42-46` |
| spec text (owner decision) | PR #881 `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:159-160`, S1.2b `:45-51` |

Counts: **22 screens** in Table A - **14 standalone list views** at base (A1-A9, A13, A15,
A16, A18, A22), **1 embedded** (A19, inside the contract-detail editor) and **7 with no UI**
(A10, A11, A12, A14, A17, A20, A21). Table B has **23 endpoints** (1 file route, 1 an upload
rather than a list). Table C covers **4 roles** in code today: `system_admin`, `back_office`,
`master_agency`, `sub_agency`.

At a glance, the work #888 inherits:

| | Count | Which |
|---|---|---|
| Formats required by the owner | CSV + XLSX on all 22, PDF on the report/doc ones | `S1-115` |
| Built exports at base | **1** list route (A7 CSV) + 2 document PDFs | section 1 |
| Screens with a readable list route | **17** of 22 | Table B |
| Screens that need a new `.csv` route | **16** (the 17 above, minus A7 which already ships one) | Table B |
| Screens with no server list route at all | **5** (A14, A17, A20, A21 - A21 is 4 reports in one row - and A22, which is an upload) | Table A |
| Screens with no UI at base (button blocked on screen, not on export) | **7** (A10, A11, A12, A14, A17, A20, A21) | section 5, item 5 |
| Existing paging to preserve | query-log, 3 audit routes, AI runs | section 3 |
| Injection guard to reuse | `csvCell` (`report-routes.ts:76-80`) | section 3 |
| Masking dependency before S1-116 can be met | PR #469 (`server/masking.ts`), and it does not cover CRM | section 4.3 |
