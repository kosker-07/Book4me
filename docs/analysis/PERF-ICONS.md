# PERF-ICONS — icon payload audit and image budget (V1)

Task #820. Staging finding 2 in `docs/analysis/STAGING-CHECK-V1.md` (PR #806): "the icon payload is about
2 MB, about 10 s on 3G". This document measures it, names the causes with file:line, and proposes a
budget plus a cache rule. **Analysis only** — `web/` and `server/` stay untouched; Claude-PC implements.

- Base: `d7d9b23` (`claude/clever-thompson-awnwcc`), measured 2026-11-25 20:45-20:52 UTC.
- Target: `https://agent.bed4book.com/app/` (login screen, no session needed).
- Tool: Playwright Chromium 1440x900, CDP `Network.emulateNetworkConditions` — Slow 3G
  (1.6 Mbit/s down, 750 kbit/s up, 400 ms RTT), and a second run with no throttling.
- Raw data: `/tmp/perficons/result.json` in the measuring box; the script is reproduced in §9.
- Render evidence: `docs/qa/perf-icons/login-slow3g.png` (what the pilot sees when the load finishes).

## 1. Summary

The finding is real and slightly worse than reported. The login screen — one form, no images in the
layout — downloads **1,973 KB in 20 requests**. **1,886 KB of that (96%) is two decorative images.**

| Metric | Slow 3G | Unthrottled |
|---|---|---|
| Transfer, whole page | **1,973 KB** | 1,972 KB |
| Requests | 20 | 20 |
| `load` event | **12,362 ms** | 2,646 ms |
| First Contentful Paint | 1,192 ms | 455 ms |
| Largest Contentful Paint | 4,544 ms | 1,397 ms |
| Cached bytes on a repeat visit | **0** | 0 |

Cached bytes are zero on every repeat visit because `server/app.ts:64` sets `Cache-Control: no-store`
for **every** response, static assets included.

Four defects, each independently worth fixing:

1. **A hidden 0x0 icon template downloads 1.5 MB.** `web/ai-agent-icons.js:14` emits an inline `<svg>`
   with `<image href="…/assets/bed4book-ai-icon.png">`. `web/app.js:17` imports the module, so the
   login screen renders one such element with a 0x0 box, and the browser fetches the PNG anyway:
   **1,510 KB, the largest request, finishing at 8.8 s on 3G.** It is the LCP trigger, not the form.
2. **The logo is downloaded twice.** `web/index.html:2` points the favicon at
   `./assets/bed4book-logo.png` (382,954 B, 1536x512). `web/assets/header-unified.svg` embeds the same
   file as a base64 PNG: 510,608 B of base64 = 382,954 B decoded, i.e. **the identical bytes plus 130 KB
   of encoding overhead**, for a 2.3 KB vector wrapper. The CSS background pulls it on first paint.
3. **A 9600 px wide raster for a 144 px bar.** `header-unified.svg` is `viewBox="0 0 9600 512"`;
   `web/styles.css:1` sets `.topbar` background `auto 100%`, so the browser decodes a 9600x512 image to
   paint 1440x144 (desktop) or 390x84 (mobile). Roughly 5x the pixels that can ever be visible.
4. **37 of 40 files in `web/assets/` are referenced by nothing.** That is 2.5 MB of dead payload in the
   repo and in the deploy artifact, served with `no-store` if anyone guesses a path.

## 2. What the page actually requests

Slow 3G, sorted by bytes. `done` is `responseEnd` from the Resource Timing entry. Transfer sizes are
what Chromium reports after decompression state, so the SVG's 385,367 B is the gzipped form of the
512,987 B file (the PNG is already compressed and arrives at its file size).

| Bytes | Status | done | URL | Cache-Control |
|---|---|---|---|---|
| 1,545,956 | 200 | 8804 ms | `/app/assets/bed4book-ai-icon.png` | `no-store` |
| 385,367 | 200 | 3349 ms | `/app/assets/header-unified.svg` | `no-store` |
| 31,802 | 200 | 632 ms | `/app/app.js` | `no-store` |
| 16,337 | 200 | 527 ms | `/app/i18n.js` | `no-store` |
| 9,057 | 200 | 519 ms | `/app/styles.css` | `no-store` |
| 4,741 | 200 | 565 ms | `/app/reports.js` | `no-store` |
| 4,122 | 200 | 545 ms | `/app/ai-center.js` | `no-store` |
| 4,018 | 200 | 537 ms | `/app/contract-import.js` | `no-store` |
| 3,343 | 200 | 467 ms | `/app/header.js` | `no-store` |
| 2,720 | 200 | 429 ms | `/app/service.js` | `no-store` |
| 2,238 | 200 | 582 ms | `/app/` | `no-store` |
| 2,174 | 200 | 523 ms | `/app/dmc-panel.js` | `no-store` |
| 2,004 | 200 | 510 ms | `/app/query-log.js` | `no-store` |
| 2,001 | 200 | 518 ms | `/app/dmc-contract-sign.js` | `no-store` |
| 4,328 | 200 | - | remaining 6 requests | `no-store` |

