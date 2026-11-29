# Statement Announcements Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 00:44:34
> **Page Type:** Landing / Marketing

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 800px (narrow, focused)
- **Layout:** Single column, centered

### Spacing Overrides

- **Content Density:** Low — focus on clarity

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- No overrides — use Master colors

### Component Overrides

- Avoid: Wide tables breaking layout
- Avoid: Promise an exact final line or insert blanket nonbreaking spaces or hardcoded br tags
- Avoid: Leave the map as an unlabeled canvas or a div with no text equivalent

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: font-size: clamp(3rem 10vw 12rem), font-weight: 900, letter-spacing: -0.05em, massive whitespace
- Responsive: Use horizontal scroll or card layout
- Typography: Bound the measure and test natural-wrap fallback across widths fonts and locales
- Maps: Label the map container as a region, add a short text summary of the map's key insight, and offer a feature list or table that follows the active filters
