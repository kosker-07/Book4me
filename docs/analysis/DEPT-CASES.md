# DEPT-CASES — S1.2b operator department x template x per-user override

Task: #1183 (SERHAT, analysis only). Branch `docs/dept-cases`, base `claude/clever-thompson-awnwcc` @ `ae098cda`.
Spec: S1.2b at `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:45-57`; test ids `:57`.
Code measured: PR **#985** `feature/ops-dept-1-permissions` @ `f161c605` (6 tests) and PR **#1046**
`feature/ops-dept-2-gates` @ `4aea8390` (11 tests, built on #985, deletes
`server/operator-department-routes.ts` and folds its routes into `admin-routes.ts`).
Nothing of S1.2b is on base: no `operator_departments` table, no `requireDepartment`.

## 1. The model, as the two PRs implement it

1. **Membership** — `operator_user_departments (user_id, department)`. A user may hold several
   departments; `owner` / `system_admin` bypass the table entirely. A new operator user needs at least
   one department (test `S1-018` third case, `#985:194`).
2. **Template** — `operator_departments (department, module, action, allowed)` with
   `action IN ('view','create','edit','approve','export')` (`156_operator_departments.sql:25`). The seed
   grants all five actions for 11 departments x one module each (`:31-45`): product-contracts/hotel,
   distribution-pricing/distribution, reservations/reservations, operations/operations, flight/flight,
   finance/finance, commercial/commercial, hr/hr, integrations/integrations, reports/reports,
   management/management. Management narrows a row by writing `allowed=false`.
3. **Per-user override** — `operator_user_permissions (user_id, department, module, action, allowed)`
   (`:25-29`). `allowed=true` adds an action inside a department the user already holds; `allowed=false`
   removes one. Both in one table, so "removal wins" is a resolution order, not a second table.
4. **Effective permission** — spec `:47`: contract scope ∩ package ∩ operator key ∩
   ((template ∪ grants) − revocations). A grant can widen the template but cannot widen contract,
   package or the S1.7 operator key.
5. **Enforcement** — `requireDepartment(dept, module, action)` per route (`#1046`). Menu hidden is not
   enough: the API refuses too, the permission is read per request (no session cache), and a foreign
   record keeps the S1.1 404 equivalence (`:48`).
6. **Audit** — membership, template and override writes all land in the audit log with before/after
   (`:49`, `S1-017`).
7. **DMC side** — a DMC uses the same model with S1.3 departments and never sees the operator structure
   (`:51`, `S1.2b` item 6).

Gated keys actually present on `#1046`: product-contracts|hotel (view 11, edit 13, create 10 call
sites), distribution-pricing|distribution (8), reservations|reservations (view 3, edit 4, export 2),
commercial|commercial (view 2, edit 4, approve 2, create 1), integrations|integrations|view (3),
finance|finance (2, no action = any), reports|reports (view 1, export 1), management|management (2).
`operations`, `flight` and `hr` have a seeded template row but **no gated route anywhere** in the two PRs.

## 2. Case table (28 rows)

`Expected` = what a correct implementation answers. `Pin` = the test in PR #985 / #1046 that asserts the
row today; `-` = no test (see §3).

| # | User | Departments | Template | Per-user override | Area | Expected | Spec | Pin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | owner (`kosker`) | none | full | none | every operator screen + API | allow | :46 | `#985` seeds owner bypass (fixture) |
| 2 | `system_admin` | none | full | none | every operator screen + API | allow | :46 | - |
| 3 | A: finance only | finance | all 5 | none | `GET /api/finance/ledger` | 200 | :46 | `#985:72` (S1-014) |
| 4 | A | finance | all 5 | none | reservations board API | 403 | :46 | `#985:72` |
| 5 | A | finance | all 5 | none | sidebar | only Finance (+ Reports/Management if held) | :48 | `#985:72` asserts `/api/me` lists one |
| 6 | A | finance | all 5 | none | reports CSV | 403 (no reports department) | :46 | `#985:72` |
| 7 | B: finance + reservations | both | all 5 | none | finance ledger and reservations board | both 200 (union of memberships) | :46 | - |
| 8 | B | both | all 5 | revoke reservations\|reservations\|view | reservations board | 403 — revocation wins | :47 | `#985:97` (S1-016) |
| 9 | A | finance | all 5 | grant product-contracts\|hotel\|create | `POST /api/contracts` | 403 — grant cannot open a department the user does not hold | :47 | - (nearest: `#1046:378` restores inside a held department) |
| 10 | A | finance | all 5 | grant finance\|finance\|export | finance export | 200 | :47 | - |
| 11 | C: no department row, created after S1.2b | none | all 5 | none | `/api/me`, any gated API | 0 departments, every gated API 403 | :53 | `#985:194` (creation needs a department), `#985:166` |
| 12 | D: backfilled user (existed before S1.2b) | all 11 | all 5 | none | any operator API | allow until management narrows it | `156:50-70` | - |
| 13 | A | finance | template `finance\|finance\|view = false` | none | finance ledger | 403 — template narrowed by Management | :46 | - |
| 14 | A | finance | department row `disabled_at` set | none | finance ledger | 403 even though member | :46 | `#1046:394` |
| 15 | E: integrations | integrations | all 5 | none | `GET /api/admin/query-log` | 200 under integrations\|integrations\|view | :46 | - (route is `system_admin` only at base, see G3) |
| 16 | F: reports, view only | reports | view + export | revoke reports\|reports\|export | `GET /api/reports/sales.csv` | 403 — export is a distinct action | :46 | - |
| 17 | F | reports | view + export | none | same CSV | 200 | :46 | - |
| 18 | G: commercial, view only | commercial | all 5 | revoke commercial\|commercial\|approve | approve endpoint | 403 | :46 | - |
| 19 | G with approve | commercial | all 5 | none | approve endpoint | 200 | :46 | - |
| 20 | H: product-contracts, edit + view | product-contracts | all 5 | revoke hotel\|create | `POST /api/contracts` | 403; `PUT /api/contracts/:id` still 200 | :46 | - |
| 21 | A | finance | all 5 | grant added, then read again in the same session | finance ledger | new value applies on the next request (no session cache) | :48 | - |
| 22 | A | finance | all 5 | revoke added mid-session | finance ledger | 403 on the next request, same session | :48 | - |
| 23 | Management user | management | all 5 | none | `PATCH` membership / template / override | 200 and one audit row each with before/after | :49 | `#985:118` (S1-017) |
| 24 | Management user | management | all 5 | none | Audit log screen | rows visible, filterable | :49 | screen missing in `web/`, see G4 |
| 25 | I: reservations, foreign booking id | reservations | all 5 | none | `GET /api/bookings/<other agency id>` | 404, not 403 | :48 | `#985:149` (S1-018) |
| 26 | J: DMC `master_agency` | - | - | - | operator department admin | 404/403, structure not visible | :51 | - |
| 27 | K: DMC `sub_agency` | - | - | - | operator department admin | 404/403 | :51 | - |
| 28 | L: operations / flight / hr member | one of the three | all 5 | none | transfer ops, flight, HR screens | unreachable: no gated route exists | :46 | - (see G1) |

