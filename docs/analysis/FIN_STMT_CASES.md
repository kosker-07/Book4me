# FIN-STMT-CASES - worked cases for the account statement (S1-108 / S1-109)

Task #1112. Docs only, no code and no spec change. Base `a39becf4`.

The statement route has **0 files on base** (`git ls-tree -r origin/a39becf4 server | grep -c statement` = 0).
Every code anchor below is measured on **PR #1093** `feature/fin-stmt-1-statement` @ `2c5be84c`:
`server/statement.ts` (new, 133 lines), `server/finance-routes.ts` (+135/-1),
`server/documents-i18n.ts` (+34), `tests/server/finance-statement.integration.test.ts` (+298).

This document exists to serve the review on that PR. Claude's note at 20:00Z and the verdict
**REJECTED @ 2c5be84c** at 20:28Z name five fix items:

1. running balance in JS floats with fixed 2 decimals, ignoring `currencies.minor_units`;
2. `LIMIT 5000` silently truncates, and the closing balance then covers only the first 5000 rows;
3. the PDF Balance column sits past 545 pt;
4. no 3-decimal currency test (KWD) and no reversal-returns-to-opening test per currency;
5. the header comment says sub-agencies have no access while `statementReaders` admits `sub_agency`.

Each of those is turned into exact numbers below, so the fix can be tested rather than argued.

## 0. Spec anchors

