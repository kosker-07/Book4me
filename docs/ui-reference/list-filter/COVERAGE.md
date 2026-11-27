# #1207 part E: which list / report screen has the shared filter, and what is muted (with its server task)
| Screen | State |
|---|---|
| Reservations list | **Wired** (`listFilter`); region / supplier / payment state: muted, **server filter missing (#1286)** |
| Hotels list | **Wired**; owner type, stars, open-for-sale target, contract validity, stop-sale: muted, **#1286** |
| Contract import history | **Wired**; exception count: muted, **#1286** |
| Sales report | **Wired** (refines the returned rows; summary cards say they cover all rows); region / product type: muted, **#1287** |
| Finance ledger | **Wired** (counterparty, movement type with labels, currency; book + date range stay server filters) |
| Transfer board | **Keeps its own server-side bar** (lead's answer (a)); added: saved filters, clear-all, Download of the rows shown (`boardTools`) |
| Tour board | same as the transfer board (`boardTools`, in the tour operations PR) |
| CRM (pipeline, reminders, customer 360) | **Muted: not wired.** Needs list filter parameters on the CRM endpoints: server task **#1287** |
| Agencies / users | **Muted: not wired.** Needs filter parameters on `/api/admin/agencies` and the users list: server task **#1286** |
| Account statement / credit approvals | **Muted: not wired.** Statement has its own server date filter; the shared panel needs row-level fields from the statement endpoint: server task **#1287** |
