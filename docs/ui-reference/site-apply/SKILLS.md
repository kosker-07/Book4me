# Skills proof: #912 Basvuru Paneli (PR #1173)
## ui-ux-pro-max
- Design folder committed: `docs/design/site-apply-ui-ux-pro-max/bed4book/` (persisted earlier with `--design-system --persist -p BED4BOOK --page site-apply`). Applied: three steps, one question per step, Back keeps the values, honest error with a prepared e-mail instead of a false "sent" (`corporate-site/assets/apply.js`, `.apply`).
## taste-skill (rule, screen, selector)
- One main action a screen: one primary button per step (`.apply .primary`), the e-mail fallback is a quiet link.
- Equal left/right edges: the panel sits in the page wrap (`.apply.glass`) at the same edges as the sections around it.
- Plain copy, verb + object buttons ("Next", "Send application"); TR/EN/AR/RU strings in `apply.js`, RTL via `[dir=rtl] .apply`.
## design-motion-principles
- Frequency gate: a one-time form, so **no motion was added**: `corporate-site/assets/apply.css` has no `transition`, `animation` or `@keyframes`; steps swap instantly. The only motion on the panel is the shared button hover in `site.css` (`.btn:hover`, already behind `prefers-reduced-motion:no-preference`). Reduced motion: nothing to reduce.
## bed4book-seo
- The `bed4book-seo` skill is **not installed on this machine**, so no SEO_CHECK.md was produced by it. This PR changes no titles, meta, hreflang, sitemap, robots or schema (only adds the panel on the two home pages); the corporate-site e2e (`site-home.spec.cjs`, `site-apply.spec.cjs`) still passes. #911 owns the SEO checks.
## Screenshots before / after (1440, 390)
`before-1440.jpg`, `before-390.jpg` (EN home on #911 head) -> `after-1440.jpg`, `after-390.jpg` (the panel). Per-step TR/AR/RU shots: `step*-*.jpg`.
