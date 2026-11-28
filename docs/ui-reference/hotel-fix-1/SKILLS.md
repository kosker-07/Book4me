# UI-HOTEL-FIX-1 (#1540): Skills used

**ui-ux-pro-max** (UX domain): *Stacking Context* ("understand what creates a new stacking context; do not expect z-index to work across contexts": the root cause of the calendar under the result cards: every `.card` has `backdrop-filter`, so the calendar's z-index only counted inside its own card; fixed once at the anchor level, `:has(.b4b-calendar:not([hidden]))` lifts the card that holds an open calendar), *Depth Layering* (glass kept, with an opaque base so the cards behind cannot read through), *Confirmation Dialogs* (a real price of 0 asks once, inline, before saving), *Error Feedback* (an empty price is not sent; a plain note says why).
**taste-skill house rules:** no caption under visuals; compact read views (definition list + small tables) instead of a JSON block; one idea per card.
**design-motion-principles:** no new motion. The calendar already opens without animation; Back restoring the last search is instant (a high-frequency navigation, nothing to animate).
Honest note: the skills were consulted after the first draft of the code; the queries confirmed the stacking-context cause and the confirm-once rule.

## What changed
1. **Calendar above the results:** one CSS rule at the anchor level (above), plus an opaque base for the open calendar. Works on every page that uses the shared calendar, with results and with the empty state.
2. **Back keeps the search:** the last search of the session (location, dates, rooms, nationality, results, filters, scroll) is restored when the search screen is opened again (Back / popstate). The state was already held per session; the screen now reads it back.
3. **No JSON on a screen:** the contract detail is a compact read view (code, name, currency, validity, seller, status, default, max stay, rate plans table, market / nationality rules table); the stored calendar of a rate plan is a small table (date, net price, stock, reserved). Four languages (`cd.*`, `cal.*`).
4. **Price 0:** an empty price is not sent; a real 0 asks once ("Price is 0. Save 0 for these nights?") before the save.
5. The "Kaydedildi" toast is the small one from #1412 (already in the line).

## Tests
`tests/e2e/hotel-fix-1.e2e.mjs` (new, in the web workflow, operator and DMC role): the calendar's day button is on top (`elementFromPoint`) and clickable with results and with the empty state; Back restores the rows, location and dates; the contract detail has facts, plan and rule tables and no `<pre>` / JSON text. Verified to FAIL on the unfixed `ui/preview`. `hotel-inventory.e2e.mjs` (real server): price guards added; **CHANGED on purpose:** its two JSON-text assertions of the calendar now read the table row (same facts, price 100.00 and allotment 5), marked in the code.
Screenshots: `before-` / `after-` calendar-over-results and contract-detail at 1440 and 390.
