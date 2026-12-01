# Skills proof: #1200 UI-AI-PKG (AI Center: AI per DMC, Usage, Providers; DMC own quota)
## ui-ux-pro-max
- Command: `search.py "operator admin per tenant settings quota usage dashboard providers priority" --design-system --persist -p BED4BOOK --page ai-package`. Persisted: `docs/design/ai-package-ui-ux-pro-max/`.
- Applied: quota is a real `role=progressbar` with visible % text and the fixed 80 % tick (colour never the only signal), reusing the #1195 bar; unknown figures read "no data", never 0; validation inline and before any request; the price is read-only with a link to Module prices (single source: the matrix #1187); provider order uses explicit up/down buttons with aria-labels (keyboard friendly, no drag-only).
## taste-skill (rule, screen, selector)
- Same surfaces as the rest of the app: `.card` per DMC (`.aip-dmc`), `.product-tabs`-style AI Center tabs extended by three, `.list` tables inside `.scroll` (tables scroll inside the card at 390 px).
- One main action per card: one red save (`.aip-dmc>.primary`, `[data-testid=aip-save-*]`).
- Honest scope: platform ATLAS usage is a separate table (`[data-testid=aip-platform]`), never mixed with DMC rows; the DMC sees only its own quota and billable usage (`[data-testid=aip-own]`), no platform cost or margin; providers show no key fields (keys stay in Railway).
## design-motion-principles
- Frequency gate: occasional admin settings; no motion added (no `transition`/`animation` in `.aip-*`). Reduced motion: nothing to reduce.
## Screenshots (before / after, 1440 and 390)
`before-1440/390.jpg` (AI Center without the new tabs) -> `after-*.jpg`, `after-dmcs-1440/390.jpg`, `after-usage-1440.jpg`, `after-providers-1440.jpg`.
