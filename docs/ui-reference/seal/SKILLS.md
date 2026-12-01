# Skills proof: #1188 part 1 Special Offer seal (PR #1201)
## ui-ux-pro-max
- Commands: `search.py "offer badge seal promotion label B2B hotel search" --design-system --persist -p BED4BOOK --page special-offer-seal`; `"badge chip label wraps" --domain ux`.
- Persisted: `docs/design/seal-ui-ux-pro-max/`. Applied: the label never wraps (`.special-offer-seal{white-space:nowrap}`); text on a solid red fill for contrast (white on `#b3142a`..`#ef233c`); the flag decides, the client never does (`web/seal.js`).
## taste-skill (rule, screen, selector)
- One small badge, no decoration beyond a dot: search card head (`.offer-head .special-offer-seal`), offer details, booking form, booking detail.
- Brand term kept as is in four languages (`seal.specialOffer`).
## design-motion-principles
- Frequency gate: a status badge needs no motion; none added (no `transition`/`animation` in `.special-offer-seal`). Reduced motion: nothing to reduce.
## Screenshots before / after (1440, 390)
`before-*.jpg` (search results without the seal) -> `after-*.jpg` (flagged offer carries it). Earlier shots: `docs/ui-reference/seal/`.
