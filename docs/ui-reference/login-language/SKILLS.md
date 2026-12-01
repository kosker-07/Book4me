# Pre-login language switch (#1435 / APP-LOGIN-FIX-1 part 1): Skills used

**ui-ux-pro-max** (UX domain): *Touch Target Size / Touch Spacing* (each language button 38 x 30 px, 6 px apart, large enough on a phone), *Form Labels* (the group has an accessible name from the existing `top.language` text, each button carries its own `lang`), keyboard focus ring kept (`:focus-visible`). RTL (`--rtl` guidance): Arabic is mirrored by the existing `dir` handling in `setLanguage`; the new group is plain flex, so it mirrors with the card.
**taste-skill house rules:** one control group, no decoration; **design-motion-principles:** no motion added.

## What changed
1. **Visible TR / EN / AR / RU switch in the login card** (`.login-lang`, test ids `login-lang-<code>`). The header pills stay hidden until sign-in (they render 0 x 0 before it, which is the QA finding); the switch does not save anything because there is no profile yet.
2. **`?lang=tr|en|ar|ru` is honoured on load**; an unsupported value falls back to the browser language. Clicking a button keeps the choice in the address (`history.replaceState`), so a reload or a shared link opens in it.
3. The choice survives the "nobody is signed in" session check (it used to be reset to the browser language by `hydrateLanguage()`); after sign-in the profile language governs again, as before.
4. Arabic stays right to left (`dir=rtl` from `setLanguage`), checked at 1440 and 390 px; no sideways scroll.

## Not in this PR
The "Forgot password?" item of #1342: the login already has a working button (shows who resets a password; no self-service route exists on the server), so nothing was wired to a missing endpoint.

## Tests
`tests/e2e/login-language.e2e.mjs` (new, in the web workflow): switch visible with real size before sign-in, click changes text / `lang` / `dir` / pressed state for AR, TR, RU, EN, address keeps `lang`, `?lang=` for all four and an unsupported value, 390 px in Arabic. No existing assertion was changed.
Screenshots: `before-*` / `after-*` at 1440, 390 and `?lang=ar` (mocked API, nobody signed in).