File `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (394 lines).

| Clause | Line | What it binds here |
| --- | --- | --- |
| S1.9 cari hesap ekstresi | 136 | parties = sub-agency, DMC, **and the DMC in the operator book**; opening balance, every reservation / cancellation / collection / payment movement (date, document or reservation no, description, debit, credit, running balance), closing balance; **per currency**; PDF and CSV; document language follows `document_language`; seller shows as BED4BOOK; DMC only for parties in its own book; sub-agency only its own statement; a foreign party equals 404 |
| S1.9 test ids | 137 | S1-108 movements **and running balance match the ledger exactly**; S1-109 scope (own / sub-agency / foreign 404) plus PDF/CSV output |
| S1.11 downloads | 159 | the file carries report name, filter summary, creation time and user; same tenant and role scope as the screen; masking (S1-121, S1-073) and identity hiding (S1.1) apply in the file; download needs the department-template **export** right (S1.2b); every download is audited; **very large files are prepared in the background and the user is notified** |
| S1.11 download ids | 160 | S1-115 file matches the screen filters, S1-116 scope and masking, S1-117 export right plus audit |

S1-108 is the sentence that decides items 1-4: "hareketleri ve yuruyen bakiye defterle **birebir** tutar".
A 2-decimal rendering of a 3-decimal ledger is not a formatting choice, it is a mismatch.

## 1. Contract under test

`GET /api/finance/statement` (`server/finance-routes.ts:168`), readers
`system_admin, back_office, master_agency, sub_agency` (`:90`).

Query: `book` (`operator` | `own` | agency uuid), `party` (agency uuid, required for platform roles,
`:92-115`), `currency` (3 letters, uppercased, validated against `currencies`, `:119-121`),
`from` / `to` (`YYYY-MM-DD`, `isCalendarDate`, from <= to), `format` (`json` default, `csv`, `pdf`).

Response (`:155-165`): `book, party{id,name,type}, currency, params, opening{balance,currency},
rows[{id,date,ref,description,kind,currency,debit,credit,balance,reversesId}],
closing{balance,currency}, meta{total,count}, docLang`.

Amounts are **strings**, scaled by the database: `round(l.debit, cur.minor_units)::text`
(`:71-77`). Only the running balance and the opening/closing are computed in JavaScript (`:144-147`).

## 2. Precision: what one unit looks like

`currencies.minor_units` is `0..3` (`server/migrations/005_currencies_fx_precision.sql`), and the
ledger rounds each line with it. Three classes matter:

| Class | Example | `minor_units` | SQL `round(x, n)::text` | JS `Number(x).toFixed(2)` |
| --- | --- | --- | --- | --- |
| 2-decimal | EUR, USD, TRY | 2 | `1250.00` | `1250.00` |
| 3-decimal | KWD, BHD, OMR | 3 | `0.250` | `0.25` |
| 0-decimal | JPY | 0 | `1250` | `1250.00` |

Verified on this box: `select round(10.005::numeric,3)::text` = `10.005`,
`round(1100::numeric,0)::text` = `1100`, `round(0::numeric,0)::text` = `0`.
Node: `Number("1.005").toFixed(2)` = `1.00`, `Number("10.005").toFixed(2)` = `10.01`,
`Number("-0.005").toFixed(2)` = `-0.01`. So the error direction for the third decimal depends on the
binary representation, which is why it cannot be fixed by adding half a cent.

## 3. Case A - EUR (2 decimals): opening, 5 movements, reversal, closing

Book = operator, party = Alpha DMC, period 2026-03-01..2026-03-31, no `currency` parameter.
Base ledger kinds only (`booking`, `reversal`, `ai_cost`, `booking_cancel_penalty`).
Sign rule (`server/migrations/050_finance_ledger.sql`): `balance = sum(debit) - sum(credit)`.

| # | Date | Kind | Ref | Description | Debit | Credit | Balance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A0 | - | - | - | Opening balance | | | 50.00 |
| A1 | 2026-03-02 | booking | A-1001 | Sale A-1001 | 0.00 | 1250.00 | -1200.00 |
| A2 | 2026-03-04 | booking | A-1002 | Cancellation penalty A-1002 | 200.00 | 0.00 | -1000.00 |
| A3 | 2026-03-06 | booking | A-1002 | Extra night A-1002 | 75.50 | 0.00 | -924.50 |
| A4 | 2026-03-08 | booking | A-1003 | Price reduction A-1003 | 0.00 | 300.00 | -1224.50 |
| A5 | 2026-03-10 | booking | A-1003 | Sale A-1003 | 400.00 | 0.00 | -824.50 |
| A6 | 2026-03-20 | reversal | A-1001 | Reversal of A-1001 | 1250.00 | 0.00 | 425.50 |
| A7 | - | - | - | Closing balance | | | 425.50 |

Arithmetic: `50 - 1250 + 200 + 75.50 - 300 + 400 + 1250 = 425.50`.
A6 carries `reverses_id` = the A1 entry id and returns the page to the value it would hold without A1
(`-824.50 + 1250.00`), **not** to the opening balance. Only a page whose every in-period row is
reversed ends at its opening; that is Case R.

**Case R (reversal returns to opening, EUR).** Opening 50.00; one movement credit 110.00 ->
-60.00; reversal debit 110.00 -> 50.00; closing 50.00. This is the shape already covered by
S1-108c, and it is the only reversal shape the suite has.

The current code reproduces Case A exactly (every step is a 2-decimal value, so `toFixed(2)` is
lossless here). That is why 13 green tests do not prove item 1: **every existing fixture is EUR or
USD, i.e. `minor_units` = 2.**

## 4. Case A2 - the same page with collections and pay-outs (#913)

`kind='payment'` is not in the base CHECK:
`092_cancel_penalty.sql:25` allows `booking, reversal, ai_cost, booking_cancel_penalty` only.
PR #913 `feature/fin-pay-1-collections` adds it and posts the pair
`cash` (party null) + `dmc|sub` (`server/finance-routes.ts:120-137` on that branch).
So this case is runnable only after #913 merges, and the `cash` leg never appears on the party page
(the statement filters `party_agency_id`, `:73-80`).

Continuing Case A (opening 425.50), period 2026-03-01..2026-03-31:

| # | Date | Kind | Ref | Description | Debit | Credit | Balance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | 2026-03-25 | payment | - | Collection Alpha DMC (EFT-77) | 0.00 | 400.00 | 25.50 |
| P2 | 2026-03-28 | payment | - | Pay-out Alpha DMC | 150.00 | 0.00 | 175.50 |

Two facts to test, both from the #913 code:

- `DESCRIPTION_KEYS` (`server/statement.ts:35-42`) has `payment_in` / `payment_out` but no `payment`,
  so the `kind='payment'` row falls through to `statementDescEntry` and prints **"Ledger entry"**.
- The payment description posted by #913 is `Collection <party> (<reference>)` / `Pay-out <party>`,
  written in English and stored as free text. `statementDescription` prefers an explicit description
  (`:44-48`), so a TR/AR/RU page shows an English line. `statementDescPaymentIn/Out` are dead keys.
- The `Ref` column shows `booking_no` only (`:75`), so a payment's `reference` is visible only if the
  poster embedded it in the description, as above.

## 5. Case B - KWD (3 decimals): the defect in one table

Book = operator, party = Beta DMC, period 2026-04-01..2026-04-30, `currency=KWD`.

| # | Kind | Debit (db) | Credit (db) | Ledger balance | API `balance` today |
| --- | --- | --- | --- | --- | --- |
| B0 | opening (pre-period debit) | 1.005 | 0 | 1.005 | **1.00** |
| B1 | booking credit | 0 | 0.250 | 0.755 | **0.75** |
| B2 | booking credit | 0 | 0.500 | 0.255 | **0.25** |
| B3 | booking credit | 0 | 0.255 | 0.000 | **-0.00** |
| B4 | closing | | | 0.000 | **-0.00** |

Computed with the shipped code path (`Number(opening)` then `run += Number(debit) - Number(credit)`,
`toFixed(2)`):

```
opening 1.005             -> toFixed(2) = "1.00"     (0.005 lost)
1.005 - 0.250 = 0.755     -> "0.75"
0.755 - 0.500 = 0.255     -> "0.25"
0.255 - 0.255 = -1.11e-16 -> "-0.00"
```

Three separate failures in one page: a lost third decimal, a running balance that drifts from the
ledger, and a **negative zero** in the CSV and the PDF. S1-108 says the balance matches the ledger
exactly; here it does not match on any row.

Second sub-case, same code, opposite direction: opening **10.005** prints `10.01` (+0.005), while
opening **1.005** prints `1.00` (-0.005). A rounding rule cannot fix both; only an exact
representation (integer minor units, or SQL `numeric` with `cur.minor_units`) can.

Note the scale mix inside a single CSV row today: `debit`/`credit` are `0.250` (3 decimals from SQL)
while `balance` is `0.75` (2 decimals from JS).

## 6. Case C - JPY (0 decimals)

Book = operator, party = Gamma DMC, `currency=JPY`.

| # | Kind | Debit | Credit | Ledger | API `debit`/`credit` | API `balance` |
| --- | --- | --- | --- | --- | --- | --- |
| C0 | opening | 1100 | 0 | 1100 | - | **1100.00** |
| C1 | booking credit | 0 | 300 | 800 | `0` / `300` | **800.00** |
| C2 | booking debit | 1250 | 0 | 2050 | `1250` / `0` | **2050.00** |
| C3 | closing | | | 2050 | - | **2050.00** |

The numbers are right; the scale is not. One row prints `credit = 300` next to `balance = 800.00`,
i.e. a 0-decimal column and a 2-decimal column for the same currency. On a JPY page the correct
renderings are `300` and `800`, and the closing is `2050`.

The statement does not reject a fractional JPY amount; whether posting does is outside this task
(#1093 only changes the read side). If the ledger can hold `300.5` JPY, the statement will print
`300` for the movement (SQL rounds to 0) and drop the half from the balance too - another silent
mismatch, so a posting-side `minor_units` check is the cleaner guard.

## 7. Case D - a period with more rows than the cap

`STATEMENT_LINES` ends with `ORDER BY e.posted_at, e.id LIMIT 5000`
(`server/finance-routes.ts:80`). There is no cursor, no `truncated` flag, and `meta.total` is set to
`movements.length` (`:163`), i.e. to the capped count.

Fixture: opening 0.00, 5,001 `booking` rows of credit 1.00 EUR in the period.

| Quantity | Ledger truth | API today |
| --- | --- | --- |
| rows returned | 5001 | **5000** (oldest by `posted_at, id`) |
| `meta.total` | 5001 | **5000** |
| `closing.balance` | **-5001.00** | **-5000.00** |
| `truncated` / `next` | - | **absent** |

So the last row is dropped and the closing balance silently becomes the balance after row 5000. A
user comparing the statement to the ledger sees a 1.00 difference and no warning. This is exactly the
second review item, and it also breaches S1.11 line 159: "very large files are prepared in the
background and the user is notified" - the current build renders synchronously.

What the API must answer (pick one, but state it in the response):

- **(a) cursor paging**: `meta.total` = real count, `meta.truncated` = true, `meta.next` = cursor;
  `closing` must still be the true period closing (a separate `SUM`), not the page closing; or
- **(b) refuse**: `422 STATEMENT_TOO_LARGE` with the count and the widest allowed range; or
- **(c) background job** per S1.11: 202 + job id + notification, with the file paging internally.

`closing` from a separate `SUM` is required in every branch: S1-108 binds the closing to the ledger,
not to the page.

Size argument for (b)/(c): the PDF breaks the page at `doc.y > 760` with a 13 pt row
(`server/statement.ts:115-118`), so 5,000 rows is > 64,000 pt of table, i.e. **more than 90 A4 pages**
built inside one request.

## 8. Scope cases

`statementTarget` (`server/finance-routes.ts:92-115`) and the visibility query (`:124-131`).
`S` = `GET /api/finance/statement`.

| # | Caller | Request | Expected | Today |
| --- | --- | --- | --- | --- |
| S1 | `sub_agency` | no params | 200, `book` = parent DMC, `party` = self | 200 (S1-109a) |
| S2 | `sub_agency` | `?party=<other>` | 404, body identical to a missing uuid | 404 (S1-109a) |
| S3 | `sub_agency` | `?book=<parent DMC>` | 404 | 404 |
| S4 | `sub_agency` | own agency has no `parent_agency_id` | 404 (not 400) | 404, `:97-99` |
| S5 | `sub_agency` | `?book=own&party=<self>` | 200 | 200 (S1-109b) |
| S6 | `master_agency` | no params | 200 own book, `party` = self, empty page allowed | 200 (S1-109a) |
| S7 | `master_agency` | `?book=<other DMC>` | 404 | 404 (S1-109a) |
| S8 | `master_agency` | `?book=operator` | **200**: its own account in the operator book (S1.9 line 136 names "operator defterindeki DMC") | **404**, `:113` |
| S9 | `master_agency` | `?party=<own sub with no ledger line yet>` | 200 with an empty page | 404, `:128-131` |
| S10 | `master_agency` | `?party=<foreign>` | 404, identical to a missing uuid | 404 (S1-109a) |
| S11 | `system_admin` / `back_office` | no `party` | 400 `VALIDATION_FAILED`, `party is required` | 400 (S1-109g) |
| S12 | `system_admin` | `?book=<DMC>&party=<DMC>` | 200 | 200 (S1-109b) |
| S13 | `system_admin` | `?book=<sub-agency id>` | 404 (book must be `type='master'`, `:105-107`) | 404 |
| S14 | `system_admin` | `?book=<DMC A>&party=<DMC C>` | 404, identical to a missing uuid | 404 (S1-109g) |
| S15 | no session | any | 401 `AUTH_REQUIRED` | not tested |
| S16 | any reader | suspended agency (`082_agency_suspension.sql` `active=false`) | **decision needed**: 200 today, because nothing filters `active` | 200, `:124-131` |
| S17 | `back_office` | `?book=<DMC>&party=<DMC>` | 200, same as `system_admin` | untested (only `admin` is in the suite) |
| S18 | any | `?party=<not a uuid>` / `?book=<not a uuid>` | 400 `VALIDATION_FAILED` | 400 (S1-109g) |
| S19 | any | `?currency=kwd` | 200, normalised to `KWD` | 200 (uppercased, `:119`) |
| S20 | any | `?format=CSV` | 400 `INVALID_FORMAT` (case-sensitive, `:169-170`) | `xml` covered, `CSV` untested |
| S21 | any | `?from>to` / `2026-02-30` | 400 `INVALID_DATE_RANGE` | 400 (S1-109g) |
| S22 | any | `?currency=EURR` / not in `currencies` | 400 `INVALID_CURRENCY` | 400 (S1-109g) |
| S23 | any | `?currency=USD` on a party that only moved EUR | 200, opening 0.00, `rows: []` | 200 (empty page, not an error) |

Two scope decisions fall out of the table:

- **S8 is a spec miss, not a test gap.** S1.9 line 136 lists three parties: sub-agency, DMC, and the
  DMC in the operator book. The existing ledger route already serves the third case
  (`?book=operator` -> `{book: null, onlyParty: own}`, `server/finance-routes.ts:22` on base), but the
  statement route rejects it for a DMC. Either the route accepts `?book=operator` for
  `master_agency` (mapping to `{book: null, party: own}`), or the spec sentence is amended.
- **S16 needs an owner call.** Masking rules are required by S1-116, but "may a suspended agency
  download its own statement" is a product decision, not an oversight. Record it, do not guess.

## 9. CSV contract

`renderStatementCsv` (`server/statement.ts:55-68`). Signature takes only the statement - no
`docLang` - so the CSV is **English in every language**.

Case A on the wire (UTF-8 BOM `EF BB BF`, CRLF line endings, 8 columns, trailing CRLF):

```
Date,Reference,Description,Kind,Debit,Credit,Balance,Currency
,,Opening balance,,,,50.00,EUR
2026-03-02,A-1001,Sale A-1001,booking,0.00,1250.00,-1200.00,EUR
2026-03-04,A-1002,Cancellation penalty A-1002,booking,200.00,0.00,-1000.00,EUR
2026-03-06,A-1002,Extra night A-1002,booking,75.50,0.00,-924.50,EUR
2026-03-08,A-1003,Price reduction A-1003,booking,0.00,300.00,-1224.50,EUR
2026-03-10,A-1003,Sale A-1003,booking,400.00,0.00,-824.50,EUR
2026-03-20,A-1001,Reversal of A-1001,reversal,1250.00,0.00,425.50,EUR
,,Closing balance,,,,425.50,EUR
```

Rules the fixture pins (S1-109c/d):

- header exactly `Date,Reference,Description,Kind,Debit,Credit,Balance,Currency`;
- opening and closing rows leave `Date/Reference/Description/Kind/Debit/Credit` empty and put
  the amount in `Balance`; the label is hardcoded English;
- `Kind` today is one of `booking`, `reversal`, `booking_cancel_penalty` (plus `payment` after #913);
  `ai_cost` is platform-level and never appears on a party page;
- escaping: `,`, `"`, CR, LF or `;` quotes the cell; `"` is doubled;
- formula guard: a cell starting with `= + - @ TAB CR` gets a leading `'`, **unless** the whole cell
  is a plain number (`^-?\d+(\.\d+)?$`), so `-1200.00` stays numeric and `-cmd` becomes `'-cmd`;
