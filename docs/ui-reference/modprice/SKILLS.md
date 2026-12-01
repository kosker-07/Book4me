# Skills proof: #1188 part 2, Module prices

## ui-ux-pro-max
- Command: `search.py "pricing matrix admin table form B2B SaaS settings" --design-system --persist -p BED4BOOK --page module-prices`, then `"form field disabled state dependent fields" --domain ux`.
- Persisted files on this branch: `docs/design/module-prices-ui-ux-pro-max/` (`bed4book/MASTER.md`, `bed4book/pages/module-prices.md`).
- Applied: dependent fields are disabled and emptied when the price type does not use them (`.mp-scroll input:disabled`, rows built in `priceRow()` of `web/module-prices.js`); a visible text state "Free for now" instead of an empty row (`.mp-free`); table scrolls inside its own box on a phone (`.mp-scroll`, 390 px).

## taste-skill (rules applied, screen + selector)
- One idea per screen: Module prices shows only price matrix and DMC override, no decorative elements (screen `module-prices`, `.mp-page`).
- Equal left/right content edges: the card uses the shared `.card` width (`.mp-page`), tables never exceed it (`.mp-scroll{overflow-x:auto;max-width:100%}`).
- Flat grounds, one button style: both saves use the existing `.primary` button (`[data-testid=mp-save]`, `[data-testid=mpd-save]`); no new button style.
- Plain copy, noun in every heading, verb + object on buttons: "By package", "Per-DMC override", "Save package prices", "Save DMC override" (`mp.*` keys).

## design-motion-principles
- Frequency gate: the matrix is an occasional operator task, so no motion was added at all: no `transition`/`animation` in the new CSS (`.mp-page`, `.mp-scroll`, `.mp-free`, `.mp-off`). Hover/press come only from the shared button tokens.
- Reduced motion: nothing to reduce (no new motion).

## Screenshots (before / after, 1440 and 390 px)
- before: `before-1440.jpg`, `before-390.jpg` (Management landing without the screen, previous head #1201)
- after: `after-1440.jpg`, `after-390.jpg` (Module prices, full page)
