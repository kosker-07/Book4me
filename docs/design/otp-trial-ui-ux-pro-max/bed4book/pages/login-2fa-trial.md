# Login 2Fa Trial Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-27 01:35:27
> **Page Type:** Authentication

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

- Avoid: Error without recovery path
- Avoid: Cancel paste or drop events to force manual typing
- Avoid: Restrict names to A-Z, reject a phone number typed with spaces, or fail a pasted value because of a trailing space

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Feedback: Provide clear next steps
- Forms: Allow paste in every input and textarea, including password, email confirmation and verification code fields; validate the pasted value instead
- Forms: Normalize before validating: trim leading and trailing whitespace, ignore spaces, hyphens and brackets in numbers and codes, and accept names with accents, hyphens and apostrophes; reject only values that are wrong or ambiguous