- no blank line between sections, no total row other than `Closing balance`.

Missing against S1.11 line 159 (see section 12, M9): the file carries **no** report name, filter
summary (documented date range, currency, party), creation time or user.

## 10. PDF contract and column geometry

`renderStatementPdf` (`server/statement.ts:70-131`). A4 = 595.28 x 841.89 pt, `margin: 50`, so the
content box is `50 .. 545.28 pt`. Six columns:

| Column | `x` | `w` | right edge | Inside 545? |
| --- | --- | --- | --- | --- |
| Date | 50 | 70 | 120 | yes |
| Reference | 122 | 100 | 222 | yes |
| Description | 224 | 190 | 414 | yes |
| Debit | 416 | 70 | 486 | yes |
| Credit | 488 | 70 | 558 | **no, +12.7** |
| Balance | 558 | 67 | 625 | **no, +79.7 and past the 595 pt page edge** |

So the balance column is printed off the physical page, and the credit column already starts beyond
the right margin. `lineBreak: false` (`:118`) means nothing wraps - a long value simply overruns into
the next column instead of being clipped, so the visible damage depends on the row.

A spacing that satisfies `x + w <= 545` for every column, and keeps 6 pt gutters:

| Column | `x` | `w` | right edge |
| --- | --- | --- | --- |
| Date | 50 | 62 | 112 |
| Reference | 118 | 92 | 210 |
| Description | 216 | 176 | 392 |
| Debit | 396 | 48 | 444 |
| Credit | 448 | 48 | 496 |
| Balance | 500 | 45 | 545 |

