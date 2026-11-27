# TOUR-OPS-2 UI contract - guide cash, guide voucher and the supplier sheet

Contract sheet for the tour-ops screens of UI-TOUR-1 (#1191). Source of truth is the code of
PR **#1273** (`feature/tour-ops-2`, head `f4412b33`, base `feature/tour-ops-1`), file
`server/tour-ops-routes.ts` (14 routes) and `server/tour-ops.ts` (`sellVoucher`,
`collectGuideCash`, `recordHandover`, `guideCashBalance`, `voucherRows`, `mailSupplierSheet`).

Spec: S1.29 (tour operations). Test IDs S1-091 (tur ve rehber voucher) and S1-092 (tedarikçi
e-postaları) sit at `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:145`.

Nothing here is on base `f7579822`: tour code ships with the #1273 stack. UI work starts after
that PR merges.

## 1. The one rule that decides the whole screen

**Every money value crosses the API as a decimal string of minor units.** `amountMinor`,
`openMinor`, `collectedMinor`, `handedOverMinor` are `string`, not `number`. A balance of 12.34 EUR
travels as `"1234"`. The server never sends major units and never sends a float.

Why: minor units are `bigint` in Postgres and the values must stay exact above 2^53. Test
`S1-091g minor units above 2^53 stay exact from input to answer to hand-over`
(`tests/server/tour-ops-2.integration.test.ts:195`) pins this. A UI that calls `Number()` on a
string, or sends a JSON number above 2^53, breaks that test's contract.

## 2. Endpoints

All routes are mounted with `authenticate` + `roles("system_admin", "back_office",
"master_agency")` (`tour-ops-routes.ts:18`). Every route then runs the Tour module gate
`requireTourModule` (`:33-37`), which answers `403 TOUR_NOT_ENABLED`.

A platform-wide caller (`system_admin`, `back_office`) must name the DMC: `ownerAgencyId` in the
query for `GET` and in the body for `POST` (`ownerFrom`, `:24-27`). An agency caller must not send it.
A foreign departure or a foreign guide answers `404` (`departureOr404`, `crewOr404`).

### 2.1 Board and departures

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/tour-ops/board` | query `date` (YYYY-MM-DD, default today), `tourId` (uuid), `region`, `language`, `status`, `unassigned` (`true`/`1`), `ownerAgencyId` for platform roles | `{ date: string, items: BoardRow[] }` |
| POST | `/api/tour-ops/departures/:id/assign` | body: assignment input (`tour-ops.ts:assignDeparture`), `ownerAgencyId` for platform roles | assignment row |
| POST | `/api/tour-ops/departures/:id/status` | body `{ status: string, note?: string <=500 }` | updated departure |
| GET | `/api/tour-ops/departures/:id/history` | query `ownerAgencyId` for platform roles | `{ items: StatusHistoryRow[] }` |
| POST | `/api/tour-ops/departures/:id/pickup-notice` | body/query `ownerAgencyId` for platform roles | queued notice |

`status` is validated against `TOUR_OPS_STATUSES`; an unknown value is `400 INVALID_STATUS`, an
illegal move is `409 INVALID_TRANSITION` with `{ from, to }` (`tour-ops.ts:208`, `:210`).

### 2.2 Guide voucher (S1-091a/b)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/tour-ops/departures/:id/vouchers` | `{ voucherNo: string <=60, amountMinor: string, currency: string, guideId?: uuid, note?: string <=500 }` | `{ voucher: GuideVoucherRow }` |
| GET | `/api/tour-ops/departures/:id/vouchers` | - | `{ vouchers: GuideVoucherRow[] }` |

`GuideVoucherRow` (`tour-ops.ts:354`): `id`, `departureId`, `guideId` (nullable), `voucherNo`,
`amountMinor` **string**, `currency`, `note` (nullable), `soldBy` (nullable), `soldAt`.
Ordered by `sold_at` ascending.

Rules from `sellVoucher` (`tour-ops.ts:360`):

- `voucherNo` empty or whitespace -> `400 INVALID_VOUCHER`.
- `amountMinor` not an integer string, or negative -> `400 INVALID_VOUCHER`. Zero is allowed.
- Duplicate `voucherNo` in the same agency -> `409 VOUCHER_EXISTS`.
- `guideId` empty or absent means "no guide"; a non-empty value must be a `greeter` row of the same
  agency, else `404`.
- The sale writes an audit row `tour.voucher.sold` and **no ledger entry**.

### 2.3 Guide cash (S1-091d/e/f)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/tour-ops/departures/:id/guide-cash` | `{ guideId: uuid, amountMinor: string, currency: string }` | `{ entry: CashEntryRow }` |
| POST | `/api/tour-ops/guide-cash/handovers` | `{ guideId: uuid, currency: string, amountMinor: string, reference?: string <=60 }` | `{ handover: CashEntryRow }` |
| GET | `/api/tour-ops/guides/:id/cash-balance` | query `currency` (default `EUR`) | `{ guideId, currency, collectedMinor, handedOverMinor, openMinor }` |

`CashEntryRow`: `id`, `departureId` (handover has none), `guideId`, `kind` (`collect` /
`handover`), `amountMinor` **string**, `currency`, `state` (`collected` / `handed_over`),
`createdAt`, and `handoverRef` on a handover.

Rules:

- `amountMinor` must be a positive integer string. Zero or negative -> `400 INVALID_CASH`.
- A hand-over above the open balance -> `409 HANDOVER_EXCEEDS_BALANCE`. The check is one
  conditional `UPDATE`, so two concurrent hand-overs cannot spend the same cash twice
  (`tour-ops.ts:455-465`, test `S1-091f` at `:175`).
- `openMinor = collectedMinor - handedOverMinor`, computed by the server as a string. A guide
  with no balance row answers `"0"` for all three fields (`tour-ops.ts:406-413`).
- Neither call posts to the ledger.

### 2.4 Supplier sheet (S1-092)

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| POST | `/api/tour-ops/departures/:id/supplier-mail` | body/query `ownerAgencyId` for platform roles | queued mail |

No `tour_supplier_contacts` row for the agency -> `409 NO_SUPPLIER_CONTACT`
(`tour-ops.ts:mailSupplierSheet`). Mail kind `tour_supplier_departure`, idempotency key
`tour-supplier-departure:<id>:<email>`.

### 2.5 CSV outputs

| Method | Path | Request |
| --- | --- | --- |
| GET | `/api/tour-ops/outputs/guide-sheet.csv` | query `date`, `ownerAgencyId` for platform roles |
| GET | `/api/tour-ops/outputs/hotel-list.csv` | same |
| GET | `/api/tour-ops/outputs/daily-report.csv` | same |

Responses are `text/csv` downloads. A UI that fetches them with `fetch()` must set
`Accept: text/csv` and read `response.blob()`, not `response.json()`.

## 3. Input validation the UI must mirror

Server contract for `amountMinor` (`minorOrNull`, `tour-ops.ts:332-339`):

- Accepts a JSON number **only** if it is a safe integer; otherwise it is treated as invalid.
- Accepts a string that matches `^-?\d{1,19}$` after trimming.
- Rejects: `""`, `"12.34"`, `"1,234"`, `"1e5"`, `" 12 "` is accepted (trimmed), `"+5"`, `null`.
- Range is `-9223372036854775807 .. 9223372036854775807`.

So the UI rule is: keep the value a string, validate with `/^-?\d+$/`, and never round-trip it
through a JS number. A single `Number("12345") / 100` on a hand-over above 9e13 silently changes
the amount.

## 4. Display rules

### 4.1 Minor to major

```js
// minorUnits comes from the SERVER (currencies.minor_units), never from Intl
function formatTourMoney(minor, currency, minorUnits, locale) {
  const neg = minor.startsWith("-");
  const d = (neg ? minor.slice(1) : minor).padStart(minorUnits + 1, "0");
  const whole = d.slice(0, d.length - minorUnits);
  const frac = minorUnits ? d.slice(-minorUnits) : "";
  const nf = new Intl.NumberFormat(locale, {
    minimumFractionDigits: minorUnits, maximumFractionDigits: minorUnits
  });
  const sep = nf.formatToParts(1.5).find(p => p.type === "decimal")?.value ?? ".";
  const grouped = nf.format(BigInt(whole));   // BigInt: exact for any size, and it groups
  return `${neg ? "-" : ""}${grouped}${minorUnits ? sep + frac : ""}\u00A0${currency}`;
}
```

`BigInt(whole)` keeps the value exact above 2^53 and still gives locale grouping. The currency
code is appended after a non-breaking space, which matches what the other screens show today
(server-formatted strings such as `1.234,50 EUR`); do not switch to `style: "currency"` on a float,
because that is where the precision goes.

The important half is the source of `minorUnits`: it is `currencies.minor_units` from the server
(`005_currencies_fx_precision.sql:268`, `CHECK (minor_units BETWEEN 0 AND 3)`), not a constant 2 and
not the ICU default.

**The existing helper is not safe to copy.** `formatMinor` in `web/app.js:1340-1343` divides by
`10 ** format.resolvedOptions().maximumFractionDigits`, i.e. by the CLDR digits of the currency.
That agrees with the DB for 31 of the 32 seeded currencies and disagrees for one:

| Currency | `currencies.minor_units` (seed `:271-303`) | ICU `maximumFractionDigits` | Effect of the current helper |
| --- | --- | --- | --- |
| EUR, USD, TRY, AED, SAR, QAR, RUB, ... | 2 | 2 | correct |
| JPY | 0 | 0 | correct |
| KWD, BHD, OMR, JOD | 3 | 3 | correct |
| **HUF** | **2** | **0** | divides by 1 -> a 12 345 filler balance (123.45 HUF) prints as **12 345 HUF**, a 100x error |

So the tour-ops screens need `minorUnits` passed in from the server (or from the currencies list),
not read from `Intl`. Add `minorUnits` to the balance, voucher and cash-entry responses, or fetch
`GET /api/currencies` once - either way the digit count is data, not locale.

### 4.2 Number format per language

| Language | Locale for `Intl.NumberFormat` | Separators (EUR 1234.50) | Note |
| --- | --- | --- | --- |
| EN | `en` | `1,234.50` | |
| TR | `tr` | `1.234,50` | group `.`, decimal `,` |
| AR | `ar-u-nu-latn` | `1,234.50` | `-u-nu-latn` is required: plain `ar` renders Arabic-Indic digits, which no other screen in `web/` uses |
| RU | `ru` | `1 234,50` | group is a non-breaking space (U+00A0); do not `replace(" ", "")` before comparing in tests |

`getLanguage()` already exists and is the only place the language lives. Keep the currency symbol
or code placement from `Intl`; do not build `"1.234,50 EUR"` by hand, because TR and RU place the
symbol differently from EN.

### 4.3 Safe arithmetic in the UI

- **Never sum with `+` on the raw values.** `"100" + "200"` is `"100200"`.
- **Never `Number(minor)` for a value that can exceed 2^53.** Balances are bounded only by the
  bigint range, and `S1-091g` explicitly tests values above 2^53.
- For a running total, use `BigInt(minor)` and format at the end. `BigInt` is available in the
  app's runtime; `JSON.stringify` of a `BigInt` throws, so keep BigInt values inside the view
  layer and never put them in a request body - send the original string.
- For input, use `<input inputmode="numeric">` with a string value. `<input type="number">`
  returns a float (`"12.34"`) and loses precision.

## 5. Error codes and texts

Codes the UI can receive, with the proposed i18n key (`tourOps.err.*`). No `tour.*` key exists in
`web/i18n.js` at base, so all of these are new rows.

| Code | HTTP | Key | TR | EN | AR | RU |
| --- | --- | --- | --- | --- | --- | --- |
| `TOUR_NOT_ENABLED` | 403 | `tourOps.err.notEnabled` | Tur modulu bu hesap icin acik degil. | The tour module is not enabled for this account. | وحدة الجولات غير مفعّلة لهذا الحساب. | Модуль туров не включён для этой учётной записи. |
| `OWNER_AGENCY_REQUIRED` | 400 | `tourOps.err.ownerRequired` | Islem icin bir DMC secin. | Select a DMC for this operation. | اختر وكالة DMC لهذه العملية. | Выберите DMC для этой операции. |
| `INVALID_OWNER_AGENCY` | 400 | `tourOps.err.ownerInvalid` | Secilen DMC gecersiz. | The selected DMC is invalid. | وكالة DMC المحددة غير صالحة. | Выбранный DMC недействителен. |
| `INVALID_VOUCHER` | 400 | `tourOps.err.voucherInvalid` | Voucher numarasi veya tutari gecersiz. | The voucher number or amount is invalid. | رقم القسيمة أو المبلغ غير صالح. | Номер ваучера или сумма недействительны. |
| `VOUCHER_EXISTS` | 409 | `tourOps.err.voucherExists` | Bu voucher numarasi zaten kayitli. | This voucher number already exists. | رقم القسيمة هذا مسجّل مسبقاً. | Этот номер ваучера уже существует. |
| `INVALID_CASH` | 400 | `tourOps.err.cashInvalid` | Tutar sifirdan buyuk bir tam sayi olmali. | The amount must be a whole number above zero. | يجب أن يكون المبلغ عدداً صحيحاً أكبر من صفر. | Сумма должна быть целым числом больше нуля. |
| `HANDOVER_EXCEEDS_BALANCE` | 409 | `tourOps.err.handoverExceeds` | Tutar rehberin acik bakiyesini asiyor. | The amount exceeds the guide's open balance. | المبلغ يتجاوز الرصيد المفتوح للمرشد. | Сумма превышает открытый остаток гида. |
| `INVALID_CURRENCY` | 400 | `tourOps.err.currencyInvalid` | Para birimi gecersiz. | The currency is invalid. | العملة غير صالحة. | Валюта недействительна. |
| `INVALID_STATUS` | 400 | `tourOps.err.statusInvalid` | Durum degeri gecersiz. | The status value is invalid. | قيمة الحالة غير صالحة. | Недопустимое значение статуса. |
| `INVALID_TRANSITION` | 409 | `tourOps.err.transitionInvalid` | Bu durum gecisi yapilamaz. | This status change is not allowed. | لا يمكن الانتقال إلى هذه الحالة. | Этот переход статуса недопустим. |
| `NO_SUPPLIER_CONTACT` | 409 | `tourOps.err.noSupplierContact` | Tedarikci e-postasi tanimli degil. | No supplier e-mail is defined. | لا يوجد بريد إلكتروني للمورّد. | Электронная почта поставщика не задана. |
| `NOT_FOUND` | 404 | `tourOps.err.notFound` | Kayit bulunamadi. | The record was not found. | لم يتم العثور على السجل. | Запись не найдена. |

Two notes for the copy:

- Turkish here is written without diacritics in this table only to keep the file plain ASCII; the
  dictionary rows must carry the real Turkish characters (`modül`, `geçersiz`, `sıfırdan`).
- `NOT_FOUND` covers both a foreign departure and a foreign guide. The server deliberately does not
  separate them, so the UI must not say "not allowed" - that would leak the existence of the row.

## 6. Checklist for Claude-PC (where a number type breaks)

1. **Response typing.** Type `amountMinor`, `openMinor`, `collectedMinor`, `handedOverMinor` as
   `string` in the client model. A `number` type here is the single most likely defect.
2. **`Number()` on a balance.** Any `Number(v.openMinor)` for sorting, `Math.max`, or a chart axis
   loses exactness above 2^53 and makes `S1-091g` fail against the UI even though the server is fine.
3. **Sums.** `collected - handedOver` in the UI duplicates the server's `openMinor`. Use the server
   field; if a total is needed, use `BigInt`.
4. **`<input type="number">` for `amountMinor`.** It yields a float and turns `"1234"` into `1234`
   in the request body, which then travels as a JSON number. Use `inputmode="numeric"` and a string.
5. **`.toFixed(2)`.** Hardcodes 2 decimals: wrong for JPY (0) and KWD/BHD/OMR/JOD (3).
6. **Currency digits from `Intl`.** See 4.1: the DB and CLDR disagree for HUF. Take the digits from
   the server.
7. **Arabic digits.** `new Intl.NumberFormat("ar")` renders `١٢٣٤`; use `ar-u-nu-latn` so the cash
   column matches the rest of the app and the CSV export.
8. **`JSON.parse` is safe, `JSON.stringify(BigInt)` is not.** Never send a `BigInt`; send the
   original string.
9. **Formatting on input echo.** Echo the string the user typed until blur, then format. Formatting
   on each keystroke turns `1.234,5` into `1,234` mid-typing.
10. **CSV downloads.** Fetch the three output routes as `blob`, not `json`; a JSON parse of a CSV
    throws and looks like a server error.
11. **Sorting the voucher list.** `soldAt` is an ISO timestamp; sort it as a date, not as a number
    derived from `amountMinor`.

## 7. Test map (existing, on PR #1273 only)

`tests/server/tour-ops-2.integration.test.ts`: S1-091a `:96` (sale recorded + audited, no ledger),
S1-091b `:114` (duplicate 409, foreign 404), S1-091c `:127` and `:134` (module gate, department
permission), S1-091d `:146` (collect + hand over, balance follows), S1-091e `:162` (over-balance
409), S1-091f `:175` (concurrent hand-overs), S1-091g `:195` (values above 2^53 stay exact),
S1-092a/b `:223` (supplier mail, missing contact 409).

No test covers the UI formatting rules in section 4. A UI test that should exist with UI-TOUR-1:
one departure with a JPY voucher, a KWD hand-over and a HUF balance, rendered in all four
languages, asserting the exact strings from 4.2 and the 100x HUF case.

## 8. Citation pass (2026-11-27)

Five `path:line` citations were re-read on PR #1273 head `f4412b33` after the first push and
tightened to the line that carries the claim: the shared access array is `tour-ops-routes.ts:18`
(not 19), `requireTourModule` `:33-37`, `ownerFrom` `:24-27`, `sellVoucher` `:360` (359 is its
doc comment), `minorOrNull` `:332-339` (331 is the `MINOR_MAX` comment). Every other cited range
already resolved: `cashBalanceRows` 406-413 returns the `"0"` triple, the hand-over UPDATE is
455-465, and `GuideVoucherRow` starts at 354.
