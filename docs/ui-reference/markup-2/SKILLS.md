# Skills proof: #1144 MARKUP-2 (customer profit %, customer price, Hide net price)
## ui-ux-pro-max
- Commands: `search.py "B2B reseller pricing markup field hide cost toggle price display" --design-system --persist -p BED4BOOK --page markup-2`; `"number input percent validation inline error" --domain ux`.
- Persisted: `docs/design/markup-2-ui-ux-pro-max/`. Applied: the percent field validates inline while typing (0-100, at most two decimals) and the form refuses a bad value before any request (`[data-testid=markup-error]`, `role=alert`); the switch is a plain labelled checkbox (`.mk-toggle`), remembered per user. Not applied: the generated style names do not fit a form row; the screens keep the app's glass tokens.
## taste-skill (rule, screen, selector)
- One idea per row: the markup row sits under the search toolbar as one line (`.mk-row`: field, switch, error), same field height as the other inputs (44 px, `.mk-field input`).
- The customer price is the one big number: it leads in the result card (`.offer-side .price`), the label "Customer price" and the quiet net line follow (`[data-testid=net-line]`); with "Hide net price" on, the net line and the profit % are gone from the card, the offer details, the booking form and the booking record.
- Honest muted state: the other tabs show the same field disabled with "Available when this search is connected" (`.mk-soon`, `[data-testid=markup-soon]`); no dead tab (Flights stays hidden when its module is off).
- The client never computes a price: every number is an API field (`customerPrice`, `customerMarkupPct`, `total`).
## design-motion-principles
- Frequency gate: a form row used on every search, so no motion was added (no `transition` / `animation` in `.mk-row`, `.mk-field`, `.mk-toggle`). The results redraw instantly when the switch changes. Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390; hidden state at 1440)
`before-search-*.jpg` (net price only) -> `after-search-*.jpg` (field, customer price, net line, switch), `after-search-1440-hidden.jpg` (net hidden).
