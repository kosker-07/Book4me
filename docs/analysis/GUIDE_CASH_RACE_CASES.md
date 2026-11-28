# Guide cash: hand-over race and big-amount cases

Task: #1305. Supports PR **#1273** (TOUR-OPS-2, VERIFY HOLD, Jarvis-G fix) and #1240.
Base: `claude/clever-thompson-awnwcc` @ `7ce9c9d7`. Measured on `feature/tour-ops-2` @ `10d21a10`
(tour code exists on that branch only; base has no `server/tour-ops*.ts`).
Docs-only. No code change, no test file.

## 1. The code these cases test

| thing | location on `feature/tour-ops-2` |
|---|---|
| collect cash | `POST /api/tour-ops/departures/:id/guide-cash` -> `tour-ops.ts:406` `collectGuideCash` |
| office receipt | `POST /api/tour-ops/guide-cash/handovers` -> `tour-ops.ts:428` `recordHandover` |
| balance read | `GET /api/tour-ops/guides/:id/cash-balance` -> `tour-ops.ts:453` `guideCashBalance` |
| balance SQL | `tour-ops.ts:396` `cashBalanceRows` — `sum(collected) - sum(handover)` per `(guide_id, currency)`, both `::bigint` |
| table | `174_tour_ops_2.sql:18` `tour_guide_cash` (`kind IN ('collected','handover')`, `amount_minor bigint CHECK (> 0)`, `state IN ('open','handed_over')`) |
| partial index | `174_tour_ops_2.sql:32` `tour_guide_cash_one_open_handover` on `(guide_id,currency) WHERE kind='handover' AND state='open'` |

Error contract:

| code | when |
|---|---|
| 400 `INVALID_CASH` | `amountMinor` missing, not an integer, or `<= 0` (`tour-ops.ts:415`, `:437`) |
| 400 `INVALID_CURRENCY` | not 3 letters (`currencyOrThrow`, `:336`) |
| 400 `OWNER_AGENCY_REQUIRED` | hand-over or balance with no agency scope (`:434`, `:455`) |
| 404 `NOT_FOUND` | guide not a `greeter` of that agency, or foreign departure (`crewOr404:48`, `departureOr404:40`) |
| 409 `HANDOVER_EXCEEDS_BALANCE` | `amountMinor > openMinor` (`:440`) |

