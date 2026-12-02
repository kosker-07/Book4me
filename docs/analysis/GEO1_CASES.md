# GEO-1 map-area and distance search - worked cases and pilot data

Task: #1454 (M2 SEARCH-GAP row 6). Source: PR **#1444** `feat(geo-1)`, head `0dc0448f`.
Nothing of GEO-1 is on base: the migration, the two search inputs and the tests all live on that
branch, so every claim below is read from the PR description and from the `test(` titles of
`tests/server/geo-1-search.integration.test.ts`. No code was read.

Spec anchors, `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md`:

- §3.1 line 64 - "Koordinat, harita alani ve mesafe bazli arama" (a search dimension, not a filter
  afterthought).
- §3.3 lines 90-91 - "Merkeze, havalimanina veya secilen noktaya mesafe" and "Harita alani".
- §3.3 lines 92-93 - "Filtre sonucu, tedarikci verisinin eksik oldugu durumlarda yanlis kesinlik
  uretmemelidir. Bilinmeyen ozellik, varmis veya yokmus gibi degerlendirilmemelidir." This is the
  rule behind the two hard cases: a hotel with no coordinates is dropped from a map-area search,
  and its `distanceKm` is `null`, never `0`.

## 1. The contract as PR #1444 states it

| Item | Rule |
|---|---|
| Storage | `hotels.latitude` / `hotels.longitude`, `numeric(9,6)`, nullable, both-or-neither, lat -90..90, lng -180..180 |
| Admin write | `POST /api/admin/hotels`, `PATCH /api/admin/hotels/:id` accept the pair, audit it |
| Wrong write | half pair or out-of-range value -> `400 INVALID_COORDINATES` |
| Search input `near` | `{lat,lng}`; every result carries `distanceKm` (haversine, 1 decimal) or `null` |
| Search input `bbox` | `{south,west,north,east}`; keep only hotels inside; no-coordinate hotel is dropped |
| Bad `bbox` | `400 INVALID_BBOX` |
| Bad `near` | `400 INVALID_NEAR` |
| Absent | both inputs optional; absent means the existing response is unchanged (golden search stays byte-identical) |
| Mutation | `M389` removes the bbox filter; the author reports 4 pass / 1 fail with only GEO1-02 red |

Two consequences worth stating to a reader who expects a "distance filter":

- `distanceKm` is a display field, not a sort key. PR #1444 does not mention ordering by distance,
  and the section-3 search paging applies after winner selection, so "nearest first" is not
  claimed anywhere. Case C40 below stays a GAP.
- `0.0` is a legal distance (a hotel at the point itself) and `null` is a missing one. The pair must
  never be confused; that is exactly what GEO1-04 pins.

## 2. Worked cases

"Test" is the GEO1 id whose title proves the behaviour. `GAP` means no test title covers it today.
Column 3 names the fixture hotels by coordinate state: `coords` = has a valid pair, `none` = both
null, `half` = one of the two set.

### 2.1 Admin write - coordinates on the hotel record

| id | request | hotels | expected | test | status |
|---|---|---|---|---|---|
| C01 | `PATCH /api/admin/hotels/:id {"latitude":36.8841,"longitude":30.7056}` | one, `none` | 200; both fields returned on the next `GET` | GEO1-01 | covered |
| C02 | `PATCH` with `latitude` only | one, `none` | `400 INVALID_COORDINATES` (half pair refused) | GAP | GEO1-01 checks "range", not the half pair; confirm and tighten |
| C03 | `PATCH {"latitude":91,...}` | one | `400 INVALID_COORDINATES` | GEO1-01 | covered |
| C04 | `PATCH {"latitude":...,"longitude":181}` | one | `400 INVALID_COORDINATES` | GEO1-01 | covered |
| C05 | `PATCH {"latitude":null,"longitude":null}` | one, `coords` | 200; cleared to null, not `0`; a later `near` search gives that hotel `distanceKm: null` | GAP | "null clears" is unchecked |
| C06 | `PATCH {"latitude":"36.8841","longitude":"30.7056"}` (JSON strings) | one, `none` | accepted and stored as numbers, or `400` with a clear code. One of the two, decided once | GAP | type coercion is unspecified |
| C07 | `PATCH {"latitude":"abc"}` | one | `400 INVALID_COORDINATES` | GAP | non-numeric must not reach the numeric cast |
| C08 | two hotels, move the first by `PATCH` while the second is unchanged | two, `coords` | only the edited row changes; the audit row names the actor | GAP | PR says "audit the change", no test title pins it |

### 2.2 Map area - `bbox`

Antalya box used in the examples: `south=36.80, west=30.65, north=36.95, east=30.85`.

