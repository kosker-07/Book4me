# Skills proof: #1191 UI-TOUR-1 part 3 (Operations > Tours)
## ui-ux-pro-max
- Command: `search.py "operations dispatch board assign resources status timeline mobile field staff" --design-system --persist -p BED4BOOK --page tour-ops`. Persisted: `docs/design/tour-ops-ui-ux-pro-max/`.
- Applied: the twin of the transfer board (same cards, bars, folds, status buttons) so the two work the same; capacity as a bar plus the numbers "12/20" (never colour alone); a destructive change (cancel departure) asks first (`tro-to-cancelled` second click); overlap and capacity problems are text next to the form (`tro-warning`, `role=alert`); on a phone the assign form is folded away so the board stays short (`details.tops-fold`).
## taste-skill (rule, screen, selector)
- No new look: `.tops-*` classes of the transfer panel, `.tro-cols` is the same auto-fit grid; the page title is the menu label (no doubled heading).
- Honest scope: open / close a departure and below-minimum cancel / merge have no endpoint: one muted line says so (`tro-muted-note`), no fake buttons. Vehicles and drivers are the transfer store's and are managed in Transfer operations (said on the Guides tab).
## design-motion-principles
- Frequency gate: a field-staff board used daily; no motion added (no `transition` / `animation` in `.tro-*`). Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390)
`before-*` (the Tours entry did not exist: the route is empty) -> `after-1440/390.jpg` (board), `after-resources-1440.jpg` (guides with languages and licence).
