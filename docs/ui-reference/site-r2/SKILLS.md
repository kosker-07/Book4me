# Skills proof: #1211 SITE-R2, direction A "Signal Globe"
## ui-ux-pro-max
- Commands: `search.py "B2B travel technology dark landing page animated globe near black red sharp cards" --design-system --persist -p BED4BOOK --page site-r2`; `"hero animation reduced motion lazy load" --domain ux`.
- Persisted: `docs/design/site-r2-ui-ux-pro-max/bed4book/MASTER.md`, `.../pages/site-r2.md`.
- Applied from the UX query: check `prefers-reduced-motion` (everything off, poster stays); lazy-load the heavy part (globe after first paint, near the viewport). **Not applied, said plainly:** the generated style suggestions ("Vibrant & Block-based", "Hero + Testimonials + CTA") contradict the owner's direction (no colour blocks, no testimonials: the claims audit forbids invented ones), so the look follows concept 01 and the brief instead.
## taste-skill (rule, screen, selector)
- The first screen shows the real thing: the hero is the globe plus the quick-search card, no stock imagery (`.hero`, `.globe`, `.quick`).
- One system: black / red / white / greys only (`:root` tokens `--bg --red --text --muted`), 4 px radius, 1 px lines (`--r`, `--line`); asserted in `tests/site-r2.test.cjs` (no blur, no glass, radii <= 4 px / pill / circle).
- One main action per view: filled red for the main action (`.btn.primary` = "Panele giriş yap" in the hero, "Panelde ara" in the card), outline for the second (`.btn.ghost`).
- Plain copy, claims only from the audit: the copy is the audited #911 text; the quick card says "Arama panelde, giriş yaptıktan sonra açılır. Burada sonuç gösterilmez." and the ATLAS bubble lists example questions only (`.qual`, `#atlasPanel`); Flight is disabled, Transfer is "Önizleme" (`.tabs button`).
- Equal edges: every section uses `.wrap` (`--wrap`).
## design-motion-principles (each motion: selector, duration, easing, trigger)
Frequency gate: a landing page is visited rarely, so motion is allowed to be expressive, but nothing runs while off-screen or under reduced motion.
| Motion | Selector / code | Duration | Easing | Trigger |
|---|---|---|---|---|
| Globe rotation | `globe-r2.js` `spin.rotation.y += 0.0016` | continuous | linear | on load (after idle), only while `.globe` is visible |
| Route arcs draw in | `arcs[].geom.setDrawRange` | 2.5 s | cubic ease-out | once, staggered 0.25 s per arc |
| Light pulse on each arc | `arcs[].head` | 3.2 s loop | linear | after the arc has drawn |
| City points pulse | `pulses[].ring` | 2.4 s loop | ease-out (scale 1 -> 3.6, opacity .9 -> 0) | continuous while visible |
| Pointer parallax / tilt | `tilt.rotation` | lerp 0.06 / frame | exponential smoothing | `pointermove` |
| Scroll reaction | `sv += scrollDelta * 0.0016`; `host.style.opacity` | decays x0.9 / frame | none | `scroll` (passive) |
| Reveal | `.js .reveal` -> `.in` | 600 ms, stagger 80 ms | cubic-bezier(.2,.7,.2,1) | IntersectionObserver, once |
| Edge light | `[data-edge]::before` (`--mx --my`) | 150 ms fade | linear | `pointermove` on the card |
| Flow draws itself | `.flow-draw` `--p`, `.node.on` | scrub (no time), node 300 ms | ease-out | scroll progress of `.flow-wrap` |
| Tab ink | `.tab-ink` | 240 ms | cubic-bezier(.4,0,.2,1) | tab click |
| CTA glow | `.btn.glow:hover` | 250 ms | ease | hover / focus-visible |
| ATLAS panel | `.bubble-panel` `@keyframes pop` | 180 ms | cubic-bezier(.2,.7,.2,1) | bubble click |
| Divider light | `.rule::after` `@keyframes sweep` | 6 s loop | linear | only while `.rule.on` (visible) |
| Nav underline | `.nav a::after` | 250 ms | cubic-bezier(.2,.7,.2,1) | hover / current |
Reduced motion: `@media(prefers-reduced-motion:reduce)` in `site-r2.css` sets `animation:none!important;transition:none!important`, reveals are shown, the flow line is drawn; `globe-r2.js` returns before loading three.js. Tab hidden: the render loop returns early. Phones (<= 700 px): no WebGL, the poster breathes with one CSS keyframe (4 s).
## bed4book-seo
Not installed on this machine, said plainly. `corporate-site/docs/SEO_CHECK.md` has the checklist with pass / fail per item and the measured Lighthouse numbers; `tests/site-r2.test.cjs` covers titles / meta, hreflang, canonical, sitemap / robots, schema.
## Screenshots (TR and EN, 1440 and 390; before = the live site on base, after = this branch)
`before-{tr,en}-{1440,390}.jpg`, `after-{tr,en}-{1440,390}.jpg` in this folder.
