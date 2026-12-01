# Tour Loading Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 04:36:34
> **Page Type:** Dashboard / Data View

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1400px or full-width
- **Grid:** 12-column grid for data flexibility

### Spacing Overrides

- **Content Density:** High — optimize for information display

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- No overrides — use Master colors

### Component Overrides

- Avoid: Single row actions only
- Avoid: Call form.reset(), clear the failing fields, or reload an empty form after a validation or server error
- Avoid: Apply one timing threshold to every operation or leave long waits unexplained

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: Hover tooltips, chart zoom on click, row highlighting on hover, smooth filter animations, data loading spinners
- Data Entry: Allow multi-select and bulk edit
- Forms: Show the form again with every value as the user entered it, both passing and failing (secret fields such as passwords may be left empty); mark only the fields that need changes
- Feedback: Follow platform and component guidance; preserve layout focus and accessible busy status
