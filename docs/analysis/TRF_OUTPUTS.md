# TRF-OUTPUTS — S1-267 transfer outputs: columns, four-language headers, layout

Task: #1044. Lane: SERHAT (analysis only). Base: `claude/clever-thompson-awnwcc` @ `a39becf4`.
Code read on `feature/trf-cancel-1` @ `76259b39` (supersets `feature/trf-ops-2` @ `27f00c86`);
transfer has **0 files on base**. Export layer read on `feature/rep-export-1` @ `98c0d32c` (PR #920).

Spec (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` at base): §7 outputs line 387,
§S1.11 export test IDs line 160 (S1-115/116/117), S1-267 line 394.

## 1. Current state: four CSV endpoints, no choice of format

`server/transfer-ops-routes.ts:493-513`, all four behind `access` (`:13`) + `requireTransferModule`
(`:29-33`), date defaulting to today, optional `airport` filter, `status <> 'cancelled'`, ordered by
plate then `pickup_at` then hotel:

| Endpoint | File name sent | Columns (raw field names) |
| --- | --- | --- |
| `GET /api/transfer-ops/outputs/driver-sheet.csv` `:493` | `driver-sheet-<date>.csv` | plate, driverName, driverPhone, flightNumber, pickupAt, hotel, guestName, guestPhone, paxAdult, paxChild, paxInfant, note |
| `GET /api/transfer-ops/outputs/hotel-list.csv` `:499` | `hotel-pickup-<date>.csv` | hotel, pickupAt, flightNumber, guestName, paxAdult, plate, driverName, status |
| `GET /api/transfer-ops/outputs/signs.csv` `:505` | `greeting-signs-<date>.csv` | guestName, flightNumber, flightAt, hotel, paxAdult |
| `GET /api/transfer-ops/outputs/daily-report.csv` `:510` | `transfer-daily-<date>.csv` | direction, flightNumber, flightAt, pickupAt, hotel, guestName, paxAdult, status, note |

`sendCsv` `:470-475` writes UTF-8 with BOM, `\r\n` line ends, quoted cells (`csvCell` `:465`), and no
`?format=`, no row cap, **no audit row**, and English camelCase headers. So S1-267 is half met: the
four lists exist, but S1-115 ("Excel/CSV, PDF where printable"), S1-117 (audit of every download) and
the four-language UI are not.

## 2. What PR #920's export layer already gives

`server/export.ts` (200 lines):

- `exportFormat(q)` `:17` - `csv | xlsx | pdf`, unknown value refused, absent means JSON list.
- `exportFilters(q)` `:25` - carries the query filters into the file header and the audit row.
- `EXPORT_MAX_ROWS = 5000` + `assertExportSize` `:35-38`.
- `exportRows(req, res, {name, entityType, columns, rows, format, filters})` `:182` - one call:
  serialise (csv / xlsx / pdf), append `export.downloaded` audit with
  `{format, user_email, filters}`, set `bed4book-<name>.<format>` as the download name, and add
  `X-Export-Name / -Filters / -User / -Created-At` headers.
- `pdfBody` `:142` - A4 **landscape**, 36 pt margin, title + `Filters/Created at/User` block, then a
  single flat table: equal column width, font 4-7 pt shrinking with column count, one line per row,
  ellipsis on overflow, page break at `page.height - 50`. DejaVuSans (regular + bold) from
  `server/assets/fonts`.
- xlsx is a hand-built minimal workbook `:107` (one sheet, header row, string cells, no styling).

What that means for transfer: `exportRows` is reusable for the driver sheet, hotel list and daily
report as-is. It is **not** enough for the greeting sign (a full-page name card is not a table) and it
does not solve headers in four languages, per-vehicle grouping, or phone masking.

## 3. Columns and four-language headers (proposed)

Header cells are the download's first row for CSV/XLSX and the table header for PDF. Field names are
the row keys produced by `JOB_COLUMNS` (`transfer-ops-routes.ts:51-59`) over
`transfer_ops_jobs` (`server/migrations/153_transfer_ops.sql:41-85`); `driverName/driverPhone` come
from the `transfer_crew` join (`:483`, joins at `:484-486`), `plate` from `transfer_vehicles`.

### 3.1 Driver sheet (per vehicle, then pickup time)

| # | field | TR | EN | AR | RU |
| --- | --- | --- | --- | --- | --- |
| 1 | plate | Plaka | Plate | اللوحة | Номер |
| 2 | driverName | Şoför | Driver | السائق | Водитель |
| 3 | driverPhone | Şoför telefonu | Driver phone | هاتف السائق | Телефон водителя |
| 4 | flightNumber | Uçuş no | Flight no | رقم الرحلة | Номер рейса |
| 5 | pickupAt | Alınış saati | Pick-up time | وقت الاستلام | Время подачи |
| 6 | hotel | Otel | Hotel | الفندق | Отель |
| 7 | guestName | Misafir | Guest | الضيف | Гость |
| 8 | guestPhone | Misafir telefonu | Guest phone | هاتف الضيف | Телефон гостя |
| 9 | paxAdult | Yetişkin | Adults | بالغون | Взрослые |
| 10 | paxChild | Çocuk | Children | أطفال | Дети |
| 11 | paxInfant | Bebek | Infants | رضّع | Младенцы |
| 12 | note | Not | Note | ملاحظة | Примечание |

Grouping: one block per `plate` (blank plate = "atanmamış" / "unassigned" / "غير معيّن" /
"не назначено"), rows sorted by `pickupAt`. This is the only output where a guest phone appears, and
only on the operations side (§6).

### 3.2 Hotel pick-up list (per hotel)

| # | field | TR | EN | AR | RU |
| --- | --- | --- | --- | --- | --- |
| 1 | hotel | Otel | Hotel | الفندق | Отель |
| 2 | pickupAt | Alınış saati | Pick-up time | وقت الاستلام | Время подачи |
| 3 | flightNumber | Uçuş no | Flight no | رقم الرحلة | Номер рейса |
| 4 | guestName | Misafir | Guest | الضيف | Гость |
| 5 | paxAdult | Kişi | Pax | عدد الأشخاص | Пассажиры |
| 6 | plate | Plaka | Plate | اللوحة | Номер |
| 7 | driverName | Şoför | Driver | السائق | Водитель |
| 8 | status | Durum | Status | الحالة | Статус |

### 3.3 Greeting sign (one card per guest)

| # | field | TR | EN | AR | RU |
| --- | --- | --- | --- | --- | --- |
| 1 | guestName | Misafir adı | Guest name | اسم الضيف | Имя гостя |
| 2 | flightNumber | Uçuş no | Flight no | رقم الرحلة | Номер рейса |
| 3 | flightAt | Uçuş saati | Flight time | وقت الرحلة | Время рейса |
| 4 | hotel | Otel | Hotel | الفندق | Отель |
| 5 | paxAdult | Kişi | Pax | عدد الأشخاص | Пассажиры |

### 3.4 Daily report (arrivals / departures / inter-hotel)

| # | field | TR | EN | AR | RU |
| --- | --- | --- | --- | --- | --- |
| 1 | direction | Yön | Direction | الاتجاه | Направление |
| 2 | flightNumber | Uçuş no | Flight no | رقم الرحلة | Номер рейса |
| 3 | flightAt | Uçuş saati | Flight time | وقت الرحلة | Время рейса |
| 4 | pickupAt | Alınış saati | Pick-up time | وقت الاستلام | Время подачи |
| 5 | hotel | Otel | Hotel | الفندق | Отель |
| 6 | guestName | Misafir | Guest | الضيف | Гость |
| 7 | paxAdult | Kişi | Pax | عدد الأشخاص | Пассажиры |
| 8 | status | Durum | Status | الحالة | Статус |
| 9 | note | Sorun notu | Problem note | ملاحظة المشكلة | Примечание о проблеме |

Value translations needed as well, because these columns carry enumerated codes:
`direction` `arrival|departure|inter_hotel` -> Geliş/Dönüş/Ara transfer, Arrival/Departure/Inter-hotel,
وصول/مغادرة/بين الفنادق, Прилёт/Вылет/Между отелями. `status` `planned|vehicle_assigned|en_route|
picked_up|completed|no_show|cancelled` -> Planlandı/Araç atandı/Yolda/Misafir alındı/Tamamlandı/
Gelmedi/İptal, Planned/Vehicle assigned/En route/Picked up/Completed/No-show/Cancelled,
مخطط/تم تعيين مركبة/في الطريق/تم استلام الضيف/مكتمل/لم يحضر/ملغى,
Запланировано/Машина назначена/В пути/Гость встречен/Завершено/Неявка/Отменено.
`service_class` (if added as a column) likewise private/shared/vip.

## 4. Formats per output

| Output | CSV | XLSX | PDF | Why |
| --- | --- | --- | --- | --- |
| Driver sheet | yes | yes | yes | printed in the car; one page per vehicle group is useful |
| Hotel pick-up list | yes | yes | yes | handed to the hotel front desk |
| Greeting sign | no | no | **PDF only** | a name card, not a table - one guest per page |
| Daily report | yes | yes | yes | end-of-day record, two-column arrival/departure |

`?format=csv|xlsx|pdf` with `csv` as the default keeps the four current URLs working; the `.csv`
suffix in the path should stay as an alias so nothing breaks (`/outputs/driver-sheet.csv` and
`/outputs/driver-sheet?format=csv` return the same bytes).

## 5. PDF layout

Shared (all table outputs, via `export.ts`): A4 landscape, 36 pt margin, title, one meta line
(`Filters / Created at / User`), header row bold, footer with page number and `bed4book-<name>`.

- **Driver sheet:** one block per vehicle - a header line `Plaka · Şoför · Telefon` at 10 pt, then the
  passenger rows at 7 pt, block spacing 12 pt, block starts a new page if less than 60 pt remain. The
  flat table in `pdfBody` today cannot express this grouping, so this output needs a small dedicated
  renderer or a `groupBy: "plate"` option on `exportRows`.
- **Hotel list:** flat table grouped by `hotel` with a bold hotel row between groups; same 8 columns.
- **Greeting sign:** A4 landscape, one guest per page: guest name at 72 pt, centred; then
  `flightNumber · flightAt` at 28 pt; `hotel` at 20 pt; `paxAdult` at 20 pt. No table, no filters
  line. Because it is print-only, the download should be a single PDF containing every guest of the
  selected date/airport, one page each.
- **Daily report:** two columns as §3 of the spec asks: arrivals left, departures right, inter-hotel
  section below; per row the 9 columns are too many for a half page, so print `flightAt`,
  `guestName/hotel`, `paxAdult`, `status` and put `note` under the row when non-empty.

## 6. Masking

- `guestPhone` is the only personal field in these outputs. Spec S1-116 says the download matches the
  screen's scope and masking. Proposal: `guestPhone` and `supplierContact` appear only when the caller
  is the operations side (operator, or the DMC that owns the job); a sub-agency download, if ever
  offered, drops both columns instead of blanking them.
- No net price, margin, markup, commission or another DMC's identity may appear in any of the four
  files (S1-116, S1.1). Today's column lists already satisfy this - keep it that way when adding
  `serviceClass` or `region`.
- Scope: `ownerFrom(req, req.query)` (`transfer-ops-routes.ts:479`) already restrict rows to the
  caller's agency, so a DMC cannot download another DMC's day. Keep the S1.1 404 rule for a foreign
  `date`/`airport` combination (empty file, not an error).

## 7. File name pattern

`bed4book-transfer-<output>-<YYYY-MM-DD>[-<AIRPORT>].<ext>` via `exportRows`'s `name` field, e.g.
`bed4book-transfer-driver-sheet-2026-11-27-AYT.pdf`. Today's names (`driver-sheet-2026-11-27.csv`)
are close but carry no product prefix and no airport, so a user who downloads two days into the same
folder gets colliding names only when the date repeats - acceptable, but the prefix makes the file
recognisable in a shared drive.

## 8. Gap list: PR #920 offers vs what transfer still needs

| Need | #920 (export.ts) | Missing for transfer |
| --- | --- | --- |
| Wired routes | `exportFormat`/`exportRows` exist | transfer still calls its own `sendCsv` (`:470`); no `?format=`, no xlsx, no pdf |
| Audit (S1-117) | `export.downloaded` inside `exportRows` `:188` | transfer downloads are **not** audited today |
| Row cap | `EXPORT_MAX_ROWS = 5000` `:35` | not applied; a full-day sheet has no bound |
| Localised headers | none - callers pass `columns` | needs a `docLang` source: `bookings.document_language` or the user's `language`, plus the 4 header sets above |
| Enum value translation | none | `direction`, `status`, `service_class` must be mapped per language before serialising |
| Grouped table | `pdfBody` is flat | driver sheet needs `groupBy`, daily report needs two columns |
| Sign renderer | none | new renderer (one page per guest, 72 pt name) |
| Masking helper | none | `guestPhone`/`supplierContact` column drop by role |
| File naming | `bed4book-<name>.<ext>` | pass `name = transfer-driver-sheet-<date>[-<airport>]` |
| Provenance headers | `X-Export-*` set | fine as is; the ops screen can show `X-Export-Filters` |

Suggested follow-up task shape (server, not this lane): point the four transfer routes at
`exportRows`, add `groupBy` + `columnsFor(docLang, output)`, add the sign renderer, add the masking
filter, and one integration test per output asserting the first line equals the localised header row.

## 9. How to re-check

```bash
git show origin/feature/trf-cancel-1:server/transfer-ops-routes.ts | sed -n '13p;29,33p;463,513p'
git show origin/feature/trf-cancel-1:server/migrations/153_transfer_ops.sql | sed -n '41,80p'
git show origin/feature/rep-export-1:server/export.ts | sed -n '13,40p;142,200p'
git show origin/claude/clever-thompson-awnwcc:docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md | sed -n '160p;387p'
```

Line numbers move when a route is inserted; re-read before quoting them in a later document. Spec
text is Claude's; this document proposes, it does not edit the spec.
