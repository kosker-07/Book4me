# Skills proof: #912 Basvuru Paneli (PR #1173)
## ui-ux-pro-max
- Design folder committed: `docs/design/site-apply-ui-ux-pro-max/bed4book/` (persisted earlier with `--design-system --persist -p BED4BOOK --page site-apply`). Applied: three steps, one question per step, Back keeps the values, honest error with a prepared e-mail instead of a false "sent" (`corporate-site/assets/apply.js`, `.apply`).
## taste-skill (rule, screen, selector)
- One main action a screen: one primary button per step (`.apply .primary`), the e-mail fallback is a quiet link.
- Equal left/right edges: the panel sits in the page wrap (`.apply.glass`) at the same edges as the sections around it.
- Plain copy, verb + object buttons ("Next", "Send application"); TR/EN/AR/RU strings in `apply.js`, RTL via `[dir=rtl] .apply`.
## design-motion-principles
- Frequency gate: a one-time form; the only motion is the step swap and it respects `prefers-reduced-motion` (see the media block at the end of `corporate-site/assets/apply.css`).
## bed4book-seo
- The `bed4book-seo` skill is **not installed on this machine**, so no SEO_CHECK.md was produced by it. This PR changes no titles, meta, hreflang, sitemap, robots or schema (only adds the panel on the two home pages); the corporate-site e2e (`site-home.spec.cjs`, `site-apply.spec.cjs`) still passes. #911 owns the SEO checks.
## Screenshots before / after (1440, 390)
`before-1440.jpg`, `before-390.jpg` (EN home on #911 head) -> `after-1440.jpg`, `after-390.jpg` (the panel). Per-step TR/AR/RU shots: `step*-*.jpg`.
