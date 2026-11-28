# SEARCH-CARD-CASES — result card acceptance cases and test data (§3.4)

Task #1449. Docs-only. Base `165858b8`, 2026-11-28.

Spec source: `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` §3.4 *Sonuç listesi ve kart
bilgisi* (heading line 95). The card bullet is line 96; the facility-detail bullet is line 97.
Everything else in this file is a statement about a **PR description or a doc already on base** —
no server or web code was read for it, as the task asks.

Response-shape evidence used (no code reading):
`payload = { results, pagination }` (`docs/analysis/API_OUT_v1.md:82`, `HOTEL_INV_CHECK.md:57`);
`r.nights[0]` comes from a `json_agg(... ORDER BY d.stay_date)` (`HOTEL_INV_CHECK.md:57`);
`starRating` / `board` / `roomType` / `freeCancellationUntil` / `amenities` / `facets` are added by
PR #747 (SEARCH-F1, head `21bfa197`); `state` + `sources` by PR #846 (head `44b9a48e`);
today's card content and the "one card per offer" fact from `docs/analysis/UI_SEARCH_REDESIGN.md`
lines 56, 60, 67, 220-224 (on base).

Status vocabulary: **READY** the field renders today · **WAIT-747** / **WAIT-846** field arrives
with that PR · **CLIENT** no response field needed, the screen already holds the value ·
**MISSING** no field exists in any documented shape.

## 1. What §3.4 requires on one card, and what feeds it

