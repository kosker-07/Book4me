# TRF-PICKUP-DATA — airport/region pickup minutes for the pilot (S1-265)

Task #978, SERHAT docs lane. Base `93b06085` (`claude/clever-thompson-awnwcc`), 26 Nov 2026.
Deliverable: this note + `docs/pilot/trf_pickup_times.csv` (15 rows). **No code, no migration, no seed loader.**

## 1. Why this table exists

Spec §S1.27 point 5 (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:382`) defines one value per
airport–region pair: "how many minutes before the flight the guest is picked up from the hotel".

- Return transfer: the system **suggests** the pickup time from that value.
- Operations may change it by hand; the change and its author go to the audit log.
- Arrival transfer: the greeting time is the flight's landing time, so no table value is used.
- If the flight time changes, the suggestion is recomputed; a hand-edited time is flagged
  **"review"** and never overwritten automatically.

Acceptance for the same clause: `:393` ("alınış saati önerilir ve elle düzeltilebilir").
Test ID: `:394` — **S1-265**.

Without a table, #943's suggestion cannot be shown for any route, which is why the pilot needs data
before the transfer pilot scenarios (`docs/pilot/PILOT_TRF_SCENARIOS.md`, PR #945) can assert S1-265.

## 2. How a value is built

```
minutes_before_flight = typical_drive_minutes + check_in_margin
```

- **Drive time**: typical road travel time, no traffic, hotel door to terminal curb.
- **Check-in margin**: 180 min for international departures (the pilot's default for AYT, GZP, DLM, BJV).
- Domestic departures use 120 min; that is a documented override, not a second row in the CSV.
- Values are rounded up to the next 5 minutes so a DMC can type them quickly, and so two nearby
  hotels in the same region do not produce near-identical rows.

## 3. The values

| Airport | Region | Drive (min) | Margin (min) | minutes_before_flight |
|---|---|---|---|---|
| AYT | Lara | 15 | 180 | 195 |
| AYT | Kundu | 20 | 180 | 200 |
| AYT | Belek | 35 | 180 | 215 |
| AYT | Side | 75 | 180 | 255 |
| AYT | Manavgat | 85 | 180 | 265 |
| AYT | Alanya | 130 | 180 | 310 |
| AYT | Kemer | 55 | 180 | 235 |
| AYT | Konyaaltı | 25 | 180 | 205 |
| AYT | Antalya centre | 25 | 180 | 205 |
| GZP | Alanya | 45 | 180 | 225 |
| GZP | Mahmutlar | 55 | 180 | 235 |
| DLM | Dalaman | 10 | 180 | 190 |
| DLM | Fethiye | 55 | 180 | 235 |
| DLM | Marmaris | 95 | 180 | 275 |
| BJV | Bodrum peninsula | 40 | 180 | 220 |

Same data as CSV in section 4. AYT = Antalya, GZP = Gazipaşa-Alanya, DLM = Dalaman, BJV = Bodrum-Milas.

## 4. CSV contract

`docs/pilot/trf_pickup_times.csv`

```csv
airport,region,minutes_before_flight,source
```

- **Key**: `(airport, region)` pair, one row per pair, no duplicates (15 rows, 15 keys).
- `airport`: 3-letter IATA code, upper case (AYT, GZP, DLM, BJV).
- `region`: the DMC's sale region name, the same string used on the transfer search screen, so a
  lookup can be exact-match. `Konyaaltı` keeps its Turkish spelling; `Antalya centre`,
  `Bodrum peninsula` are English labels.
- `minutes_before_flight`: positive integer, multiple of 5, includes the check-in margin.
- `source`: free text, one line, no commas (the column is quoted anyway). Every row says
  "pilot default", because the numbers are defaults the DMC overrides, not contract data.

Parsing notes: UTF-8, comma separator, header row present, no BOM, `\n` line endings. One row holds
one region; a hotel inside a broad region (Bodrum peninsula, Alanya) uses that region's value until
the DMC adds a finer row.

## 5. Where the numbers come from, and what they are not

Every drive time is a **planning estimate from public road travel times** (typical conditions,
November 2026), rounded to 5 minutes and combined with the 180 min international margin. They are:

- **Not** site-measured, **not** verified with a ground handler, and **not** a DMC commitment.
- **Not** traffic-aware. A summer Saturday on the Alanya road is not the same as a February morning.
  The margin is the buffer, not the drive time.
- **Not** per-vehicle. Private, shared and VIP transfers use the same suggestion; VIP only changes
  the vehicle, not the pickup time.

So each row is a **pilot default**: good enough for the pilot to see a suggestion, receive a manual
edit, and exercise the "review" flag. A DMC replaces any row it disagrees with, and that replacement
is the contract-level data the product keeps.

## 6. How the pilot uses it

1. A DMC (or the pilot support engineer) reads the CSV and enters the rows where the transfer
   pickup defaults live in this build. At base `93b06085` there is no transfer module at all:
   `git ls-tree -r origin/claude/clever-thompson-awnwcc server | grep -c transfer` = **0** and
   `git grep -c pickup -- server` = **0**. The transfer code arrives with **PR #369** (contract,
   `098_transfer_contracts.sql`) and **PR #696** (`server/transfer-*`); until one of them merges,
   this CSV is a document, not data the server reads.
2. Once the transfer ops panel exists, the return-transfer row suggests `minutes_before_flight`
   before the flight time; the operator edits it, and the audit log records the change.
3. Scenario check for S1-265 in the pilot script: create a return transfer, confirm the suggestion
   equals the table value for that airport/region, edit it by hand, change the flight time, confirm
   the edit is kept and marked "review".

## 7. Decisions the DMC still owns

| Question | Pilot default in this table | Why the DMC decides |
|---|---|---|
| Check-in margin, international | 180 min | Airline and terminal differ; charter desks close earlier |
| Check-in margin, domestic | 120 min | Not in the CSV; a documented override |
| Does a VIP or private transfer leave later? | No, same value | Pickup time is about the flight, not the seat class |
| Region granularity | 15 pairs | The DMC sells by region; hotels inside a region share a value |
| Traffic buffer | inside the margin | A separate buffer would double-count the margin |

## 8. Evidence table

| Item | Anchor | Status |
|---|---|---|
| Pickup suggestion rule | spec `:382` | defined in spec, not implemented at base |
| Acceptance "suggested and hand-editable" | spec `:393` | not testable at base (no transfer module) |
| Test ID S1-265 | spec `:394` | no test on base; transfer tests live on PR #369 / #696 |
| Section S1.27 in V1 | spec `:363` | owner decision, 26 Nov 2026 |
| Transfer code at base | `git ls-tree … server` = 0 `transfer*` files | missing; PR #369 / #696 |
| Pickup lookup at base | `git grep -c pickup -- server` = 0 | missing |
| This dataset | `docs/pilot/trf_pickup_times.csv` | 15 rows, 4 columns, unique keys |

## 9. Limits of this deliverable

- It is demo/test data for the pilot, not production content. It does not enter any migration and no
  server code reads it.
- Values must be re-checked before a real customer sees a suggestion; the risk of a 25-minute error
  on the Alanya route is a missed flight, not a wrong price.
- No e-mail, voucher or PDF text references these numbers; if the pickup time later appears on the
  voucher (S1-267 prints the pickup list), that is a separate i18n and document task.
