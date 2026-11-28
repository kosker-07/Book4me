# DEPT-ROUTE-MAP - operator route to S1.2 department, module and action

Input for #995 (OPS-DEPT-2). One row per route that an operator back-office session can reach.

| | |
| --- | --- |
| Base | `93b06085` (`claude/clever-thompson-awnwcc`) |
| Spec | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.2 (line 16), S1.2b (line 45), S1-018 |
| Department ids | `OPERATOR_DEPARTMENTS`, `server/operator-departments.ts` on PR #985 (`feature/ops-dept-1-permissions`) |
| Module ids | `MODULES`, `server/permissions.ts:7` |
| Action ids | `OPERATOR_ACTIONS`, `server/operator-departments.ts` on PR #985 |
| Method | route declaration plus its role middleware, read from the 10 files the task code map names |

The counts in this file are produced by a script that reads the same extracted rows as the tables below.
Do not hand-edit a count without re-running the extraction.

## 1. How to read a row

| Column | Meaning |
| --- | --- |
| method / path | the declared route, verbatim |
| file:line | where the declaration starts at the base above |
| module | one of the 9 `MODULES` ids, or `n/a` when the route is a platform feature with no agency module |
| action | `view`, `create`, `edit`, `approve` or `export` from `OPERATOR_ACTIONS` |
| roles | the role list the route enforces today, not the target state |
| note | why this department, or a question for Claude |

Action derivation is mechanical so it can be audited: `GET` is `view`; `POST` is `create`; `PUT` and `PATCH` are `edit`;
`DELETE` is `edit*` because `OPERATOR_ACTIONS` has no `delete` (see section 7, gap G1);
a route whose outcome is an approval decision (`approve`, `reject`, `suspend`, `resume`, `confirm`, `interventions`, `reissue`, `reset-password`, `2fa/disable`) is `approve`;
a `GET` that returns a file (`/voucher`, `/proforma`, `.csv`) is `export`.

## 2. Summary

### 2.1 What the 10 files contain

| Class | Routes | Treated in |
| --- | ---: | --- |
| Operator back-office | 83 | section 3 |
| Always-open auth (`/api/auth/*`, `/api/me`) | 5 | section 4 |
| Agency-side (`/api/agency/*`, `/api/dmc/*`, DMC mail settings) | 16 | section 5, out of scope |
| Mail provider webhooks | 2 | section 5, out of scope |
| **Total declarations** | **106** | |

### 2.2 Operator routes by department

| Department | Routes |
| --- | ---: |
| Product & Contracts | 28 |
| Distribution & Pricing | 11 |
| Reservations | 11 |
| Operations | 0 |
| Flight | 0 |
| Finance | 6 |
| Commercial | 13 |
| HR | 0 |
| Integrations | 5 |
| Reports (independent menu) | 2 |
| Management (independent menu) | 7 |
| **Total** | **83** |

Operations, Flight and HR have **zero** operator routes at this base. Flight and HR are menu text only; every Flight or HR
feature named in S1.2 is either unbuilt or lives on an open PR. That is a finding, not a mapping omission.

### 2.3 Operator routes by action

| Action | Routes |
| --- | ---: |
| view | 32 |
| create | 16 |
| edit | 19 |
| edit* | 8 |
| approve | 5 |
| export | 3 |

## 3. The map

Read the roles column before gating: `managers` is `system_admin, back_office, master_agency`, so a DMC session
reaches most of these operator routes today. A department gate must apply to operator sessions only and leave the
DMC panel to its own gate, or `master_agency` loses hotel, contract and booking screens it owns.

### 3.1 Product & Contracts - 28 routes

