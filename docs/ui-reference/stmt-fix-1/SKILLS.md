# UI-STMT-FIX-1 (#1559, S1.30, S1-323 / S1-115): Skills used

**ui-ux-pro-max** (UX domain): *Empty states* (an empty account shows its statement table with "no movements" and balances "—", Download kept), *Error prevention* (no thrown error, no guessed value). **taste-skill house rules:** nothing invented: no default TRY / EUR / USD. **design-motion-principles:** no motion.

## What changed
1. `web/statement.js`: an account without a currency code (empty account) no longer throws `Currency code is required with currency style`; balances read "—", the heading is the party name, CSV / PDF Download stay.
2. The same guard in the other currency formatters that took an unchecked code: booking payments (`web/app.js`) and the dashboard (`web/dashboard.js`). `web/reports.js` already checks the code (`/^[A-Z]{3}$/`); `transfer.js` and `ai-package.js` already catch it.
3. Server: the mocked empty account sends `currency: null`; whether the real server does so for a new sub-agency is for the server lane to confirm (reported on #1416, not papered over in the UI).

## Tests
| Screen | Spec IDs | Test |
|---|---|---|
| Sub-agency statement, empty account | S1-323, S1-115 | `tests/e2e/stmt-fix-1.e2e.mjs` (new; en / tr / ar / ru, no page or console error, "—", Download) |
| Every route, every role | S1-323 ERROR row | `tests/e2e/spec-conformance.e2e.mjs`: the NEEDS_TASK row `sub_agency|statement|renders without a page error` is now a pass (767 checks, 0 need a task, 0 unexpected) |

The new test fails on the unfixed code (checked). Screenshots: `before-` / `after-` statement at 1440 and 390.
