# SEARCH-PERF golden prices, recomputed by hand

Task #1372. Supports PR **#1333** SEARCH-PERF-1 (#1312).
Base `1d24a985`; measured PR head **`b2eaf75c`**; fixture `tests/server/fixtures/search-perf-golden.json`
(306 lines); seed `tests/server/search-perf-golden.integration.test.ts`.

**Verdict: 27 of 27 numeric values match the fixture, 0 mismatch. The 6 `specialOffer` echoes also match.
The fixture is correct and the seed is faithful to spec S1.30 §2b (SPO on the net, before markup and
platform fee).** No defect found; nothing in PR #1333 changes the prices.

Everything below is recomputed in integer minor units (EUR = 2 digits = cents) with the shipped helper
functions `parseMinor`, `applyOfferToNet`, `nightlySellMinor` and `platformFeeMinor`, not with floats.

---

## 1. What the seed actually inserts

| Item | Value in the test |
| --- | --- |
| Agencies | `Perf Master` (`...a000...001`, type `master`), `Perf Sub` (`...a000...002`, type `sub`, **no parent**) |
| User | `golden@perf.local`, role `sub_agency`, agency = Perf Sub |
| Hotels | `Golden Hotel One` (`...c...001`), `Golden Hotel Two` (`...c...002`), owner = Perf Master, Antalya, `active` |
| Rooms | one `Double` per hotel (`max_adults 2`, `max_children 2`) |
| Rate plans | RP1 H1 `AI`, RP2 H1 `BB`, RP3 H2 `BB`, all EUR |
| `agency_hotel_sales` for Perf Sub | H1/RP1 `percent 12.5`; H1/RP2 `percent 10`; H2/RP3 `fixed 7` |
| `inventory_daily` 2031-05-10..12, all three plans | 80, 85, 90 EUR (80 + 5 per day), allotment 5 |
| Special offer | H1 only, `discount 10 %`, `min_nights 1`, stay `2031-05-01..2031-06-01`, sale window 2020..2035, **no room link** (so every room of H1) |
| Stay | S1: 2031-05-10 → 05-13 (3 nights); S2: 2031-05-11 → 05-13 (2 nights) |
| Rooms / adults / children | 1 room, 2 adults, 0 children, nationality `TR` |

Consequences that matter for the arithmetic:

- The sub has no `parent_agency_id`, so the platform-fee column resolves to `'0'`
  (`server/app.ts:270` needs `h.owner_agency_id = buyer.parent_agency_id`). No platform fee in either search.
- `effective_agency_sales()` labels `agency_hotel_sales` rows `source = 'publication'`
  (`server/migrations/010_distribution_rules.sql:80`), so the code takes the plain-publication branch,
  **not** the `distribution_rule` marketplace chain.
- The offer is hotel-scoped to H1, so H2/RP3 gets no discount; `bestOffer` returns null there
  (`server/special-offer-pricing.ts:35`).

## 2. Order of operations (code at `b2eaf75c`)

1. Net per night from `inventory_daily.price`, parsed to cents: `parseMinor("80.00", 2) = 8000`
   (`server/pricing.ts:8`).
2. **SPO lowers the net before markup and platform fee**: `applyOfferToNet(8000, date, {pct:10}) = 7200`
   (`server/special-offer-pricing.ts:55`; called from `server/app.ts:509-514`). This is exactly S1.30 §2b
   item 2 (spec line 420 on base). That section's only test ID is **S1-344** (line 425) and it covers
   menu/module connectivity, not the SPO ordering, so no spec ID asserts this rule today.
3. Markup per night: `nightlySellMinor(net, markup, 2)` (`server/pricing.ts:34`):
   percent → `Math.round(net * (100000 + milliPercent) / 100000)`; fixed → `net + parseMinor(value, 2)`.
4. Platform fee: `platformFeeMinor(net, "0", 2) = 0` (`server/pricing.ts:189`).
5. Night sell = step 3 + step 4; **total = sum of the rounded per-night sells** × rooms
   (`server/pricing.ts:114-115`; rooms = 1 here).
6. The applied offer is echoed as `specialOffer` (`server/app.ts:520`) and signed into the quote (`server/app.ts:558`).

