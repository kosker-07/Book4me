# SITE-R2 (#1211): research and three motion directions (27 Nov 2026)

## 1. Research: animated B2B travel / tech pages (public pages only)
Honest limit first: the fetch tool returns text, not motion, so motion facts below come from the vendors' own write-ups or from rendering the page myself (Linear: screenshot at 1440). Nothing here was run inside a product. Vercel could not be rendered (timeout), so it is not used.

| # | Reference | What it does (as published / observed) | What BED4BOOK takes |
|---|---|---|---|
| 1 | **Stripe, "Designing and developing an interactive globe"** https://stripe.com/blog/globe | WebGL (three.js): ocean sphere + twinkling dots + animated arcs; arcs are Bezier curves that **draw in over 2.5 s**; **antialias off** fixed frame drops on 5K screens; scroll handler throttled to 16 ms and the globe rotates a small factor with scroll; static image was the planned fallback | arc draw-in 2.5 s, antialias off, throttled scroll reaction, poster fallback |
| 2 | **Columbus Travel** (Awwwards nominee, business / corporate travel) https://www.awwwards.com/sites/columbus-travel | scroll-driven "ascent above the clouds", parallax hero, **pinned Services section**, GSAP + three.js | direction B (pinned journey) |
| 3 | **Three.js forum: city-to-city flight paths with shader dashes** https://discourse.threejs.org/t/three-js-earth-flight-paths-with-animated-shader-dashes-city-to-city-globe/89990 | curved routes between city pairs, dashes animated with a `uTime` uniform, dash length normalised so short and long routes look alike | travelling light pulse per route (done on the CPU here, no shader) |
| 4 | **Framer "Connection Globe 3D"** https://framer.com/marketplace/components/connection-globe-3d/ | interactive WebGL globe, inertia, animated arc routes, modes (hub / sequential / all-to-all), detects low-end and mobile devices and scales down | hub mode from one city (Antalya), device scaling = poster on phones |
| 5 | **Neuraplus tutorial: Three.js globe with flight paths** https://neuraplus-ai.github.io/blog/how-three.js-globe-with-flight-paths-works.html | drag to rotate, particle trails; warns a globe can fall under 30 fps on mid-range phones | no particle trails, drag only, phones skip WebGL |
| 6 | **Swissport case study (scroll system)** https://markusmorley.netlify.app/portfolio/swissport | scroll progress, measured reveals, pinned passages, clustered map activation, **desktop-only horizontal movement; same content on compact screens without pinned effects** | measured reveals; no pinned motion on phones |
| 7 | **Linear** https://linear.app (rendered at 1440) | near-black ground, 1 px hairline borders, small radius, tight bold type, the product UI as the hero visual | crisp dark surfaces, thin lines, small radius, no blur |

What the owner's concept 01 adds on top: a red glowing globe with route lines, a big bold white headline, a compact top bar, the quick-search card, sharp dark value cards, the ATLAS bubble.

## 2. Three motion directions
All three share: near-black (#07070a) + red (#e30613 / #ff2a38) + white + greys, 4 px radius, 1 px lines, no Liquid Glass, no blur, no pastel. Every motion is CSS or requestAnimationFrame, pauses off-screen, is off under `prefers-reduced-motion`, and has a static poster first.

### A. Signal Globe (BUILT, on the site preview)
The hero globe is the instrument; the page answers it.
- **Globe:** slow rotation (0.0016 rad / frame); six route arcs from the Antalya hub **draw in 2.5 s ease-out**, then a light pulse travels each arc (**3.2 s linear loop**, staggered 0.55 s); city points pulse (**2.4 s ease-out**, scale 1 -> 3.6, opacity .9 -> 0). **Pointer:** parallax / tilt, lerp 0.06 per frame (max 0.35 rad). **Scroll:** scroll delta turns the globe (factor 0.0016) and the globe fades out as the hero leaves (60 %).
- **Reveals:** headline, cards, sections: opacity 0 -> 1 and translateY 16 -> 0, **600 ms cubic-bezier(.2,.7,.2,1)**, 80 ms stagger, once per element on intersect.
- **Edge light:** the card border glows where the pointer is (radial gradient on a 1 px mask, **150 ms fade**).
- **Flow:** "contract -> price -> sub-agency -> booking -> voucher" is drawn by scroll (scrub), nodes light when reached (300 ms ease-out).
- **Small things:** tabs ink slides **240 ms cubic-bezier(.4,0,.2,1)**; CTA glow **250 ms**; ATLAS panel **180 ms** scale .96 -> 1 + fade; dividers carry a moving light line (6 s linear, only while visible).
- **Risk:** the vendored three.js is 670 KB, so it loads after first paint, on desktop widths only.

### B. Pinned Journey (not built)
Scroll-driven story in the Columbus Travel manner: the globe stays pinned while the sections pass; the camera glides Antalya -> Dubai -> London as the scroll advances, each stop pairing with one value card. 400-800 ms eased camera moves, scrub-linked. Stronger storytelling, but pinned scroll is the heaviest on mobile (Swissport keeps it desktop-only) and is harder to keep at Lighthouse >= 90.

### C. Live Console (not built)
Linear-style: the hero visual is a sharp dark "console" strip showing the product's own panel vocabulary (booking states, approvals, ledger lines) sliding in 200 ms steps, with a small flat route map behind it instead of a WebGL globe. Lightest and the most legible, but it needs sample data that must be clearly labelled as sample (claims audit), and it is the furthest from concept 01's glowing globe.

## 3. Recommendation
A for now: it is the concept 01 hero, it reacts to pointer and scroll, and its cost is isolated to one lazily loaded script. B can be layered onto A later (pin the globe, move the camera) if the owner wants more story.
