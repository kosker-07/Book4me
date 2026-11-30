# PREVIEW-HOTEL-QA-1 (#1574) — findings (in progress)

Preview: https://bed4book-ui-preview-staging.up.railway.app/app/ · pilot test accounts (operator = system_admin, DMC = master_agency,
sub-agency = sub_agency) · e-mails masked in every screenshot · no env / DB / Railway change; test data only through the normal screens.

| # | Step | Role | Width / lang | Result | What was seen | Screenshot | Spec |
|---|---|---|---|---|---|---|---|
| 1 | Sign in | operator | 1440 TR | PASS | signs in, no second factor asked, dashboard shown | `docs/ui-reference/preview-hotel-qa-1/operator-dashboard-1440-tr.png`  | S1.12 |
| 2 | Dashboard | operator | 1440 TR | FAIL | "İşlem bekleyenler" / "Girişler": the big "0" numbers run over the card's bottom edge and "Bekleyen yok" is cut; "Satışlar": "Bu dönemde satış yok." overlaps "0 rezervasyon" | `docs/ui-reference/preview-hotel-qa-1/operator-dashboard-1440-tr.png` | S1.34 (text inside its box) |
| 3 | Hotels list | operator | 1440 TR | PASS | 15 hotels, closed rows, filters, Download | (list shot follows with the next step) | S1-369, S1-115 |
| 4 | Contract upload page | operator | 1440 TR | PASS (page) | form shown; Excel import itself not yet run | `docs/ui-reference/preview-hotel-qa-1/operator-contract-import-1440-tr.png` | S1.36 |
| 5 | Markets | operator | 1440 TR | FAIL | "Ülke kodları (virgülle)" — countries typed as codes (owner 29 Nov: never an ISO code by hand) | `docs/ui-reference/preview-hotel-qa-1/operator-markets-1440-tr.png` | owner 29 Nov, S1-371 |
| 6 | Hotel search form | operator | 1440 TR | FAIL (known) | "Ailenin milliyeti (ISO ülke kodu)" typed by hand; guests box always open — fixed in #1591, not on preview yet | `docs/ui-reference/preview-hotel-qa-1/operator-search-1440-tr.png` | #1589 items 4/5 |
| 7 | Bookings list | operator | 1440 TR | PASS (list) | 6 bookings, Download Excel / CSV / PDF, filters, columns | `docs/ui-reference/preview-hotel-qa-1/operator-bookings-1440-tr.png` | S1-115 |
| 8 | Hotel detail (edit, rooms + rate plans, contracts) | operator | 1440 TR | PASS | edit form, 4 rooms with rate plans, 2 contracts with "Kontrat yönetimi"; no API error | `docs/ui-reference/preview-hotel-qa-1/operator-hotel-detail-1440.png` | S1.3 |
| 9 | Contracts table status | operator | 1440 TR | FAIL | the green "Aktif" badge is pale green text on a light ground — hard to read (contrast) | `docs/ui-reference/preview-hotel-qa-1/operator-inv-stopsale-1440.png` | S1.34, WCAG AA |
| 10 | Inventory: Stop-sale tab | operator | 1440 TR | PASS (screen) / FAIL (known) | tab, room types, reason, month calendar shown; start and end are two separate one-day fields (range fix = #1591, not on preview yet) | `docs/ui-reference/preview-hotel-qa-1/operator-inv-stopsale-1440.png` | S1-349 |
| 11 | Inventory: SPO / EB tab | operator | 1440 TR | PASS (screen) | tab opens, no API error | `docs/ui-reference/preview-hotel-qa-1/operator-inv-spo-1440.png` | S1-351 |
| 12 | Top bar | all | 1440 | FAIL (known) | the thick glowing bar instead of the live site's line — fixed in #1591, not on preview yet | (every shot) | S1-240 / S1-372 |
| 13 | Search → results | sub-agency | 1440 TR | BLOCKED | 0 results for "Antalya" and for "Crystal" with the default dates (tomorrow + 3 nights, 1 room 2 adults, TR). The operator has 15 active hotels, so either none is open for sale to this sub-agency or there is no price / allotment on those dates — test data, not the screen; the search → book → voucher walk cannot run until one hotel is sellable to this account | `docs/ui-reference/preview-hotel-qa-1/agency-search-results-1440.png` | S1.26, S1-320…323 |
| 14 | Agency screens load | sub-agency | 1440 TR | FAIL (server missing) | `GET /api/announcements` → 404 and `GET /api/agency/markup-settings` → 404 ("Cannot GET"); the screen stays usable, no message — the routes are not on the staging server | — | S1-115 / markup (route + task: lead) |

Not a finding (my own mistake, corrected): opening `/?page=…` lands on the dashboard — the app lives at `/app/?page=…`; a page opened
from the menu stays on reload.

Next: hotel create / edit, rooms, contract Excel import with a test file, inventory (price, allotment, stop-sale, SPO), open for sale,
search → hotel → booking → voucher / proforma / cancel; then the same as DMC; then sub-agency search → book → voucher; 390 px + EN.
