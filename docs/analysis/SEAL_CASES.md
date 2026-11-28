# SEAL_CASES — resale chain + "Special Offer" seal, worked cases and 4-language strings

Task: #1388 (SERHAT, docs only). Measured on **PR #1220** head `7505907a`
(branch `feature/resale-seal-1`; first measured at `cf84c64c`, and `cf84c64c..7505907a` touches only
`server/admin-routes.ts`, `server/contract-import-routes.ts`, its test and `docs/CODEMAP.md`, so no
anchor below moved). Base `claude/clever-thompson-awnwcc` @ `238ed47f`. Nothing in this document is
measured on base: `special_offer_seal`, the seal keys and the resale tests exist only on that PR head.

Head drift since that measurement (re-read 2026-11-28): PR #1220 is now at `cf09639e`. Between
`7505907a` and `cf09639e` the only `server/app.ts` change is the bookings-export work (one import at
`:33`, `BOOKING_EXPORT_COLUMNS` at `:1238`, the back-office list handler at `:1242-1254`). So at that
head every `server/app.ts` line cited below shifts: +1 through the search and quote blocks
(`:272` -> `:273`, `:577` -> `:578`, `:670` -> `:671`, `:929` -> `:930`, `:933` -> `:934`,
`:951` -> `:952`, `:1086` -> `:1087`, `:1101` -> `:1102`, `:1194` -> `:1195`) and +5 from the
back-office block onward (`:1254` -> `:1259`, `:1516` -> `:1521`, `:1523` -> `:1528`,
`:1553` -> `:1558`, `:1593` -> `:1598`). The seal content itself is identical at both heads
(the same 9 `special_offer_seal` occurrences, byte for byte). Base has since moved from `238ed47f`
to `165858b8` (green base `3a066bf0`); no seal file, migration or test exists on base at any of the
three, so no row below is measured there.

Scope: S1.26 items 8-9 "ürün sahipliği" resale chain, and the S1-258 / S1-259a..h cases the task
names. Not in scope: the pricing chain arithmetic of S1-255, marketplace distribution rules
(S1.8), and the web UI (see F1).

Method: read only the PR diff of `server/app.ts` seal lines, `server/proforma.ts`,
`server/voucher.ts`, `server/documents-i18n.ts`, the migration and the test titles. No whole spec,
no `docs/CODEMAP.md`. No test was executed (this lane runs no code), so every row below means
"the test exists and asserts this", not "the test ran green". The file's
`skip = !DATABASE_URL ? "..." : false` plus the `if (skip && CI) throw` on lines 12-13 is the
repo-wide convention (67 of 78 `tests/server/*.integration.test.ts` files carry the same pair), and
CI provides `DATABASE_URL`, so the tests do execute there.

---

## 0. Summary

| Item | Result |
|---|---|
| Grid rows written | 12 = the requested 3 product-owner states (DMC-own direct rows 1-2, BED4BOOK rows 3-4 and 7-8, DMC-own opened to market rows 5-6) x 2 buyer states x 2 SPO states, plus 4 edge rows (9-12) + 7 channel rows |
| Grid rows with a named test | 5 of 12 (2 assert the seal true, 3 assert it false) |
| Grid rows with no test | 7 of 12 (G1-G7 below) |
| Seal tests in the file | 8 (S1-259a..h), plus 2 S1-258 privacy tests |
| Seal tests that can prove AR glyphs render | 0 (S1-259g reads the text layer only, see F2) |
| Channel rows with no test | 1 (voucher, G8) |
| Seal strings | 2 keys (`specialOffer`, `specialOfferText`) present in all 4 languages |
| Strings missing | **0** |
| Strings English-only | **0 for the seal keys**; the rest of the `ar`/`ru` blocks are still English (49 of 51 keys), so an AR proforma is 2 of 51 translated lines |
| Net/margin wording in the seal text | none (checked all 4 languages) |

