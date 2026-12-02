# Skills proof: button positions (PR #1180)
## ui-ux-pro-max
- Consulted for "same place on every screen" and primary-first action order (consistency rules); nothing was designed, so no new design system was persisted. Existing folders on the line (`docs/design/*-ui-ux-pro-max`) still apply. The measurement is the proof: `tests/e2e/layout-positions.e2e.mjs`.
## taste-skill (rule, screen, selector)
- Equal left/right content edges and one frame on every screen: header `.topbar`, bell `#bellBtn`, user menu `#userMenuToggle`, sidebar `#sidebar`, title `#pageTitle`, content `#view` measured at one position across 24 screens x (1440, 390) and mirrored in Arabic.
- One primary action first: `#view button.primary` comes before secondary siblings (checked on every screen).
## design-motion-principles
- No product CSS or motion changed in this PR (nothing to audit); it adds a guard test and `docs/ui-reference/layout-rule.md`.
## Screenshots before / after (1440, 390)
Identical on purpose (that is the finding): `before-*.jpg`, `after-*.jpg`; six-screen sheet `layout-positions/six-screens-1440.jpg`.
