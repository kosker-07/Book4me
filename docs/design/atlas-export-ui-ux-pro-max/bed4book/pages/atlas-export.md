# Atlas Export Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 00:56:11
> **Page Type:** General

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

- Avoid: Send or clear text on every Enter keydown or submit from compositionend

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Forms: Cancel the default action of handled Enter before guarding isComposing or legacy keyCode 229; preserve Shift+Enter and modifier policy; ignore repeats; retain a submit button for virtual keyboards
