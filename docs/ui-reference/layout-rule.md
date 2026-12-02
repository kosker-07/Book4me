# Layout rule: where things sit (owner priority 3, "button positions")

One rule for the whole app, enforced by `tests/e2e/layout-positions.e2e.mjs` on 24 screens at 1440 px, at 390 px and in Arabic (mirrored).

## The frame (identical on every screen, measured)
- **Header**: full width bar, 92 px high on desktop and 76 px on a phone. The logo is at the start edge; the notification bell and the user menu are at the end edge, in that order (bell first, user menu last). Desktop: bell at x=1289, user menu at x=1353 (44 px squares); phone: 302 and 346.
- **Sidebar**: at the start edge, 272 px wide from y=104 on desktop; on a phone it is the drawer behind the menu button.
- **Page title and content**: the title starts at the same coordinates (318, 144 on desktop; 16, 98 on a phone) and the content starts directly under it (y=223 / 163). In Arabic the same positions are mirrored (sidebar on the right edge, user menu on the left, title anchored to the right).

## Actions
1. **Primary first.** Wherever a primary and a secondary action sit side by side, the primary comes first in reading order, the secondary after it.
2. **Card, form, filter**: the action row sits **under** the fields, aligned to the **start edge**.
3. **Inline bar** (fields and the action in one row, for example hotel search, add reminder rule): the action is the **last** item of the row.
4. **Screen-level create button** (for example "Open DMC"): at the **end edge** of the screen's toolbar.
5. On a phone, a lone primary action may take the full width.

## What was measured (27 Nov, before this PR)
Header, user menu, bell, sidebar, title origin and content origin: **one distinct value each across all 24 screens** at both widths (no deviation found, so no screen was moved). Primary-before-secondary: no violation on any screen. The guard test fails the build if a later screen breaks either.
