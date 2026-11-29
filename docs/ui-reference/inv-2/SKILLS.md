# UI-INV-2 (#1543, owner review 29 Nov): Skills used

**ui-ux-pro-max** (UX domain): *Date pickers* (one picker for the whole app, the same calendar look everywhere; min / max honoured), *Data density* (small day cells: price · allotment · left; an empty day stays empty), *Direct manipulation* (click a day or drag a range to prefill the form), *Accessibility* (day cells are buttons with a full tooltip; the picker closes on Escape; text colour follows the field).
**taste-skill house rules:** no "no data" text per cell; one month + its form on one screen.
**design-motion-principles:** no new motion (the picker and the calendar open instantly; high-frequency controls).

## What changed
1. **Compact calendar** (hotel detail -> Allotment & price): small cells (price · allotment · left, sold in the tooltip), no text on an empty day; the range form is one row above the month; one month + the form fit in 900 px at 1440 (and the month fits a 390 px phone without sideways scrolling).
2. **Stop-sale and SPO / EB tabs use the same calendar:** stopped days marked (all rooms or the rooms named), SPO booking (sale) and stay windows as top / bottom bands; click or drag prefills the tab's form; the lists stay below.
3. **Release days, min stay, SPO amount, combinable:** still muted, now naming the server task **#1542** (INV-CAL-API-1, not on base yet). They will be switched on in this screen once #1542 is merged.
4. **One date picker in the whole app (S1-349):** every native date field opens the bed4book calendar (single-day mode), value still ISO, min / max honoured, one change event; hotel search keeps its range calendar. Known limit: from / to pairs open one single-day calendar each (no joint range mode yet).
5. The day-first date label follows the field's text colour (it was white on light cards).

## Tests
New: `inv-calendar.e2e.mjs` (operator + DMC: month + form in 900 px, empty day empty, drag range, stop-sale marks, SPO bands), `date-picker.e2e.mjs` (calendar opens, no native input, ISO value, change once, min / max, en 1440 + ar 390). `spec-conformance.e2e.mjs`: the 14 S1-349 rows pass now and left the expected-fail list (698 pass).
**CHANGED on purpose (marked):** `inventory-ui.e2e.mjs` (sold count moved into the tooltip; the month fits 390 px instead of scrolling inside), `dashboard-csv.e2e.mjs` (date fields selected by `data-date`).
Screenshots: `before-` / `after-` inventory at 1440 and 390.