Also visible in the renderer:

- `trunc(m.description, 44)` in a 190 pt cell at 9 pt is borderline (44 average glyphs are ~190-200 pt);
  with `lineBreak: false` an average-case overrun lands in the Debit column. Measure with
  `doc.widthOfString` instead of a fixed character count.
- The PDF has **no Currency column**; the currency appears only in the meta line, so a page printed
  alone cannot be attributed to a currency without reading the header block.
- 17 statement keys exist in `server/documents-i18n.ts` (`:63-79` en, `:133-149` tr) and only in those
  two languages; `ar` and `ru` fall back to English (the module header says so, `:2-4`). A TR page is
  real; an AR/RU page is English.
- `Info.Keywords` (`:82`) interpolates `s.party.name` unsanitised while the comment promises "plain
  ASCII". A Turkish or Arabic party name puts non-ASCII bytes into the PDF metadata. Either strip, or
  fix the comment.
- Page break: `doc.y > 760` with a 13 pt row (`:115-118`), and the table header is repeated on each
  new page - correct. The closing row goes through `line(...)` like any other row, so it can also
  trigger a break; the last page then shows only `Closing balance`, which is acceptable but should be
  asserted.
- `issuedAt` is rendered as `YYYY-MM-DD HH:MM UTC` (`:83`) - stable and sortable; keep it.

