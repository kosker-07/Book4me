# Skills proof: #1185 UI-INV-1 inventory tabs (PR #1197)
## ui-ux-pro-max
- Commands: `search.py "hotel inventory price calendar allotment stop-sale B2B" --design-system --persist -p BED4BOOK --page inventory`; `"calendar date range bulk edit confirm destructive action" --domain ux`.
- Persisted: `docs/design/inventory-ui-ux-pro-max/`. Applied: locale-aware month title and weekday names (`toLocaleDateString` in `web/inventory.js`); destructive "Lift" has a confirm step (`[data-testid=inv-stop-lift-*]` -> `inv-stop-confirm-*`); bulk form stays enabled and the API message is shown (`.inv-form`).
## taste-skill (rule, screen, selector)
- One card, one idea per tab: hotel detail -> Inventory card with three tabs (`.inv-page`, `.product-tabs [role=tab]`, reused tab style).
- Muted, honest states instead of fake controls: release days / min stay and SPO amount/combinable are disabled and explained (`.inv-muted`, `[data-testid=inv-not-carried]`).
- Equal edges and a phone rule: the calendar scrolls inside its own box at 390 px (`.inv-scroll{overflow-x:auto}`, `.inv-grid{min-width:728px}`), the page never scrolls sideways.
## design-motion-principles
- Frequency gate: inventory edits are occasional operator work; no animation added (no `transition`/`animation` in `.inv-cell`, `.inv-row`, `.inv-grid`). Focus ring `.inv-cell:focus-visible` only. Reduced motion: nothing to reduce.
## Screenshots before / after (1440, 390)
`before-*.jpg` (hotel detail with only the editor) -> `after-*.jpg` (calendar tab, full page). Per-tab shots from the first pass: `docs/ui-reference/inventory/`.
