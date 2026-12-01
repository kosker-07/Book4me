# Skills proof: #830 follow-up (Serhat recheck #7 / #8), PR stacked on #1202
## ui-ux-pro-max
- Commands: `search.py "sidebar navigation labels multilingual consistency" --design-system --persist -p BED4BOOK --page menu-labels`; `"navigation labels language consistency" --domain ux`.
- Persisted: `docs/design/menu-labels-ui-ux-pro-max/` (design-system folder). Applied: one language per screen, menu labels come from the dictionary, never from an English literal (`department.<id>` keys for the six sub-agency menu ids in `web/i18n.js`, read by `navLabel()` in `web/app.js`).
## taste-skill (rule, screen, selector)
- Plain copy, nouns for menu entries: "Arama / Rezervasyonlar / Hesap ekstresi / Finans / Hesap" (sub-agency sidebar, `.nav-label` spans built by `navLabel("department." + id)`).
- No visual change: no CSS touched; the screen keeps its frame (`#sidebar`, `#pageTitle`).
## design-motion-principles
- No motion touched or added (no CSS change at all). Reduced motion: nothing to reduce.
## Screenshots before / after (1440, 390)
`before-*.jpg` (Turkish sub-agency menu with English "Search / Reservations / Account statement / Finance / Account") -> `after-*.jpg` (all Turkish, page title "Arama").