## 3. Worked arithmetic, night by night

Net is the contract net; 10 % SPO is applied to H1 only, then the plan's markup, rounding half-up to cents.

| Plan | Markup | Night | Base net | After SPO | Sell (exact) | Sell (2 dp) |
| --- | --- | --- | --- | --- | --- | --- |
| H1 RP1 AI | percent 12.5 | 05-10 | 80.00 | 72.00 | 72.00 × 1.125 = 81.0000 | **81.00** |
| H1 RP1 AI | percent 12.5 | 05-11 | 85.00 | 76.50 | 76.50 × 1.125 = 86.0625 | **86.06** |
| H1 RP1 AI | percent 12.5 | 05-12 | 90.00 | 81.00 | 81.00 × 1.125 = 91.1250 | **91.13** |
| H1 RP2 BB | percent 10 | 05-10 | 80.00 | 72.00 | 72.00 × 1.10 = 79.2000 | **79.20** |
| H1 RP2 BB | percent 10 | 05-11 | 85.00 | 76.50 | 76.50 × 1.10 = 84.1500 | **84.15** |
| H1 RP2 BB | percent 10 | 05-12 | 90.00 | 81.00 | 81.00 × 1.10 = 89.1000 | **89.10** |
| H2 RP3 BB | fixed 7 | 05-10 | 80.00 | 80.00 (no offer) | 80.00 + 7.00 | **87.00** |
| H2 RP3 BB | fixed 7 | 05-11 | 85.00 | 85.00 (no offer) | 85.00 + 7.00 | **92.00** |
| H2 RP3 BB | fixed 7 | 05-12 | 90.00 | 90.00 (no offer) | 90.00 + 7.00 | **97.00** |

Two rounding cases are exercised on purpose-looking values:

- `86.0625 → 86.06` (the third and fourth decimals are `.0625`, below half a cent).
- `91.1250 → 91.13` (JS `Math.round` rounds `.5` up). A switch to banker's rounding would give `91.12`
  and a total of `258.18`, so this row is the fixture's rounding guard.

The SPO helper's own rounding is **not** exercised: 10 % of 80.00 / 85.00 / 90.00 is exact in cents.
A percentage that lands on a half cent (for example 5 % of 85.00 = 80.75, still exact) would be needed to
test `applyOfferToNet` rounding. Note this as a coverage limit, not a defect.

## 4. Search 1 — 2031-05-10 → 05-13, 3 nights, 1 room, TR

| Hotel / plan | Markup | Nights (expected = fixture) | Expected total | Fixture total | Payment total | SPO echo | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| H1 Golden Hotel One / AI | percent 12.5 | 81.00 / 86.06 / 91.13 | 258.19 | 258.19 | 258.19 | 10 % | MATCH |
| H1 Golden Hotel One / BB | percent 10 | 79.20 / 84.15 / 89.10 | 252.45 | 252.45 | 252.45 | 10 % | MATCH |
| H2 Golden Hotel Two / BB | fixed 7 | 87.00 / 92.00 / 97.00 | 276.00 | 276.00 | 276.00 | none | MATCH |

`pagination` in the fixture is `page 1, limit 50, total 3, hasMore false` — three offers, three different
equivalence keys (two hotels, two boards), so all three survive winner selection.

## 5. Search 2 — 2031-05-11 → 05-13, 2 nights, 1 room, TR

| Hotel / plan | Markup | Nights (expected = fixture) | Expected total | Fixture total | Payment total | SPO echo | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| H1 Golden Hotel One / AI | percent 12.5 | 86.06 / 91.13 | 177.19 | 177.19 | 177.19 | 10 % | MATCH |
| H1 Golden Hotel One / BB | percent 10 | 84.15 / 89.10 | 173.25 | 173.25 | 173.25 | 10 % | MATCH |
| H2 Golden Hotel Two / BB | fixed 7 | 92.00 / 97.00 | 189.00 | 189.00 | 189.00 | none | MATCH |

Night totals: 3 + 3 + 2 + 2 + 3 + 3 = 15 night prices, 6 offer totals, 6 payment totals = **27 values**,
all equal. The 6 `specialOffer` echoes (present with `pct 10` on both H1 offers in both searches, absent on
H2) also match the fixture.