Six findings. Two are High and change what the seal is worth today; four are Medium/Low or a clarification.

- **F1 (High): no web consumer.** `specialOfferSeal` appears 0 times in `web/`. The key is in the
  search response and in the booking response, but no card, list or detail screen renders it, and
  `specialOffer` (the SPO key) has no web consumer either. So the seal reaches the proforma and the
  voucher and nothing else in the product today.
- **F2 (High, pre-existing): the Arabic seal text cannot render.** `proforma.ts:10` and
  `voucher.ts:11` load `server/assets/fonts/DejaVuSans.ttf` only; PDFKit has no shaping or bidi.
  The AR value `عرض خاص` is correct in the dictionary and unreachable on the page. This is the
  same class as the earlier voucher AR finding, not a regression of #1220.

A note on the IDs: **S1-258 and S1-259 exist in no file on base or on the PR branch.**
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.26 (line 349) has 8 numbered items and its
test-ID line (line 361) ends at **S1-257**. The task brief's "S1.26 items 8-9" is item 8 (geçiş +
fiyat zinciri) plus item 9, which the spec does not have. S1-258/S1-259 are the proposal that PR
#1220's tests already use; they are not merged spec text. Every row below therefore cites
"PR #1220 test" plus the spec item it belongs to, not an S1-25x ID as if it were agreed.

---

## 1. What the server decides

The seal is one boolean expression, written twice (search and single-sale lookup):

```sql
(s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id AND NOT oa.is_platform_owner) AS special_offer_seal
```

- `server/app.ts:272` — inside `LOAD_CANDIDATES_SQL` (search fan-out), grouped at `:293`.
- `server/app.ts:670` — inside `publishedSale()` (the single-sale lookup the quote uses).
- `oa` is the hotel-owner agency (`JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active`,
  `app.ts:284`), so `NOT oa.is_platform_owner` means "the owner is a DMC, not BED4BOOK".

The three conditions map onto the spec's resale rules:

| Condition | Spec item | Meaning |
|---|---|---|
| `s.source = 'publication'` | §S1.26 item 4 | a direct publication (DMC own product to its own sub-agencies) |
| `h.owner_agency_id = buyer.parent_agency_id` | §S1.26 items 2, 4 | the hotel owner is the buyer sub-agency's parent DMC |
| `NOT oa.is_platform_owner` | §S1.26 items 1, 5 | the owner is not BED4BOOK |

Implication: a **market** sale (distribution rule) can never carry the seal, even when the selling
DMC's own product reaches a sub-agency of another DMC, because the source is `distribution_rule`.

The seal is then (a) copied into the search offer (`app.ts:577`), (b) frozen into the booking row on
insert (`app.ts:929`, `:933`, column from migration `166_booking_special_offer_seal.sql`), (c) echoed
in the booking response (`app.ts:951`), and (d) read back from the booking row — not from the request
— for the voucher (`app.ts:1523`) and the proforma (`app.ts:1593`). A client-sent `specialOfferSeal`
is never read anywhere.

---

## 2. Case grid

Legend: **Own** = the product belongs to the selling DMC and is published directly to that DMC's own
sub-agency (`publication`). **B4B** = the product belongs to BED4BOOK and was opened to the DMC by a
distribution rule. **Market** = a DMC's own product opened to the market, bought by another DMC.
"Seal" is the expected value of `specialOfferSeal`; SPO is the separate `specialOffer` key.