## 11. Coverage map

`tests/server/finance-statement.integration.test.ts` (13 tests).

| Test id | Line | Case | Verdict |
| --- | --- | --- | --- |
| S1-108a | 86 | A (EUR movements, running balance) | covered |
| S1-108b | 104 | opening carried from before the period | covered, EUR only |
| S1-108c | 116 | R (reversal back to opening) | covered, EUR only |
| S1-108d | 129 | one currency per page (EUR, USD) | covered, both 2-decimal |
| S1-108e | 144 | empty period | covered |
| S1-109a | 152 | S1 S2 S6 S7 | covered |
| S1-109b | 175 | S12 plus a party read in the operator book | covered |
| S1-109c | 198 | CSV: BOM, CRLF, verbatim amounts, running balance | covered |
| S1-109d | 215 | CSV escaping: quotes, dot decimals, no formula cells | covered |
| S1-109e | 224 | PDF party, amounts, BED4BOOK | covered |
| S1-109f | 239 | PDF language TR | covered |
| S1-109g | 251 | S11 S14 S18, `format=xml` | covered |
| S1-109h | 279 | audit row, refused download not audited | covered |

Not covered by any test, and each one is a row in section 12: B (KWD), C (JPY), D (limit),
PDF column bounds, S4 (sub without parent), S8 (DMC operator book), S15 (401), S16 (suspended),
S17 (back_office), S20 (`format=CSV`), S23 (currency the party never used), CSV language,
AR/RU fallback.

