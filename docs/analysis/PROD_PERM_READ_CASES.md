# PROD-PERM-READ-CASES — read-side permission cases, S1-347e..g

Measured head: PR **#1359** `feature/prod-perm-read` @ **`21dfaca5`**; the guarded change is its own
commit **`39ab2c4`** (`server/admin-routes.ts` +13/-5, `server/contract-routes.ts` +4/-4,
`tests/server/prod-perm.integration.test.ts` +63). PR base `feature/prod-perm-1`; repo base
`claude/clever-thompson-awnwcc`. Docs only: no `server/`, `web/`, `tests/` or spec change.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.30 (read-side product access for a
sub-agency that loads products), IDs **S1-347e..g**. Parent clause S1-347a..d is the write side
(already merged in #1359's stack, not re-measured here).

## 1. What the guard does at this head

| Piece | Where | Behaviour |
| --- | --- | --- |
| `productParentAgencyId` | `server/admin-routes.ts:28-34` | reads the caller's own `agencies` row: `can_load_products` must be true **and** `parent_agency_id` must be non-null, else `null` |
| `productReaders` | `server/admin-routes.ts:44-50` | platform-wide (`system_admin`, `back_office`) or `master_agency` pass; anyone else passes only when `productParentAgencyId` is non-null, else **403 `FORBIDDEN`** |
| `ownedHotel` scope | `server/admin-routes.ts:84-90` | 404 when the row is missing **or** its `owner_agency_id` is neither the parent id nor the caller's agency |
| Support-mode auth | `server/support-mode.ts:90-104` | an operator support session is rewritten to `role: master_agency`, `agencyId: <tenant>`; session SQL (`:58-67`) only accepts `agencies.type='master'` and `active` tenants |
| Audit | `server/support-mode.ts:73` | every support request writes `support.request` with the method and path (no body) |

Seven read endpoints move from `managers` to `productReaders`:

1. `GET /api/admin/hotels` (`admin-routes.ts:130`), list scope = `productParentAgencyId ?? own agency` (`:131`, `:142`)
2. `GET /api/admin/hotels/:id` (`:179`)
3. `GET /api/admin/hotels/:id/special-offers` (`:439`)
4. `GET /api/admin/rate-plans/:id/calendar` (`:585`)
5. `GET /api/admin/hotels/:id/contracts` (`contract-routes.ts:65`)
6. `GET /api/admin/contracts/:id` (`contract-routes.ts:75`)
7. `GET /api/admin/contracts/:id/eligibility` (`contract-routes.ts:170`)

Writes are unchanged: every `POST/PUT/PATCH/DELETE` keeps `productWriters` / `managers`
(`admin-routes.ts:34-40`, `contract-routes.ts` write routes).

## 2. Case table

Actors: **P** = platform (`system_admin`/`back_office`), **D** = DMC (`master_agency`), **S+** = sub-agency
with `can_load_products` on, **S-** = sub-agency with the flag off.

| ID | Endpoint | Actor | Record | Expected (S1-347e/f/g) | Observed at `21dfaca5` | Verdict | Test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R01 | hotels list | P | — | all hotels | `isPlatformWide` short-circuits the guard, `$1::boolean` lets the query skip the owner filter | PASS | untested (pre-existing path) |
| R02 | hotels list | D | — | own hotels only | guard passes as `master_agency`; scope = own id; query filters `owner_agency_id` | PASS | untested |
| R03 | hotels list | S+ | — | parent DMC's hotels | guard passes; `scopeAgencyId = parent` (`:131`) | PASS | S1-347e |
| R04 | hotels list | S- | — | refused | guard answers 403 before any query | PASS | S1-347f |
| R05 | hotel detail | S+ | parent DMC hotel | 200 | `ownedHotel` accepts `owner_agency_id === parent` | PASS | S1-347e |
| R06 | hotel detail | S+ | hotel loaded by the sub | 200 | the loader writes the parent as owner, so the same check passes | PASS | S1-347e |
| R07 | hotel detail | S+ | another DMC's hotel | 404 (not 403) | `ownedHotel` throws 404 `NOT_FOUND` | PASS | S1-347g |
| R08 | hotel detail | S+ | BED4BOOK-owned hotel | 404 | same check, platform owner is not the parent | PASS | S1-347g |
| R09 | hotel detail | S- | any | 403 | guard denies before `ownedHotel` | PASS | S1-347f |
| R10 | special offers | S+ | parent hotel / foreign / platform | 200 / 404 / 404 | `ownedHotel` gate, then `SPECIAL_OFFER_VIEW` by hotel id | PASS | S1-347e, S1-347g |
| R11 | calendar | S+ | parent plan / foreign / platform | 200 / 404 / 404 | `ownedHotel` on `RATE_PLAN_SQL` | PASS | S1-347e, S1-347g |
| R12 | contracts list | S+ | parent / foreign / platform | 200 / 404 / 404 | `ownedHotel` on `HOTEL_SQL` | PASS | S1-347e, S1-347g |
| R13 | contract detail | S+ | parent / foreign / platform | 200 / 404 / 404 | `ownedHotel` on `CONTRACT_SQL` | PASS | S1-347e, S1-347g |
| R14 | eligibility | S+ | parent / foreign | 200 / 404 | `ownedHotel` on `CONTRACT_SQL`, nationality list parsed after | PASS | S1-347e, S1-347g |
| R15 | all seven | S- | any | 403 on every one | one guard, seven routes | PASS | S1-347f |
| R16 | any read | support session | DMC tenant record | 200 as the DMC | support session rewrites auth to `master_agency` + tenant id | PARTIAL | **untested** |
| R17 | any read | support session | sub-agency tenant | not offered | session SQL requires `agencies.type='master'` | N/A | untested |
| R18 | rooms + publications inside the detail | S+ | parent hotel | 200 | they are part of the `GET /api/admin/hotels/:id` body (`admin-routes.ts:201`), so they inherit the new guard; there is no separate rooms GET route | PASS | untested |
| R19 | publication agencies list | S+ | — | unclear | `GET /api/admin/publication-agencies` keeps `supportManagers` (`admin-routes.ts:797`), so a flagged sub gets 403 on the list of agencies it could publish to | PARTIAL | untested |
| R20 | imports echo | S+ | — | 200 | `GET /api/contracts/imports` uses `productWriters` (`contract-import-routes.ts:73`), which accepts the same parent scope | PASS | untested |
| R21 | write routes | S+ | parent hotel | refused (S1-347a..d) | `productWriters` unchanged; the read fix does not widen writes | PASS | S1-344a..g |
| R22 | dangling parent | S+ | parent deleted/inactive | must not read | `productParentAgencyId` (`:28-34`) checks only the sub's own flag and a non-null parent id: no join to `agencies` for `active`/`type='master'`, so a sub whose parent is suspended still reads that parent's hotels | **FAIL (edge)** | untested |
| R23 | 404 leaks nothing | S+ | foreign id | identical body for "does not exist" and "not yours" | both paths throw `httpError(404, "NOT_FOUND")` | PASS | S1-347g |
| R24 | 403 vs 404 distinction | S- / S+ | — | 403 for a refusal of the actor, 404 for a record outside scope | 403 comes from the guard, 404 from `ownedHotel` | PASS | S1-347f vs S1-347g |

## 3. Findings

- **F1 (small gap).** R19: `GET /api/admin/publication-agencies` (`admin-routes.ts:797`) still uses
  `supportManagers`, so a flagged sub-agency can read a hotel and its contracts but not the list of
  agencies it may publish to. Decide whether that endpoint is part of the product-read surface;
  if it is, it needs `productReaders`.
- **F2 (edge).** R22: the parent lookup does not verify the parent is an active `master` agency. A
  suspended DMC's sub-agency keeps read access to that DMC's products. One `JOIN agencies p ON
  p.id = a.parent_agency_id AND p.active AND p.type = 'master'` in `productParentAgencyId` closes it.
- **F3 (test gap).** R16: support-mode reads of the seven endpoints are not in the new test file, so the
  `authenticateSupport` swap is only proven by the older support-mode suite. A case each for one
  contract and one SPO read through a session would cover the spec's "support-mode session reads" line.
- **F4 (observation).** R02/R05: the DMC and platform rows are not asserted anywhere in
  `prod-perm.integration.test.ts`; the file only exercises sub-agency actors. Low risk (the guard is
  unchanged for those roles) but a reader of the PR cannot see it.

## 4. For the ChatGPT VERIFY of #1359

The three spec IDs are covered by name:

| Spec ID | Case rows | Test |
| --- | --- | --- |
| `S1-347e` flag on: read what the sub loaded and its parent's records | R03, R05-R06, R10-R14 | `prod-perm.integration.test.ts` `S1-347e` (`:189`) |
| `S1-347f` flag off: 403 on every product read | R04, R09, R15 | `S1-347f` (`:208`) |
| `S1-347g` flag on: foreign and BED4BOOK-owned answer 404 | R07-R08, R10-R14, R23 | `S1-347g` (`:219`) |

Untested at the head: R01-R02, R16-R20, R22. `skip = DATABASE_URL not set` on the whole file, so a green
non-DB run proves only the harness, not these rows.
