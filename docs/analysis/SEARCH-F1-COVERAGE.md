# SEARCH-F1 — filter data coverage (spec 3.3)

Task #729, base `867d71c`. Scope: `POST /api/agency/searches` (`server/app.ts:411`) and the data it
can return. The rule from spec 3.3: a filter is shown only when real, verified data exists; an
unknown value is never treated as yes or no.

Legend: **RETURNED** — already in the response; **DB ONLY** — stored, not returned; **ABSENT** — no
data source in the schema.

## 1. Cancellation

| Item | State | Evidence |
|---|---|---|
| Cancellation policy | RETURNED raw (`freeUntilDays`, `penaltyType`, `penaltyValue`, `noShow*`) | `server/app.ts:544`; loaded at `server/app.ts:257`; shape validated at `server/validation.ts:149-170` |
| `freeCancellation` boolean | ABSENT as a field | derivable: `freeUntilDays > 0` and `penaltyValue > 0` |
| `freeCancelUntil` date-time | ABSENT | derivable as check-in minus `freeUntilDays` |
| Destination time zone | ABSENT | no `hotels.timezone` column; `server/migrations/092_cancel_penalty.sql:8-10` states this and defaults to `Europe/Istanbul` |

The deadline calculation already exists once, in SQL: `bed4book_cancel_quote`
(`server/migrations/092_cancel_penalty.sql:28-71`) returns `deadline` and `deadline_text` with the
default zone. The search must not invent a second rule.

Supplier offers: the Hotelbeds policy arrives as wall-clock windows and #667 (`G-06`,
`server/suppliers/hotelbeds/policy-time.ts`) fixes reading them in destination local time. That
wall-clock convention is the model for `freeCancelUntil`.

## 2. Board, star, property type, brand

| Item | State | Evidence |
|---|---|---|
| Board | RETURNED raw text only | `server/app.ts:543`; free text from import (`server/contract-import/excel-reader.ts:58`, `pdf-reader.ts:49`); no normalised code anywhere in `server/` |
| Board code list | ABSENT for own contracts | `supplier_codes` kind `board` exists (`server/migrations/086_supplier_content.sql:35-42`) but `our_code` is never mapped |
| Star category | RETURNED raw text (`hotels.category`) | `server/app.ts:541`; column `server/migrations/001_initial.sql:26`; free text written by the operator (`server/admin-routes.ts:117-128`); contract import never sets it (`server/contract-import-routes.ts:97`) |
| Property type | ABSENT | no column or table (migrations grep) |
| Chain / brand | ABSENT | no column or table; `hotels.group_key` (`server/migrations/021_hotel_groups.sql:18`) is a dedupe key from name+location, not a brand |

## 3. Amenities

| Item | State | Evidence |
|---|---|---|
| `hotels.amenities` | DB ONLY | column `server/migrations/001_initial.sql:29`; written only by the operator (`server/admin-routes.ts:117-128`); contract import inserts hotels without it (`server/contract-import-routes.ts:97`) |
| In the search response | ABSENT | `LOAD_CANDIDATES_SQL` does not select `h.amenities` (`server/app.ts:257-283`); only `GET /api/agency/hotels` returns it (`server/app.ts:226`) |
| Normalised key list | ABSENT | no key list, synonym map or enum in `server/` |
| Supplier amenities | ABSENT | `SupplierOfferView` has no amenities (`server/suppliers/hotelbeds/search.ts:26-42`); `supplier_hotels` stores images but no amenities (`server/migrations/086_supplier_content.sql`) |

Values are free text in practice, so the response must map known text to keys and drop unknown text.

## 4. Payment terms

| Item | State | Evidence |
|---|---|---|
| Payment terms | RETURNED raw (`dueDaysBeforeCheckIn`) | `server/app.ts:545`; shape `server/validation.ts:155,174` |
| Prepayment required / pay-by date | ABSENT as fields | derivable: `dueDaysBeforeCheckIn > 0`, pay-by = check-in minus that many days |
| Credit-card requirement | ABSENT | no field in `rate_plans` or anywhere else |

## 5. Distance to centre / airport

| Item | State | Evidence |
|---|---|---|
| Own-hotel coordinates | ABSENT | `hotels` has no latitude/longitude (`server/migrations/001_initial.sql:22-35`; the only later `ALTER TABLE hotels` adds `group_key`, `021_hotel_groups.sql:18`) |
| Supplier coordinates | DB ONLY, unused | `supplier_hotels.latitude/longitude` (`server/migrations/086_supplier_content.sql:19-20`) |
| Centre / airport reference points | ABSENT | no location-point or destination table; `supplier_hotels.destination_code` is a code only |

Without coordinates and reference points, distance is `null` for every own-contract offer.

## 6. Facets

| Item | State | Evidence |
|---|---|---|
| Facets block | ABSENT | no `facet` occurrence in `server/` or `tests/`; response is `{results, pagination}` only (`server/app.ts:570`) |
| Price range | computed for the query log only | `server/app.ts:563-569` (`recordQueryLog` min/max), not returned |
| Correct facet population | — | winners are chosen at `server/app.ts:502`, the location filter runs at `server/app.ts:508-520`, pagination slices at `server/app.ts:523`; facets must count `filteredWinners` (the set behind `pagination.total`, `server/app.ts:570`), never the page |

## Invariants that must not change

- Single-winner price rule: `chooseWinners` at `server/app.ts:502` (`server/pricing.ts`).
- Tenant scope: `effective_agency_sales($1)` in `LOAD_CANDIDATES_SQL` (`server/app.ts:270,284`).
- Supplier identity hiding (S1-070): `supplierOfferJson` at `server/app.ts:366`; supplier rows are
  appended after own winners (`server/app.ts:568`) and never name the supplier.

## Open PR check (no duplication)

| PR | Touches | Overlap |
|---|---|---|
| #349 LOC1 | `server/locations.ts`, `server/app.ts` | location autocomplete, no filter fields; possible textual conflict in `app.ts` only |
| #470 SR1 | `tests/server/search-first-results.integration.test.ts` | first-results timing, no response shape |
| #447 S1-210 | `server/app.ts`, `server/validation.ts` | residence country request field, not a filter |
| #444 S1-212 | `server/app.ts`, `server/validation.ts` | check-in time, not a filter |
| #500 MAP1, #509 MAP2b, #641 G-05 | supplier content feed | fills `supplier_hotels` (lat/lng, images); supplier-only, no reference points, not joined to search |
| #667 G-06 | `server/suppliers/hotelbeds/policy-time.ts` | destination-local cancellation for supplier windows; reuse its wall-clock convention, do not duplicate |
| #714 UI-R1 | `web/` | consumer of this response; the facets block is what it needs |

## Decisions needed before step 3 (not blocking step 1)

1. `freeCancelUntil` for own contracts: no `hotels.timezone`. Proposal: return local wall-clock
   `YYYY-MM-DDTHH:mm:ss` without an offset, using the `Europe/Istanbul` default that migration 092
   already uses, and document it. Alternative: add `hotels.timezone` (migration 137 is free per
   Claude 14:48Z). Needs a ruling.
2. Star: parse a leading integer from `hotels.category` (for example `5*` -> 5) and keep the raw
   label; unknown text -> `null`. No migration.
3. Amenities: fixed key list and synonyms in `server/`, unknown text dropped. No key table needed.
4. Property type and brand: no data source, so always `null`; no migration.

Mutation IDs reserved for this task: M198, M199.