| # | Product owner | Buyer | Publication path | SPO active | Seal | `specialOffer` | Test | Result |
|---|---|---|---|---|---|---|---|---|
| 1 | DMC own | own sub-agency | publication | no | **true** | absent | S1-259a (`:152`) | covered |
| 2 | DMC own | own sub-agency | publication | yes | **true** | `{id,type,pct}` | S1-259h (`:162`) | covered, both keys |
| 3 | BED4BOOK | DMC own sub-agency | distribution rule | no | false | absent | S1-259b (`:175`) | covered |
| 4 | BED4BOOK | DMC own sub-agency | distribution rule | yes | false | `{id,type,pct}` | S1-259d (`:193`), S1-259f (`:209`) | covered (client-sent seal ignored) |
| 5 | DMC own | other DMC's sub-agency | market (distribution rule) | no | false | absent | S1-259c (`:184`) | covered |
| 6 | DMC own | other DMC's sub-agency | market | yes | false | `{id,type,pct}` | none | **gap G2** (untouched) |
| 7 | BED4BOOK | other DMC's sub-agency | market | no | false | absent | none | **gap G3** |
| 8 | BED4BOOK | other DMC's sub-agency | market | yes | false | `{id,type,pct}` | none | **gap G4** |
| 9 | BED4BOOK | buyer = the platform's own sub-agency | publication by platform | any | false | any | none | **gap G1** |
| 10 | DMC own | own sub-agency, hotel under another DMC | mixed | any | false | any | none | **gap G5** (owner mismatch) |
| 11 | DMC own | own sub-agency | publication, booking later cancelled | any | true (frozen) | frozen in `price_snapshot` | none | **gap G6** |
| 12 | DMC own | own sub-agency | publication, hotel sold/transferred | any | true (frozen) | frozen | none | **gap G7** (existing bookings keep seal) |

Rows 1-5 are the ones the owner decision actually asks for; rows 6-12 are the combinations I could
construct from the same three predicates and no test covers them. Rows 11-12 matter because the seal
is a booking column (`NOT NULL DEFAULT false`), so it is immune to later ownership changes — that is
the design intent and it is untested.

### 2.1 The seal per channel

| Channel | Field present | Source of truth | Test | Result |
|---|---|---|---|---|
| Search — `POST /api/agency/searches` (`app.ts:424`, roles `sub_agency` + `system_admin`) | `specialOfferSeal: true` (`:577`) | live SQL predicate | S1-259a/b/c/d (`:152/:175/:184/:193`) | covered |
| Booking response — `POST /api/agency/bookings` (`:951`) | `specialOfferSeal: true` | `sale.specialOfferSeal` from the same predicate | S1-259e/f (`:200/:209`) | covered |
| Proforma — `issueProforma()` (`:1593`) | row `[specialOffer, specialOfferText]` (`proforma.ts:108`) | booking column (`b.special_offer_seal`) | S1-259e/f/g (`:200/:209/:218`) | covered |
| Voucher — `sendVoucher()` (`:1523`) | row inserted at index 2 (`voucher.ts:106`) | booking column | **none** | **gap G8** |
| Booking detail — `GET /api/agency/bookings/:id` (`:1194`), `GET /api/backoffice/bookings/:id` (`:1254`) | `special_offer_seal` in the raw row (`:1101`) | booking column | none | API-only, no contract test |
| Booking list — `GET /api/agency/bookings` (`:1086`) | **absent** (select at `:1089` omits it) | — | none | by design |
| Web UI | **absent** (`web/` has 0 occurrences) | — | none | **F1** |

The proforma gates on `status ∈ {pending, approved}` (`PROFORMA_STATUSES`, `app.ts:1553`, 409 at
`:1560`) and the voucher on `status = approved` (`app.ts:1516`), so the document channels are only
reachable after the booking has left `draft`. The search and booking-response channels are reachable
immediately, which is why rows 1-5 can be observed without a human approval step.

The `specialOffer` column above is the **SPO** (special offer) key from `bestOffer()`, a different
feature from the seal: the seal says "the seller owns this product", the SPO says "there is a
discount on these dates". They travel on the same offer object and are independent; S1-259h
(`:162`) is the only row that asserts both at once.

Mutations that pin the seal (worth naming in review because they are the reverse proof):
`infra/mutations/M316.mjs` (seal lands on the BED4BOOK product), `M317.mjs` (booking row loses the
seal), `M318.mjs` (search leaks the platform margin, S1-258 family).

