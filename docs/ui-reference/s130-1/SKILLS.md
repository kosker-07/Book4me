# UI-S130-1 (#1541): Skills used

**ui-ux-pro-max** (UX domain): *Navigation Patterns* (predictable groups, one home per job, no item in two menus), *Touch & Interaction* (the phone top bar keeps 34 px controls and no sideways scroll at 360-390 px), *Accessibility* (the language control is a native `<select>` with a visible current value, a label for screen readers and `lang` on each option; muted menu entries are `aria-disabled` with their reason in text). The single dropdown follows the owner's decision (S1-348) rather than a pill row.
**taste-skill house rules:** no caption under visuals; one control per job; the menu reads as the spec table (S1.30 §2).
**design-motion-principles:** no new motion (the menu and the select keep the existing instant behaviour; navigation is high-frequency).
Honest note: the skills were consulted while fixing the 375 px header, after the first draft of the menu code.

## What changed
1. **Operator menu = S1.30 §2:** Panel · Yönetim · **Ürün** (hotels, hotel contract upload, Pazarlar) · Dağıtım ve Fiyatlandırma · Rezervasyon · **Operasyon** (transfer / tour loading + the two boards) · **Charter** (muted) · Finans (+ module prices) · Ticari (+ muted "Sözleşmeler ve Legal", "Benim ticari alanım": no screen and no task yet) · İK · Entegrasyonlar · Raporlar. Department landing pages follow the same moves.
2. **DMC menu:** same rule; transfer / tour loading under Operasyon, not under My Products.
3. **"Acenteler ve kullanıcılar" left the menu** as ordered. Its screen is the only place that creates users and agencies, so it stays reachable from **Yönetim → Kullanıcılar ve yetkiler** ("Kullanıcı ve acente oluştur") and from the existing links; it is never a second menu entry.
4. **One language dropdown in the top bar** (TR / EN / AR / RU), at every width; the four pills and the user-menu language list are gone; the choice is still saved to the profile (`PATCH /api/me/language`); order profile → browser → English unchanged.
5. **Tour search:** a "Tour language" field sent as `language` to the search API.

## Tests
New `tests/e2e/s130-menu.e2e.mjs` (web workflow): **S1-320** operator order and contents, no job in two menus, Product without loading, Operations with loading, module prices under Finance, muted Ticari entries, Charter landing not connected, create-users link; DMC loading under Operations. **S1-322 / S1-348** one `<select>` in the header, TR/EN/AR/RU, current value shown, no other language control (user menu included), saved to the profile, RTL, no sideways scroll at 1440 and 390, profile > browser order.
**CHANGED on purpose (marked in each file):** header-user-menu, shell-language, app-bar, packages-search (language pills → dropdown; the old EN-first order becomes TR/EN/AR/RU as the task says), department-dmc, department-landing, dept-2, perm-ui, mobile-audit, operator-i18n (menu moves and labels Product / Charter).
Screenshots: `before-` / `after-` menu (operator 1440, DMC 390).
