# Corporate Landing Page Overrides

> **PROJECT:** BED4BOOK
> **Generated:** 2026-11-26 04:37:03
> **Page Type:** Landing / Marketing

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1200px (standard)
- **Layout:** Full-width sections, centered content
- **Sections:** Hero (value proposition) > Pricing cards (3 tiers) > Feature comparison > FAQ > Final CTA

### Spacing Overrides

- No overrides — use Master spacing

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- **Strategy:** Popular plan highlighted (brand color border/bg). Free: grey. Enterprise: dark/premium.

### Component Overrides

- Avoid: Unoptimized full-size images
- Avoid: Present 150-300ms or any cutoff as a universal requirement
- Avoid: Treat one unit or minimum as universal across platforms

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: @keyframes text animation, typing effect, background-clip: text, GSAP ScrollTrigger, split text
- Performance: Use appropriate size and format (WebP)
- Animation: Use shared motion tokens and test that feedback stays responsive
- Touch: Use 44pt on iOS and 48dp on Android; for web use the separate WCAG Target Size rule
- CTA Placement: Each pricing card + Sticky CTA in nav + Bottom
