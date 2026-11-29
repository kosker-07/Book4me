# UI-SEARCH-HOTEL-1 (#1557, owner 29 Nov, S1.32, S1-358 / S1-360): Skills used

**ui-ux-pro-max** (UX domain): *Progressive disclosure* (the hotel card shows the cheapest option; "Select room" opens all options in place, never a jump), *Price transparency* (always the stay total, never per person or per night), *Data tables* (room | board | cancellation | total | book), *Navigation* (the hotel page is a real address: new tab, shareable, survives a reload).
**taste-skill house rules:** one card per record (the hotel), compact; a photo slot with a placeholder until the hotel has photos (HOTEL-CONTENT-1 #1561). **design-motion-principles:** no motion (expand is instant).

## What changed
1. **One compact card per hotel:** photo (placeholder when none), name, stars, area, the cheapest option's room + board, its **total**, the number of room options, "Select room" and "open in a new tab".
2. **"Select room" opens the room options inside the card** (cheapest first): room, board, cancellation, total, Details / Book. The page stays on the results.
3. **Double click or "↗" opens the hotel page** in a new tab (`?page=hotel&id=…` with the search in the address): same table, same booking flow; reload-safe.
4. **Summary "X hotels · Y room options"**; the word "teklif" / "offer" is gone from these screens in all four languages (count, details button).
5. Until the server sends per-hotel results (SEARCH-HOTEL-1 #1556), the options of the same hotel are grouped in the browser by hotel key; the order is the chosen sort (the server will return hotels by lowest total). **Merge after #1556**, as the task says.

## Tests
New `tests/e2e/search-hotel.e2e.mjs` (S1-358 / S1-360; operator + sub-agency; en / tr / ar 390 / ru): two options of one hotel = one card with the cheapest total, rooms open in place cheapest first, no jump, new-tab link + double click open the hotel page, the hotel page survives a reload, no "offer" word, no sideways scroll at 390.
**CHANGED on purpose (marked):** `search-filters.e2e.mjs` (the count reads "X hotels · Y room options"), `seal-ui.e2e.mjs` and `customer-markup.e2e.mjs` ("Select room" before the Details / Book buttons, which now sit inside the card). The MARKUP-2 net line stays on the hotel card.
Screenshots: `before-` / `after-` search results at 1440 and 390.
