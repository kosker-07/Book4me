# #898 acceptance list (lead's 12:38Z note, R7: each line a screenshot or an e2e)
| Line | Evidence |
|---|---|
| S1-250 operator "Yeni otel" has no owner field, owner read-only "BED4BOOK" | `own-sale-ui.e2e.mjs` operator block: `owner-readonly` contains BED4BOOK, `select[name=ownerAgencyId]` count 0 (delivered in PR #1119) |
| S1-250/251 contract import: no owner select, **no owner query parameter** | same test: import form has no select; **added here**: the preview request URL has no query string; dead `ownerAgencyId` argument removed from `contract-import.js` `upload()` |
| S1-251 DMC form has no owner field | `own-sale-ui.e2e.mjs` DMC block: owner text "your company", select count 0 |
| S1-252 DMC open for sale: only BED4BOOK (open / deactivate) + own sub-agencies | same test: market form + sub-agency choice is `["Sub One"]`, BED4BOOK not in it. "Foreign id -> 404" is the server's (OWN-1 #961), not a UI part |
| S1-253 operator list: marketplace distribution + the sub-agencies it opened; DMC-opened not listed | same test: operator publication editor has no market form (`market-form` count 0) |
| S1-254 DMC deactivates in the market: new sales stop, existing bookings stay | state text "Deactivated for BED4BOOK" (existing) + **added here**: note "New sales stop; existing bookings stay." (`market-closed-note`), **asserted in all 4 languages** (each equals its own i18n value, four different strings) |
| Item 7: EN/TR/AR/RU, RTL, 390 px | language keys parity (`equalKeys`), screenshots in this folder at 1440 and 390; existing `own-sale-ui` checks raw keys |
| Item 7: compact table, **search + filter + pagination on the lists** | Hotels list now has the shared filter panel (#1284, search + filters); **pagination is muted, naming its server task #1286** (a muted line in the filter panel of the Hotels and Reservations lists, `lf-pagination`): there is no pagination contract on the list endpoints |

**Note (27 Nov, lead's order):** no owner id is sent from the form. The server derives the owner in OWN-2 (PR #1265, S1-250 2nd code merge). Until #1265 is on the base, the real preview for a platform user answers 400 `OWNER_AGENCY_REQUIRED` (server/contract-import-routes.ts `ownerFor`), which is what the `admin-login` excel import step hits; the e2e keeps asserting an empty query string.