Only `>` is refused, so **a hand-over equal to the open balance is valid** and leaves 0.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:145` carries test IDs
`S1-091` (tour and guide voucher) and `S1-092` (supplier mail) under §S1.10. There is **no
§S1.29 in the base spec** (`grep -c "S1.29"` on that file returns 0); the brief's "spec S1.29
guide cash" must be read as §S1.10 / `S1-091d`/`S1-091e`, which is what the branch comments cite.

## 2. Two defects these cases exist to expose

**D1 — the hand-over check is read-then-insert with no lock and no DB guard.**
`recordHandover` reads the balance (`:439`), compares in JS (`:440`), then inserts
(`:441`). Two concurrent requests both read the same `openMinor` and both pass. The partial
unique index cannot save it: it filters `state = 'open'`, while the insert writes
`state = 'handed_over'`, so the index never covers an inserted row. Result: the guide's open
balance can go negative, and the office has receipted more cash than the guide ever held.

**D2 — amounts above 2^53 lose precision before the comparison.**
`cashBalanceRows` sums exactly in Postgres (`::bigint`) but converts to JS numbers
(`Number(r.collected)`), and `minorAsNumber` (`:346`) does the same for the response.
`intOrNull` (`:330`) accepts a JSON number (already rounded by the parser) or a digit string
and then calls `Number(...)`. Above 2^53 the comparison, the stored value and the reported
balance all drift.

Expected fix shape (for the owner of #1273, not this lane): a single statement
`INSERT ... SELECT ... WHERE amount <= (open balance subquery)` with `SELECT ... FOR UPDATE` on
the guide's rows, or a `CHECK`-enforcing trigger; and keep minor units as `bigint` strings end
to end.

## 3. Case table — sequential hand-overs (single currency, single guide)

Setup: guide `G1` of agency `A1`, currency `EUR`. Balance starts 0.
`collect(x)` = POST `/api/tour-ops/departures/:d/guide-cash` with `{guideId:G1, amountMinor:x, currency:"EUR"}`.
`hand(x)` = POST `/api/tour-ops/guide-cash/handovers` with `{guideId:G1, amountMinor:x, currency:"EUR"}`.

| # | rows / order | expected | balances (collected / handed / open) |
|---|---|---|---|
| C01 | collect 10 000 | 200 | 10 000 / 0 / 10 000 |
| C02 | C01 then hand 4 000 | 200 | 10 000 / 4 000 / 6 000 |
| C03 | C02 then hand 6 000 (equal to open) | **200** | 10 000 / 10 000 / **0** |
| C04 | C03 then hand 1 (balance 0) | **409 HANDOVER_EXCEEDS_BALANCE** | unchanged, 0 |
| C05 | C04 then collect 2 500 | 200 | 12 500 / 10 000 / 2 500 |
| C06 | C05 then hand 2 500 | 200 | 12 500 / 12 500 / 0 |
| C07 | hand 1 with no collection at all (fresh guide) | **409** | 0 / 0 / 0 |
| C08 | hand 0 or -1 or 1.5 or "abc" | **400 INVALID_CASH** | unchanged |
| C09 | collect 0 | **400 INVALID_CASH** (no row written) | unchanged |
| C10 | hand with `currency:"eur"` | 200, stored as `EUR` (uppercased at `:336`) | same row as EUR |
| C11 | hand with `currency:"EU"` | **400 INVALID_CURRENCY** | unchanged |

Covered today by `tests/server/tour-ops-2.integration.test.ts:146` (C01/C02) and `:162`
(C04 shape). C03 (equality), C05-C11 have no test.

## 4. Case table — concurrent hand-overs

| # | setup | request order | expected | current behaviour |
|---|---|---|---|---|
| C12 | collect 10 000; open 10 000 | hand 10 000 and hand 10 000 **in parallel** | one `200`, one `409`, open stays 0 | **both 200, open -10 000** (D1) |
| C13 | collect 10 000; open 10 000 | hand 6 000 and hand 6 000 in parallel | one `200`, one `409`, open 4 000 | **both 200, open -2 000** (D1) |
| C14 | collect 10 000; open 10 000 | hand 4 000 and hand 6 000 in parallel | both `200`, open 0 | both 200, open 0 (accidentally correct) |
| C15 | collect 10 000 | hand 10 000 and collect 5 000 in parallel | hand `200` or `409` depending on order; open is 0 or 5 000 but never negative | both 200; open 5 000 (fine) or 0 |
| C16 | nothing collected | two parallel hand 1 | both `409` | both 409 (fine) |

`BEGIN ... COMMIT` per request (`withTransaction` in the route at `tour-ops-routes.ts:123`)
gives atomicity, not isolation: the default READ COMMITTED level still lets both readers see
the pre-insert sum. C12 and C13 are the VERIFY cases for #1273.

## 5. Case table — large amounts (minor units)

2^53 = 9 007 199 254 740 992. Every integer above it can round; `Number("9007199254740993")`
is 9 007 199 254 740 992.

| # | input | exact sum (bigint) | expected API value | current API value |
|---|---|---|---|---|
| C17 | collect 9 007 199 254 740 993 | 9 007 199 254 740 993 | same, as string | `9007199254740992` (rounded at `Number()`) |
| C18 | C17 then hand 9 007 199 254 740 993 | 0 | `200`, open 0 | hand input rounds to …992, compares equal to …992, accepted, **open = 1** |
| C19 | collect 4 503 599 627 370 497 twice (2^52+1, exactly representable) | 9 007 199 254 740 994 | open …994 | …994 (correct: both operands and the sum fit) |
| C20 | collect 3 002 399 751 580 331 three times | 9 007 199 254 740 993 | open …993 | …992 |
| C21 | collect 9 007 199 254 740 992 000 (10^19) | 9 007 199 254 740 992 000 | accepts, open as string | `9007199254740992000` prints but compares as 9 007 199 254 740 992 000 rounded to … 000 000 (precision lost) |
| C22 | hand 9 007 199 254 740 993 when open is 9 007 199 254 740 992 | 409 by value (…993 > …992) | `409` | **`200`** — both round to …992 (D2) |

C18 and C22 are the two cases that prove D2 without needing a 10^19 amount. Exact sums for
the table are the bigint values above; assert them as strings, never as JS numbers.

## 6. Case table — isolation

| # | setup | order | expected |
|---|---|---|---|
| C23 | `G1` EUR 10 000, `G1` USD 5 000 | hand `G1` USD 6 000 | `409` on USD; EUR balance untouched at 10 000 |
| C24 | C23 corrected: hand `G1` USD 5 000 | | `200`; USD 0, EUR 10 000 |
| C25 | `G1` EUR 10 000, `G2` EUR 0, same agency | hand `G2` EUR 1 | `409`; `G1` stays 10 000 |
| C26 | `G1` of agency `A1`, guide `G3` of agency `A2` | hand `G3` as `A1` | `404 NOT_FOUND` (`crewOr404` filters `owner_agency_id`) |
| C27 | departure `d` of `A2` | collect on `d` as `A1` | `404 NOT_FOUND` (`departureOr404`) |
| C28 | balance read with `?currency=usd` | | `200`, same USD row (uppercased); without the parameter it defaults to `EUR` (`tour-ops-routes.ts:134`) |

The balance query is `WHERE guide_id = $1 AND currency = $2` (`:400`), so C23-C25 hold by
construction; they are worth keeping as regression rows because a future `GROUP BY` refactor is
the obvious way to break them.

## 7. Test data

```sql
-- one DMC agency, one greeter, one departure
INSERT INTO agencies(id,name) VALUES ('11111111-1111-1111-1111-111111111111','QA Tours');
INSERT INTO transfer_crew(id, owner_agency_id, role, name)
VALUES ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','greeter','QA Guide');
-- tour_departures: use the row from tests/server/tour-ops-2.integration.test.ts setup
```

| case group | rows needed |
|---|---|
| C01-C11 | 0 rows (created by the calls) |
| C12-C16 | 1 `collected` row of 10 000 EUR for `G1` |
| C17-C22 | the exact bigint values from section 5, inserted through the API so the parse path is exercised |
| C23-C28 | a second guide, a second agency, a `tour_departures` row per agency |

Cleanup between cases: `DELETE FROM tour_guide_cash WHERE guide_id = $1` (the table is append
only, so a test that runs twice must reset it).

## 8. Status for the #1273 VERIFY

| item | verdict |
|---|---|
| sequential hand-over, equality allowed (C03) | code correct, no test |
| above balance 409 (C04) | code correct, covered by `:162` |
| concurrency (C12-C13) | **fails**: both hand-overs accepted, open goes negative |
| big amounts (C18, C22) | **fails**: comparison and response lose precision above 2^53 |
| currency and guide isolation (C23-C28) | code correct, no test |
| partial index `tour_guide_cash_one_open_handover` | never applies to inserted rows (state is `handed_over`); dead guard |

Row counts: 28 cases, 4 covered (C01, C02, C04, and the 409 shape), 24 without a test, 2 of them
proving defects.
