# TOUR-MINPAX-CASES — S1-307 below-minimum departure cancel

Task #1476 (this lane, docs-only). Supports **JARVIS-G #1470 TOUR-MINPAX-1**; this PR carries no
code, no test and no spec text. Measured 2026-11-28 17:05-17:12 UTC.

| Item | Value |
| --- | --- |
| Spec | S1.29 §3.3 — `docs/spec-atlas-export` @`708b8202`, `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:449-453`; rule at **452** |
| Test ID | **S1-307** — same file, ID list at line **470** ("en az kişi altı kalkış iptali e-posta ve yükleyen koşuluyla ücret") |
| Measured on | `feature/tour-1` @`7467fffd` (PR #1221), `feature/tour-ops-2` @`8181a91b` (PR #1273) |
| Base | `1e7b75b4` (`claude/clever-thompson-awnwcc`) |
| Not measured | `feature/tour-minpax-1` — did not exist on origin at 17:10 UTC (JARVIS-G LOCK 17:08 UTC); it appeared later the same day at `d181c1a1` with the five red specs `S1-307a..e` (`tests/server/s1-307-tour-below-min.integration.test.ts:134/155/166/178/193`). The implementation rows below stay BLOCKED-NOT-BUILT and name the planned route from #1470 until that branch merges |
| Out of scope | `server/`, `web/`, spec file, `docs/CODEMAP.md` |

Tour code is on **no** base commit: `git ls-tree -r origin/<base> server | grep -c tour` is 0, so every
anchor below is qualified with its branch. Verdict key: **PASS-READY** = route, behaviour and an
ID-tagged test exist; **PARTIAL** = route exists, one leg missing; **BLOCKED-NOT-BUILT** = no route.

## 1. What the spec asks

Line 452 (verbatim):

> En az kişi sayısına ulaşmayan kalkış için operasyon "iptal et" veya "birleştir" kararı verir. İptalde
> acenteye ve otele e-posta gider; ücret etkisi yükleyenin koşuluna göredir.

Three obligations follow, and each needs a different subsystem:

1. **Decide** on a departure whose active pax is below the tour minimum (`tours.min_pax`).
2. **Cancel** it: every live tour booking on that departure, seats released, status terminal, audited.
3. **Notify** the agency and the hotel by e-mail, and apply the **uploader's** fee condition.

"Birleştir" (merge) is a separate task (#1471, TOUR-MERGE-1) and is not covered here.

## 2. State 2026-11-28

| Fact | Anchor | Note |
| --- | --- | --- |
| `tours.min_pax int NOT NULL DEFAULT 1 CHECK (min_pax >= 1)` | `164_tour_products.sql:22` | departure-level minimum per §1 of S1.29 |
| `tours.max_pax int DEFAULT 50` with `CHECK (max_pax >= min_pax)` | `164_tour_products.sql:23` | |
| `tour_departures(capacity, booked, sale_open)` | `165_tour_sale.sql:31-42` | `UNIQUE (tour_id, depart_date)`, `CHECK (booked <= capacity)` |
| `tour_bookings.cancellation_terms jsonb` | `165_tour_sale.sql:68` | uploader terms snapshotted at sale time |
| `tour_bookings.pax_adult/child/infant`, `parent_booking_id` | `165_tour_sale.sql:44-57` | pax drives the seat count |
| Ops status chain | `tour-ops.ts:15-22` | `planned → guide_assigned → started → completed`; `no_show`, `cancelled` terminal. **No `started → cancelled` edge** |
| Ops route set (5) | `tour-ops-routes.ts:41,56,66,79,87` | board, assign, status, history, pickup-notice |
| Ops access | `tour-ops-routes.ts:18` | `system_admin`, `back_office`, `master_agency`; `sub_agency` never |
| Buyer cancel (one booking) | `tour-sale-routes.ts:110` (sub_agency, `:17`) | per-booking, not per-departure |
| Fee rule | `tour-sale.ts:168-172` | sort terms by `days_before` asc, first term with `daysLeft <= days_before` wins, else **0 %** |
| Cancel body | `tour-sale.ts:249-276` | statuses `pending`, `approved`, `awaiting_credit_approval` (`:257`); fee = `round(totalMinor * pct / 100)`, currency exponent from `CURRENCIES` (`:260`) |
| Seat helpers | `tour-sale.ts:190-201` | hold is conditional (`booked + n <= capacity`); release is `greatest(booked - n, 0)` |
| Sale-window toggle | `tour-sale.ts:211` `setSaleOpen`: departure id → `tour_departures.sale_open` (`:216`), otherwise `tours.sale_open` (`:220`); route `tour-sale-routes.ts:146` | search requires **both** flags (`tour-sale.ts:129`); not the below-min canceller |
| Mail queue | `tour-ops.ts:298-322` (`queuePickupNotice`) | `enqueueMail` + `tenantOf`, key `tour-pickup:<dep>:<to>` |
| Mail policy | `mail/templates.ts:5-11` | `FORBIDDEN_KEY` rejects any data key matching net, margin, markup, fee, platform, supplier, dmc, cost, commission |
| Supplier address | `174_tour_ops_2.sql:35-42` `tour_supplier_contacts(owner_agency_id, name, email)` | the only tour-side address store |
| Hotel address | — | **`hotels` has no e-mail column** (`001_initial.sql:22-35`); `agencies` has none either (`001:3-9`); the only addresses are `users.email` (`001:14`), `bookings.guest_email` (`001:96`), `dmc_onboarding.admin_email` (`076:10`) and `tour_supplier_contacts.email` (`174:39`) |

Planned by #1470 (from its code map, not yet on origin): `tours.below_min_fee_percent`
(`194_tour_minpax.sql:2`), `POST /api/tour-ops/departures/:id/cancel-below-min`
(`tour-ops-routes.ts:110`), `cancelBelowMin` (`tour-ops.ts:240`), tests `s1-307a..e`, mutation M361.
Treat those numbers as **#1470's plan**, not as facts; re-read the branch before quoting them.

## 3. Worked cases

Common fixture: tour `ANT-CITY` in `Antalya`, `min_pax = 6`, `max_pax = 20`, `capacity = 20`,
`tour_cancellation_terms = [(2, 50), (7, 20)]`, adult price 120.00 EUR, depart 2026-12-12 (7 days out).
`P1` = booking of 4 adults (480.00 EUR), `P2` = booking of 4 adults (480.00 EUR).

| ID | Given | Action | Expected under S1-307 | Today | Test to add |
| --- | --- | --- | --- | --- | --- |
| C01 | `booked = 8`, then `P1` cancels → `booked = 4 < 6` | DMC calls cancel-below-min | All live tour bookings on the departure → `cancelled`; `booked = 0`; `ops_status = cancelled`; history row + audit `tour_ops.below_min.cancelled` with pax and fee; mail queued to agency and hotel | BLOCKED — no route. `changeStatus` (`tour-ops.ts:202`) can set `cancelled` from `planned`/`guide_assigned`, but it cancels no booking, releases no seat and posts no fee (manual, partial) | S1-307a |
| C02 | `booked = 6` (exactly at minimum) | same | `409 BELOW_MIN_NOT_MET`; no booking, seat, status, audit or mail change | BLOCKED | S1-307b |
| C03 | `booked = 7` (above minimum) | same | `409 BELOW_MIN_NOT_MET` | BLOCKED | S1-307b |
| C04 | `ops_status = started`, `booked = 3` | same | `409` and nothing written: the chain has no `started → cancelled` edge (`tour-ops.ts:15-22`); a running departure is closed by the guide, not cancelled in bulk | BLOCKED; today the status route answers `409 INVALID_TRANSITION` (`:209-210`) | s1-307c |
| C05 | `ops_status` is `completed`, `no_show` or `cancelled` | same | `409`; a second call after a successful cancel is `409`, i.e. idempotent by state, not silently 200 | BLOCKED | s1-307c |
| C06 | Departure belongs to another DMC | same with that id | `404`, never `403` (same rule as S1-302, `tour-ops.ts:204` `departureOr404`) | BLOCKED | s1-307d |
| C07 | Caller is `sub_agency` | same | `403 FORBIDDEN` — selling is the sub-agency's area, departing is the DMC's (`tour-ops-routes.ts:18`) | BLOCKED | proposed f |
| C08 | `below_min_fee_percent = 0` (the planned default) or no term covers `daysLeft` | same | Bookings cancelled, seats released, mail sent, **no** ledger penalty row; response carries `feePercent: 0` | BLOCKED | proposed h |
| C09 | `below_min_fee_percent = 30` | same | Penalty per booking = `round(totalMinor * 30 / 100)` and posted once: EUR 480.00 → **144.00**; the same numbers in a 0-digit currency (48 000 → 14 400) and a 3-digit currency (480.000 → 144.000) | BLOCKED | s1-307e |
| C10 | Departure also holds a `cancelled` and a `rejected` tour booking | same | Only live pax counts: `pending`, `approved`, `awaiting_credit_approval` (`tour-sale.ts:257`). Counting cancelled rows would keep the departure permanently below minimum, and re-cancelling a cancelled row answers `409` | BLOCKED | proposed g |
| C11 | After C01 | Operator re-opens sale (`PATCH /api/admin/tours/:id/sale`) and a party of 6 books | `booked` returns to 0 on cancel, so the new hold succeeds; `booked <= capacity` holds | BLOCKED (release helper exists, `tour-sale.ts:197`) | proposed g |
| C12 | Same departure, cancel called twice within a minute | second call | No second mail batch: one row per recipient, idempotency key `tour-below-min:<dep>:<recipient>` (the pickup-notice pattern, `tour-ops.ts:314-319`) | BLOCKED | proposed j |
| C13 | No `tour_supplier_contacts` row for the owner agency (no hotel/supplier address) | same | Cancel **proceeds**; the hotel leg is recorded as skipped (`hotelMail: "no-address"`) in the audit row instead of failing the whole operation | BLOCKED — and the address itself does not exist today, see F2 | proposed i |
| C14 | Tour booking attached to a hotel booking (`parent_booking_id`) | same | Only the **tour** booking is cancelled; the hotel booking, its ledger row and its voucher stay untouched | BLOCKED | proposed i |
| C15 | `P2` is `awaiting_credit_approval` (no ledger revenue yet) | same | Booking cancelled, no penalty row (nothing was posted), no reversal; an `approved` booking with revenue gets the penalty row only | BLOCKED; the buyer cancel path already behaves this way for one booking (`tour-sale.ts:249-276`) | proposed h |

Result: 0 PASS-READY, 1 PARTIAL (C01 through the manual status route), 14 BLOCKED-NOT-BUILT.

## 4. Findings that change the cases

**F1 — `min_pax` is used as a per-booking party floor, not a departure minimum.** The search filter is
`AND $2 BETWEEN t.min_pax AND t.max_pax` (`tour-sale.ts:130`) where `$2` is the party size, and test
S1-303k pins that behaviour ("a party outside the tour's min and max pax is neither offered nor
booked"). Consequence for S1-307: a below-minimum departure can **never** be produced by sales, because
the first booking alone already reaches `min_pax`. It can only arise **after a cancellation releases
seats** (C01), which is exactly the flow the spec describes — but it also means a family of two cannot
buy a seat on a 6-person tour, which contradicts §1 (min_pax is described there as the per-departure
minimum). Two options, both need the owner's call:
- (a) keep the field and rename it (`party_min_pax`), and give the departure minimum its own column;
- (b) drop the lower bound from the search (`1..max_pax`) and let `min_pax` mean only "the departure
  runs if at least N seats are sold". This changes S1-303k, so it must not be done by a worker.

**F2 — there is no hotel e-mail address in the data model.** S1-307 says the e-mail goes to the agency
*and the hotel*, but `hotels` has no e-mail column (`001_initial.sql:22-35`), `agencies` has none
either, and no migration adds a hotel contact table: the only e-mail columns at base are
`users.email` (`001:14`), `bookings.guest_email` (`001:96`) and `dmc_onboarding.admin_email`
(`076:10`), plus `tour_supplier_contacts.email` on `174:39`. The closest address for the hotel leg is
`tour_supplier_contacts.email` (owner agency's tour supplier contacts, `174:35-42`), which is what
`mailSupplierSheet` already uses (`tour-ops.ts:490-491`). Note the existing precedent: the pick-up notice mails only the
`guest_email` rows and the supplier contact (`tour-ops.ts:302-311`) — the hotel appears there as a name,
never as a recipient. Recommendation: send the hotel leg to the tour
supplier contact, keep the wording "otel / tur tedarikçisi" neutral, and if there is no row, skip the
leg and record it (C13) rather than 409 the cancel. Adding a real hotel address column is a schema
decision, not this lane's.

**F3 — two fee sources.** §3.3 says the fee follows *the uploader's condition*, and that condition
already exists per tour as `tour_cancellation_terms`, snapshotted onto every booking
(`165_tour_sale.sql:68`, `tour-sale.ts:168-172`). #1470's plan adds a second source,
`tours.below_min_fee_percent` (default 0). Both readings are defensible: (a) reuse the uploader's
terms at `daysLeft` = 0 (i.e. the last-minute term wins, likely the max), so one rule covers buyer
cancel and below-min cancel; (b) keep the explicit column, so a supplier-side cancel is priced
differently from a buyer cancel. Option (a) needs no new column and no new default to explain; option
(b) needs the spec text to name the column. Ask the owner before writing S1-307e, and do not let the
same cancellation post two different penalties.

**F4 — the mail layer cannot express these strings yet.** `server/mail/templates.ts` holds four
English-only templates with no locale parameter (`:23`, `:29`, `:34`, `:43`), and
`assertSafeTemplateData` (`:5-11`) throws `FORBIDDEN_MAIL_FIELD` on any data key containing net,
margin, markup, fee, platform, supplier, dmc, cost or commission. So the S1-307 mail must not carry the
fee under any of those names (use none of them: state that the penalty is visible in the accounting
record, or add a neutral key name if the owner wants the amount on the mail), and the TR/EN/AR/RU
strings in §6 are **proposals** — they need a locale-aware template path (same gap as MAIL-I18N, #843)
before the code can use them. Recipient language: `agencies.document_language` (`070:2`) for the
agency leg; the hotel leg has no language field, so default to the tour's operating language.

**F5 — no departure-level notice exists, only per-booking cancel.** `cancelTourBooking`
(`tour-sale.ts:249`) cancels one booking for the buying agency. A below-min cancel must do the same
work for every booking on the departure **as the DMC/operator**, in one transaction, with one audit row
for the batch plus one per booking. Do not loop the buyer route: it authorises by `agency_id` (the
buyer), and the operator is not the buyer.

## 5. Pilot scenario rows for `docs/pilot/PILOT_TOUR_OPS.md`

The file's §3 (MUTED) row for *Below-minimum cancel or merge with agency + hotel e-mail* (S1-307, §3.3)
said "no route and no mail template". Both files change in this PR: the row now points at a new §6, and
the scenarios below are applied there in the file's `ID | Role | Steps | Expected | Spec | Verdict`
shape. Numbering continues after S250; S251-S256 were free on base (only `S250` occurs, 3 times, in the
whole `docs/pilot/` tree).

| ID | Role | Steps | Expected | Spec | Verdict |
| --- | --- | --- | --- | --- | --- |
| S251 | DMC (`master_agency`) | Take a departure with `min_pax 6`, sell 4 + 4 seats, cancel one party, then cancel the departure below minimum | Both remaining tour bookings `cancelled`, `booked` back to 0, departure `cancelled`, history + audit rows present | §3.3, S1-307 | BLOCKED-NOT-BUILT (needs #1470) |
| S252 | DMC | Call the cancel on a departure whose `booked` equals or exceeds `min_pax` | `409 BELOW_MIN_NOT_MET`, board row unchanged | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S253 | DMC | Call it on a departure already `started`, then on one already `completed` | `409`, nothing written (a running departure is not cancelled in bulk) | §3.3, S1-309 | BLOCKED-NOT-BUILT |
| S254 | DMC / sub-agency | Call it with a foreign departure id; then with a sub-agency session | `404` for the foreign id, `403 FORBIDDEN` for the seller session | §6, S1-302 | BLOCKED-NOT-BUILT (the rules exist; the route does not) |
| S255 | DMC | Run S251 with `below_min_fee_percent 0`, then with `30` | 0 %: no penalty row. 30 %: one penalty row per booking, 144.00 EUR on a 480.00 EUR booking | §3.3, S1-307 | BLOCKED-NOT-BUILT |
| S256 | Operator | Open the mail outbox after S251, then cancel again | One agency mail and one hotel/supplier mail; a second attempt sends nothing new; with no supplier contact the cancel still succeeds and the hotel leg is recorded as skipped | §3.3, S1-310 | BLOCKED-NOT-BUILT |

Two corrections to that file, also applied in this PR:

- the same §3 table's *"Open / close sales per tour or departure | S1-306"* row is **stale**: both
  flags ship — `tours.sale_open` default false (`164_tour_products.sql:27`) and
  `tour_departures.sale_open` default true (`165_tour_sale.sql:37`) — with one switch,
  `PATCH /api/admin/tours/:id/sale` (`tour-sale-routes.ts:146`, writer `tour-sale.ts:211-221`), and the
  search needs both (`tour-sale.ts:129`). That row is PASS-READY, not BLOCKED.
- §4 of that file tells the runner to prove each row with
  `git grep -n "S1-30[6-9]" origin/feature/tour-ops-1 -- tests/server`; for S1-307 the tests will be on
  **`feature/tour-minpax-1`** (`s1-307a..e`), not on a tour-ops branch.

## 6. Mail strings (proposal, TR/EN/AR/RU)

Placeholders: `{agencyName}`, `{operatorName}` (the tour uploader — do **not** name it `dmcName`),
`{tourName}`, `{departDate}` (ISO `YYYY-MM-DD`), `{minPax}`, `{reference}`, `{pax}`,
`{hotelName}` (may be empty), `{currency}`, `{total}`. The fee amount is deliberately absent (F4);
if the owner wants it on the mail, it needs its own neutral key name and a template signature change.

### 6.1 Agency notice (the agency that sold the seats)

| Lang | Subject | Body |
| --- | --- | --- |
| TR | Tur iptali — {tourName} / {departDate} | Sayın {agencyName}, {departDate} tarihli {tourName} turu, kalkış için gereken en az {minPax} kişiye ulaşılamadığı için iptal edilmiştir. İptal edilen rezervasyon: {reference} ({pax} kişi). Ücret etkisi, turu yükleyenin iptal koşullarına göre uygulanır ve muhasebe kaydında görünür. Tur bedeli {total} {currency} olarak kayıtlıdır. Bilgi için: {operatorName}. |
| EN | Tour cancelled — {tourName} / {departDate} | Dear {agencyName}, the {tourName} tour on {departDate} has been cancelled because it did not reach the minimum of {minPax} guests. Cancelled booking: {reference} ({pax} guests). The cancellation fee follows the tour uploader's conditions and is shown in the accounting record. Booked amount: {total} {currency}. Contact: {operatorName}. |
| AR | إلغاء جولة — {tourName} / {departDate} | عزيزي {agencyName}، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minPax} مشاركين. الحجز الملغى: {reference} ({pax} مشاركين). تُطبق رسوم الإلغاء وفق شروط مُدخل الجولة وتظهر في السجل المحاسبي. المبلغ المحجوز: {total} {currency}. للتواصل: {operatorName}. |
| RU | Отмена тура — {tourName} / {departDate} | Уважаемый {agencyName}, тур {tourName} на {departDate} отменён: не достигнут минимум {minPax} участников. Отменённое бронирование: {reference}. Количество гостей: {pax}. Сбор за отмену применяется по условиям загрузившего тур и отображается в бухгалтерской записи. Сумма бронирования: {total} {currency}. Контакт: {operatorName}. |

### 6.2 Hotel / tour-supplier notice

| Lang | Subject | Body |
| --- | --- | --- |
| TR | Tur iptali — {tourName} / {departDate} | Sayın {hotelName}, {departDate} tarihli {tourName} turu, en az {minPax} kişilik katılım koşulu sağlanamadığı için iptal edilmiştir. Alınış listesinden {pax} misafir düşülmüştür. Bilgi için: {agencyName}. |
| EN | Tour cancelled — {tourName} / {departDate} | Dear {hotelName}, the {tourName} tour on {departDate} has been cancelled because it did not reach the minimum of {minPax} guests. Please remove {pax} guests from the pick-up list. Contact: {agencyName}. |
| AR | إلغاء جولة — {tourName} / {departDate} | عزيزي {hotelName}، تم إلغاء جولة {tourName} بتاريخ {departDate} لعدم الوصول إلى الحد الأدنى {minPax} مشاركين. يُرجى حذف {pax} ضيوف من قائمة الاصطحاب. للتواصل: {agencyName}. |
| RU | Отмена тура — {tourName} / {departDate} | Уважаемый {hotelName}, тур {tourName} на {departDate} отменён: не достигнут минимум {minPax} участников. Просьба убрать гостей из списка трансфера. Количество гостей: {pax}. Контакт: {agencyName}. |

Rules applied, worth keeping in the implemented template:

- **No fee, price split or margin word in the payload.** The rejection list is
  `net, margin, markup, fee, platform, supplier, dmc, cost, commission` (`mail/templates.ts:5`).
  `{total}` and `{currency}` are the booking amount the agency already knows; if the owner objects to
  that on a cancel mail, drop the sentence — it is not load-bearing.
- **Brand and reference tokens stay Latin** (`{tourName}`, `{reference}`, `{currency}`) so the AR line
  does not break direction; do not translate "B2B", "DMC" or a voucher number.
- **Russian plurals:** the body avoids `1 гость / 2 гостя / 5 гостей` by writing
  `Количество гостей: {pax}`. If a future template needs the noun inline, it needs the three-form rule.
- **Arabic:** the mail is plain text/HTML with `dir="rtl"` on the wrapper; the ISO date and the
  reference keep `dir="ltr"` spans. Do not uppercase or letter-space the Arabic block.
- **One mail per recipient per cancel**, keyed `tour-below-min:<departureId>:<recipient>`; the same
  key on retry means the second call queues nothing (C12).

## 7. Test plan for S1-307

The specs named in #1470's map landed as red tests on `feature/tour-minpax-1` @`d181c1a1`
(`tests/server/s1-307-tour-below-min.integration.test.ts`, all five `{ skip }`). The letters shipped
with a **different case mapping** than the map implied, so use this table, not the map:

| Test | Line | Case | Asserts (shipped title) |
| --- | --- | --- | --- |
| `S1-307a` | `:134` | C01 | "below the minimum cancels every live booking, releases seats and records the decision" |
| `S1-307b` | `:155` | C02, C03 | "a departure at its minimum is refused and nothing changes" |
| `S1-307c` | `:166` | C12 | "the agency and the hotel are mailed once, deduplicated" |
| `S1-307d` | `:178` | C08, C09 | "the fee follows the uploader's percent and is zero by default" |
| `S1-307e` | `:193` | C06 | "another operator's departure answers 404 and nothing is cancelled" |

Cases the shipped five do not name — open them on #1470 if the owner agrees:

| Case | Uncovered assertion |
| --- | --- |
| C04, C05 | `started` and `completed` departure → `409`, no status edge |
| C07 | `sub_agency` session → `403 FORBIDDEN` |
| C10, C11 | cancelled / rejected rows excluded from the pax count; sale re-opened after the release |
| C13, C14 | no supplier address → cancel succeeds with `hotelMail: "no-address"`; a parent hotel booking is untouched |
| C15 | an `awaiting_credit_approval` booking posts no penalty |

## 8. Evidence table

| Claim | Anchor | Verified |
| --- | --- | --- |
| `min_pax` default 1, `CHECK (min_pax >= 1)` | `164_tour_products.sql:22` | yes |
| search uses `min_pax` as a party floor | `tour-sale.ts:130`, test S1-303k (`tour-1.integration.test.ts`) | yes |
| departures hold `capacity`, `booked`, `sale_open` | `165_tour_sale.sql:31-42` | yes |
| booking snapshots `cancellation_terms` | `165_tour_sale.sql:68` | yes |
| fee = first term with `daysLeft <= days_before`, else 0 | `tour-sale.ts:168-172` | yes |
| fee arithmetic in minor units, currency exponent | `tour-sale.ts:259-263` | yes |
| buyer cancel statuses and errors | `tour-sale.ts:257-259` | yes |
| seats release, no underflow | `tour-sale.ts:197-201` | yes |
| ops transitions, no `started → cancelled` | `tour-ops.ts:15-22` | yes |
| ops access excludes `sub_agency` | `tour-ops-routes.ts:18` | yes |
| foreign departure → 404 | `tour-ops.ts:204` (`departureOr404`) | yes |
| mail queue pattern + idempotency key | `tour-ops.ts:298-322` | yes |
| forbidden mail data keys | `mail/templates.ts:5-11` | yes |
| supplier address is the only tour-side address | `174_tour_ops_2.sql:35-42`, `tour-ops.ts:490-491` | yes |
| hotels have no e-mail column | `001_initial.sql:22-35` | yes |
| agencies have no e-mail column (contact = `users.email`) | `001_initial.sql:3-9`, `:14` | yes |
| `min_pax`/`max_pax` and the min-pax cancel are absent from `server/` on base | `git ls-tree -r origin/1e7b75b4 server \| grep -c tour` = 0 | yes |
| S1.29 §3.3 text and S1-307 ID | spec `708b8202`:452, :470 | yes |

## 9. Open decisions

1. **`min_pax` semantics** (F1): per-party floor or per-departure minimum? Option (b) changes S1-303k,
   so it is the owner's call and not a worker edit.
2. **Hotel recipient** (F2): `tour_supplier_contacts.email` is the only address. Confirm the wording
   ("otel / tur tedarikçisi") and the skip-and-record behaviour when it is missing, or add a hotel
   address column in a later schema task.
3. **Fee source** (F3): reuse `tour_cancellation_terms` at `daysLeft = 0`, or keep
   `tours.below_min_fee_percent`. Only one may post a penalty for a single cancellation.
4. **Mail language** (F4): the four-language strings need a locale-aware template path; today's
   templates take no locale. Until then the mail is English-only and these strings are the target text.
5. **Merge instead of cancel** (`birleştir`): #1471, not covered here.