## 6. Checks that the fixture is falsifiable (what a regression would look like)

| Injected change | First row to move | Value it would produce |
| --- | --- | --- |
| SPO dropped entirely | H1 RP1 05-10 | 80.00 × 1.125 = 90.00; total 286.88 (today 81.00 / 258.19) |
| SPO dropped on RP2 | H1 RP2 05-10 | 88.00; total 280.50 (today 79.20 / 252.45) |
| Rounding switched to banker's | H1 RP1 05-12 | 91.12; total 258.18 (today 91.13 / 258.19) |
| Markups swapped (RP1 10 %, RP2 12.5 %) | both H1 totals | 252.45 and 258.19 exchange places |
| SPO applied after markup (fixed markup case only) | H2 RP3 | unchanged here — H2 has no offer, so this order bug is **not** caught by this seed |
| Platform fee 5 % on the net added | every total | S1 totals 269.67 / 263.93 / 288.75 (fee is a share of the net, not of the sell price) |

The fixed-markup order case and a non-zero platform fee are not covered by this seed. Both are worth a
separate golden row if the owner wants the "SPO before markup" rule proven for a fixed markup too.

## 7. Coverage limits (stated, not defects)

- `rooms = 1`; no multi-room multiplication is exercised (total × rooms at `server/pricing.ts:118`).
- One `roomOccupancies` entry with no children; occupancy-based per-room pricing (`roomNets`) and child
  age bands are not exercised.
- No `payment` currency requested, so `payment` is the contract currency and no FX conversion runs.
- No `distribution_rule` rows, so the marketplace chain (`priceMarketplaceChain`) is not exercised.
- No platform fee, as explained in §1.
- `location` filter and pagination bounds are not exercised beyond the default page.

## 8. Evidence anchors (at PR head `b2eaf75c`, base `1d24a985`)

| Claim | Anchor |
| --- | --- |
| Search route | `server/app.ts:422` |
| SPO applied to the night net before markup | `server/app.ts:509-514` |
| SPO helper and highest-pct selection | `server/special-offer-pricing.ts:35`, `:55` |
| Percent / fixed nightly markup, half-up | `server/pricing.ts:34` |
| Sell per night and total = sum × rooms | `server/pricing.ts:114-115` |
| Platform fee helper | `server/pricing.ts:189` |
| Platform fee column needs a parent agency | `server/app.ts:270` |
| `agency_hotel_sales` reported as `publication` | `server/migrations/010_distribution_rules.sql:80` |
| Spec rule (net before markup/fee, highest pct, snapshot) | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:420` (S1.30 §2b item 2) |
| Spec test ID for §2b | same file `:425` (S1-344, menu connectivity - not a pricing test) |
| Golden test and fixture | `tests/server/search-perf-golden.integration.test.ts`, `tests/server/fixtures/search-perf-golden.json` - both live only on PR #1333's branch, not on base |

## 9. How to re-derive

```bash
DATABASE_URL=... npm run db:migrate
node --test tests/server/search-perf-golden.integration.test.ts          # compares against the fixture
UPDATE_GOLDEN=1 DATABASE_URL=... node --test tests/server/search-perf-golden.integration.test.ts
```

The second command rewrites the fixture. On a correct build it rewrites the file with identical values;
a diff means the pricing chain changed and the golden assertion is doing its job.

## 10. Conclusion

| Metric | Result |
| --- | --- |
| Offers checked | 6 (3 plans × 2 searches) |
| Per-night prices checked | 15 |
| Offer totals checked | 6 |
| Payment totals checked | 6 |
| Numeric values matched | **27 / 27** |
| `specialOffer` echoes matched | 6 / 6 |
| Mismatches | **0** |

The fixture at `b2eaf75c` is arithmetically correct for the seed: nightly 80 / 85 / 90 EUR, SPO 10 % on the
H1 net, markups 12.5 % / 10 % / fixed 7, no platform fee, half-up rounding per night. SEARCH-PERF-1's
statement caching and parallel rule/offer loading do not alter any value.