---

## 3. Seal strings in `server/documents-i18n.ts` at `7505907a`

Two keys were added, in the same position of every block, right after `stay`:

| Lang | `specialOffer` | `specialOfferText` | Script check | Net/margin wording |
|---|---|---|---|---|
| en (`:54`, `:55`) | `Special Offer` | `Exclusive product of the selling agency` | — | none |
| tr (`:109`, `:110`) | `Özel Teklif` | `Satıcı acentenin özel ürünü` | Turkish diacritics present | none |
| ar (`:162`, `:163`) | `عرض خاص` | `منتج خاص بوكالة البيع` | Arabic script present | none |
| ru (`:215`, `:216`) | `Особое предложение` | `Эксклюзивный продукт агентства-продавца` | Cyrillic present | none |

- **Present in all 4 languages: yes.** Key sets: `en` 53, `tr` 53, `ar` 51, `ru` 51.
  The two keys missing from `ar`/`ru` are `customerReference` and `clientReference` — a pre-existing
  gap, not part of this PR, and not used by the seal row.
- **Translated: yes for both keys in all 4.** They are the only `ar`/`ru` keys with real
  translations added by this PR.
- **No net/margin wording: correct.** The strings say "of the selling agency" / "of the selling
  agency's product". No `net`, `margin`, `markup`, `platform`, `supplier`, `cost` or `commission`
  token appears in any of the 8 values. This matters because the same PDF deliberately hides the
  seller DMC's legal name on a marketplace sale (`visibleBooking`, `app.ts:1160` comment block), and
  a seal text that named the platform margin would undo that.

### 3.1 Language behaviour of the rest of the dictionary (context for review)

`t()` is `dict[lang]?.[key] ?? dict.en[key] ?? key` (`documents-i18n.ts:229-236`), so a missing key
silently falls back to English. At this head:

- `ar` and `ru` still hold **49 of their 51** values as byte-identical copies of the English string.
  Only `specialOffer` and `specialOfferText` are genuinely translated. An Arabic proforma therefore
  prints 2 translated lines in an otherwise English document.
- `docLangOf()` (`:237-241`) maps anything unknown to `en`, and the booker's language comes from
  `agencies.document_language` (`app.ts:1101` detail select), so a sub-agency set to `ar` gets the
  Arabic block and the English fallback for the other 49 keys.
