# Skills proof: #1131 UI-DEV-REQ (Management > Requests, Management > Development requests)
## ui-ux-pro-max
- Command: `search.py "request tracker status list approve reject reason admin queue" --design-system --persist -p BED4BOOK --page dev-req`. Persisted: `docs/design/dev-req-ui-ux-pro-max/`.
- Applied: the state is a chip with words (`[data-testid=dr-state]`), the rejection reason sits under it, never colour alone; reject needs a typed reason and is refused in the page before any request (`dr-error`, `role=alert`); the owner's list uses the shared filter panel (search, date, state, module, saved filters, Download of the filtered rows).
## taste-skill (rule, screen, selector)
- Same table and chip look as the rest of the app (`table.list`, `.chip`); one red primary per row ("Approve"); reject is the outlined danger action; the requester is a muted line under the request, not another column, so the table fits its card at 1440 (`.dr-actions`).
- Honest scope: the DEV-REQ-2 parts (class, count, ATLAS summary, offer with price, extra states) show only when the data carries them; "Offer with price" is a disabled button with a title saying it is not on the server yet (`dr-offer`).
## design-motion-principles
- No motion added (frequency gate: an occasional admin list). Reduced motion: nothing to reduce.
## Screenshots
Before / after at 1440 and 390 in this folder: `before-*` (the routes did not exist, the page is empty) and `after-owner-*`, `after-mine-*`.