Hotels, rooms, rate plans, contracts (form + Excel import and exception queue), allotment, contract management.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/contracts/:id` | `server/contract-routes.ts:74` | hotel | view | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/contracts/:id` | `server/contract-routes.ts:84` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/contracts/:id/eligibility` | `server/contract-routes.ts:169` | hotel | view | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/contracts/:id/nationality-rules` | `server/contract-routes.ts:136` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/contracts/:id/rate-plans` | `server/contract-routes.ts:109` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/hotels` | `server/admin-routes.ts:100` | hotel | view | supportManagers(3 roles + support session) | - |
| POST | `/api/admin/hotels` | `server/admin-routes.ts:116` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/hotels/:id` | `server/admin-routes.ts:148` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/hotels/:id` | `server/admin-routes.ts:134` | hotel | view | supportManagers(3 roles + support session) | - |
| PATCH | `/api/admin/hotels/:id` | `server/admin-routes.ts:187` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/hotels/:id/contracts` | `server/contract-routes.ts:64` | hotel | view | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/hotels/:id/contracts` | `server/contract-routes.ts:44` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/hotels/:id/rooms` | `server/admin-routes.ts:205` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/hotels/:id/special-offers` | `server/admin-routes.ts:383` | hotel | view | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/hotels/:id/special-offers` | `server/admin-routes.ts:390` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/nationality-rules/:id` | `server/contract-routes.ts:157` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/rate-plans/:id` | `server/admin-routes.ts:286` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/rate-plans/:id` | `server/admin-routes.ts:301` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/admin/rate-plans/:id/calendar` | `server/admin-routes.ts:529` | hotel | view | supportManagers(3 roles + support session) | - |
| PUT | `/api/admin/rate-plans/:id/calendar` | `server/admin-routes.ts:447` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/rooms/:id` | `server/admin-routes.ts:219` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/rooms/:id` | `server/admin-routes.ts:238` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/rooms/:id/rate-plans` | `server/admin-routes.ts:256` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/special-offers/:id` | `server/admin-routes.ts:435` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/special-offers/:id` | `server/admin-routes.ts:414` | hotel | edit | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/contracts/import/:id/confirm` | `server/contract-import-routes.ts:71` | hotel | approve | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/contracts/import/preview` | `server/contract-import-routes.ts:40` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/contracts/imports` | `server/contract-import-routes.ts:63` | hotel | view | managers(system_admin,back_office,master_agency) | - |

### 3.2 Distribution & Pricing - 11 routes

Marketplace distribution, visibility rules, margins, currency price chain, price benchmark.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/distribution-rules` | `server/distribution-routes.ts:38` | hotel | view | operators(system_admin,back_office) | - |
| POST | `/api/admin/distribution-rules` | `server/distribution-routes.ts:43` | hotel | create | operators(system_admin,back_office) | - |
| DELETE | `/api/admin/distribution-rules/:id` | `server/distribution-routes.ts:127` | hotel | edit* | operators(system_admin,back_office) | - |
| PATCH | `/api/admin/distribution-rules/:id` | `server/distribution-routes.ts:86` | hotel | edit | operators(system_admin,back_office) | - |
| GET | `/api/admin/market-groups` | `server/contract-routes.ts:208` | hotel | view | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/market-groups` | `server/contract-routes.ts:181` | hotel | create | platform(system_admin,back_office) | - |
| PUT | `/api/admin/market-groups/:id/countries` | `server/contract-routes.ts:194` | hotel | edit | platform(system_admin,back_office) | - |
| GET | `/api/admin/publication-agencies` | `server/admin-routes.ts:619` | hotel | view | supportManagers(3 roles + support session) | - |
| POST | `/api/admin/publications` | `server/admin-routes.ts:548` | hotel | create | managers(system_admin,back_office,master_agency) | - |
| DELETE | `/api/admin/publications/:id` | `server/admin-routes.ts:573` | hotel | edit* | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/publications/:id` | `server/admin-routes.ts:589` | hotel | edit | managers(system_admin,back_office,master_agency) | - |

### 3.3 Reservations - 11 routes

