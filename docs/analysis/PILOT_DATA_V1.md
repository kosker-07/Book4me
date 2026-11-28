# PILOT-DATA — V1 pilot demo dataset plan

Base: `claude/clever-thompson-awnwcc` @ `867d71c` (2026-11-25).
Scope: V1 hotel flow only. Docs-only deliverable; this plan does not add code, SQL, or seed files.
Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — §S1.3 (line 45), §S1.4 (66),
§S1.5 (76), §S1.6 (89), §S1.10 (123), §S1.11 (129), §S1.24 (296).

## 1. What this dataset is for

One demo environment that lets a reviewer walk the whole V1 chain end to end without touching
Hotelbeds, flight, transfer, tour, or CRM:

operator creates DMC → DMC gets a package and a contract → DMC creates sub-agencies → hotels are
published to sub-agencies → sub-agency searches, books inside its limit, and gets an approval
queue when the limit is exceeded → booking appears in DMC and operator reports.

Every row below is fictional. No real hotel brand, no real person, no supplier identity
(§S1.8, marketplace privacy S1-070).

## 2. Non-goals

- No flight, transfer, tour, guide, CRM, HR, Rebooking/RateRelay, AI, or outbound API data.
- No Hotelbeds content or test bookings (`supplier_*` tables stay empty).
- No production load. This is a demo tenant set, never seeded into a shared environment.
- No new migration. The dataset uses tables that already exist at base (see §6).
- No V1 gate decision is made here. Values that are still owner-decided (marketplace markup,
  platform fee, credit currency) are marked `OWNER` in §5.

## 3. Dataset blueprint

| # | Entity | Count | Naming | Owner of the record |
| --- | --- | --- | --- | --- |
| 1 | Operator agency (`system_admin`) | 1 | `BED4BOOK Pilot Operator` | operator |
| 2 | DMC agencies (`type='master'`, role `master_agency`) | 2 | `Pilot DMC Aegean`, `Pilot DMC Levant` | operator |
| 3 | Package (module bundle) | 1 shared, hotel module only | `Pilot Hotel Package` | operator |
| 4 | DMC contract (`dmc_contracts` + 2 signatures + 4 documents) | 2 | `PDC-AE-2027`, `PDC-LE-2027` | operator |
| 5 | Sub-agencies (`type='sub'`, `parent_agency_id` set) | 3 per DMC (6) | `Pilot Sub A1..A3`, `Pilot Sub L1..L3` | DMC |
| 6 | Hotels (`owner_agency_id` = its DMC) | 6 (3 per DMC) | `Pilot Hotel <city> <n>` | DMC |
| 7 | Rooms per hotel | 2 | `Standard`, `Family` | DMC |
| 8 | Rate plans per room | 1 (BB) + 1 (HB) on Standard | `BB-FLEX`, `HB-FLEX` | DMC |
| 9 | Hotel contract (`hotel_contracts`) | 1 per hotel | `PC-<hotel>-2027` | DMC |
| 10 | Allotment (`inventory_daily.allotment`) | 180 nights per rate plan | — | DMC |
| 11 | Special offer (SPO) | 1 per DMC (2 total) | `Pilot SPO EB 10%` | DMC |
| 12 | Stop-sale | 1 per DMC (2 total) | one rate plan, `active=false` | DMC |
| 13 | Publication (`agency_hotel_sales`) | 3 hotels × 3 subs per DMC | markup 10% | DMC |
| 14 | Sub-agency credit limit (`agencies.credit_limit_eur`) | 6 | 2 low (forces approval), 4 normal | DMC |
| 15 | Payment schedule | derived, no seed row | §S1.10 default | system |
| 16 | Bookings | 10 | see §5.6 | sub-agencies |

## 4. Why 2 DMCs and 3 sub-agencies each

- Two DMCs prove tenant isolation on screen and in reports (§S1.3, S1-023). One DMC cannot show
  a leak; a second one with different hotels does.
- Three subs per DMC give: one sub inside its limit (books normally), one sub that is one booking
  away from its limit (produces `awaiting_credit_approval`), one sub with a cancelled booking
  (proves cancel path and status history).
- Six hotels across two DMCs, three each: enough for a search result list that is not a single
  row, small enough to inspect by eye.

## 5. Entity detail

### 5.1 Operator

| Field | Value |
| --- | --- |
| `agencies.type` | not used for operator — operator is a `users` row with `role='system_admin'` and `agency_id IS NULL` (`001_initial.sql:16-19`) |
| login | `pilot.operator@demo.bed4book.test` |
| package / contract | none (operator is not a tenant) |

### 5.2 DMC agencies

| Column | DMC Aegean | DMC Levant |
| --- | --- | --- |
| `type` | `master` | `master` |
| `active` | true | true |
| `package_id` | same `Pilot Hotel Package` | same |
| `contract_services` | `{hotel}` | `{hotel}` |
| `document_language` | `tr` | `en` |
| `credit_limit_eur` | 5000 | 5000 (OWNER: currency may change to contract currency) |
| `marketplace_markup` / platform fee | OWNER — leave defaults (0 per §S1.10) | same |
| `parent_agency_id` | NULL | NULL |