The favicon does not appear in this list: Chromium requests it outside the page's request set. On a
fresh profile it is still fetched (382,954 B, `web/index.html:2`), and `no-store` forces it again on
every visit, so the real first-visit cost is 1,973 KB + 374 KB.

## 3. File table and proposal

`on screen` is the measured CSS box. `after` is the estimate for the proposal, not a measurement.

| File | Bytes | Pixels | On screen | When loaded | Proposal | After |
|---|---|---|---|---|---|---|
| `web/assets/bed4book-ai-icon.png` | 1,544,002 | 1254x1254 | 0x0 (hidden template), 240 px in an AI card | every page that imports `app.js` | 256 px WebP for the template + one 512 px AVIF/WebP for the AI Center hero; drop the 0x0 template from the login path | 18-35 KB |
| `web/assets/header-unified.svg` | 512,987 | 9600x512 | 1440x144 / 390x84, `auto 100%` | first paint, every page | remove the base64 PNG (2,361 B of vectors stay), cap the canvas at 3200x512, `<link rel="preload">` the vector | 3-8 KB |
| `web/assets/bed4book-logo.png` | 382,954 | 1536x512 | 16x16 favicon, 120-450 px header | first paint, every page | favicon 32x32 PNG (1-2 KB) + 256 px WebP header mark | 2 + 8 KB |
| `web/assets/ai/*.png` (5 files) | 474,975 | 512/128/96/64/32 | not referenced | never | delete or keep only the one the AI Center uses | 0-20 KB |
| `web/assets/ai/agents/*` (32 files) | 2,070,605 | 512/128/64 + svg | not referenced | never | delete; `agentIcon()` draws the frames in SVG already | 0 KB |

Expected first load after the two login-path fixes: **~1,973 KB -> under 120 KB** (both decorative
images under 30 KB, unchanged JS). On Slow 3G that moves the measurement from 12.4 s to roughly 2-3 s,
and LCP from 4.5 s to under 1.5 s.

## 4. Where each cost comes from

**Hidden template.** The login screen renders exactly one `.ai-agent-icon`, measured `0x0`. The element
still carries a live `<image href>` (`web/ai-agent-icons.js:16`), and Chromium loads it. Cheapest fix
that avoids a `web/` rewrite: render the icon only when the box has size, or swap the `<image>` for a
`<use>` of a shared `<symbol>` (one fetch, and no fetch at all when the box is 0x0).

**Double logo.** `base64` inflates by 4/3: 382,954 B becomes 510,608 B. Both copies are on the critical
path of the same paint, so the pilot pays 382,954 B once as favicon and 510,608 B again inside the SVG.

**9600 px canvas.** The SVG is a 512 px tall banner repeated horizontally. `auto 100%` scales by height,
so the decoded width is `9600 * (144/512) = 2700` px on desktop and 1575 px on mobile, while the
viewport is 1440 and 390. A 3200x512 canvas would still cover a 3440 px wide monitor at 144 px height.

**No-store.** `server/app.ts:60-67` sets security headers plus `Cache-Control: no-store` for every
response, before `express.static` (`:87`) runs. `express.static` therefore cannot apply its own policy.

## 5. Dead weight

`grep` for each basename across `web/**/*.js|css|html`:

| Group | Files | Bytes | References |
|---|---|---|---|
| `web/assets/ai/agents/*` | 32 | 2,070,605 | 0 |
| `web/assets/ai/ai-icon-full-512.png`, `ai-icon-small-{32,64,96,128}.png` | 5 | 474,975 | 0 |
| `web/assets/bed4book-logo.png` | 1 | 382,954 | 1 (favicon) |
| `web/assets/bed4book-ai-icon.png` | 1 | 1,544,002 | 1 (`ai-agent-icons.js:12`) |
| `web/assets/header-unified.svg` | 1 | 512,987 | 3 (`styles.css:1`, `header.js:6` comment, build) |