- S1-259g (`tests/server/resale-seal.integration.test.ts:218`) asserts only that the AR proforma
  does **not** print the English seal text — `assert.doesNotMatch(text, /Exclusive product of the
  selling agency|special offer/i)`. It never asserts that the Arabic seal text appears, so it passes
  on an English document *and* on an unshaped Arabic one. Its title ("prints the seal in its own
  language") is stronger than its assertion — see F2.

---

## 4. Findings

**F1 — the seal never reaches the web UI (High, functional gap, out of this PR's file set).**
`git grep -c specialOfferSeal` over `web/` at `7505907a` returns 0. The search card, the booking list
and the booking detail do not read the key; `specialOffer` has no web consumer either. So a sub-agency
sees a normal card for a sealed product and only learns about the seal from the proforma or the
voucher. The API contract is correct; the product is not. This belongs to the UI lane, and the fix
needs two new `web/i18n.js` keys per language (there is no `specialOffer` key in `web/i18n.js`:
`grep -c "specialOffer\|spo\."` = 0).

**F2 — the Arabic seal prints unshaped and unmirrored (High, pre-existing renderer limit).**
`server/proforma.ts:10` and `server/voucher.ts:11` set
`FONT_REGULAR = server/assets/fonts/DejaVuSans.ttf` and register only `regular` + `bold`
(`proforma.ts:69-70`, `voucher.ts:67-68`). The font is **not** the problem: a direct `cmap` read of
`DejaVuSans.ttf` shows the Arabic block present (`0627 0644 0639 0631 0636 062E 0635`), plus `0606`,
`0674`, `FB52` and `FE70`, so every glyph in `عرض خاص` exists. The problem is that PDFKit performs no
Arabic shaping (letters do not join into their initial/medial/final forms) and no bidi reordering, so
the seal prints as isolated, left-to-right letters. It is legible-ish and wrong. `pdfText()` reads the
text layer, so S1-259g cannot see this. Same class as the earlier voucher AR finding; not introduced
by #1220.

**F3 — the voucher seal row is untested (Medium).**
`voucher.ts:106-108` splices three rows into the fixed array, in this order: the seal at index 2
(`:106`), `clientReference` at index 1 (`:107`), then `customerReference` at index 2 when a client
reference exists, else index 1 (`:108`). Net effect: above `checkIn` the rows read
`bookingNo, status, [clientReference], [customerReference], [specialOffer], hotel, ...`. The order is
deterministic today, but three `splice` calls that each hard-code an index are one insertion away
from landing in the wrong place. No test asserts that the voucher carries the seal, and no test
asserts the row order. The proforma is safer: it places the row by spread inside a fixed position
(`proforma.ts:108`, `...(p.specialOfferSeal ? [[L("specialOffer"), L("specialOfferText")]] : [])`),
so it cannot collide with a following insertion. That asymmetry is why the proforma is tested
(`:200`, `:209`, `:218`) and the voucher is not — the voucher is the harder one.

**F3b — the voucher prints only two states (Medium, spotted while checking F3).**
`voucher.ts:87` renders `status === "approved" ? L("statusApproved") : v.status`, and the route gate
(`app.ts:1516`) already requires `approved`, so the ternary can only ever print the translated
"approved". Every other status would print the raw enum token. No consequence for the seal; recorded
because the seal row sits in the same array and a reviewer will ask.

**F4 — the seal is signed into the quote (this is correct; recorded because it looks wrong).**
`signQuote()` carries `...(row.special_offer_seal ? { specialOfferSeal: true } : {})` (`app.ts:577`),
so the seal travels inside the signed quote payload and cannot be flipped by a client. The booking path
re-reads it from the payload (`:933`) and stores that (`:951`), then migrates it into the booking row.
A first read of `special_offer_seal` around the quote builder can look like the seal is only a display
flag; it is not. No action. Listed so a reviewer does not report it as a gap.

**F5 — `special_offer_seal` is not in the booking list select (Low, by design).**
`GET /api/agency/bookings` (`app.ts:1086`) selects exactly ten columns
(`id, booking_no, status, check_in, check_out, room_count, total, currency, created_at, hotel_name`)
and omits the seal, so a copy printed from the list cannot mark it. The detail routes do select it
(`app.ts:1101` for the agency detail, `:1194` route; the back-office detail at `:1254`), and the
voucher payload carries it (`:1593`). A list badge (see F1) needs the column added to that select.

**F6 — the seal's two neighbours on the same page fall back to English in AR/RU (Medium, content gap).**
The seal pair is genuinely translated in all four languages (`specialOffer`: `Special Offer` /
`Özel Teklif` / `عرض خاص` / `Особое предложение`; `specialOfferText`: `Exclusive product of the selling
agency` / `Satıcı acentenin özel ürünü` / `منتج خاص بوكالة البيع` / `Эксклюзивный продукт
агентства-продавца`). But the two rows that the seal row is spliced next to,
`clientReference` and `customerReference`, are **absent** from the `ar` and `ru` blocks (51 keys vs 53
for `en`/`tr`). `t()` falls back to `dict["en"][key] ?? key` (`documents-i18n.ts`), so an Arabic
voucher that prints the seal correctly still shows `Client reference` and `Customer reference` in
English two lines above it. Pre-existing (`documents-i18n.ts` is not in #1220's file set), but it is
the exact page this PR makes bilingual, so it belongs in this report.

---

## 5. Gaps, in priority order

Ordered by cost to fix, cheapest first.

| Gap | What is missing | Suggested case |
|---|---|---|
| G8 | voucher seal row and its position with 0/1/2 references | a new case after S1-259h |
| G2 | market sale with an active SPO keeps `specialOfferSeal` false | `S1-259j` |
| G1 | platform-owned product published by the platform: seal stays false | `S1-259k` |
| G5 | owner mismatch (hotel owned by a third DMC): seal false | `S1-259l` |
| G6 | the seal survives cancellation (frozen column) | `S1-259m` |
| G7 | the seal survives an ownership change (frozen column) | `S1-259n` |
| G3/G4 | BED4BOOK product bought through the market, SPO both ways | extend `S1-259c` |
| — | F1 web keys + a UI case; F2 Arabic glyph test (needs a renderer proof, not `pdfText`) | UI lane |

I did not write these tests: this lane is docs only. Each row names what the case would assert so the
code lane can pick it up without re-deriving the predicates.

---

## 6. Evidence table

| Claim | Where |
|---|---|
| seal predicate (search) | `server/app.ts:272` |
| seal predicate (single sale) | `server/app.ts:670` |
| hotel-owner join used by the predicate | `server/app.ts:284` |
| GROUP BY carries the new column | `server/app.ts:293` |
| search offer key | `server/app.ts:577` |
| `Sale.specialOfferSeal` | `server/app.ts:627`, set at `:690` |
| booking insert column + param | `server/app.ts:929`, `:933` |
| booking response key | `server/app.ts:951` |
| detail select column | `server/app.ts:1101` |
| agency/backoffice detail routes | `server/app.ts:1194`, `:1254` |
| voucher hand-off | `server/app.ts:1523` |
| proforma hand-off | `server/app.ts:1593` |
| proforma row | `server/proforma.ts:108` |
| voucher row splice | `server/voucher.ts:106` |
| migration | `server/migrations/166_booking_special_offer_seal.sql` (5 lines, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) |
| dictionary keys | `server/documents-i18n.ts:54/55`, `:109/110`, `:162/163`, `:215/216` |
| dictionary fallback | `server/documents-i18n.ts:229-236` |
| fonts | `server/proforma.ts:10`, `server/voucher.ts:11` |
| proforma status gate | `server/app.ts:1553`, `:1560` |
| voucher status gate | `server/app.ts:1516` |
| spec §S1.26 (8 items, IDs end at S1-257) | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:349-361` |
| tests | `tests/server/resale-seal.integration.test.ts:127/140/152/162/175/184/193/200/209/218` |
| mutations | `infra/mutations/M316.mjs`, `M317.mjs`, `M318.mjs` |

Base `238ed47f` holds none of these lines (`server/migrations` stops at `161_atlas_autonomy.sql`,
migration number 166 is free) — every reference above is PR #1220's head.

---

## 7. Suggested next steps (not done here)

1. Code lane: add the voucher case (G8) and the market-SPO case (G2). Both are cheap: the predicates
   exist and the fixtures (`openOwnToMarket`, `openOwnDirect`) already build the worlds.
2. UI lane: render the seal on the result card and the detail screen, and add `specialOffer` to
   `web/i18n.js` in 4 languages (currently 0 occurrences).
3. Spec owner: decide whether S1-258/S1-259 become the §S1.26 test IDs. The tests already use them,
   the spec ends at S1-257, and a fourth ID slot is free after S1-257. Spec-text edits go through
   Claude first, so this document records the gap and does not touch the spec file.
4. Arabic PDF: treat it as a shaping + bidi task only. `DejaVuSans.ttf` already carries the Arabic
   block (verified by reading its `cmap`), so no font swap is needed; PDFKit needs shaping (letter
   joining into initial/medial/final forms) and bidi reordering, and the voucher/proforma tables need
   logical, not physical, column order. The dictionary is already correct.