| id | request | hotels | expected | test | status |
|---|---|---|---|---|---|
| C10 | `bbox` around Antalya city | Antalya `coords`, Istanbul `coords` | only the Antalya hotels return | GEO1-02 | covered |
| C11 | same box | one Antalya hotel outside `east` | that hotel is absent | GEO1-02 | covered |
| C12 | same box | one hotel `none` inside the box on every other field | dropped: unproven inside | GEO1-02 | covered |
| C13 | `bbox` with `west=170, east=-170` (antimeridian) | any | `400 INVALID_BBOX` - the task asks for the refusal, so a wrap must not be silently read as a huge box that returns everything or nothing | GAP | highest risk: a `west > east` box silently matches nothing |
| C14 | `bbox` with `south=37, north=36` | any | `400 INVALID_BBOX` | GAP | |
| C15 | `bbox` missing `east` | any | `400 INVALID_BBOX` | GAP | |
| C16 | `bbox` with `north=95` | any | `400 INVALID_BBOX` (range) | GAP | DB range is checked, request range untested |
| C17 | `bbox` as JSON strings `{"south":"36.8",...}` | any | coherent answer: either coerce or `400 INVALID_BBOX`, never a 500 | GAP | |
| C18 | `bbox` equal to a hotel's exact coordinates on all four edges | one `coords` | included (closed box, `<=`/`>=` both ways) | GAP | edge convention is undefined |
| C19 | `bbox` that contains no hotel | any | `200` with an empty result list, not an error | GAP | empty-vs-error is the classic regression |

### 2.3 Distance - `near`

| id | request | hotels | expected | test | status |
|---|---|---|---|---|---|
| C20 | `near {lat,lng}` = Antalya centre | Antalya `coords` | each result carries `distanceKm` with exactly one decimal (e.g. `8.6`) | GEO1-03 | covered |
| C21 | no `near` | any | no `distanceKm` (or `null`) on any row; the golden search response stays byte-identical | GEO1-03 | covered for "only then"; the golden-byte claim is covered by the SEARCH-PERF golden, not by a GEO1 title |
| C22 | `near` set | one hotel `none` | `distanceKm: null`; never `0`, never omitted-but-counted-as-zero | GEO1-04 | covered |
| C23 | `near` with `lat=91` | any | `400 INVALID_NEAR` | GAP | |
| C24 | `near` with `lng` missing | any | `400 INVALID_NEAR` | GAP | |
| C25 | `near` as strings `{"lat":"36.8841","lng":"30.7056"}` | any | coherent answer, never a 500 | GAP | |
| C26 | `near` equal to a hotel's own coordinates | one `coords` at that point | `0.0` - a real zero, which must be distinguishable from C22's `null` | GAP | the pair C22/C26 is the whole point of GEO1-04 and only C22 is pinned |
| C27 | `near` on a result set of 2 hotels in 2 cities | Antalya + Istanbul `coords` | both rows get a value; the far one is ~485 km (tolerance below) | GAP | proves the formula scales past one city |

### 2.4 Scope and interaction

| id | request | hotels | expected | test | status |
|---|---|---|---|---|---|
| C30 | DMC B bids on a hotel owned by DMC A, `bbox` covering it, `near` set | foreign hotel `coords` | the foreign hotel never appears, so `bbox`/`near` cannot be used as an existence probe | GEO1-05 | covered |
| C31 | `bbox` and `near` in the same request | mixed `coords`/`none` | box filter first, then `distanceKm` on the survivors; absent coordinates still give `null` | GAP | the combination is unspecified in the PR description |
| C32 | `bbox` that excludes every hotel | any | `200` and `offers: []`; no `INVALID_BBOX` | GAP | same class as C19 |
| C33 | `near` with a hotel whose coordinates were cleared by C05 | one `none` | `null`, and the hotel still returns (distance is not a filter) | GAP | confirms distance never removes a row |
| C34 | hotel with coordinates outside the searched city but inside the bbox | one `coords` | included: the box is the only area rule, city name is not re-checked | GAP | |
| C40 | `near` set, expect nearest-first ordering | 3 hotels at 0.5 / 8 / 480 km | not claimed by PR #1444; treat as an open product question, not a defect | GAP | SEARCH-GAP row 6 asks for distance, not for sorting |

Totals: 32 cases. 10 are proven by a GEO1 test title (C01, C03, C04, C10, C11, C12, C20, C21, C22,
C30), 22 are GAP, and one of those (C40) is a product question rather than a missing test.

Recount by test:

| test | cases it supports |
|---|---|
| GEO1-01 | C01, C03, C04 |
| GEO1-02 | C10, C11, C12 |
| GEO1-03 | C20, C21 |
| GEO1-04 | C22 |
| GEO1-05 | C30 |

## 3. Where the risk sits

1. **Antimeridian (C13) is the one that fails silently in production.** A box with `west > east`
   is either rejected or matches nothing; both look like "no hotels here" to an operator. It is the
   only GEO-1 case where a wrong answer produces no error at all.
2. **`0.0` vs `null` (C22/C26).** GEO1-04 pins the null half. Nothing pins the legal zero, so a
   later "treat 0 as missing" cleanup would pass CI.