Reservations, Support cases and SLA, voucher, proforma, Rebooking and RateRelay.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/backoffice/bookings` | `server/app.ts:1143` | reservations | view | backoffice(system_admin,back_office,master_agency) | - |
| GET | `/api/backoffice/bookings/:id` | `server/app.ts:1160` | reservations | view | backoffice(system_admin,back_office,master_agency) | - |
| POST | `/api/backoffice/bookings/:id/interventions` | `server/app.ts:1370` | reservations | approve | backoffice(system_admin,back_office,master_agency) | - |
| PATCH | `/api/backoffice/bookings/:id/note` | `server/app.ts:1230` | reservations | edit | backoffice(system_admin,back_office,master_agency) | - |
| GET | `/api/backoffice/bookings/:id/proforma` | `server/app.ts:1540` | reservations | export | backoffice(system_admin,back_office,master_agency) | - |
| POST | `/api/backoffice/bookings/:id/proforma/reissue` | `server/app.ts:1545` | reservations | approve | backoffice(system_admin,back_office,master_agency) | - |
| GET | `/api/backoffice/bookings/:id/proformas` | `server/app.ts:1553` | reservations | view | backoffice(system_admin,back_office,master_agency) | - |
| PATCH | `/api/backoffice/bookings/:id/status` | `server/app.ts:1208` | reservations | edit | backoffice(system_admin,back_office,master_agency) | - |
| GET | `/api/backoffice/bookings/:id/voucher` | `server/app.ts:1448` | reservations | export | backoffice(system_admin,back_office,master_agency) | - |
| GET | `/api/backoffice/hotels` | `server/app.ts:1169` | reservations | view | backoffice(system_admin,back_office,master_agency) | read-only hotel lookup helper for the booking screen (question: Reservations helper or Product & Contracts view?) |
| GET | `/api/backoffice/hotels/:id/rooms` | `server/app.ts:1183` | reservations | view | backoffice(system_admin,back_office,master_agency) | read-only hotel lookup helper for the booking screen (question: Reservations helper or Product & Contracts view?) |

### 3.4 Operations - 0 routes

Transfers tied to flight times, tours, guiding, guest lists, service suppliers, reminders.

No operator route at this base.

### 3.5 Flight - 0 routes

Flight contracts and net fare, release/cancel terms, sales and passenger lists, flight analysis.

No operator route at this base.

### 3.6 Finance - 6 routes

Ledger, balances, credit limits and approvals, invoices, currencies and FX, AI cost, refund approvals.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/currencies` | `server/contract-routes.ts:216` | finance | view | managers(system_admin,back_office,master_agency) | - |
| PATCH | `/api/admin/currencies/:code` | `server/contract-routes.ts:220` | finance | edit | roles(system_admin) | - |
| GET | `/api/admin/fx-rates` | `server/contract-routes.ts:234` | finance | view | managers(system_admin,back_office,master_agency) | - |
| POST | `/api/admin/fx-rates` | `server/contract-routes.ts:244` | finance | create | platform(system_admin,back_office) | - |
| GET | `/api/finance/balances` | `server/finance-routes.ts:53` | finance | view | managers(system_admin,back_office,master_agency) | - |
| GET | `/api/finance/ledger` | `server/finance-routes.ts:33` | finance | view | managers(system_admin,back_office,master_agency) | - |

### 3.7 Commercial - 13 routes

DMC management (onboarding, documents, two signatures, suspension), licences/packages, CRM, marketing, announcements.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/agencies` | `server/admin-routes.ts:648` | n/a | view | supportManagers(3 roles + support session) | S1.5 DMC management / S1.7 package matrix |
| POST | `/api/admin/agencies` | `server/admin-routes.ts:738` | n/a | create | roles(system_admin,master_agency) | S1.5 DMC management / S1.7 package matrix |
| GET | `/api/admin/agencies/:id` | `server/admin-routes.ts:712` | n/a | view | supportManagers(3 roles + support session) | S1.5 DMC management / S1.7 package matrix |
| PATCH | `/api/admin/agencies/:id` | `server/admin-routes.ts:758` | n/a | edit | roles(system_admin,back_office,master_agency) | S1.5 DMC management / S1.7 package matrix |
| PUT | `/api/admin/agencies/:id/modules` | `server/admin-routes.ts:697` | n/a | edit | roles(system_admin,back_office) | S1.5 DMC management / S1.7 package matrix |
| POST | `/api/admin/agencies/:id/resume` | `server/admin-routes.ts:842` | n/a | approve | roles(system_admin,back_office) | S1.5 DMC management / S1.7 package matrix |
| POST | `/api/admin/agencies/:id/suspend` | `server/admin-routes.ts:819` | n/a | approve | roles(system_admin,back_office) | S1.5 DMC management / S1.7 package matrix |
| GET | `/api/admin/packages` | `server/admin-routes.ts:664` | n/a | view | roles(system_admin) | S1.5 DMC management / S1.7 package matrix |
| PUT | `/api/admin/packages/:id/modules` | `server/admin-routes.ts:679` | n/a | edit | roles(system_admin) | S1.5 DMC management / S1.7 package matrix |
| GET | `/api/crm/reminder-rules` | `server/crm-routes.ts:32` | crm | view | crm(3 roles)+module | CRM sits under Commercial in S1.2 |
| POST | `/api/crm/reminder-rules` | `server/crm-routes.ts:40` | crm | create | crm(3 roles)+module | CRM sits under Commercial in S1.2 |
| DELETE | `/api/crm/reminder-rules/:id` | `server/crm-routes.ts:93` | crm | edit* | crm(3 roles)+module | CRM sits under Commercial in S1.2 |
| PUT | `/api/crm/reminder-rules/:id` | `server/crm-routes.ts:63` | crm | edit | crm(3 roles)+module | CRM sits under Commercial in S1.2 |

### 3.8 HR - 0 routes

Operator's own HR and internal accounting.

No operator route at this base.

### 3.9 Integrations - 5 routes

Supplier connections, outbound API clients, hotel mapping queue, connection monitoring, cache rules, query logs.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/integrations` | `server/report-routes.ts:94` | n/a | view | adminOnly(system_admin) | - |
| POST | `/api/integrations` | `server/report-routes.ts:98` | n/a | create | adminOnly(system_admin) | - |
| PATCH | `/api/integrations/:id` | `server/report-routes.ts:110` | n/a | edit | adminOnly(system_admin) | - |
| GET | `/api/mail/counters` | `server/mail-routes.ts:67` | n/a | view | roles(system_admin,back_office) | no S1.2 department; mapped to Integrations, see question 2 |
| GET | `/api/mail/inbox/:id` | `server/mail-routes.ts:58` | n/a | view | mail(3 roles) | no S1.2 department; mapped to Integrations, see question 2 |

