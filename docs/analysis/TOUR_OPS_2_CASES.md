# TOUR-OPS-2 — worked cases: guide voucher sale + guide cash (#1240)

Measured on `origin/feature/tour-ops-2` @ `2bf28cdb` (stacked on `feature/tour-ops-1` @ `f8d656c4`,
PR #1241). Base `ea40bd9c`. Nothing of this exists at base: `grep -c '"tour\.' web/i18n.js` = 0,
no `tour_guide_vouchers` / `tour_guide_cash` / `tour_supplier_contacts` table.

Spec: S1.29 §4 (guide voucher + guide cash, PR #1120 spec line 461), §6 scope (line 466),
test IDs S1-300..311 (line 469); S1.9 Operations list (base line 127) and S1-091/S1-092 (base line 145);
S1.2 menu line 38, S1-012 voucher-sale switch (line 43).

Rule of record (design note on #1240, shape ACCEPTED by Claude): records only — **no ledger entry** is
written for a voucher sale or for guide cash; the departure read exposes a read-only ledger list.
Every write is audited; foreign departure or guide is 404; `voucher_no` is unique per owning agency.

## A. Voucher sale (S1-091a-c)

| # | Case | Input | Expected | Spec | Test in #1240 |
| --- | --- | --- | --- | --- | --- |
| C01 | Voucher sold on own departure | POST `/api/tour-ops/departures/:id/vouchers` `{voucherNo:"V-1001", amountMinor:4500, currency:"EUR", guideId, note}` | 200, `voucher.voucherNo/amountMinor` echoed, 1 row in `tour_guide_vouchers` for the departure, audit `tour.voucher.sold`, **0 new ledger rows** | 461 / 127 | S1-091a |
| C02 | Voucher list per departure | GET same path | 200, `vouchers[1]` | 461 | S1-091a |
| C03 | Duplicate voucher number, same owner | POST `V-2001` twice | 409 `{error:"VOUCHER_EXISTS"}` (unique `owner_agency_id, voucher_no`) | 461 | S1-091b |
| C04 | Foreign departure | POST `V-2002` on another DMC's departure | **404** (no body leak) — M336 drops this 404 | 466 | S1-091b |
| C05 | Tour module/contract off | POST as a DMC whose `contract_services` lacks `tour` | 403 `{error:"TOUR_NOT_ENABLED"}` (reuses `tour.notEnabled` key) | 466 / 43 | S1-091c |
| C06 | Voucher on a closed tour | departure/sale closed (`sale_open = false`) | voucher refused, no row (S1-306 rule) | 469 | none — gap |

## B. Guide cash (S1-091d)

| # | Case | Input | Expected | Spec | Test in #1240 |
| --- | --- | --- | --- | --- | --- |
| C07 | Cash collected by the guide | POST `/api/tour-ops/departures/:id/guide-cash` `{guideId, amountMinor:5000, currency:"EUR"}` | 200, `tour_guide_cash` row `kind=collected`, audit `tour.guide_cash.collected`, 0 ledger rows | 461 | S1-091d |
| C08 | Open balance per guide + currency | GET `/api/tour-ops/guides/:id/cash-balance?currency=EUR` | 200 `{openMinor:5000}` = collected − handed over | 461 | S1-091d |
| C09 | Hand over to the office | POST `/api/tour-ops/guide-cash/handovers` `{guideId, currency, amountMinor:5000, reference}` | 200, `kind=handover`, `state=handed_over`, audit `tour.guide_cash.handed_over`; balance back to 0 | 461 | S1-091d |
| C10 | Second open hand-over, same guide + currency | second handover while one is `open` | 409 — partial unique index `tour_guide_cash_one_open_handover`; error code still to be named | 461 | none — gap |
| C11 | Hand-over above the open balance | handover 7000 against 5000 open | 409 refused (cash is a receipt, not a credit) — **M337** breaks this | 461 | none — gap |

## C. Supplier mail (S1-092a/b) and ledger boundary

| # | Case | Input | Expected | Spec | Test in #1240 |
| --- | --- | --- | --- | --- | --- |
| C12 | No supplier contact yet | POST `/api/tour-ops/departures/:id/supplier-mail` `{}` | 409 `{error:"NO_SUPPLIER_CONTACT"}` | 469 / 127 | S1-092a |
| C13 | Departure sheet mailed | after `tour_supplier_contacts(name,email)` insert | 200; `email_outbox.kind = tour_supplier_departure`, `to_email` = the contact; audit `tour.supplier_mail.sent` on the departure | 469 / 127 | S1-092b |
| C14 | Ledger is read-only for ops | GET departure detail | existing tour-booking ledger rows listed, no write route on `/api/tour-ops/*` | 127 | none — gap |

Roles: `tour-ops` router gate = `system_admin`, `back_office`, `master_agency`
(`server/tour-ops-routes.ts:17`); module gate `requireTourModule` `:32`. A `sub_agency` caller is out
of the router entirely, so voucher sale and cash are an office action, not a sub-agency screen.

## D. Strings — 12 new `tour.*` keys (extends the 76 keys of `TOUR_I18N.md`, PR #1253)

ASCII-folded Turkish, same shape as the sibling tour table. AR/RU are real scripts; brand tokens
(`BED4BOOK`, `EUR`) stay Latin.

| Key | EN | TR | AR | RU |
| --- | --- | --- | --- | --- |
| `tour.voucher.sell` | Sell voucher | Voucher sat | بيع قسيمة | Продать ваучер |
| `tour.voucher.no` | Voucher no | Voucher no | رقم القسيمة | Номер ваучера |
| `tour.voucher.amount` | Amount | Tutar | المبلغ | Сумма |
| `tour.voucher.list` | Vouchers | Voucherlar | القسائم | Ваучеры |
| `tour.voucher.sold` | Voucher recorded | Voucher kaydedildi | تم تسجيل القسيمة | Ваучер записан |
| `tour.cash.collect` | Collect cash | Nakit tahsil et | تحصيل نقدي | Принять наличные |
| `tour.cash.handover` | Hand over to office | Ofise teslim et | تسليم إلى المكتب | Сдать в офис |
| `tour.cash.balance` | Open balance | Acik bakiye | الرصيد المفتوح | Открытый остаток |
| `tour.cash.reference` | Receipt ref | Makbuz no | رقم الإيصال | Номер квитанции |
| `tour.supplier.mail` | Send to supplier | Tedarikciye gonder | إرسال إلى المورد | Отправить поставщику |
| `tour.error.VOUCHER_EXISTS` | Voucher number already used | Voucher no zaten kullanildi | رقم القسيمة مستخدم | Номер ваучера уже использован |
| `tour.error.NO_SUPPLIER_CONTACT` | No supplier contact defined | Tedarikci iletisimi tanimli degil | لا توجد جهة اتصال للمورد | Контакт поставщика не задан |

## E. Reading of the coverage

10 of the 14 cases have a red test on `feature/tour-ops-2` (S1-091a/b/c/d, S1-092a/b); C06, C10, C11
and C14 do not. C04 and C11 are the two rules the reserved mutants target (M336 foreign-departure 404,
M337 hand-over above the open balance), so those two must not be left to the happy-path test only.
C11 needs a decision: the design note says hand-over is a receipt, so a hand-over above the balance is
a data-entry error (409), never a negative balance. If the owner wants IOUs instead, the column must
become signed and C11 flips to 200 — do not build both.