Every id above is a test *title* on PR #1093; none exists on base. The suite passes today because
`currencies` is seeded with EUR/USD fixtures only, so `minor_units` is always 2 in the fixture set.

## 12. Missing rows and decisions

Numbered; 1-5 are Claude's review items, 6-14 are new and each is one small commit.

| # | Gap | Exact proof | Fix |
| --- | --- | --- | --- |
| M1 | Running balance in floats, fixed 2 decimals | Case B: 1.005 -> `1.00`, 0.000 -> `-0.00`; `:144-147` | keep the running balance in SQL (`sum(...) OVER (ORDER BY posted_at, id)` rounded with `cur.minor_units`) or in integer minor units; return `minorUnits` in the response |
| M2 | `LIMIT 5000` truncates the closing balance | Case D: rows 5000/5001, closing `-5000.00` vs `-5001.00`; `:80`, `:163` | `closing` from a separate `SUM`; expose `meta.truncated` + cursor, or 422 `STATEMENT_TOO_LARGE`; or a background job per S1.11 |
| M3 | PDF Balance column off the page | `x=558 w=67 -> 625`, page 595, margin 545 (`statement.ts:111-112`) | use the table in section 10 and assert `x + w <= 545` in the test |
| M4 | No 3-decimal or reversal-per-currency test | Section 11: EUR/USD only | add Case B and a KWD reversal (B3 back to `0.000`) |
| M5 | Header comment contradicts the role list | `finance-routes.ts:3` vs `:90` | reword; add S3 as a sub-agency test |
| M6 | A DMC cannot read its operator-book statement | S8: `?book=operator` -> 404 (`:113`) | accept `operator` for `master_agency` as `{book: null, party: own}`, matching base `:22` |
| M7 | A DMC cannot open an empty sub-agency page | S9: 404 at `:128-131` | allow the caller's own descendants (`parent_agency_id`) even with no ledger line |
| M8 | `minor_units` is not exposed to the client | response has no `minorUnits` (`:155-165`) | add `minorUnits` to the response so the UI can format 3- and 0-decimal pages |
| M9 | CSV/PDF lack the S1.11 file metadata | no report name / filter summary / creation time / user in `renderStatementCsv` | add a 2-line preamble to the CSV and a footer block to the PDF |
| M10 | CSV ignores `document_language` | `renderStatementCsv(s)` has no lang parameter (`:55`) | pass `docLang` and use the same `L()` labels; or state in the spec that CSV stays English |
| M11 | Download is not gated on the export right | S1.2b + S1-117; `statementReaders` is role-only (`:90`) | add the department-template export check before building the file |
| M12 | Suspended agency still downloads | S16; no `active` filter (`:124-131`) | owner call: 403 `AGENCY_SUSPENDED`, or accept and document |
| M13 | `kind='payment'` has no description key | Case A2; `statement.ts:35-42` | add `payment` (and `booking_cancel_penalty`) to `DESCRIPTION_KEYS`, or have #913 write a localised description |
| M14 | Default currency is chosen outside the window | `:134-140` has no date filter and picks the alphabetically first code, so a party whose only in-period rows are KWD still lands on EUR and shows an empty page (S1-108d passes only because EUR < USD) | pick the default from the requested window, and/or list the currencies that have data |

