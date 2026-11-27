# Skills proof: #1191 UI-TOUR-1 part 1, tour loading
## ui-ux-pro-max
- Commands: `search.py "tour product data entry form repeatable rows excel import tourism B2B" --design-system --persist -p BED4BOOK --page tour-loading`; `"form repeatable rows add remove mobile" --domain ux`.
- Persisted: `docs/design/tour-1-ui-ux-pro-max/` (design-system folder). Applied: the form is one column of labelled fields in an auto-fit grid (`.tour-fields`), repeatable rows (pick-up points, price periods with child bands, cancellation) each with an explicit "Add row" / "Remove" (`.tour-group`, `.tour-line`); Excel preview shows the row error list and blocks confirm while errors remain (`.tour-errors`, `[data-testid=tour-confirm]`); at 390 px every input takes the full width (`@media(max-width:600px) .tour-line input`).
- Not applied, said plainly: the generated style suggestions (scroll storytelling, aurora) do not fit a data-entry form, so the screen keeps the app's existing Liquid Glass tokens; the layout and form rules above were taken from the guidance.
## taste-skill (rule, screen, selector)
- Model on the transfer twin: same tab pattern (`.product-tabs [role=tab]`), same preview/confirm flow as `web/transfer.js`, so the two screens work alike (Tour upload screen).
- Equal edges, one primary action: one `.primary` button per tab (`[data-testid=tour-save]`, `tour-preview`, `tour-confirm`), secondary actions are `.ghost`.
- Muted honest state: "not connected yet" when `GET /api/admin/tours` is 404 (`[data-testid=tour-muted]`).
## design-motion-principles
- Frequency gate: occasional data entry; no motion added (no `transition`/`animation` in `.tour-page`, `.tour-group`, `.tour-line`, `.tour-errors`). Reduced motion: nothing to reduce.
## Screenshots before / after (1440, 390)
`before-*.jpg` (Product & Contracts landing without tours) -> `after-*.jpg` (Tour form, full page).
