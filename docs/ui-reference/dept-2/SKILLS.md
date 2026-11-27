# Skills proof: #1207 UI-DEPT-2 department pages, filters, dates
## ui-ux-pro-max
- Commands: `search.py "B2B admin navigation information architecture department landing hotel product menu" --design-system --persist -p BED4BOOK --page dept-2`; `"date input format locale" --domain ux`.
- Persisted: `docs/design/dept-2-ui-ux-pro-max/` (design-system folder). Applied from the UX query: "use locale-aware dates" -> `web/date-fields.js` (day-first label per language via `Intl.DateTimeFormat`). Not applied, said plainly: the generated style suggestions (portfolio grid, exaggerated minimalism) do not fit an admin information-architecture task, so the screens keep the app's Liquid Glass tokens.
## taste-skill (rule, screen, selector)
- One idea per screen, plain nouns: Product & Contracts lists the hotel product in one order (screen `department-product-contracts`, `.dept-grid`, `.dept-card`); no decoration added.
- Honest states: modules without an endpoint stay "Not connected yet" with no dead button (`.dept-card.is-pending`); the tour filter bar is muted and says why (`.tour-filters.inv-muted`, `[data-testid=tour-filter-soon]`).
- Remove invented content: the proposal cards are gone (`.dept-proposals` no longer rendered; list in `proposals.md`).
- Equal edges / one rhythm: the filter bars reuse the form grid (`.trf-filters`, `.tour-filters` flex-wrap, 150 px labels, full width at <= 600 px).
## design-motion-principles
- Frequency gate: department landings and filters are used constantly, so no motion was added (no `transition` / `animation` in `.trf-filters`, `.tour-filters`, `.b4b-date`). Reduced motion: nothing to reduce.
## Research and mapping
`RESEARCH.md` (Sejour, SAMO, Juniper: vendor -> menu group -> screens -> BED4BOOK mapping, URLs, limits).
## Screenshots before / after (1440, 390)
`before-product-*.jpg` -> `after-product-*.jpg` (Product & Contracts landing, full page); `before-dates-tr-*.jpg` (native "11/27/2026" in the Turkish app) -> `after-dates-tr-*.jpg` ("27.11.2026").
