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

## CI fix (lead: "a code fix, not a re-run")
The red `compact-lists` step ("no sideways scroll at 390") was a real layout bug of the UI line, not of this PR (it failed 2 of 5 runs on #1567 too): at phone width the filter panel could grow to 471 px because fieldsets default to `min-content` width and the single grid column was `1fr` (= `minmax(auto, 1fr)`). `styles.css`: the column is `minmax(0,1fr)` and the panel, its fieldsets and fields may shrink to the screen. After the fix: 8 of 8 local runs pass. The other two reds of attempts 2 / 3 (`ai-agent-chat` "#aiAssistBtn not stable", `admin-login` error toast) pass locally (admin-login on a fresh server + DB); they were load timeouts on the shared runner machine (load 15-20).
