# BED4BOOK AI icon — owner-approved (18 Nov 2026, 07:52 TRT)

| File | Use |
|---|---|
| `ai-icon-full-512.png` (source `ai-icon-full-1254.png`) | The AI icon (ribbon 4 + sparkle, red neon frame, waves at the bottom). Use at **48 px and above**. |
| `ai-icon-small-256/128/96/64/32.png` | **Simplified small icon** (4 + sparkle on black, thin red border, no glow or waves). Use **below 48 px**: the "AI asistan" button, assistant message avatars, tabs. Made by Claude from the approved artwork. |
| `ai-lockup-4you-512.png` (source `ai-lockup-4you-1254.png`) | **"4YOU AI" lockup**: AI Center title, corporate site AI section, B2B login page, marketing. Never as a small button icon (text unreadable under ~64 px). |

Binding rules (owner-approved Claude review, Issue #60):
1. The text label stays next to the icon ("AI asistan"); the icon never replaces words. The button has an `aria-label`; the decorative icon is `aria-hidden`.
2. **Static by default.** Animate only while the assistant is working, or when it has a new suggestion or approval for the user, and never in a loop on idle screens. `prefers-reduced-motion` means static only.
3. No MP4 in the UI. The animated version ships as an animated SVG or Lottie, or a short WebP (< 200 KB), lazy-loaded. The owner's 4-second MP4 preview is the motion reference; it is not in the repo yet.
4. Placement: the "AI asistan" button on every screen (S1.22), the AI panel header and assistant message avatars, Management → AI Center title (lockup), Inbox approvals, the corporate site "Yapay Zekâ ve Otomasyon" section and the B2B login (large / lockup).
5. **Sharpness on Retina / phone screens:** always serve 2x/3x with `srcset`. Example for a 32 px button: `src="ai-icon-small-32.png" srcset="ai-icon-small-64.png 2x, ai-icon-small-96.png 3x"`. Large icon: `ai-icon-full-512.png` up to 256 px CSS, the 1254 source above that. Never upscale a smaller file. A vector (SVG) redraw of the small icon is preferred later for perfect sharpness at every size.
