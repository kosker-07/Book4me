# Markup 2 Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 07:34:07
> **Page Type:** Pricing / Plans

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1200px
- **Layout:** Responsive grid

### Spacing Overrides

- No overrides — use Master spacing

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- No overrides — use Master colors

### Component Overrides

- Avoid: Show only a top-level error without identifying each invalid field
- Avoid: Draw tens of thousands of individual or DOM markers at every zoom level
- Avoid: Replace inline errors with a visual-only summary or move focus on every blur

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Forms: Show a specific error below the input and reference it with aria-describedby
- Maps: Cluster points at low zoom with a count label, set clusterMaxZoom, and zoom into a cluster on click or Enter
- Forms / Accessibility: Place it at the top of the form; move focus to its heading or container after failed submit; link each item to its invalid field; retain inline errors
