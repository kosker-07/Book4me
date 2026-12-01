# Query Limits Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 08:23:50
> **Page Type:** Settings / Profile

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

- Avoid: No indication of progress
- Avoid: Drop edits without warning, or prompt on every navigation even when nothing changed

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: Smooth scroll, reveal on scroll, parallax images, text animations, page-flip transitions
- Feedback: Step indicators or progress bar
- Forms: Track a dirty state; while it is set ask before leaving through a router guard, beforeunload for tab close, or the dialog close handler, with clear choices such as Discard changes and Keep editing; skip the prompt when nothing changed or after a successful save
