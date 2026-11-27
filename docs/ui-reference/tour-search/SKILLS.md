# Skills proof: #1191 UI-TOUR-1 part 2 (Turlar search tab)
## ui-ux-pro-max
- Command: `search.py "travel tour search results cards booking form summary mobile" --design-system --persist -p BED4BOOK --page tour-search`. Persisted: `docs/design/tour-search-ui-ux-pro-max/`.
- Applied: results are cards with the facts that decide a sale (seats left, pick-ups, cancellation terms, one price); live filters built from the response replace the disabled ones; a booking summary is shown before the confirm (`tsr-summary`) so the agent sees what the booking will carry; inline, announced errors (`message`, `role=status`); the confirm button re-enables on error and an idempotency key makes a retry safe.
## taste-skill (rule, screen, selector)
- Twin of the transfer search tab (#1059): same form, filter bar and result block; "Special Offer" is the shared seal, drawn only for the API flag (`specialOfferSeal`).
- Honest scope: only the sale total is shown, never net, platform margin or buyer markup amounts (the API sends them; a sub-agency must not see the chain; asserted). A customer markup % is not in the response, so the tab's existing markup field stays as it is. The "voucher preview" is a summary built from the offer and the form, not a server voucher. Cancelling a tour booking (route exists) is not in this PR.
## design-motion-principles
- Frequency gate: a search results list; no motion added (no `transition` / `animation` in `.tsr-*`). Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390)
`before-*` (the tab searched nothing: "not connected") -> `after-*` (results with Special Offer, live filters, booking form with summary).
