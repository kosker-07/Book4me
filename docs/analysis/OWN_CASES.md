# OWN-CASES - ownership and open-for-sale cases for S1.26 (S1-250..S1-257)

Task: #1125. Branch: `docs/own-cases`. Base: `claude/clever-thompson-awnwcc`.
Code under test: PR #961 (OWN-1) branch `feature/own1-product-ownership` @ `ec21a95c`. Serves the review of
#961 and of Claude-PC #1119 (UI-OWN-1).

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.26 header `:349`, rules `:350-358`,
acceptance `:360`, test-ID line `:361` (S1-250..S1-257 in one paragraph).

## 0. The two ideas the whole section rests on

1. **Ownership is decided by who loads the product, never by a field.** `uploadOwnerAgencyId()`
   (`server/admin-routes.ts:120-129`) reads only the token: a platform-wide role gets the single
   BED4BOOK record, a DMC gets its own `agencyId`. A body `ownerAgencyId` is never read.
2. **Open-for-sale is a separate step with a target list.** The publication route
   (`:574`) turns the "market" target into one `marketplace_distribution_rules` allow row, and any
   other target into `agency_hotel_sales`, after `assertSaleTarget()` (`:747`) decides whether the
   caller may name that target at all.

## 1. Who owns an uploaded product

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| C01 | `system_admin` POST `/api/admin/hotels` | `owner_agency_id` = the BED4BOOK record | `:130-145`; owner from `:120-129`; audit `hotel.created` |
| C02 | `back_office` POST `/api/admin/hotels` | Same - the operator owns it | `:120-124` (platform-wide path) |
| C03 | Operator sends `ownerAgencyId` of a DMC in the body | Ignored; BED4BOOK still owns | `:121-122` comment + no read of the field |
| C04 | `master_agency` POST `/api/admin/hotels` | Its own agency is the owner | `:122-124` (`req.auth.agencyId`) |
| C05 | DMC sends another agency's `ownerAgencyId` | Ignored, own agency wins | same path |
| C06 | DMC token without `agencyId` | 400 `OWNER_AGENCY_REQUIRED` | `:122` |
| C07 | Database without migration 153 | 500 `PLATFORM_OWNER_MISSING`, never a fallback owner | `:125-128` |
| C08 | Second BED4BOOK record | Impossible: unique index on the flag | `153_platform_owner_agency.sql:9` |
| C09 | Rename / suspend / delete the BED4BOOK record | 403 `PLATFORM_OWNER_PROTECTED` from the API, exception from the DB guard | `:894`, `:964`; trigger `153:11-31` |
| C10 | Re-parent the BED4BOOK record | Refused by the trigger (`:19-21`) - it has no parent | `153:19-21` |

The record itself is seeded once (`153:33-35`, `name='BED4BOOK'`, `type='master'`, `active=true`) and
`server/platform-owner.ts` only reads it (`:17-19`); a missing row is reported, never recreated
(`platform-owner.ts:12-16`).

## 2. Open-for-sale targets

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| C11 | DMC opens its own product to the market | One `marketplace_distribution_rules` allow row, `buyer_agency_id NULL`, margin required | `:592-618`; insert `:596`; `PLATFORM_MARGIN_REQUIRED` in that branch |
| C12 | Operator opens a BED4BOOK product to the market | 404 - BED4BOOK does not buy from itself | market branch, own-product guard |
| C13 | DMC opens to its own sub-agency | `agency_hotel_sales` row with markup | target check `:611`, insert `:614` |
| C14 | DMC names another DMC's sub-agency | 404 `NOT_FOUND` | `:747` `own = type==='sub' && parent === ownerAgencyId` |
| C15 | DMC names a DMC (not a sub-agency) | 404 | same predicate |
| C16 | DMC names an inactive sub-agency | 400 `TARGET_MUST_BE_ACTIVE_SUB_AGENCY` | `:747` tail |
| C17 | Operator (`back_office`, or `system_admin` opening a BED4BOOK product) names a target | Only sub-agencies whose parent is BED4BOOK, else 404 | `:747` platform branch |
| C18 | Operator names a DMC's sub-agency | 404 | same branch (`parent_agency_id !== platform.id`) |
| C19 | `system_admin` opens a DMC product to a DMC sub-agency | Allowed through the legacy `publicationHierarchy` path with the 409 hierarchy guard | `:747` last branch - a documented system_admin exception, see G2 |
| C20 | Market target on an inactive rate plan | `requirePublishableRatePlan` refuses | `:561` helper, called at `:592` and `:670` |

`assertSaleTarget` runs **after** the market branch, so "market" is never treated as an agency target:
the BED4BOOK market becomes a rule, not a buyer (`:606` comment, `:596` insert).

