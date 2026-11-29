# Skills proof: #1207 part E, one shared filter panel for list and report screens
## ui-ux-pro-max
- Command: `search.py "data table filter panel saved filters export count admin" --design-system --persist -p BED4BOOK --page list-filter`. Persisted: `docs/design/list-filter-ui-ux-pro-max/`.
- Applied: every control has a visible label or legend (`.lf-label`, `fieldset.filter-group`); result count is an `aria-live=polite` line (`[data-testid=lf-count]`); clear-all is always one click (`lf-clear`); state lives in the URL (`<id>.q`, `.from`, `.to`, `.dt`, `.f.<key>`) so a view can be shared; a field the rows do not carry is shown disabled with "server filter missing" (`lf-missing-*`), never silently ignored; no client filtering above 500 rows (note `lf-note`).
## taste-skill (rule, screen, selector)
- Same glass card look as the hotel search panel (`.lf-panel` copies `.filter-panel` surface); one panel per screen, left of the table at 1440 (`.lf-layout`), stacked above it at 390.
- Saved filters per user and screen in the browser (`b4b-filters:<user>:<screen>`): no API for it yet, said in the PR.
- Download exports exactly the filtered rows (S1-115), formula-safe CSV (a cell never starts with = + - @).
## design-motion-principles
- Frequency gate: a filter is used often, so no motion at all (no `transition` / `animation` in `.lf-*`); results change instantly.
## Screens wired in this PR
Reservations list (`?page=bookings`), Sales report (`?page=reports`) Hotels list (`?page=hotels`) Contract import history (`?page=contract-import`) and Finance ledger (`?page=finance`). Screenshots before / after at 1440 and 390 in this folder. Transfer and tour boards follow in the next steps of part E.

## REJ-FIX (lead review @0f0d2350)
1. **Column picker after a filter redraw:** the picker reads the table's current rows each time (each row keeps its full cell list in a WeakMap) and bookings / hotels call `picker.apply()` at the end of every `draw()`. A hidden column stays hidden in header and body after any filter change; toggling still applies.
2. **Transfer board, failed refresh:** `shownRows` is cleared in the catch, so Download never exports rows that are not on screen (S1-115). The tour board does not use `boardTools` on this base.
3. Pre-existing, non-blocking: `reports.js` reads `tot.missingRate` (was `t.missingRate`).
Test: new `tests/e2e/listfilter-fix.e2e.mjs` (fails on the old code); all `list-filter*` e2e pass.