## 13. Evidence

Branch `feature/fin-stmt-1-statement` @ `2c5be84c` unless stated otherwise.

| Claim | Anchor |
| --- | --- |
| route, readers, format switch | `server/finance-routes.ts:90`, `:168`, `:176` |
| scope map | `server/finance-routes.ts:92-115` |
| party visibility + 404 | `server/finance-routes.ts:124-131` |
| default currency (no date filter) | `server/finance-routes.ts:134-140` |
| opening query, `minor_units` rounding | `server/finance-routes.ts:82-88` |
| `LIMIT 5000` | `server/finance-routes.ts:80` |
| float running balance, `toFixed(2)` | `server/finance-routes.ts:144-147` |
| response shape, `meta.total` = count | `server/finance-routes.ts:155-165` |
| audit of a download | `server/finance-routes.ts:186` |
| CSV header and rows | `server/statement.ts:55-68` |
| PDF columns, page break, no wrap | `server/statement.ts:111-118` |
| PDF keywords, issuedAt | `server/statement.ts:82-83` |
| description keys | `server/statement.ts:35-42` |
| statement i18n keys (en/tr only) | `server/documents-i18n.ts:63-79`, `:133-149` |
| base ledger kinds | `server/migrations/092_cancel_penalty.sql:25` |
| `minor_units` 0..3 | `server/migrations/005_currencies_fx_precision.sql` |
| `booking_cancel_penalty` has no producer at base | `grep -rn "booking_cancel_penalty" server/*.ts` = 0 |
| suspension flag | `server/migrations/082_agency_suspension.sql:5` |
| ledger scope precedent (`?book=operator`) | `server/finance-routes.ts:22` on base `a39becf4` |

## 14. Conclusion

The statement is the right shape and the scope rules are mostly right, but three things must change
before it can be called S1-108 compliant: the balance must be computed in the currency's
`minor_units` (M1), the closing balance must not come from a capped page (M2), and the PDF must fit
inside 545 pt (M3). M4 is the test that keeps those three fixed. M6-M8 are scope and contract
decisions that the spec already answers, and M9-M11 come from S1.11, which the PR does not yet
address.