3. **Half pair on the admin write (C02).** The DB has a both-or-neither check, so the API can rely
   on a 500 from the constraint instead of a named 400. That is the difference between a good
   operator message and a support ticket.
4. **String numbers (C06, C17, C25).** Integrations post form-encoded bodies; a silent 500 there is
   indistinguishable from a broken deployment for the caller.
5. **Box edge convention (C18)** decides whether two adjacent tiles double-count or drop a hotel on
   the seam. Cheap to pin, expensive to discover from a map.

## 4. Pilot test data

Fictional hotels at real public city-centre coordinates. Names are invented on purpose: these rows
are for a pilot database, not a supplier feed. Insert as DMC-owned hotels with a sellable rate plan
and `inventory_daily` rows, the same way the existing pilot seed does.

| # | name | city | latitude | longitude | km to Antalya centre (36.8841, 30.7056) | km to AYT airport (36.9014, 30.7929) |
|---|---|---|---|---|---|---|
| H1 | Lara Sahil Otel | Antalya | 36.8497 | 30.7920 | 8.6 | 5.7 |
| H2 | Kaleici Konak | Antalya | 36.8841 | 30.7056 | 0.0 | 8.0 |
| H3 | Beyoglu Palas | Istanbul | 41.0369 | 28.9770 | 485.3 | 485.9 |
| H4 | Sultanahmet Kosk | Istanbul | 41.0054 | 28.9768 | 482.0 | 482.6 |
| H5 | Bodrum Marina Suites | Bodrum | 37.0330 | 27.4290 | 291.6 | 299.2 |
| H6 | Gumbet Koy Otel | Bodrum | 37.0230 | 27.3980 | 294.3 | 301.9 |

H2 sits on the reference point on purpose: it is the only row that can produce `0.0`, so together
with a seventh hotel left at `latitude/longitude = NULL` it covers both ends of the C22/C26 pair.
Do not move H2 to "avoid the zero" - the zero is the case.

Reference boxes for the map-area leg:

| box | south | west | north | east | expected |
|---|---|---|---|---|---|
| Antalya city | 36.80 | 30.65 | 36.95 | 30.85 | H1, H2 |
| Antalya + Lara coast | 36.75 | 30.60 | 36.95 | 30.85 | H1, H2 |
| Marmara | 40.90 | 28.85 | 41.15 | 29.10 | H3, H4 |
| Aegean south | 36.95 | 27.30 | 37.10 | 27.50 | H5, H6 |
| Empty sea | 38.00 | 29.00 | 38.10 | 29.10 | none - `200`, empty list |

Tolerance for an assertion: the reference values use R = 6371 km with a round-half-up to one
decimal. Implementations that use 6371.0088 shift a short leg by under 0.1 km and a 485 km leg by
about 0.6 km, so assert `±0.1` under 20 km and `±1` above 100 km. Do not assert exact equality on
the Istanbul and Bodrum rows.

## 5. Pilot rerun steps

1. Apply `190_hotel_coordinates.sql` from PR #1444's branch (idempotent, `IF NOT EXISTS`).
2. `PATCH` each of H1-H6 with its pair; leave the seventh hotel `NULL`.
3. `POST /api/agency/searches` with `near = {36.8841, 30.7056}` and no `bbox`; every one of the six
   returns with `distanceKm` matching column 6 within tolerance; the NULL hotel returns `null`.
4. Repeat with the Antalya city box and no `near`; only H1 and H2 return, both without `distanceKm`.
5. Repeat with both inputs; same two hotels, each with a `distanceKm` under 9.
6. Negative leg: `bbox {south:36.80, west:170, north:36.95, east:-170}` must answer
   `400 INVALID_BBOX`. Today it is expected to fail this step (case C13); record the observed
   answer instead of asserting a pass.

## 6. Gaps and follow-ups

| gap | owner | note |
|---|---|---|
| C13/C14/C15/C16 bbox validation, C23/C24 near validation | PR #1444 author (code lane) | one validation block, six cases |
| C02/C05/C06/C07 admin write edge cases | code lane | half pair, explicit null, string numbers, non-numeric |
| C26 legal zero, C33 cleared coordinates still listed | code lane | protects the `0.0` vs `null` distinction from a future cleanup |
| C31 combination, C18 box edge, C19/C32 empty result | code lane | cheap, and they are what an operator hits first |
| C40 nearest-first ordering | product (SEARCH-GAP row 6) | not claimed by GEO-1; decide before the map UI (#730, Claude-PC) assumes it |
| Map UI, marker clustering, "distance to centre" labels | Claude-PC #730 | out of this lane; the server field is `distanceKm` |

M2 read: GEO-1 as shipped covers the two spec bullets at §3.3 lines 90-91 for the happy path. The
silent-failure cases (C13, C19, C22/C26 boundary) are what turn "distance works" into "distance can
be trusted", and they are all author-lane work on the same PR, not new scope.