Gate note: a DMC panel opens only with 2 signatures + 4 approved documents + admin approval
(§S1.5 step 5, S1-044). The dataset must therefore carry `dmc_contracts`, `dmc_signatures` (2),
and four `dmc_documents` rows in `approved` state, or the DMC login lands on a closed panel and
every later row is unreachable.

### 5.3 Sub-agencies

| Column | Value |
| --- | --- |
| `type` | `sub` |
| `parent_agency_id` | its DMC |
| `can_load_products` | true on one sub per DMC, false on the other two (§S1.3: does not exceed parent scope) |
| `credit_limit_eur` | `A1`/`L1` = 200 (normal), `A2`/`L2` = 120 (one booking over), `A3`/`L3` = 300 (cancel case) |
| `document_language` | `tr` on Aegean subs, `en` on Levant subs (gives voucher/proforma language coverage, S1-072) |

### 5.4 Hotels, rooms, rate plans, contract

Per hotel: 2 rooms, `Standard` gets `BB-FLEX` + `HB-FLEX`, `Family` gets `BB-FLEX`;
one `hotel_contracts` row (`status='active'`, `is_default=true`, currency EUR, `valid_from`
1 Jan 2027, `valid_to` 31 Dec 2027, fictional `seller_legal_name`), and every rate plan linked
through `contract_rate_plans` (`006_contracts_nationality.sql:32`).

Cities: Antalya, Bodrum, Istanbul (Aegean) and Dubai, Hurghada, Sharm (Levant) — the same city
spread the offline demo CSV uses, so reviewers see familiar names.

Allotment: `inventory_daily` rows for 180 nights from 2027-01-01, `allotment=5`, `price` in EUR
from 80 (Standard BB) to 140 (Family HB). Prices are static; no FX dependency in the demo.

### 5.5 SPO and stop-sale

- SPO: `special_offers` (`085_special_offers.sql`) — `type='early_booking'`, `pct=10`,
  `min_nights=5`, `sale_to` 60 days before `stay_from`, one `special_offer_rooms` row pointing at
  `Standard`. One per DMC, on a different hotel, so the price difference is visible in search.
- Stop-sale: there is **no** `hotel_stop_sales` table at base (`grep -rn hotel_stop_sales server/`
  returns nothing). Stop-sale is a rate plan flag: `admin-routes.ts:319` writes
  `rate_plan.stop_sale` when `active` goes false. The dataset sets `active=false` on one
  `HB-FLEX` plan per DMC and the acceptance check is that the plan is absent from search.

### 5.6 Ten bookings

| # | Sub | Status | Why this row exists | Spec |
| --- | --- | --- | --- | --- |
| 1 | A1 | `approved` | normal in-limit booking | S1-030, S1-032 |
| 2 | A1 | `pending` | operator/DMC queue view | S1-110, S1-112 |
| 3 | A1 | `cancelled` | cancel path + history | S1-112 |
| 4 | A2 | `awaiting_credit_approval` | limit exceeded, waits for DMC | S1-031, S1-032, S1-033 |
| 5 | A2 | `rejected` | DMC refuses the over-limit request | S1-034 |
| 6 | L1 | `approved` | second tenant, same flow | S1-023 |
| 7 | L1 | `approved` | SPO price applied | S1-021 |
| 8 | L2 | `awaiting_credit_approval` | second approval queue | S1-031 |
| 9 | L3 | `cancelled` | cancel with penalty policy from `rate_plans.cancellation_policy` | S1-112 |
| 10 | L3 | `draft` | draft booking, no stock held (`030_credit_limit_approval.sql:3` note) | S1-112 |

Statuses are the real CHECK set at base (`030_credit_limit_approval.sql:9`:
`draft, awaiting_credit_approval, pending, approved, rejected, cancelled`).
Each booking gets one `booking_nights` row per night (`002_v1_product_rules.sql:85`) and one
`booking_status_history` row per transition, with a real `actor_id` — reports and audit read them.

Credit rule to respect while seeding: an over-limit booking holds **no** stock and creates **no**
ledger row before approval (§S1.4, S1-033). Seed row 4 and 8 must therefore have
`inventory_daily.reserved` unchanged and no `finance_ledger`/proforma row.

Payment schedule (S1-102) is computed, not stored: `server/payment-schedule.ts`
`firstFridayTwoWeeksAfter(checkOut)` and `tests/server/payment-schedule.test.ts` (S1-102a/b) define
the expected value. The dataset only needs check-out dates that make the computed dates distinct
per DMC.

### 5.7 Logins

