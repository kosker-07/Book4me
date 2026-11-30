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
| 13 | Search → results | sub-agency | 1440 TR | PASS (with the right dates) / FAIL (message) | the sub-agency ("Test") already has a publication on CRYSTAL ADMIRAL's rate plan that has prices + allotment on 1–6 Dec 2026 and 22–29 Apr 2027. Search 22–29 Apr (7 nights, 1 room 2 adults, TR) → 1 result (CRYSTAL ADMIRAL); the default dates (1–4 Dec), 2–4 Dec and 23–25 Apr → 0, most likely the contract's min stay / release days. The screen only says "Bu koşullarda sonuç bulunamadı" — it does not say that a rule (min stay, release, stop-sale) removed the hotel, so a user cannot tell why. No record created or changed (the lead's "open one test hotel" was not needed) | `docs/ui-reference/preview-hotel-qa-1/agency-search-results-1440.png` | S1.26, S1-320…323, S1-371 (say why) |
| 14 | Agency screens load | sub-agency | 1440 TR | FAIL (server missing) | `GET /api/announcements` → 404 and `GET /api/agency/markup-settings` → 404 ("Cannot GET"); the screen stays usable, no message — the routes are not on the staging server | — | S1-115 / markup (route + task: lead) |
| 15 | Search result card | sub-agency | 1440 TR | PASS | 22–29 Apr: CRYSTAL ADMIRAL, DUBLEX FAMILY ROOM LAND VIEW · Contract rate, 1.190,70 EUR total, "Odayı Seç"; filters (price, free cancellation, board) built from the result | `docs/ui-reference/preview-hotel-qa-1/agency-results-apr-1440.png` | S1-320…323 |
| 16 | Booking form | sub-agency | 1440 TR | FAIL | "Operasyon notu" (operation note) is **required** — the booking cannot be made without typing a note; and the browser's own message for an empty required field shows in English ("Please fill out this field.") on the Turkish screen | `docs/ui-reference/preview-hotel-qa-1/agency-booking-done-1440.png` | S1-021 (booking), 4 languages |
| 17 | Booking form | sub-agency | 1440 TR | FAIL (known) | "Aile milliyeti (ISO)" — nationality as a code; fixed in #1591 (country picker), not on preview yet | `docs/ui-reference/preview-hotel-qa-1/agency-booking-form-1440.png` | owner 29 Nov |
| 18 | Create booking | sub-agency | 1440 TR | PASS | booking created and the list opens on it: **B4B-00000007**, CRYSTAL ADMIRAL, 22.04.2027, "Bekliyor", 1190.70 EUR | (list after submit) | S1-021 |
| 19 | Booking detail | sub-agency | 1440 TR | PASS / FAIL (format) | detail is right: 7 nights × 170.10 = 1190.70 EUR, room, guests, contract, payment, history. Numbers are formatted two ways: the search result says "1.190,70 EUR", the list and the detail "1190.70 EUR" | `docs/ui-reference/preview-hotel-qa-1/agency-booking-detail-1440.png` | S1-021, S1.34 |
| 20 | Voucher PDF on a pending booking | sub-agency | 1440 TR | FAIL (UX) | the server refuses (409 `VOUCHER_REQUIRES_APPROVED_BOOKING`) and the screen says "Voucher yalnızca onaylı rezervasyonda alınabilir." — correct rule and a clear message, but the button is shown and active on a pending booking; it should be disabled with that reason next to it | `docs/ui-reference/preview-hotel-qa-1/agency-booking-detail-1440.png` | S1-021 |
| 21 | Proforma PDF | sub-agency | 1440 TR | PASS | downloads `proforma-<id>.pdf`, a real PDF (1 page) | — | S1-021 |
| 22 | Cancel — confirm step | sub-agency | 1440 TR | FAIL | "Bu rezervasyon iptal edilsin mi? Onayla / Vazgeç" — the contract's cancellation terms (free until / fee) are not shown before the user confirms | `docs/ui-reference/preview-hotel-qa-1/agency-cancel-step-1440.png` | S1.30 §3–4, S1-021 |
| 23 | Cancel — result | sub-agency | 1440 TR | PASS / FAIL (feedback) | POST …/cancel → 200, status "İptal edildi" in the detail; no success message is shown (the status changes silently) | `docs/ui-reference/preview-hotel-qa-1/agency-cancelled-1440.png` | S1-371 |

## Records created or changed on staging (test data, for clean-up)
- Booking **B4B-00000007** (id `75c9fa9e-3450-4a5d-bb48-63b1405b0ad3`), sub-agency "Test", CRYSTAL ADMIRAL, 22–29 Apr 2027, guest "Test Misafir", e-mail qa-test@example.test, phone 0000000000, note "QA test booking (#1574 PREVIEW-HOTEL-QA-1)…". Status: **cancelled** by the same sub-agency on 30 Nov (POST …/cancel 200, previous status pending). Nothing else was created or changed.

Not a finding (my own mistake, corrected): opening `/?page=…` lands on the dashboard — the app lives at `/app/?page=…`; a page opened
from the menu stays on reload.

Next: hotel create / edit, rooms, contract Excel import with a test file, inventory (price, allotment, stop-sale, SPO), open for sale,
search → hotel → booking → voucher / proforma / cancel; then the same as DMC; then sub-agency search → book → voucher; 390 px + EN.