### 3.10 Reports (independent menu) - 2 routes

Sales and profitability, agency profitability, customer 360, demand analysis, supplier performance, service reports.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/reports/sales` | `server/report-routes.ts:66` | reports | view | supportManagers(3 roles + support session) | independent top-level menu |
| GET | `/api/reports/sales.csv` | `server/report-routes.ts:81` | reports | export | supportManagers(3 roles + support session) | independent top-level menu |

### 3.11 Management (independent menu) - 7 routes

Users, department permission templates, per-user permissions, platform settings, brand, AI Center, audit log.

| Method | Path | File:line | Module | Action | Roles | Note |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/audit` | `server/audit-read-routes.ts:31` | n/a | view | roles(system_admin,back_office) | S1.2b users and permission templates, audit log |
| GET | `/api/admin/platform-settings` | `server/admin-routes.ts:27` | n/a | view | roles(system_admin,back_office) | S1.2b users and permission templates, audit log |
| PUT | `/api/admin/platform-settings` | `server/admin-routes.ts:31` | n/a | edit | roles(system_admin) | S1.2b users and permission templates, audit log |
| GET | `/api/admin/users` | `server/admin-routes.ts:728` | n/a | view | managers(system_admin,back_office,master_agency) | S1.2b users and permission templates, audit log |
| POST | `/api/admin/users` | `server/admin-routes.ts:862` | n/a | create | roles(system_admin,master_agency) | S1.2b users and permission templates, audit log |
| GET | `/api/admin/users/:id` | `server/admin-routes.ts:717` | n/a | view | managers(system_admin,back_office,master_agency) | S1.2b users and permission templates, audit log |
| PATCH | `/api/admin/users/:id` | `server/admin-routes.ts:893` | n/a | edit | roles(system_admin,master_agency) | S1.2b users and permission templates, audit log |

## 4. Routes that must stay open to every operator

These five sit inside the 10 files and carry no department. They must never be gated by a department check,
because a user who cannot log in, read their own identity or change an expired password cannot reach any menu.

| Method | Path | File:line | Roles today | Rule |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | `server/app.ts:112` | public | open by definition |
| POST | `/api/auth/logout` | `server/app.ts:152` | any authenticated | open to every session |
| POST | `/api/auth/change-password` | `server/app.ts:162` | any authenticated | self-service, never department-gated |
| GET | `/api/auth/session` | `server/app.ts:182` | public | returns `authenticated: false`, leaks nothing |
| GET | `/api/me` | `server/app.ts:190` | any authenticated | own identity and language; the panel needs it before any menu exists |

Second-step login, 2FA settings and support mode are the same class even though they live outside the 10 files:

