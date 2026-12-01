# Skills proof: #1127 UI-ATLAS-AUTO (AI Center: ATLAS did, ATLAS policy, emergency stop)
## ui-ux-pro-max
- Commands: `search.py "operations audit feed undo autonomy policy emergency stop confirmation" --design-system --persist -p BED4BOOK --page atlas-auto`; `"destructive action confirmation undo" --domain ux`. Persisted: `docs/design/atlas-auto-ui-ux-pro-max/`.
- Applied: every destructive step has an explicit confirm and a cancel (`atl-undo-confirm` / `atl-undo-cancel`, `atl-stop-confirm` / `atl-stop-cancel`); errors sit next to the control (`atl-undo-error`, `atl-error-<class>`, `atl-stop-error`, `role=alert`); validation refuses before any request; the state of automation is always visible above the tabs (`[data-testid=atl-state]`, `role=status`); status is chip text, never colour alone.
## taste-skill (rule, screen, selector)
- Same cards, fields and chips as the rest of the AI Center (`.card`, `.ql-fields`, `.chip`); one red primary per card (`.atl-class>.primary`).
- The emergency stop is a separate card with a red border (`.atl-stop`), at the end, never next to a save button; the "always asks you" block (credit, money, finance, refunds) has no controls at all (`.atl-never`, asserted: zero inputs).
- Honest scope: before -> after and "why" are not in the feed rows of the API yet: one muted line says so (`atl.detailsMissing`); nothing is invented. The badge on the ATLAS icon is NOT built in this PR (it needs a count the header would poll for; offered as a follow-up).
## design-motion-principles
- Frequency gate: owner settings and a rare emergency control; no motion added (no `transition` / `animation` in `.atl-*`). Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390)
`before-1440/390.jpg` (AI Center without ATLAS tabs) -> `after-*.jpg`, `after-feed-1440/390.jpg`, `after-policy-1440/390.jpg`.