## 3. Sub-agencies and 404 for a foreign tenant

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| C21 | `back_office` creates an agency with `type='master'` | 403 `FORBIDDEN` (operator onboards sub-agencies only) | `:859` handler |
| C22 | `system_admin` creates a sub-agency | Parent forced to the BED4BOOK record | `:859` handler (`platform.id` assignment) |
| C23 | `master_agency` creates a sub-agency | Parent forced to its own agency | `:859` handler (role branch) |
| C24 | Sub-agency without a parent | 400 `PARENT_AGENCY_REQUIRED` | `:859` handler |
| C25 | DMC reads an operator-opened sub-agency | 404 `NOT_FOUND` | `hierarchyAgency` in `GET /api/admin/agencies/:id` `:833`, `PATCH :887` |
| C26 | Operator reads a DMC-opened sub-agency through the hierarchy helper | Allowed (platform-wide), but it never appears as a sale target (C17/C18) | `:769` list + `:747` |
| C27 | DMC edits another agency's parent | 403 | `:887` handler (`parentAgencyId` branch) |
| C28 | Suspend / resume the BED4BOOK record | 403 `PLATFORM_OWNER_PROTECTED` | `:956-980`, `:981-1003` (`:964`) |

There is no delete-agency route at this head, which is what makes C09 hold at the API level as well as
in the trigger.

## 4. Money: whose ledger takes the margin (S1-255)

`154_platform_owner_ledger.sql` re-creates both posting functions with one added question: is the
seller the platform owner?

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| C29 | Booking on a BED4BOOK-owned product | Margin posts as `platform_revenue` line | `154:16` (flag), `:34` (line) |
| C30 | Booking on a DMC-owned product | Unchanged from today's posting | `154:26-41` |
| C31 | Cancel penalty on a BED4BOOK product | Same flag in the penalty function | `154:52`, `:73` |
| C32 | Price chain / report / current account on a BED4BOOK product | Same arithmetic; only the revenue party changes | `154:34` + chain untouched |

The migration moves no data: 153 touches `agencies` only (`153:1-5`), which is S1-256 / C33.

## 5. Migration and test-coverage notes

| ID | Case | Expected | Where |
| --- | --- | --- | --- |
| C33 | Existing hotels after the migration | Same `owner_agency_id` as before; no backfill | `153:1-5` ("moves no data") |
| C34 | Pilot scenarios S40-S47 | Already written in PR #955; link, do not repeat | `docs/pilot/PILOT_OWN_SCENARIOS.md` (PR #955) |

Existing tests on `feature/own1-product-ownership`, `tests/server/s1-250-257-product-ownership.integration.test.ts`:

| ID | Line | Title |
| --- | --- | --- |
| S1-250 | `:117` | operator upload is BED4BOOK owned, no owner selection in the API |
| S1-251 | `:137` | DMC upload belongs to the uploading DMC, a supplied owner is ignored |
| S1-252 | `:157` | DMC sale targets: BED4BOOK market and own sub-agencies only, foreign target 404 |
| S1-253 | `:183`, `:210` | operator targets exclude DMC sub-agencies; operator cannot open a DMC product to one |
| S1-254 | `:231`, `:281` | market deactivation stops new sales; market target writes one allow rule |
| S1-255 | `:338`, `:484` | price chain/margin/report/current account; owner record cannot be renamed or deleted |
| S1-256 | `:397` | existing hotels keep their owner across the migration |
| S1-257 | `:413` | operator-created sub-agency is BED4BOOK parented, invisible to any DMC |

## 6. Gaps and fix proposals

| ID | Gap | Proposal |
| --- | --- | --- |
| G1 | No dedicated "sale targets" endpoint: both UIs must derive the list from `GET /api/admin/agencies` (`:769`) and filter by parent | Add `GET /api/admin/publication-targets` returning exactly the set `assertSaleTarget` accepts |
| G2 | `system_admin` keeps a legacy cross-DMC publication path (`:747` last branch) while `back_office` does not | State it in the spec (pt 5) or remove it after V1; do not leave it implicit |
| G3 | Deactivation of a market rule is a `PATCH :642` / `DELETE :626` on the rule; the checklist C11 needs "new sales stop, existing bookings survive" evidenced per rule | #961's S1-254 test `:231` covers it; keep the UI wording aligned |
| G4 | `tests/e2e/admin-login.e2e.mjs` (1 hit) and `tests/e2e/hotel-inventory.e2e.mjs` (2 hits) still send `ownerAgencyId`; they must move to the new contract (S1-250) | Update both files in the same PR that lands #961 |
| G5 | The BED4BOOK record appears in `GET /api/admin/agencies` (`:769`) like any agency | Keep it, but the UI must render it read-only, since every write answers 403 (C09) |

## 7. Verification

```bash
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
DATABASE_URL=postgres://bed4book:bed4book@localhost:55432/bed4book_test_d \
  node --test tests/server/s1-250-257-product-ownership.integration.test.ts
```

Requires migrations `153_platform_owner_agency.sql` and `154_platform_owner_ledger.sql`. The test file
skips without `DATABASE_URL` and throws under CI, by design.