## 3. What the two test files already pin, and what is missing

Pinned today (17 tests over the two branches):

- `#985` (6): S1-014 finance-only user, `/api/me` one department (`:72`); S1-016 template + override
  with revocation winning (`:97`); S1-017 audit before/after (`:118`); S1-018 unauthorised department +
  S1.1 404 equivalence (`:149`), no membership and write-route gating (`:166`), new user needs a
  department (`:194`).
- `#1046` (11): the same four ids at the new head (150, 175, 196, 227, 244, 272) plus `/api/admin/users`
  split by target user (336), revoke on the exact key wins (360), grant restores inside a held
  department (378), disabled department refuses its members (394), no audit rows for a refused access
  (401).

Missing tests, to hand to Serhat-2 (each is one `test(...)` in
`tests/server/s1-2b-operator-departments.integration.test.ts`):

1. User in two departments gets the union (row 7).
2. A grant cannot open a department the user does not hold (row 9).
3. A grant on a permission the user already has is a no-op, not a duplicate row (row 10, `INSERT ... ON CONFLICT`).
4. Backfilled user keeps all 11 departments until narrowed (row 12) — `156:50-70` is untested.
5. Template narrowed to `allowed=false` refuses a member (row 13) — only the whole-department
   `disabled_at` case is covered.
6. Query log under `integrations|integrations|view` (row 15) — needs G3 fixed first.
7. `export` is distinct from `view` on reports (rows 16/17).
8. `approve` is distinct from `edit` on commercial (rows 18/19).
9. `create` refused while `edit` allowed on contracts (row 20).
10. No session cache: a revoke applies on the next request in the same session (rows 21/22).
11. DMC (`master_agency`, `sub_agency`) cannot reach the operator structure (rows 26/27).
12. `operations`, `flight`, `hr` membership has no reachable route (row 28) — assert the 404/403 shape
    once those routes land, and until then assert the menu entry opens a "coming soon" screen.

## 4. Gaps found while building the table

| # | Gap | Evidence | Consequence |
| --- | --- | --- | --- |
| G1 | `operations`, `flight`, `hr` are seeded with all five actions but no route is gated with them | `156:31-45` vs the `requireDepartment` call sites on `#1046`: no `operations`, `flight`, `hr` key | those three menus are permission-true and feature-empty; a member can be granted a department that does nothing |
| G2 | Department module names do not intersect the S1.7 module list except flight/finance/reservations/reports | `server/permissions.ts:7` `MODULES` = hotel, transfer, flight, tour, finance, reservations, reports, agent, crm vs `distribution`, `operations`, `hr`, `integrations`, `management`, `commercial` | two vocabularies in one engine; a department key cannot be expressed as a package module, so the intersection in spec `:47` has to be computed by hand per department |
| G3 | Query log still `system_admin` only | `server/query-log.ts:78` `roles("system_admin")`, unchanged by `#1046` | the menu puts it under Integrations (owner order 2026-11-25) but a `back_office` integrations member still gets 403 |
| G4 | No audit-log screen in `web/` | `grep -c audit web/app.js` = 0 at base; `GET /api/admin/audit` exists (`audit-read-routes.ts:31`, gated `management\|management\|view`) | S1-017 is provable by API only; the spec asks for the screen |
| G5 | `user_permissions` (S1.7) is written by no route, only seeded at auth | unchanged by both PRs | an operator cannot grant the S1.7 key from the admin API, so the outermost factor of spec `:47` is fixed at provisioning time |

None of these were fixed here: this lane is analysis only. G1-G4 need code tasks; G5 is the S1.7 owner.

## 5. Reading order for the reviewer

1. Spec `:45-57`.
2. `156_operator_departments.sql:25-70` (tables, seed, backfill).
3. `requireDepartment` in `server/admin-routes.ts` on `#1046` plus one gated route per department.
4. `tests/server/s1-2b-operator-departments.integration.test.ts` on `#985` (6) and `#1046` (11).
5. This table: rows 7, 9, 12-14, 16-22 are the ones no test covers yet.

Verified on 2026-11-27 against `#985` @ `f161c605` and `#1046` @ `4aea8390`; neither branch is merged, so
no row describes base behaviour.
