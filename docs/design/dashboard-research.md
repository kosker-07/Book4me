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