| # | §3.4 card field | response field (documented) | status |
| --- | --- | --- | --- |
| 1 | tesis adı (facility name) | hotel name on the offer row | READY |
| 2 | konum (location) | hotel location / area on the offer row | READY |
| 3 | görsel/içerik (visual/content) | — no image field in any documented shape | MISSING |
| 4 | yıldız (star, "varsa") | `starRating` | WAIT-747 |
| 5 | puan (guest score, "varsa") | — no review-score field documented | MISSING |
| 6 | konaklama tarih aralığı | `nights[]` (one row per night, ordered by stay date) | READY |
| 7 | misafir/oda özeti | search request itself (adults, children, rooms) | CLIENT |
| 8 | oda özeti | `roomType` | WAIT-747 (room name renders today) |
| 9 | pansiyon özeti | `board` | READY (partial today, completed by #747) |
| 10 | iptal koşulu | `freeCancellationUntil` | WAIT-747 (terms text renders today) |
| 11 | vergiler dâhil toplam fiyat | `total` per offer row | READY |
| 12 | para birimi | currency of the offer row | READY |

Grouping ("one hotel, one card") is not in the §3.4 bullet text; it is the display rule recorded in
`UI_SEARCH_REDESIGN.md:24,56,220` and gap row 5 of `SEARCH-GAP.md` §4 ("one card per offer"). It is
included below because the card cannot satisfy §3.4 sensibly while the same hotel repeats.

## 2. Acceptance cases

Precondition for every case: a sub-agency user with a published hotel contract searches a stay with
at least one winning offer. "Card" means one rendered result tile in the results list.

| ID | case | expected | field / rule | status |
| --- | --- | --- | --- | --- |
| CARD-01 | Card shows the hotel name | exact facility name from the offer row | hotel name | READY |
| CARD-02 | Card shows the location | city/area text from the offer row | location | READY |
| CARD-03 | Card shows a visual or a content placeholder | image when the hotel has one, otherwise a labelled placeholder; never an empty box | — | MISSING (no image field) |
| CARD-04 | Card shows the star rating | star count when `starRating` is present | `starRating` | WAIT-747 |
| CARD-05 | Card shows a guest score | score when the source provides one | — | MISSING (no score field) |
| CARD-06 | Unknown stars or score are not shown as a value | block hidden or "not rated"; never `0` stars, `0.0`, or an empty star row | null means unknown (`#747` rule: "a value the source does not verify stays `null`") | WAIT-747 |
| CARD-07 | Card shows the stay dates | check-in and check-out of the stay, in the user's date format | `nights[]` | READY |
| CARD-08 | Card shows the night count and the price basis | "3 nights" and a price that is the whole-stay total, not one night | `nights.length`, `total` | READY |
| CARD-09 | Card shows the guest/room summary | adults, children and room count as searched | search request | CLIENT |
| CARD-10 | Card shows the room summary | room name and bed/capacity when known | `roomType` | WAIT-747 (name only today) |
| CARD-11 | Card shows the board summary | board code expanded to the user's language ("Breakfast included", "All inclusive") | `board` | READY (partial) |
| CARD-12 | Card shows the cancellation condition as a phrase | "Free cancellation until 12 Dec" or "Non-refundable" | `freeCancellationUntil` | WAIT-747 (terms text today) |
| CARD-13 | Unknown cancellation is never read as free | when the deadline is `null`, the card says the terms are unavailable; it must not print "free cancellation" | null rule (`#747`, §3.3) | WAIT-747 |
| CARD-14 | Card shows the total price including taxes | one price for the whole stay, no "+ taxes" surprise at booking | `total` (§3.4 wording) | READY |
| CARD-15 | Card shows the currency of that offer | currency code or symbol of the offer row; never the user's default when the offer differs | currency | READY |
| CARD-16 | Taxes and fees are not itemised on the card | the card states one inclusive total; a breakdown is a detail-screen duty (§3.4 line 97) | — | READY (by omission) |
| CARD-17 | One card per hotel | a hotel with three winning offers renders one card, not three | display rule | MISSING (one card per offer, `UI_SEARCH_REDESIGN.md:56`) |
| CARD-18 | The extra offers are reachable | the card shows "3 offers" and expands in place, cheapest first | display rule (`:220`) | MISSING |
| CARD-19 | Duplicate rows for the same hotel do not repeat | after grouping, no hotel appears twice on the page | display rule (`:220-221`) | MISSING |
| CARD-20 | Detail view covers the §3.4 detail bullet | room-based content, bed/capacity, board, cancellation and payment policies, tax/fee explanation, content freshness | offer detail | MISSING (flat text list today, `:224`) |

Rules that apply to all cases:

- **One price basis.** Never mix a per-night price and a whole-stay total on the same surface. A
  card that prints `total` and a per-night figure must label both.
- **Null is not zero.** `null` `starRating`, `board`, `roomType` or `freeCancellationUntil` means the
  source did not verify the value. It must not render as `0`, "0 stars", or "free cancellation"
  (`#747` rule, §3.3 unknown rule).
- **Currency precision.** Format with the offer's minor units (JPY 0, EUR 2, KWD 3). A hardcoded two
  decimals breaks a JPY or KWD card; the same defect class is recorded in
  `docs/analysis/TOUR_MINOR_UNITS.md` for tour money.
- **The card never invents a term.** If a field is absent, the card shows the unknown state, not a
  plausible default. A wrong "free cancellation" is a money error, not a cosmetic one.

## 3. Test data (3 hotels, 7 offers)

Synthetic fixture proposal for the pilot dataset. No DB write is included; values exist to exercise
every case above, and the cases name the column they prove.

| hotel | stars | score | offer | room | board | cancellation | total | nights | occupancy | proves |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Antalya Grand Resort | 5 | 9.1 | A1 | Double Sea View | BB | free until 12 Dec 2026 | 1 240,00 EUR | 3 | 2 adults, 1 room | 01 02 04 05 07 08 11 12 17 18 |
| Antalya Grand Resort | 5 | 9.1 | A2 | Double Sea View | HB | non-refundable | 1 180,00 EUR | 3 | 2 adults, 1 room | 11 12 13 17 18 |
| Antalya Grand Resort | 5 | 9.1 | A3 | Family Suite | AI | free until 10 Dec 2026 | 1 460,00 EUR | 3 | 2 adults, 2 children, 1 room | 09 10 11 17 18 |
| Istanbul City Hotel | 3 | — | B1 | Standard Single | BB | free until 48 h before | 540,00 TRY | 2 | 1 adult, 1 room | 05 06 11 |
| Istanbul City Hotel | 3 | — | B2 | Standard Double | RO | unknown (null) | 610,00 TRY | 2 | 2 adults, 1 room | 06 11 13 |
| Kyoto Ryokan | — | — | C1 | Tatami Room | HB | non-refundable | 96 000 JPY | 3 | 2 adults, 1 room | 04 06 14 15 (0-decimal) |
| Kyoto Ryokan | — | — | C2 | Tatami Room | HB | free until 20 Nov 2026 | 104 000 JPY | 3 | 2 adults, 1 room | 12 15 (0-decimal) 19 (allotment 1: low-stock) |

How the rows are used: A1-A3 give one hotel with three offers (grouping, cheapest-first expansion,
board and cancellation differences on the same room). B1-B2 give a hotel with **no** guest score and
one offer whose cancellation is unknown (CARD-05, CARD-06, CARD-13). C1-C2 give a hotel with **no**
stars and a zero-decimal currency (CARD-04, CARD-06, CARD-15 precision). C2's past free-until date
must not print as "free cancellation" either — an expired deadline is not a benefit.

## 4. Findings

1. **Grouping is the cheapest win and needs no server change.** `UI_SEARCH_REDESIGN.md:220` states the
   server already returns hotel fields, so grouping by hotel id and a folded "N offers" row are
   `web/`-only. This is gap row 5's display half; CARD-17..19 are the acceptance set for it.
2. **Cancellation and star data are one merge away.** `freeCancellationUntil` and `starRating` exist
   only on PR #747. Until it merges, CARD-04, CARD-06, CARD-12 and CARD-13 cannot pass, and the card
   keeps the free-text terms line it has today.
3. **Guest score has no source.** §3.4 says "yıldız/puan (varsa)". Stars will exist after #747; a
   guest score appears in no documented response shape. Showing one means adding a supplier review
   field, which is a data-source decision, not a UI task — say "not rated" until then (CARD-05).
4. **Tax itemisation is not a card duty.** §3.4 asks for "vergiler dâhil toplam fiyat" on the card, so
   the inclusive `total` satisfies it (CARD-14, CARD-16). A tax/fee *explanation* belongs to the
   detail screen (line 97) and needs a field that does not exist yet (CARD-20).
5. **The wrong-cancellation risk is real.** An unknown `freeCancellationUntil` rendered as "free
   cancellation" would promise a waiver the contract does not give. CARD-13 is the regression case for
   it and should be written before the card is restyled.
6. **Visual is genuinely missing.** No documented shape carries an image, so §3.4's görsel/içerik item
   is unmet (CARD-03). A placeholder is the honest interim, not a stock photo.

## 5. Status

20 cases: 8 READY, 5 WAIT-747 (`starRating`, `roomType`, `freeCancellationUntil`), 1 CLIENT, 6 MISSING
(3 card fields plus 3 grouping cases and the detail screen), plus a 7-row test fixture and 6 findings.
No case is claimed green on base: the card today renders name, location, category, room, board, terms
and price (`UI_SEARCH_REDESIGN.md:223`), which covers CARD-01, CARD-02, CARD-09, CARD-11 (partial),
CARD-14, CARD-15 and CARD-16 only.

Reviewed PRs read for this doc: #747 `21bfa197`, #846 `44b9a48e`. Docs read on base:
`API_OUT_v1.md`, `HOTEL_INV_CHECK.md`, `UI_SEARCH_REDESIGN.md`, `SEARCH-GAP.md`, `TOUR_MINOR_UNITS.md`.
