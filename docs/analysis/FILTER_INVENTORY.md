# FILTER INVENTORY - list and report endpoints vs the department filter panel

Task #1209. Docs only. Base `claude/clever-thompson-awnwcc` @ `8b5858ba`.
Counterpart: #1207 section E (one shared list-filter component). Related code work: UI-DEPT-2.

## 1. Why this table exists

The owner asked for a filter panel on every department list and report (27 Nov 2026).
Spec S1.11 (line 153) requires it: **S1-111** kayitli filtreler / kayitli raporlar / sutun
secimi on all panels (IDs line 157), and **S1-115** (line 159-160) download applies the on-screen
filters, sort and selected columns unchanged, in Excel (.xlsx) and CSV for every list and PDF for
reports. So the panel is the precondition for the download requirement, not a separate wish.

Before a panel can be built, the server must accept the parameters the panel will send.
This table answers one question per endpoint: **does the server filter, or is the panel a
client-side filter over an already-truncated array?**

Scope rule from #1207 E3: where an endpoint has no parameter, the panel still ships the field
but marks it "server filter missing", and the gap becomes a server task. Never filter only on
the client for lists over 500 rows.

## 2. Facts that shape the whole inventory

| # | Fact | Evidence |
|---|---|---|
| F1 | Only the hotel search has a filter panel today (`createFilterPanel`) | #730; `web/app.js` search screen |
| F2 | Booking lists already share one filter model, `{status, from, to}`, validated before SQL | `server/app.ts:1146` `bookingListFilters`, used by `:1154`; `:1003` accepts no filters |
| F3 | Report filters are the widest set on base: `{from, to, status, hotelId}` plus `compare=1` | `server/report-routes.ts:17` `filters`, `:66` JSON, `:81` CSV |
| F4 | Transfer and tour have **zero** server files on base, so their boards have no endpoint at all | `git ls-tree -r <base> server \| grep -ciE "transfer\|tour"` = 0 |
| F5 | Package search (S1.16) has no backend on base; the tab is a stub | `web/app.js:1942` writes "Paket arama servisi bagli degil" |
| F6 | Lists that look unfiltered are hard-capped, so a client-side filter silently hides rows | `LIMIT 100` `contract-import-routes.ts:67`; `LIMIT 1000` `app.ts:1187`, `admin-routes.ts:556`; `LIMIT 200` `mail-routes.ts:54`; `LIMIT 5000` `finance-routes.ts:42`, statement `:80` |
| F7 | Role scope is always applied before filters, never instead of them | `backofficeScope` `app.ts:1156`; `scopeOf` `finance-routes.ts:34`; `scope` `mail-routes.ts:39` |
| F8 | Download exists on base only for the sales report | `server/report-routes.ts:81` `/api/reports/sales.csv`; no CSV route for bookings, hotels, ledger, audit, query log |

## 3. The inventory

Every row is a `GET` list or report endpoint that a department screen reads. "Available" is
what the server accepts **today**, read from the handler. "Owner-needed" is the field set that
#1207 E2 assigns to that screen. "Gap" is what a server task must add.

### 3.1 Reservations

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/agency/bookings` | `server/app.ts:1003` | Agency reservations (`web/app.js:184` `bookingBase`) | **none**; last 500 rows, newest first (`app.ts:1008`) | date type (booking/check-in/check-out), status, agency, hotel, region, supplier, payment state | whole filter set; list is truncated at 500 with no paging |
| `GET /api/backoffice/bookings` | `server/app.ts:1154` | Operator reservations | `status`, `from`, `to` (`:1146`, six statuses `:1144`) | + agency, hotel, region, supplier, payment state, date type | agency / hotel / region / supplier / payment state; date is `created_at`-style range only, no date-type switch |
| `GET /api/agency/bookings/:id` | `server/app.ts:1111` | Booking detail | n/a (single row) | none | not a list |
| `GET /api/backoffice/bookings/:id` | `server/app.ts:1171` | Booking detail | n/a | none | not a list |
| `GET /api/search` | `server/workspace-routes.ts:24` | Global search box | `q` (2..120 chars), `limit` (1..50) | none (it is the global search, not a list) | not a list; keep out of the panel |

### 3.2 Hotels / products

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/admin/hotels` | `server/admin-routes.ts:101` | Hotel loading (`web/app.js:2801`) | **none**; scope only, `ORDER BY h.name` | region, stars, owner type, active/passive, open-for-sale target, contract validity, stop-sale active | every field; also no `active`/`status` param although `h.status` is selected at `:103` |
| `GET /api/backoffice/hotels` | `server/app.ts:1180` | Hotel list (`web/app.js:200`) | **none**; `LIMIT 1000` (`:1187`) | same as above | every field; `h.status`/`h.category` are returned but not filterable |
| `GET /api/agency/hotels` | `server/app.ts:225` | Sub-agency hotel picker | **none**; `effective_agency_sales($1)` + `h.status='active'` only | region, stars (picker) | low priority: picker is deliberately narrow; add `q` and region only |
| `GET /api/backoffice/hotels/:id/rooms` | `server/app.ts:1194` | Room list per hotel | none (path param only) | none (single hotel) | not a list |
| `GET /api/admin/hotels/:id/special-offers` | `server/admin-routes.ts:406` | Special offers tab | none (path param only) | date window | no `from`/`to`; offers are read by `s.hotel_id` only |
| `GET /api/admin/rate-plans/:id/calendar` | `server/admin-routes.ts:552` | Inventory calendar | none; `LIMIT 1000` (`:556`) | date window | no `from`/`to`; a 1000-row cap covers ~2.7 years, so the cap is currently silent |
| `GET /api/admin/publication-agencies` | `server/admin-routes.ts:697` | Publication target picker | none | search | no `q` |