| Method | Path | File:line | Roles today | Rule |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/2fa/challenge` | `server/totp-routes.ts:26` | system_admin, back_office, master_agency | open; it is the second login step |
| POST | `/api/auth/2fa/enrol` | `server/totp-routes.ts:31` | any authenticated | open; forced enrolment (`server/app.ts:141`) |
| POST | `/api/auth/2fa/verify` | `server/totp-routes.ts:32` | any authenticated | open |
| POST | `/api/auth/2fa/recover` | `server/totp-routes.ts:38` | any authenticated | open; otherwise a lost phone is a lockout |
| POST | `/api/admin/users/:id/reset-password` | `server/password-reset-routes.ts:43` | system_admin, back_office | Management (section 3.11) |
| POST | `/api/operator/support-sessions` | `server/support-mode.ts:14` | system_admin, back_office | must stay open to the operator even when the viewed DMC has no package |

There is no public self-service forgot-password route at this base: only an operator or DMC reset
(`server/password-reset-routes.ts:43` and `:44`). If the pilot expects e-mail self-service, that is a gap, not a mapping question.

## 5. Out of scope: agency-side and machine routes

| Class | Routes | What they are |
| --- | ---: | --- |
| Agency (`requireAgency`, `roles("sub_agency")`) | 14 | DMC and sub-agency panel: `/api/agency/hotels`, `/api/agency/searches`, `/api/agency/bookings*`, `/api/agency/bookings/:id/voucher`, `/api/agency/bookings/:id/proforma`, `/api/dmc/credit-approvals*`, `/api/dmc/audit`, `/api/agency/audit` |
| DMC mail settings | 2 | `/api/mail/settings` GET and PUT are `master_agency` only |
| Mail provider webhooks | 2 | `/api/webhooks/mail/inbound` and `/:tenantKey`; svix or tenant-key signed, no user session |

A department check must not be added to these. The DMC panel has its own gate (`server/http.ts:104-142`).

## 6. Questions for Claude

1. **`/api/admin/users*` (3 routes) lands in Management** because S1.2 gives Management "kullanicilar" and "kullanici bazli izinler".
   But the same routes create DMC and sub-agency users, which S1.2 puts under Commercial (DMC management).
   Split them by `agencyId`, or keep one department?
2. **`/api/mail/*` (3 operator routes) has no department in S1.2.** I mapped it to Integrations because that department
   already holds supplier connections and query logs. Alternative: Commercial (CRM and communication). Which one?
3. **`/api/admin/hotels` (2 read-only routes under `/api/backoffice/`) and `/api/backoffice/hotels/:id/rooms`** are
   supporting lookups for the back-office booking screen. I mapped them to Reservations. If the intent is that
   Product & Contracts owns every hotel read, move them back.
4. **Special offers** (`/api/admin/special-offers*`, `/api/admin/hotels/:id/special-offers`) sit in Product & Contracts
   with rate plans. S1.2 mentions them nowhere. Confirm Product & Contracts rather than Distribution & Pricing.
5. **`/api/admin/publications*`** is the hotel-to-agency publication switch. I read it as Distribution & Pricing
   ("pazar yeri dagitimi"). `distribution-routes.ts` also owns seller/buyer rules. Same department, two modules?

## 7. Gaps this map exposes

| # | Gap | Evidence |
| --- | --- | --- |
| G1 | `OPERATOR_ACTIONS` has no `delete`, but 8 operator routes are `DELETE` | `OPERATOR_ACTIONS = view, create, edit, approve, export` (PR #985); 8 rows marked `edit*` in section 3 |
| G2 | `TOGGLE_GATED` lists `hr` and `benchmark`, neither is in `MODULES` | `server/permissions.ts:43` vs `:7`; no route can ever resolve those modules |
| G3 | Operations, Flight and HR have zero operator routes | section 2.2; Flight contracts and transfers live on PRs #551/#668/#369 |
| G4 | Query log is `system_admin` only, so a Reports or Integrations department member cannot read it | `server/query-log.ts:78` `roles("system_admin")` |
| G5 | `/api/admin/packages` is `system_admin` only, so Commercial cannot maintain the package x module matrix that S1.7 assigns to it | `server/admin-routes.ts:664`, `:679` |
| G6 | Audit log read is `roles("system_admin","back_office")` with no department gate, while Management owns it in S1.2 | `server/audit-read-routes.ts:31` |
| G7 | Three write routes exclude `back_office`: create DMC, create user, patch user | `server/admin-routes.ts:738`, `:862`, `:893` are `roles("system_admin","master_agency")`, while the matching GETs allow `back_office` |
| G8 | `managers` and `backoffice` admit `master_agency`, so 50 operator routes are also reachable by a DMC session | `server/admin-routes.ts:19`, `server/app.ts:1131` |

## 8. What #995 should do with this table

- Use the 83 operator rows as the coverage list. Each row needs one department, one module and the same action names
  that `OPERATOR_ACTIONS` uses, so the gate and the tests speak one vocabulary.
- The 5 always-open routes in section 4 and the 16 agency-side routes in section 5 must be excluded explicitly,
  otherwise a fail-closed gate locks the operator out of login or breaks the DMC panel.
- Answer the five questions in section 6 before writing the gate: three of them change more than one row.
