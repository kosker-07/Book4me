# UI-COMPACT-1 widened (#1412, owner 29 Nov 01:46 "hepsini minimize et", S1.30 §4.3-4.4, S1-323): Skills used

**ui-ux-pro-max** (UX domain): *Data tables* (one row per record, compact 12-13 px type, row actions as small buttons), *Search / filter* (the shared filter panel: search, status, saved filters, clear-all, count), *Pagination* (25 rows a page, page x of y), *Error Feedback* (status changes still ask once).
**taste-skill house rules:** no card per record; `card()` only for the list as a whole and for forms.
**design-motion-principles:** no new motion.

## What changed
1. **Para birimleri ve kurlar:** one compact table (code, name, status, latest EUR rate, source, action) with search, status filter, paging, Download; the rate form is one small card. Before: one full-width card per currency.
2. **Publications of a plan** (hotel detail -> plan -> Yayınlar): one table instead of one card per publication; actions keep their test ids (`market-toggle`, `pub-delete-<id>`).
3. **Contract market / nationality rules:** rows of the contract view's rule table, each with its delete action; no card per rule.
Inventory of `card(` loops in `web/app.js`: these three were the only per-record card lists left there; the other `card(` uses are summaries or forms.

## Tests
New `tests/e2e/compact-lists.e2e.mjs` (S1-323, 1440 + 390): currencies is one table, 20 rows fit in 900 px, search / filter / paging / Download, row action asks once; contract rules are one table with delete. `spec-conformance.e2e.mjs`: the two currencies rows pass now and left the expected-fail list (684 pass).
Screenshots: `before-` / `after-` currencies at 1440 and 390.
