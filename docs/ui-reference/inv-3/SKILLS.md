# UI-INV-3 (#1543, the items left open in the lead's #1562 review): Skills used

**ui-ux-pro-max** (UX domain): *Date range pickers* (one calendar for a from / to pair: start, then end, the range shaded, an end before the start swaps them), *Accessible names* (every calendar control is labelled in the page language), *Event listener hygiene* (one document listener per module, not one per render). **taste-skill house rules:** nothing new to look at besides the shaded range. **design-motion-principles:** no motion.

## What changed
1. **Range mode for from / to pairs (task item 4):** a date field whose name ends in from / start / begin / checkIn and its partner (to / end / until / checkOut) in the same form or group open ONE bed4book calendar in range mode (`data-mode="range"`): the first click sets the start (an end before it is cleared), the second the end (an earlier end swaps the two), the days between are shaded, a hint says which end comes next, × clears both. A lone date field keeps the single-day mode. min / max of the field being set are honoured. Values stay ISO, each field fires "change" once per change.
2. **One document mouseup listener (item 3):** `monthCalendar` no longer adds a listener on every render; the module registers one and a drag leaves its own end function.
3. **Labels through i18n (item 4):** previous / next month, clear, dialog name and the range hint in en / tr / ar / ru (`dp.*`).
4. Item 2 (release / min stay / SPO amount / combinable) still waits for #1542 on staging: unchanged, muted with that task number.

## Tests
`date-picker.e2e.mjs`: **CHANGED on purpose (marked)**: on the audit log the from field now opens the range calendar, so it stays open after the first click (that is the task's range mode); new assertions: range mode, start set with one change, the swap, both values, 4 shaded days, translated labels. min / max assertions unchanged.
`inv-calendar.e2e.mjs`: counts document `mouseup` registrations across tab re-renders (≤ 1; the old code fails).
Also green locally: audit-log, stmt-fix-1, dashboard-csv, list-filter, list-filter-bookings, fin-ann-ui, spec-conformance (0 unexpected). `query-log.e2e` fails the same way on the base (pre-existing, not this PR).
Screenshots: `before-` / `after-range-{1440,390}`.
