# UI-DENSITY-1 (#1577, owner 29 Nov, S1.34): Skills used — step 1, shared sizes (S1-368)

Order of authority (S1.34): spec → conformance test → skill output; no skill suggestion may exceed these sizes.
**ui-ux-pro-max** (UX domain, `--density 8` dashboard scale): *Data tables* (32 px rows, 13 px text), *Touch spacing* only on `pointer:coarse` (unchanged), *Form labels* kept visible. **taste-skill house rules:** one shared token block, no page overrides. **design-motion-principles:** no motion.

## What changed (`web/styles.css`, one block at the end of the file, later rules win)
| Size | Before | After | S1-368 |
|---|---|---|---|
| Body / table text | 13 px | 13 px | 13 px |
| Page title | 24 px | 18 px | ≤ 18 px |
| Table row | 39 px | 31 px | ≤ 32 px |
| Input / select / button | 32 px | 30 px (row buttons 24 px) | ≤ 32 px |
| Side menu (open) | 272 px | 220 px | ≤ 220 px |
| Page padding / gaps | 16–34 / up to 24 px | 12 / ≤ 12 px | 8–12 / ≤ 12 px |
Short fields inside a label stop at 420 px instead of the page width.

The "15 rows fit 1440 × 900 without scrolling" part of S1-368 is asserted with step 2: the fixed left filter panel (S1-370) is what still makes the bookings (175 px) and hotel (415 px) pages taller than the screen.

## Tests
New `tests/e2e/density.e2e.mjs` (own CI step): text, title, row, control and side-menu sizes on 10 list pages, operator + DMC; fails on the old styles. Full web workflow locally on a fresh server + DB: 73 / 73 steps green.
Screenshots: `before-` / `after-{bookings,hotels}-{1440,390}`.

## Step 2 (S1-369 / S1-370)

| Skill | Query / lens | Applied |
|---|---|---|
| ui-ux-pro-max | `data table search pagination` (Responsive / Table Handling) | hotel list closed rows: name + status; ▸ opens the facts under the row; actions in one ⋯ menu; the table fits its card (no max-content width) |
| ui-ux-pro-max | progressive disclosure (Forms: "Overwhelm upfront" to avoid) | filters = one search row + a "Filters" popover + removable chips; no fixed left panel; 15 rows fit at 1440 x 900 |
| design-motion-principles | frequency gate (productivity tool, Emil lens) | popover and row details open instantly, no animation |
| taste-skill | no developer notes on screen | server-missing filter fields and the pagination task note are not shown (S1-371) |

Before / after step 2 (1440, 390): `before-step2-*.png`, `after-step2-*.png` (hotels, bookings).