### 3.3 Contracts / imports

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/admin/hotels/:id/contracts` | `server/contract-routes.ts:64` | Contracts tab (`web/app.js:3100`) | none (path param only) | hotel, period, status, exception count | no `status`/period/exception-count param; `rule_count`, `rate_plan_count` are computed at `:67-68` so an exception filter is cheap to add |
| `GET /api/contracts/imports` | `server/contract-import-routes.ts:63` | Contract import list (`web/contract-import.js:96`) | **none**; `LIMIT 100` (`:67`) | hotel, period, status, exception count | every field; `status` and `created_at` are selected (`:65`) but not filterable, and the 100-row cap is invisible to the user |

### 3.4 Transfer and tour boards

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| transfer sale / ops board | **no file on base** | Transfer menu entry only (`web/app.js:129` `soon-transfer`, `:146` under operations) | n/a | date, airport/region, status, unassigned, vehicle/guide | **no endpoint at all on base.** The routes live on PR branches only: sale `feature/trf-sale-1`, ops `feature/trf-ops-1` (`GET` ops board filters `transfer-ops-routes.ts:294-301`) |
| tour board | **no file on base** | none | n/a | date, region, status, guide | not built; same class as transfer |

Transfer and tour are therefore **blocked-not-built** for the panel, not "server filter missing".
When the ops branch lands, its board already takes filters (`:294-301`), so only the UI panel is
new work there.

### 3.5 Finance (ledger / statement / credit)

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/finance/ledger` | `server/finance-routes.ts:33` | Ledger (`web/finance.js:43`) | `from`, `to`, `party` (via `scopeOf`), implicit `book`; `LIMIT 5000` (`:42`) | date, counterparty, movement type, currency | **movement type** (`e.kind`) and **currency** are selected (`:36`) but not filterable |
| `GET /api/finance/balances` | `server/finance-routes.ts:53` | Balances tab | `party` (via `scopeOf`) | counterparty, currency | no currency filter although `e.currency` is grouped at `:62` |
| `GET /api/finance/ledger/statement` | **not on base**; PR #1093 `server/finance-routes.ts:168` | Statement | `book`, `party`, `from`, `to`, `currency`, `format` (`:92`, `:168`) | date, counterparty, currency | already filterable on the PR; needs the merge, not new params |
| `GET /api/dmc/credit-approvals` | `server/app.ts:941` | Credit approvals (`master_agency`) | **none**; status fixed to `awaiting_credit_approval` (`:947`) | date, sub-agency | no `from`/`to` and no sub-agency param although `a.name` is selected (`:945`) |
| credit limits list | **no list route on base** | Credit limits screen (S1.11 download list) | n/a | agency, currency | only per-agency reads exist (`admin-routes.ts:833`, `dmc-routes.ts:22`); #855 builds the plan route |