| Login | Role | Agency |
| --- | --- | --- |
| `pilot.operator@demo.bed4book.test` | `system_admin` | — |
| `pilot.ops@demo.bed4book.test` | `back_office` | operator |
| `admin@aegean.demo.bed4book.test` | `master_agency` | DMC Aegean |
| `admin@levant.demo.bed4book.test` | `master_agency` | DMC Levant |
| `a1..a3@aegean.demo.bed4book.test` | `sub_agency` | subs |
| `l1..l3@levant.demo.bed4book.test` | `sub_agency` | subs |

Demo password is set at load time and is not committed. TOTP is forced for admin roles
(`server/app.ts:141`), so the load must either enrol the demo admins or document the seed secret
out of band — flag for Claude, since enrolling by hand per DMC is 2 extra steps.

## 6. Load path and current coverage

There is no shared seed script at base. The three things that exist, and what they do not cover:

| Asset | What it seeds | Gap for this dataset |
| --- | --- | --- |
| `infra/scripts/perf-booking-p95.ts:23-40` | TRUNCATEs, then 2 agencies (`master`,`sub`), 1 user, N hotels, 2 rate plans each, `agency_hotel_sales`, `inventory_daily` | no DMC contract/signature/documents, no packages, no sub-agency tree, no contracts, no SPO, no bookings with status spread |
| `src/data/demo/*.csv` + `tests/demo-data.js:1` | 40 hotels, 5 contract rows, 20 flights, 3 DMC + 9 subs — **validation only** | never inserted into Postgres; no loader exists (`grep -rn "data/demo"` hits only the test) |
| per-test fixtures | each test builds its own minimal rows, e.g. `tests/server/agency-hierarchy.integration.test.ts:39,110`, `tests/server/nationality.integration.test.ts:142`, `tests/server/booking.integration.test.ts:105`, `tests/server/dmc-credit.integration.test.ts:170` | not a dataset; ids and names differ per file |

Consequence: the pilot dataset needs a new script (`infra/scripts/seed-pilot-v1.ts`, a separate
task) that inserts in FK order:

1. `packages` + `package_modules` (hotel module only) — `server/permissions.ts` is fail-closed, a
   DMC without a package sees 3 menu items only.
2. operator user.
3. 2 DMC agencies → `dmc_contracts`, 2 `dmc_signatures`, 4 `dmc_documents` each → admin approval.
4. 6 sub-agencies.
5. 6 hotels → rooms → rate plans → `hotel_contracts` → `contract_rate_plans` → `inventory_daily`.
6. `special_offers` + `special_offer_rooms`; stop-sale flag.
7. `agency_hotel_sales` (publication) per sub.
8. users per agency (`hashPassword` from `server/security.ts`).
9. bookings in the §5.6 order, plus `booking_nights` and `booking_status_history`.

Rows must use fixed UUIDs and deterministic `booking_no` values so a re-run is idempotent
(`ON CONFLICT DO NOTHING`), and the script must refuse to run unless the target DB name contains
`pilot` (the perf script's TRUNCATE habit is the counter-example).

## 7. Acceptance checks

SQL:

```sql
-- every sub sees only its parent DMC hotels (S1-022)
select a.name, count(s.id) from agencies a left join agency_hotel_sales s on s.agency_id=a.id
 where a.type='sub' group by a.name order by a.name;
-- credit queue matches §5.6 rows 4 and 8 (S1-032)
select status, count(*) from bookings group by status order by status;
-- over-limit rows hold no stock (S1-033)
select b.booking_no, sum(i.reserved) from bookings b
  join rate_plans p on p.id=b.rate_plan_id join inventory_daily i on i.rate_plan_id=p.id
 where b.status='awaiting_credit_approval' group by b.booking_no;   -- expect 0
```

UI walk (one pass, ~10 min): operator login → DMC list shows 2 → DMC Aegean login → menu shows
hotel modules → My Products lists 3 hotels + 1 SPO + 1 stopped plan → Sub-agencies lists 3 →
sub A2 login → search returns the 3 Aegean hotels, stopped plan missing, SPO hotel 10% cheaper →
book → status `awaiting_credit_approval`, no ledger → DMC approves → operator report counts it.

## 8. Open questions for Claude

1. Credit currency: `agencies.credit_limit_eur` is EUR-only at base (`030_credit_limit_approval.sql:5`).
   Keep the demo EUR-only, or ask owner whether the pilot must show a second currency?
2. TOTP for demo admins: enrol at seed time with a documented secret, or leave the enrolment
   screen as part of the demo script?
3. Should the dataset reuse the 40-hotel CSV names (offline demo) so screenshots match old demos,
   or use neutral `Pilot Hotel <city>` names? Current plan: neutral names, same city spread.
4. Exact owner values for platform fee and marketplace markup in the pilot (§S1.10 says default 0).

## 9. Row count summary

1 operator + 2 operator users, 2 DMCs, 1 package, 2 contracts, 4 signatures, 8 documents,
6 subs + 8 users, 6 hotels, 12 rooms, 18 rate plans, 6 hotel contracts, 180×18 inventory rows,
2 SPOs, 2 stopped plans, 18 publications, 10 bookings.
