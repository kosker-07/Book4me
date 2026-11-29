# Skills proof: #1195 UI-QUERY-LIMIT (Integrations > Query limits)
## ui-ux-pro-max
- Commands: `search.py "operator settings limits caps usage progress bar warning threshold audit history" --design-system --persist -p BED4BOOK --page query-limits`; `"progress bar accessible value threshold" --domain ux`.
- Persisted: `docs/design/query-limits-ui-ux-pro-max/`. Applied: the usage bar is a real `role=progressbar` with `aria-valuenow/min/max` and a visible percentage text (`.ql-fill`), colour is never the only signal (the % text and the fixed 80 % tick `.ql-mark`); unknown usage reads "no data", never 0; validation is inline and refuses before any request (`[data-testid=ql-error-*]`).
## taste-skill (rule, screen, selector)
- Same look as the query analytics screen (#370): `.card` surfaces, `.product-tabs` tabs, `.list` table for history, the shared field grid (`.ql-fields`).
- Honest scope: the Clients tab is not rendered at all (S4.3 API clients are V2): no placeholder tab (`tabs` has exactly Suppliers and History, asserted in the test).
- One main action per card: one red "Save limits" per supplier (`.ql-supplier>.primary`); everything else is a field.
- History says who and what: user or ATLAS chip, old -> new per changed field (`.ql-diff`, `.ql-old` struck through, `.ql-new` bold).
## design-motion-principles
- Frequency gate: a settings screen used occasionally; no motion added (no `transition` / `animation` in `.ql-*`). The bar fill is not animated. Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390; history at 1440)
`before-*.jpg` (Integrations landing, query limits listed but not connected) -> `after-*.jpg` (Suppliers, usage at 86 % with the 80 % tick, "no data" for an unknown supplier), `after-history-1440.jpg`.

## REJ-FIX (lead review @065f35b9)
**ui-ux-pro-max** *Data tables* (compact rows, paging 25), *Filter panel* (the shared list filter: search, date range, actor kind), *Download* (the shared control of #1514). No motion.
1. **S1-115:** History carries the shared Download control (`ql-history-export`, Excel / CSV of the server's audit route). While a panel filter is on, CSV holds exactly the filtered rows and Excel is disabled with the one-line note (the #1514 rule); the panel's own Download is hidden (one control). This branch now merges `ui/claude-pc-export-1` (#1514) for that control, so **#1222 merges after #1514**.
2. **S1-323:** compact table (`list compact`), 25 rows a page with Previous / Next / "Page n of m" (`ql-pager`, hidden for one page), filter panel with search, date (`at`) and actor kind (user / ATLAS).
3. PR body: screen → spec IDs → test table.
Test: `query-limits-ui.e2e.mjs` gains a 30-row history: 25 + 5 paging, actor filter (10 rows, pager hidden), Excel disabled + note, CSV = header + the 10 rows on screen. The original two-row history assertions are unchanged. Screenshots `before-rejfix-` / `after-rejfix-history-{1440,390}`.
