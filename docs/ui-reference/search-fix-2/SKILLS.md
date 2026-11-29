# UI-SEARCH-FIX-2 (#1558, owner 29 Nov, S1.32 §5 / §9, S1-359): Skills used

**ui-ux-pro-max** (UX domain): *Error-free content* (no raw data on screen), *Localized formatting* (date and amount in the user's language through `Intl`), *Filter chips* (one chip per active filter). **taste-skill house rules:** nothing invented, the server's values only. **design-motion-principles:** no motion.

## What changed
1. **Cancellation terms as text:** supplier terms (`[{amount, from}, ...]`, Hotelbeds) show one line: "29 Ara 01:59 tarihine kadar ücretsiz iptal, sonrası 139.99 EUR" (en / tr / ar / ru; when the first penalty date has passed: "Cancellation fee 139.99 EUR"). Result card and offer detail; `policy()` never prints JSON any more (other objects become "key: value" text).
2. **One board chip per filter:** the board key is case-insensitive ("AI" from `boardCode` and "ai" from text are one filter, one checkbox, one chip); `f_board` in the address is read the same way.

Independent of #1557 (based on #1563); #1564 takes this by a normal merge.

## Tests
New `tests/e2e/search-fix-2.e2e.mjs` (S1-359, 4 languages): no JSON on results or detail, the fee is shown, one board checkbox + one chip for AI / ai. `search-filters`, `hotelbeds-search`, `seal-ui`, `customer-markup` pass unchanged. Screenshots: `before-` / `after-` at 1440 and 390.