Total `web/assets/`: 5,055,987 B across 40 files; 2,545,580 B of it (37 files) is unreachable. They cost
nothing per page load today because nothing requests them, but they inflate the image and every copy of
`web/`.

## 6. Budget proposal

| Item | Budget | Forced by |
|---|---|---|
| First load, images only (login screen and every tab) | **<= 150 KB** | 3G pilot; 150 KB is ~0.8 s at 1.6 Mbit/s |
| Any single image | <= 40 KB | one slow request must not delay LCP |
| Total first load (HTML + JS + CSS + images, uncompressed) | <= 900 KB | current JS is 90 KB; images should not exceed it 2x |
| Icons inside the panel | SVG or WebP, `loading="lazy"` below the fold | list and card views |
| Photos or documents | never inline as base64 in CSS or SVG | header regression |

Enforcement that costs no new dependency: a CI assertion over `web/assets/` sizes
(`find web/assets -type f -size +40k` must be empty) plus a Playwright check in
`tests/e2e/ui-shots.e2e.mjs` style that fails when a page load exceeds the budget. Both are `tests/`
work for another lane, not this one.

## 7. Cache rule proposal (server change, Claude-PC)

Today: one header for all responses. Proposal, in order of `server/app.ts` middleware:

1. Keep the security headers install-wide.
2. Drop the blanket `no-store`. Set it only on `/api/*` and on HTML documents, where staleness is a
   correctness problem.
3. For `/app` static assets: `Cache-Control: public, max-age=31536000, immutable` **once filenames are
   hashed** (`app.4f2c1a.js`). Until hashing exists, `public, max-age=3600, must-revalidate` is the safe
   intermediate step and already removes the repeat-visit penalty.
4. `ETag`/`Last-Modified` are already emitted by `express.static`; they do nothing while `no-store` is
   set because the browser must not revalidate.

A pilot who reloads five times on a 3G link currently pays five times. With step 3 they pay once.

## 8. Acceptance for the implementation

| Check | Before | After |
|---|---|---|
| Login screen, Slow 3G, transfer | 1,973 KB | <= 200 KB |
| Requests on login | 20 | <= 18 |
| LCP, Slow 3G | 4,544 ms | <= 2,000 ms |
| Repeat visit, transfer | 1,973 KB | <= 40 KB |
| Response header on `/app/app.js` | `no-store` | `immutable` (hashed name) |
| Files over 40 KB in `web/assets/` | 21 | 0 |

## 9. Reproduce

```js
// node /tmp/perf-measure.mjs  (Playwright is already in node_modules)
import { chromium } from '/path/to/Book4me/node_modules/playwright/index.mjs';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400,
  downloadThroughput: 204800, uploadThroughput: 96000 });
p.on('requestfinished', async (r) => console.log((await r.sizes()).responseBodySize, r.url()));
await p.goto('https://agent.bed4book.com/app/', { waitUntil: 'load' });
```

Measure a second time in the same context to see the cache penalty; it is zero while `no-store` is set.

## 10. Evidence and coverage

| Claim | Source |
|---|---|
| Page transfers 1,973 KB in 20 requests, LCP 4,544 ms on Slow 3G | §2 table, `result.json` |
| Hidden 0x0 icon triggers the 1.5 MB fetch | rendered box `[0,0]`, request entry 1,509,839 B |
| Logo embedded twice | `bed4book-logo.png` 382,954 B; SVG base64 decodes to 382,954 B |
| SVG is 9600x512 | `header-unified.svg` root element |
| `.topbar` uses it as background `auto 100%` | `web/styles.css:1` |
| Every response is `no-store` | `server/app.ts:64` |
| `express.static` for `/app` runs after it | `server/app.ts:87` |
| Icon injected per agent card | `web/ai-agent-icons.js:14-16`, imported at `web/app.js:17` |
| 37 unreferenced files | §5 grep |

No test covers asset weight at base: `grep -rn "maxAge\|immutable\|content-length" tests/` has no hit,
and the pre-live gate that owns this area is `docs/PRODUCTION_READINESS.md` §6 (line 67, summary line
79, contract `tests/ci/gl6-readiness-gates.test.mjs`). The existing performance tests measure the API,
not the payload: `infra/scripts/perf-booking-p95.ts` (booking p95) and `infra/scripts/perf-smoke.ts`
(nightly `perf` job). So this document closes the *measurement* half of the gate line; the assertion and
the `web/` fix are separate work.
