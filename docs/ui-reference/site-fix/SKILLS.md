# Skills proof: #1214 part A, fixes on the current base site (no redesign)
## ui-ux-pro-max
- Commands: `search.py "B2B travel technology corporate site dark red fixes application form contrast" --design-system --persist -p BED4BOOK --page site-fix`; `"form step progress contrast focus" --domain ux`.
- Persisted: `docs/design/site-fix-ui-ux-pro-max/`. Applied from the UX query: visible step indicator for the apply form (`.apply-dots`, `aria-` step announcement), focus rings on every field (`#apply :focus-visible`), and contrast: the pressed language button and selected chip are `#b40d18` (white on it is above 4.5:1; the first try with the brand red measured 4.47 in axe and failed). Not applied: the generated style names (Trust & Authority, Accessible & Ethical) were not used as a redesign, the owner asked for the same colours and content.
## taste-skill (rule, screen, selector)
- One logo: `ai-first-solutions.html`, `.brand img{opacity:0}`; the header artwork already draws the logo as on `index.html`.
- Remove what does not read: home, `#global-network`: the 3D map block (`.b4b-atlas-grid`) and its note are out; heading, text and the one link stay in a single column (`#global-network .v3-network-layout{display:block;max-width:760px}`).
- Equal edges, no sideways scroll: `header.b4b-site-reactive{overflow-x:clip}` and `html{overflow-x:clip}` (the header ribbon svg was 2025 px wide).
- The apply panel uses the site's own dark glass card (`#apply .apply`, `var(--glass)`, `var(--glass-line)`), same radius family as the other cards.
## design-motion-principles
- Frequency gate: the home is visited rarely; the globe may animate, but only after first paint and never on phones / reduced motion (the module waits for `requestIdleCallback` and exits before loading three.js). No new motion was added; `#apply *` has `transition:none` under `prefers-reduced-motion`. The panel's step change is instant.
## bed4book-seo
Not installed on this machine, said plainly: `corporate-site/docs/SEO_CHECK.md` records what was measured (Lighthouse SEO / accessibility / performance, mobile) and what the tests cover.
## Screenshots (1440, 1024, 390; before = current base site, after = this branch)
`before-home-*.jpg`, `after-home-*.jpg`, `before-solutions-*.jpg`, `after-solutions-*.jpg`, `after-apply-*.jpg` in this folder. The WebGL globe needs external hosts (esm.sh, GitHub), which the capture script blocks, so the hero disc is the poster in these images; the real globe on desktop was checked separately (canvas present, no errors).
