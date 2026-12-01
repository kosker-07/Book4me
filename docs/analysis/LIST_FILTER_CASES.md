# LIST_FILTER_CASES — worked cases and seed data for the list filter APIs

Task #1289. Docs-only, base `88ab760f` (27 Nov 2026). Case IDs are stable; reuse them in the
#1286 / #1287 tests.

Sources: `server/list-query.ts` on `feat/list-filter-api-1` @ `08bb2bb6` (#1286 step 1); the panel on
`ui/claude-pc-listfilter` @ `a82a78af` (PR #1284); base `88ab760f` for handlers; `FILTER_INVENTORY.md` (#1226).

## 1. Contract these cases assume

| Param | Accepted | Rejected |
|---|---|---|
| `q` | trimmed string, ≤ 120 chars | non-string / too long → 400 `INVALID_FILTER` |
| `from`, `to` | `YYYY-MM-DD` | bad date, `to < from` → 400 |
| enum / id / flag | `a,b`; one UUID; `true/1/yes`, `false/0/no` | unknown value, non-UUID, other flag → 400 |
| `limit` | 1..200 (default 50) | `0`, `201`, non-digits → 400 |
| `offset` / `cursor` | 0..1,000,000 | anything else → 400 |
| `sort` | allow-listed key, `-key` | unknown key → 400 |

Every page answers `{ items, total, limit, offset, nextCursor }` (`listPage`); `total` is the
matching-row count, not the page size. Filters only narrow: tenant scope stays in the caller's WHERE,
so a foreign id gives an empty page, never another tenant's rows.

## 2. Seed set

Ids are labels; tests substitute real UUIDs. Relations matter, not strings.

| Agency | type | parent | active |
|---|---|---|---|
| `op` BED4BOOK | master | — | yes |
| `dmc1` DMC One | master | — | yes |
| `dmc2` DMC Two | master | — | yes |
| `sub1` Sub One | sub | dmc1 | yes |
| `sub2` Sub Two | sub | dmc1 | no |
| `sub3` Sub Three | sub | dmc2 | yes |

| Hotel | location | stars | owner | status | contract | stop-sale |
|---|---|---|---|---|---|---|
| `h1` Alpha | Antalya | 5 | dmc1 | active | valid | none |
| `h2` Beta | Antalya | 4 | dmc1 | active | expired | 2026-12-10 |
| `h3` Gamma | Bodrum | 4 | dmc2 | active | valid | none |
| `h4` Delta | Istanbul | 3 | dmc2 | passive | none | none |
| `h5` Epsilon | Antalya | 5 | op | active | valid | none |

| Booking | agency | hotel | status | check-in | check-out | cur | created |
|---|---|---|---|---|---|---|---|
| b01 | sub1 | h1 | approved | 2026-12-05 | 2026-12-08 | EUR | 11-20 |
| b02 | sub1 | h1 | pending | 2026-12-05 | 2026-12-08 | EUR | 11-21 |
| b03 | sub1 | h2 | cancelled | 2026-12-12 | 2026-12-15 | EUR | 11-22 |
| b04 | sub2 | h1 | draft | 2026-11-28 | 2026-11-30 | EUR | 11-23 |
| b05 | sub2 | h2 | awaiting_credit_approval | 2026-12-20 | 2026-12-23 | TRY | 11-24 |
| b06 | sub3 | h3 | approved | 2026-12-20 | 2026-12-24 | EUR | 11-24 |
| b07 | sub3 | h4 | rejected | 2026-11-25 | 2026-11-27 | EUR | 11-25 |
| b08 | dmc1 | h1 | approved | 2026-12-28 | 2026-12-31 | EUR | 11-25 |
| b09 | sub1 | h5 | pending | 2027-01-10 | 2027-01-13 | USD | 11-26 |
| b10 | sub2 | h5 | approved | 2027-01-10 | 2027-01-13 | USD | 11-26 |
| b11 | sub3 | h3 | cancelled | 2026-12-05 | 2026-12-07 | EUR | 11-27 |
| b12 | sub1 | h2 | approved | 2027-02-01 | 2027-02-04 | EUR | 11-27 |

Other fixtures. Ledger (operator book): `payment_in` EUR 11-10 party sub1, `booking` EUR 11-18 party
sub1, `payment_in` USD 11-22 party sub2, `reversal` EUR 11-24 party `platform_revenue`. Imports
(dmc1): imp1 confirmed 11-20 h1 no exceptions; imp2 preview 11-25 h2 one exception; imp3 confirmed
11-26 h1 none. CRM (dmc1, `stall_days` 14): o1 `lead`, o2 `negotiation` 30 days in stage, o3
`negotiation` 3 days, o4 `closed_won` 60 days. Users: u1 `system_admin` op, u2 `back_office` op,
u3 `master_agency` dmc1, u4 `sub_agency` sub1, u5 `sub_agency` sub2 inactive, u6 `sub_agency` sub3.

## 3. Reservations (#1286 step 2)

**3.1 `GET /api/agency/bookings` — session `sub1`.** Today `server/app.ts:1016` returns own rows,
`LIMIT 500`, no params, `{ items }`. Panel: `status`/`hotel`/`agency` filter client-side;
`region`/`supplier`/`payment` are "server filter missing" (`web/app.js:1282-1284`).

| ID | Query | Expected |
|---|---|---|
| AB1 | `status=approved` | b01, b12 → 2 |
| AB2 | `dateType=checkin&from=2026-12-01&to=2026-12-31` | b01, b02, b03 → 3 |
| AB3 | `hotelId=h1` | b01, b02 → 2 |
| AB4 | `hotelId=h3` (dmc2 hotel) | [], total 0 |
| AB5 | `limit=201` | 400 `INVALID_FILTER` |

**3.2 `GET /api/backoffice/bookings` — session `op`.** Today `server/app.ts:1167` takes `status`,
`from`, `to` on `check_in` (`bookingListFilters` `:1159`), `LIMIT 500`. The same `bk` panel marks
`region`/`supplier`/`payment` missing.

| ID | Query | Expected |
|---|---|---|
| BB1 | `status=pending` | b02, b09 → 2 |
| BB2 | `from=2026-12-20&to=2026-12-31` | b05, b06, b08 → 3 |
| BB3 | `agencyId=sub3` | b06, b07, b11 → 3 |
| BB4 | `agencyId=sub3` as `dmc1` | [] — a master sees only its own hotels; sub3 books dmc2 hotels |
| BB5 | `limit=2&offset=2`, no filter | 2 items, total 12, nextCursor `4` |

## 4. Hotels / products (#1286 step 3)

**4.1 `GET /api/admin/hotels` — session `op`.** Today `server/admin-routes.ts:101`: scope only,
`ORDER BY h.name`, no params, no cap. Panel (`web/app.js:2963-2966`): `stars`/`sale_target`/
`contract_valid`/`stop_sale` are "server filter missing"; `location`/`status`/`owner` filter
client-side.

| ID | Query | Expected |
|---|---|---|
| AH1 | `q=alp` | h1 → 1 |
| AH2 | `region=Antalya&stars=4` | h2 → 1 |
| AH3 | `status=passive` | h4 → 1 |
| AH4 | `contractValid=true` / `stopSale=true` | h1, h3, h5 → 3 / h2 → 1 |
| AH5 | `ownerType=master` | 5 — every owner row is `master` at base, so this cannot separate operator from DMC; record it, do not "fix" it here |

**4.2 `GET /api/backoffice/hotels` — session `dmc1`.** Today `server/app.ts:1193`: platform or own,
`LIMIT 1000`, no params.

| ID | Query | Expected |
|---|---|---|
| BH1 | `q=beta` | h2 → 1 |
| BH2 | `region=Antalya` / `region=Bodrum` | h1, h2 → 2 / [] |
| BH3 | `stopSale=true` | h2 → 1 |
| BH4 | `contractValid=false` | h2 → 1 (h4 has no contract but is not dmc1's) |

## 5. Contracts / imports (#1286 step 4)

`GET /api/contracts/imports` — session `dmc1`. Today `server/contract-import-routes.ts:63`: owner
scope, `LIMIT 100`, no params. Panel (`web/contract-import.js:105-108`): `exceptions` is "server
filter missing"; `status`/`hotel`/date filter client-side.

| ID | Query | Expected |
|---|---|---|
| CI1 | `status=confirmed` | imp1, imp3 → 2 |
| CI2 | `from=2026-11-01&to=2026-11-30` | imp1, imp2 → 2 |
| CI3 | `hotelId=h2` | imp2 → 1 |
| CI4 | `hasExceptions=true` / `false` | imp2 / imp1, imp3 → 1 / 2 |

## 6. Finance (#1287 step 1)

**6.1 `GET /api/finance/ledger` — session `op`, `book=operator`.** Today
`server/finance-routes.ts:33`: `book` scope and `from`/`to` on `posted_at`, `LIMIT 5000`,
`{ book, entries }`. No `party` query param exists for a platform user (only a DMC reading the
operator book gets `onlyParty`, `:21-22`). Panel (`web/finance.js:69-71`) filters `party`/`kind`/
`currency` client-side; `kind`, `currency`, `partyId` are new server filters.

| ID | Query | Expected |
|---|---|---|
| FL1 | `kind=payment_in` | 2 entries |
| FL2 | `currency=EUR` | 3 entries |
| FL3 | `from=2026-11-20&to=2026-11-30` | 2 entries (11-22, 11-24) |
| FL4 | `partyId=sub1` | 2 entries (11-10, 11-18) |
| FL5 | `partyId=00000000-0000-4000-8000-000000000000` | `entries: []`, total 0 |

**6.2 `GET /api/finance/balances` — session `op`.** Today `server/finance-routes.ts:53`: scope only,
group by party and currency, `{ book, items }`. `currency`/`partyId` are new.

| ID | Query | Expected |
|---|---|---|
| FB1 | `currency=EUR` | 2 rows: sub1 and `BED4BOOK revenue` |
| FB2 | `partyId=sub2` | 1 row (USD) |
| FB4 | `book=dmc2` as `dmc1` | 404 `NOT_FOUND` (existing `scopeOf` rule, must stay) |

**6.3 `GET /api/dmc/credit-approvals` — session `dmc1`.** Today `server/app.ts:954`: status fixed to
`awaiting_credit_approval`, `OWN_SUB` scope (`:943`), no date or sub-agency param.

| ID | Query | Expected |
|---|---|---|
| CA1 | `from=2026-11-01&to=2026-11-30` | b05 → 1 |
| CA2 | `subAgencyId=sub2` | b05 → 1 |
| CA3 | `subAgencyId=sub3` (dmc2's sub) | [] |

## 7. CRM / agencies / users (#1287 step 2)

**7.1 `GET /api/crm/opportunities` — session `dmc1`.** Today `server/crm/pipeline.ts:94`: whole
tenant set, no params; `stalled` is computed in `publicItem` (`:64-74`) from `stage_since` and
`crm_settings.stall_days` (default 14, `:36`). No panel in #1284, so every field is new.

| ID | Query | Expected |
|---|---|---|
| CO1 | `stage=negotiation` | o2, o3 → 2 |
| CO2 | `stalled=true` | o2 → 1 (open, 30 > 14 days) |
| CO3 | `stage=closed_won&stalled=true` | [] — a closed stage is never stalled |

**7.2 `GET /api/admin/agencies` — session `op`, then `dmc1`.** Today
`server/admin-routes.ts:836`: platform all, DMC own + subs, no params.

| ID | Query | Expected |
|---|---|---|
| AA1 | `type=sub` (op) | sub1, sub2, sub3 → 3 |
| AA2 | `active=false` (op) | sub2 → 1 |
| AA3 | `type=sub` (`dmc1`) / `parentId=dmc2` | sub1, sub2 → 2 / [] |
| AA4 | `type=agency` | 400 |

**7.3 `GET /api/admin/users` — session `op`, then `dmc1`.** Today `server/admin-routes.ts:916`:
platform all, DMC own agency + subs, no params.

| ID | Query | Expected |
|---|---|---|
| AU1 | `role=sub_agency` (op) | u4, u5, u6 → 3 |
| AU2 | `active=false` (op) | u5 → 1 |
| AU3 | `agencyId=dmc1` (`dmc1`) / `agencyId=dmc2` | u3, u4, u5 → 3 / [] |

**7.4 `GET /api/dmc/subagencies` — session `dmc1`.** Today `server/dmc-routes.ts:14`: `search`
(name ILIKE), parent fixed to the caller.

| ID | Query | Expected |
|---|---|---|
| DS1 | `search=one` | sub1 → 1 |
| DS2 | `active=true` / `false` | sub1 / sub2 |
| DS3 | `search=+One` | 400 if `search` is renamed to `q`; keep `search` as an alias so the client does not break |

## 8. Reports (#1287 step 3)

`GET /api/reports/sales` and `/api/reports/sales.csv` — session `op`. Today
`server/report-routes.ts:66` and `:81`: `from`, `to`, `status`, `hotelId`, `compare=1`; `from`/`to`
on `check_in`; cap 5000 → `413 REPORT_TOO_LARGE`; totals exclude cancelled and rejected. Panel
(`web/reports.js:20-24`): `region`/`product_type` are "server filter missing"; `hotel`/`party`/
`currency` filter client-side; date, status, hotel and compare stay server-side.

| ID | Query | Expected |
|---|---|---|
| RS1 | `agencyId=sub1` | b01, b02, b03, b09, b12 → 5 |
| RS2 | `region=Antalya` | 9: b01, b02, b03, b04, b05, b08, b09, b10, b12 |
| RS3 | `currency=USD` / `productType=tour` | b09, b10 → 2 / [] (no tour row on base) |
| RS4 | `status=approved&region=Antalya` | b01, b08, b10, b12 → 4; `sales.csv` with the same query = header + 4 rows |
| RS5 | no filter | 12 rows, `totals.countedBookings` 9 (b03, b11 cancelled; b07 rejected) |

## 9. Cross-endpoint invariants (one run per endpoint)

| ID | Case | Expected |
|---|---|---|
| X1 | `limit=0`, `limit=201`, `limit=abc` | 400 `INVALID_FILTER` |
| X2 | unknown enum value | 400 |
| X3 | `from=2026-12-31&to=2026-12-01` | 400 |
| X4 | `sort=-created_at` / `sort=password` | newest first / 400 |
| X5 | `limit=1` with 12 matches | 1 item, `total: 12`, `nextCursor: "1"` |

**9.1 One decision needed: reports and `limit`.** Reports legitimately return thousands of rows
(5000 cap, `413` above). `limit ≤ 200` would break the totals the owner reads; paging would break the
CSV writer. Either keep `{ items, totals }` with no `limit` (aggregates, not a page), or add
`limit ≤ 200` plus server-side totals while the CSV keeps the 5000 cap. Until then X1 skips reports.

## 10. What the panel still cannot express

| Screen | Panel field | Today | After #1286/#1287 |
|---|---|---|---|
| Bookings (agency + backoffice) | `region` | server filter missing | server |
| Bookings | `supplier`, `payment` | server filter missing | still missing — no server task owns `supplier`; `paymentState` was dropped from #1286 (27 Nov 16:32Z) |
| Hotels (admin) | `stars`, `sale_target`, `contract_valid`, `stop_sale` | server filter missing | server (`openTo` for sale target) |
| Contract imports | `exceptions` | server filter missing | server (`hasExceptions`) |
| Finance ledger / Reports | `kind`/`currency` client-side; `region`/`product_type` missing | mixed | server |
| CRM, agencies, users, sub-agencies | — | no panel in PR #1284 | filters land before a panel exists |

`web/list-filter.js` refuses to filter above 500 rows, so the server `total` is mandatory. No handler
changed; "today" rows were read at base `88ab760f`, the parser contract follows `08bb2bb6`. Where base
has no column for a proposed value (e.g. `ownerType`), the case records today's answer.

## 11. Re-measured at PR #1343 @ `064fd9ba` (27 Nov 2026)

Sections 1-10 were written against step 1 of `feat/list-filter-api-1` (`08bb2bb6`). Steps 2-4 have
landed on the same branch since, so the contract in section 1 is now code plus tests. Case IDs stay as
they are; this section records what the branch asserts today and corrects the rows that moved.

### 11.1 Surface, roles and the legacy row cap

| Surface | Route | Roles accepted | Spec | Rows when no paging parameter is sent | Tests |
|---|---|---|---|---|---|
| Agency bookings | `GET /api/agency/bookings` (`server/app.ts:1073`) | `sub_agency` + `requireAgency` | `BOOKING_LIST_SPEC` (`:1217`) | 500 (`:1229`) | LF1-01..LF1-07, LF1-11 |
| Back-office bookings | `GET /api/backoffice/bookings` (`:1280`) | `system_admin`, `back_office`, `master_agency` (`:1209`) | same spec | 500 | LF1-08..LF1-12 |
| Admin hotels | `GET /api/admin/hotels` (`server/admin-routes.ts:104`) | same three, plus support mode (`:21-22`) | `HOTEL_LIST_SPEC` (`server/hotel-list.ts:14`) | 5000 (`admin-routes.ts:103`) | LF1-13..LF1-16, LF1-18 |
| Back-office hotels | `GET /api/backoffice/hotels` | same three | same spec | 1000 (`app.ts:1210`) | LF1-17, LF1-18 |
| Contract imports | `GET /api/contracts/imports` (`server/contract-import-routes.ts:101`) | same three | `IMPORT_LIST_SPEC` (`:69`) | 100 (`:106-107`) | CI0..CI5 |
| Parser | `parseListQuery` (`server/list-query.ts:48`) | - | - | - | LQ-1..LQ-10 |

A legacy cap is a **default** limit, not a maximum: one explicit `limit`/`offset`/`cursor` parameter
replaces it (`app.ts:1229`, `hotel-list.ts:29-31`, `contract-import-routes.ts:106`). LF1-13 asserts
exactly that (`limit: 5000` with no parameter, `limit: 2` when asked).

### 11.2 Parser behaviour that the case table has to assume

- `texts` is new (`server/list-query.ts:17`, `:93-101`): free text, trimmed, 400 above 120 chars.
  `region` and `openTo` are text parameters, not enums, because their value set is open (`openTo`
  takes any agency UUID).
- `from`/`to` are parsed on **every** list, whether or not a spec names them (`:66-68`): a malformed
  date is 400 even on an endpoint whose spec has no date filter.
- `q` is read only when the spec sets `q` (`:53`). Booking lists do not, so `?q=...` on a booking
  list is accepted and ignored: 200, no filtering, no 400 even above 120 chars. The `q` row in
  section 1 applies to the hotel, import and report lists only.
- `cursor` wins over `offset` (`:51`); `nextCursor` is `offset + page length` while rows remain
  (`listPage`, `:126-129`), so it is a number, not an opaque token.
- `sort` accepts `-key` and `key:desc` (`:109-113`); anything outside the spec's allow-list is 400.
- Flags accept `true/1/yes` and `false/0/no` (`:103-107`); every other word is 400.
- Migration `176_list_filter_indexes.sql` adds `bookings_check_in_idx`, `bookings_check_out_idx`
  and a partial `agency_hotel_sales_hotel_active_idx` for the `openTo=<agency>` predicate.

### 11.3 Test fixture, which differs from the section 2 seed

The branch's own fixture is four hotels: `Delta Otel` (draft, no contract), `Hotel One` (Antalya, 5
stars, valid contract, published to Sub A), `Hotel Two` (Bodrum, 4 stars, expired contract,
stop-sale, market rule) and `Hotel Three` (Antalya, 4 stars, no contract). Section 2 stays valid as a
*shape*; do not copy its rows into a test.

Rows that the implementation pins (LF1-14..LF1-17):

| Case | Filter | Result on the fixture |
|---|---|---|
| Q1 | `q=one` / `q=DELTA` / `q=antalya` | case-insensitive, and `q` reads name **and** location |
| R1 | `region=Antalya` / `region=antalya` | exact match, case-insensitive - a partial word matches nothing (`hotel-list.ts:47`) |
| S1 | `stars=4` | reads the leading number of `category` (`:48`), so `4.5` is 400 at the parser |
| T1 | `status=draft` / `status=draft,active` | one value and a comma list |
| O1 | `ownerType=sub` | empty: every seeded hotel is owned by a master, so the column cannot separate |
| C1 | `contractValid=false` | includes a hotel with **no** contract as well as an expired one |
| P1 | `openTo=market` / `openTo=<Sub A>` / `openTo=everyone` | market rule / that publication / 400 |
| B1 | back-office list as `dmc1` | three hotels; `stopSale=true` is empty because the stop-sale sits on a foreign hotel (`stopSale=true` as the platform returns it) |

### 11.4 Corrections to sections 1-10

- Section 4 row `AH4`: `contractValid=false` covers *missing* contracts as well as expired ones;
  the earlier wording read as if only expired contracts counted.
- Section 4 row `AH5` (`ownerType` cannot separate) is now a tested fact, not a caveat: LF1-14
  asserts `ownerType=sub` is empty.
- Section 10: the hotel, booking and import rows marked "server filter missing" are now `server`;
  booking `region`, hotel `stars`/`sale_target` (`openTo`)/`contract_valid`/`stop_sale` and import
  `exceptions` (`hasExceptions`) all filter server-side. `supplier` and `payment` remain missing.
- Section 10 also has to add one row that no section covered: a DMC's back-office list excludes
  `awaiting_credit_approval` rows in the WHERE clause (`app.ts:1206`), so `status=awaiting_credit_approval`
  as a DMC returns an empty page although the row exists. Returned `total` follows the same scope.

### 11.5 Untested behaviour at this head (no case may claim a test)

| Gap | Why it matters |
|---|---|
| `limit=abc`, `limit=-1` | LF1-11 covers `0` and LF1-18 covers `201`; the parser rejects non-digits at `list-query.ts:43`, unasserted |
| `q` on a booking list | accepted and ignored; a client that sends it believes it filtered |
| unknown parameter names (`paymentState=paid`, `foo=1`) | ignored silently by every handler; no 400, no case |
| `from` without `to`, and `sort=status` on imports | parser allows both; CI2 asserts only the pair |
| `cursor` together with `offset` | LQ-3 unit-tests cursor precedence; no HTTP case does |
| `limit=201` on imports and hotels | LF1-18 covers hotels; imports rely on the shared parser |

## 12. Panel label map (UI #1284 @ `3fb8f9b2`, not merged)

`web/i18n.js` carries **35** `lf.*` keys, all four languages, at that head: 33 at `a82a78af` plus
`lf.ownerType` and `lf.totalsAllRows`, none removed. Every key below exists; the *control* column is
what the panel renders today.

| Server parameter | Screen | Panel key | Note |
|---|---|---|---|
| `q` | hotels, imports | `lf.text` | label only, no placeholders |
| `region` | bookings, hotels | `lf.region` | - |
| `stars` | hotels | `lf.stars` | numeric options 1..5 |
| `status` | bookings, hotels, imports | **no key** | options come from the Turkish `statusTR` map (`web/app.js:2739`) |
| `ownerType` | hotels | `lf.ownerType` | new at this head |
| `contractValid` | hotels | `lf.contractValid` | - |
| `stopSale` | hotels | `lf.stopSale` | - |
| `openTo` | hotels | `lf.saleTarget` | "Open-for-sale target" |
| `hotelId` | bookings, imports | `lf.hotel` | - |
| `agencyId` | bookings | `lf.agency` | - |
| `dateType`, `from`, `to` | bookings, imports | `lf.dateType`, `lf.from`, `lf.to` | `lf.date` is the group label |
| `hasExceptions` | imports | `lf.exceptions` | - |
| `limit`, `offset` | all | `lf.count`, `lf.overLimit` | `{n}` / `{total}` placeholders need a caller replace |

**The gap to carry into #1284.** The only status keys at base are `booking.status.*` (six values, four
languages, `web/i18n.js:89-94`). `active`, `inactive` and `draft` have no key at all, so every status
select and status column renders from `statusTR`, which is Turkish-only (`web/app.js:1496`, `:1274`,
`:2956`). `awaiting_credit_approval` is missing from that map, so the one status a DMC most needs to
read prints as the raw code. Reusing `booking.status.*` plus two new keys for `active`/`inactive`
closes it without touching the server.

## 13. How to run these cases

`tests/server/list-filter-1.integration.test.ts` and `list-filter-2.integration.test.ts` skip when
`DATABASE_URL` is unset and **throw** under `CI` (`list-filter-1:11-13`), and every test truncates,
so point them at a throwaway database. `list-query.test.ts` is pure and needs no database. Run
`npm run test:server` once at the head, then only these three files while iterating.
