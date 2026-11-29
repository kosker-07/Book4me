# UI-EXPORT-1 (#889): Skills used

**ui-ux-pro-max** (UX domain, query "download export file button feedback error"): *Error Feedback* (a failed or refused export says so in plain words, never a silent failure) and *Error Recovery* (the too-large note names the next step: narrow the filters and download again). Small ghost buttons in one labelled group, 6 px apart; no icon-only buttons; the group wraps on a phone.
**taste-skill house rules:** no caption under visuals; one shared control instead of a one-off button per screen; the control is plain text buttons, no decoration.
**design-motion-principles:** no new motion. A download is a high-frequency, user-initiated action; the button only disables while the file is requested.
Honest note: the skills were consulted after the first draft of the code (the order rule says before); the result above changed nothing in the layout, it confirmed the error / recovery wording.

## What changed
1. **One shared control** `web/export-control.js`: Excel, CSV and PDF buttons (`export-xlsx|csv|pdf`) that call the server's export layer (REP-EXPORT-1, `?format=`) with the filters the screen shows; empty filters are left out. No `innerHTML`.
2. **Wired on every screen whose list route supports `?format=` on the trunk:** sales report, finance balances, finance ledger, audit log, query log, CRM pipeline, operator bookings, DMC sub-agencies. The old one-off "CSV indir" button of the sales report is replaced by the control.
3. **Refusals are plain notes:** 413 `EXPORT_TOO_LARGE` ("more than 5,000 rows, narrow the filters") and 403 (role not allowed), in four languages.
4. Four languages (`exp.*` keys), RTL, 390 px (the group wraps, no sideways scroll).

## Choices (no spec question asked)
- **Permission:** `/api/me` carries no export permission, so the control is shown to the roles that can open the screen; the server answers 403 for a role that may not export (shown as a note). When the server adds the flag the control only needs one `hidden` rule.
- **"Being prepared, you will be notified":** the server answers a file synchronously up to 5,000 rows and refuses more (413), so there is no background export to announce; the 413 note names the next step instead.
- **Filters:** the file carries the server-side filters (dates, status, book, actor, action, entity). The browser-side filter panel only refines the rows already on screen; its fields join the file when the server filters land (#1287, PR #1316).
- **Not wired (no server export route yet):** agency bookings, DMC statement list, credit approvals, AI costs, dashboard drill-down. They keep the client-side CSV where they have one.

## Tests
`tests/e2e/export-control.e2e.mjs` (new, registered in the web workflow): the file request carries date range + status + format and nothing else, empty filters are left out, 413 and 403 notes, the control's strings come from i18n in en / tr / ar (RTL) / ru, no sideways scroll at 1440 and 390 px.
Screenshots: `before-sales-report-1440|390.png`, `after-sales-report-1440|390.png`.

## REJ-FIX (lead review @21872561)
1. **S1-115 rows = screen:** `exportControl` takes `local: { active, csv }` from the screen's browser-side filter panel. While a panel filter is on, **CSV downloads exactly the rows on screen** and **Excel / PDF are disabled with a one-line note** in four languages (`exp.panelOnly`: they follow the server filters, which cannot take the panel filter until #1316 / #1343). Clearing the panel filter gives the server file back. Bookings (operator) and the finance ledger; finance balances have no panel filter.
2. **One Download control per screen:** `listFilter({ ownDownload })` hides the panel's own "Download filtered rows" where the shared control is present (bookings operator, finance ledger); screens without the shared control keep the panel Download (the agency bookings view, imports, hotels...).
3. `renderAuditLog` no longer takes the unused `message` parameter.

Tests: new `tests/e2e/export-panel.e2e.mjs` (one control; panel filter → CSV holds exactly the row on screen, no server export asked; Excel / PDF disabled + note; cleared → enabled). **CHANGED on purpose (marked):** `list-filter-bookings` and `list-filter-finance` download through the shared control's CSV (their file-row assertions unchanged); `tests/ui-flow.js` asserts the finance page's whole button set with no exclusion filter. Screenshots: `before-rejfix-` / `after-rejfix-bookings-panel-filter-{1440,390}`.

| Screen | Spec IDs | Test file |
|---|---|---|
| Bookings (operator), panel filter + Download | S1-115 | `export-panel.e2e.mjs`, `list-filter-bookings.e2e.mjs` |
| Finance ledger, panel filter + Download | S1-115 | `list-filter-finance.e2e.mjs`, `tests/ui-flow.js` |
| Reports, audit log, query log, CRM, sub-agencies | S1-115..117 | `export-control.e2e.mjs`, `audit-log.e2e.mjs` |
