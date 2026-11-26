# DASH-R1 (#732) design note

Owner, 25 Nov: "the dashboard is very bad and not usable" (two date inputs, a CSV button, one tile per status). BEFORE: `docs/ui-reference/dashboard-r1/before/`.

**Blocks and the data they have today** (nothing invented, nothing placeholder):
| Block | Data today | Decision |
|---|---|---|
| 1 Needs action | `status` + `created_at` of the bookings in `/api/reports/sales` (pending, awaiting_credit_approval) | built: count + oldest age, click opens the filtered list. Payment deadlines and problem bookings: no data until #731, block not drawn, listed in the PR |
| 2 Arrivals | `check_in` of the same rows | built: today / tomorrow / 7 days, click opens list with from/to |
| 3 Sales vs previous | `/api/reports/sales?compare=1` (totals, delta, previous items); rows carry `currency`, `total_eur` | built: per-currency totals, plain SVG line (this period vs previous, EUR by check-in day) + visible data table fallback, top hotels / top agencies |
| 4 Credit | only `credit_limit_eur` in the DMC admin list, no "used / due" | not drawn (needs #731) |
| 5 Operator AI cost / lost demand | none | not drawn; ATLAS brief teaser opens the existing ATLAS window |
| 6 Quick actions | routes + role guards that exist | built, only for routes the role may open |
| 7 Period picker | client only | presets today / 7 / 30 / this month / custom; CSV keeps `/api/reports/sales.csv` |
| 8 Sub-agency strip | its own bookings list | compact "my bookings" strip; payments / credit hidden until data exists |

**ui-ux-pro-max** (`pages/dashboard.md`, persisted): kept "row highlighting on hover", "Preserve navigation history" (every tile uses `go(..., pushState)`), "Empty States: show helpful message and action", 12-column grid at high density (`--density 8`). Rejected: Chart.js/Recharts (no runtime dependency, plain SVG), chart zoom, data-loading spinners (static "loading" text, no looping motion), filter animation.
**Line chart rule kept** (chart domain): never distinguish series by hue alone -> solid vs dashed line + direct labels, and a visible data table as fallback.

## taste-skill pass (`references/copy.md`, five rules; by hand, no Node scripts)
- Rule 2 (one hard fact on the first screen): the needs-action counts are the first numbers on the page, large.
- Rule 3 (headings name a thing): Needs action / Arrivals / Sales / Top hotels / Top agencies / Quick actions, no slogans.
- Rule 4 (buttons verb + object): Search hotels, View bookings, Add agency, Open ATLAS. Empty state is the one dry line: "Nothing waiting."
- **Changed after looking at the render:** (1) copy "Previous period: +EUR 8,880" read as the previous period's value -> "+EUR 8,880 vs previous period" (4 languages); (2) Needs action and Arrivals stacked on 1440 and wasted the width -> the two blocks now sit side by side from 1100 px (the layout class was missing, found in the screenshot).

## design-motion-principles (Create mode, SaaS back office: Emil primary)
Frequency gate: the dashboard is the start page, opened many times a day -> **no entry animation** (the first draft reused the 160 ms block fade; removed). Kept: 120 ms colour/border feedback on tiles and presets, `prefers-reduced-motion: no-preference` only. Rejected: count-up numbers, chart draw-in, looping loaders (loading is static text).