### 3.6 CRM, agencies / users

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/crm/opportunities` | `server/crm/pipeline.ts:94` | CRM pipeline | **none**; whole tenant set, `ORDER BY created_at` | (#1207 E2 leaves CRM blank) suggest stage, owner, stalled, value band | every field; the stall flag is computed client-side from `stall_days` (`:98-99`), so a "stalled only" filter is not expressible server-side |
| `GET /api/crm/reminder-rules` | `server/crm-routes.ts:32` | CRM reminders | none | none | small fixed list |
| `GET /api/admin/agencies` | `server/admin-routes.ts:769` | Agencies / users (`web/app.js:3609`) | **none** | (#1207 E2 leaves it blank) suggest type, active, parent | no `type`/`active` param; both are selected (`:771`) |
| `GET /api/admin/users` | `server/admin-routes.ts:849` | Users (`web/app.js:3610`) | **none** | suggest role, agency, active | no `role`/`active`/`agency` param; all three are selected (`:851`) |
| `GET /api/dmc/subagencies` | `server/dmc-routes.ts:14` | DMC sub-agencies (`web/dmc-panel.js:21`) | `search` (name ILIKE) | active, credit limit | `active` and `credit_limit_eur` are selected (`:17`) but not filterable |
| `GET /api/dmc/permissions` | `server/dmc-routes.ts:132` | DMC permission matrix | none | none | small fixed list |

### 3.7 Reports and audit surfaces

| Endpoint | file:line | Screen | Available (server) | Owner-needed | Gap |
|---|---|---|---|---|---|
| `GET /api/reports/sales` | `server/report-routes.ts:66` | Reports (`web/reports.js:16`, `web/app.js:1127`) | `from`, `to`, `status`, `hotelId`, `compare=1` | date range, DMC/agency, hotel, region, product type, currency, status | **best in class**: add `region`, `productType`, `currency`, `agencyId`; `compare` needs from+to (400 `INVALID_REPORT_FILTER`, `:69`) |
| `GET /api/reports/sales.csv` | `server/report-routes.ts:81` | Reports download (`web/app.js:1092`) | same five as `:66` | same | same gaps; it is also the **only** CSV route on base (F8) |
| `GET /api/admin/audit` | `server/audit-read-routes.ts:31` | Audit log | `from`, `to`, `actor`, `action`, `entity`, `limit`, `offset` | date, actor, action, entity | already complete; needs a `web/` screen (`grep -c audit web/app.js` = 0) |
| `GET /api/dmc/audit` | `server/audit-read-routes.ts:32` | DMC audit | same as above, DMC scope | same | complete server-side; no screen |
| `GET /api/agency/audit` | `server/audit-read-routes.ts:33` | Sub-agency audit | same, `sub_agency` scope | same | complete server-side; no screen |
| `GET /api/admin/query-log` | `server/query-log.ts:78` | Query log (`web/query-log.js:103`) | `from`, `to`, `actorKind`, `zeroResult`, `limit`, `offset` (`:78-96`) | date, actor kind | already complete; no CSV export route |
| `GET /api/mail/outbox`, `/api/mail/inbox` | `server/mail-routes.ts:45-54` | Mail screens | `status` only, `LIMIT 200` | date, function, status | no `from`/`to`; 200-row cap is silent |
| `GET /api/ai/runs` | `server/ai/center-routes.ts:91` | AI Center (`web/ai-center.js:238`) | `agent`, `limit` (1..100) | date, agent, status | no `status` and no date range although `status`/`started_at` are returned (`:94`) |
| `GET /api/admin/distribution-rules` | `server/distribution-routes.ts:38` | Distribution rules | none | seller, buyer, effect | no params; rules are a small set, low priority |

## 4. Gap classes (what the server tasks should say)

1. **No parameter at all, truncated list** (highest risk): agency bookings, admin hotels,
   backoffice hotels, contract imports, mail lists, AI runs, CRM opportunities, agencies, users.
   The user sees a partial set and cannot tell.
2. **Parameter present but truncated**: backoffice bookings (no paging), ledger (5000), calendar
   (1000). Add paging before adding filters.
3. **Field selected but not filterable** - cheapest wins: hotels `status`/`category`, ledger
   `kind`/`currency`, contracts `status`, sub-agencies `active`, users `role`/`active`,
   credit approvals sub-agency.
4. **Not built on base**: transfer, tour, package search, statement (#1093), credit limits (#855).
   These are not filter gaps; they are missing endpoints.
5. **Filter complete, screen missing**: audit (three scopes) and query log already accept the
   full set, so those two need `web/` screens only.
6. **Download asymmetry (S1-115)**: only `/api/reports/sales.csv` exists (F8), and the repo has
   no xlsx writer at all (`grep -rn xlsx server/ package.json` = 0). Spec S1-115 lists 15+
   screens that must download; every one of them is blocked, so "export the filtered rows" is a
   per-screen task, not a panel task. The filter model still has to ship first, because the file
   must reproduce it exactly.

## 5. Minimum parameter set per department (proposal for the server tasks)

| Department | Add to server |
|---|---|
| Reservations | `agencyId`, `hotelId`, `region`, `dateType` (`created`/`checkin`/`checkout`), `paymentState` on both booking lists; paging on the agency list |
| Hotels / products | `q`, `region`, `stars`, `ownerType`, `status`, `openTo`, `contractValid`, `stopSale` on admin + backoffice hotels |
| Contracts / imports | `status`, `from`, `to`, `hotelId`, `exceptions>0` |
| Transfer / tour | none now; the ops board already filters (`:294-301`) once the branch merges |
| Finance | `kind`, `currency` on ledger and balances; `from`/`to` + sub-agency on credit approvals |
| CRM / agencies / users | `stage`, `stalled` on opportunities; `type`, `active` on agencies; `role`, `active` on users; `active` on sub-agencies |
| Reports | `agencyId`, `region`, `productType`, `currency` added to the existing five |

## 6. Evidence and limits

- Every `file:line` above was read on base `8b5858ba` with `sed -n`, not from memory.
- Role helpers at the same base: `backoffice` `server/app.ts:1154`, `supportManagers`
  `server/admin-routes.ts:101`, `managers` `server/finance-routes.ts:33`, `creditApprovers`
  `server/app.ts:941`.
- Transfer, tour, package search, statement and credit-limit rows are marked with the PR or
  branch that owns them; they are **not** claimed to exist on base.
- Two screens have no list endpoint and no planned PR (tour board, credit-limit list): they stay
  "not built" until a task names them.
- This document lists gaps. It does not add parameters, routes or tests, per the analyser lane.
