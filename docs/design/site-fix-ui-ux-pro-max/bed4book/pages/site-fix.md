# Site Fix Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 06:50:05
> **Page Type:** General

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1200px (standard)
- **Layout:** Full-width sections, centered content

### Spacing Overrides

- No overrides — use Master spacing

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- No overrides — use Master colors

### Component Overrides

- Avoid: Use for flat single-level sites
- Avoid: Gray text on gray background
- Avoid: Disable submit until every field passes, or leave it clickable with no in-flight guard

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: Minimal glow (text-shadow: 0 0 10px), dark-to-light transitions, low white emission, high readability, visible focus
- Navigation: Use for sites with 3+ levels of depth
- Typography: Use darker text on light backgrounds
- Forms: Keep submit enabled and validate on click so the errors show what to fix; disable it only while the request is in flight, with a spinner, and send an idempotency key so a double click creates one record
