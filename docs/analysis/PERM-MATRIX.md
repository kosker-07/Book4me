# PERM-MATRIX — role × module × package × contract-service at base

Task: #857. Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.2 (line 16, test IDs line 43),
§S1.3 (line 45), §S1.6 (line 88, test IDs line 93). Code base: `claude/clever-thompson-awnwcc@86bb4331`.

Docs-only. Nothing in `server/` or `web/` was changed. Every claim below is a `file:line` at that base.

## 0. Answer in one paragraph

The resolver is correct and fail-closed. The **data it reads is not seeded**, so a fresh production
database opens no module for any DMC, and two modules the spec needs (`hr`, `benchmark`) have no module
name at all. Concretely: **no migration inserts a single `packages` row**, so every agency has
`package_id NULL` and `package_enabled = false` for all nine modules; the `master_agency` template has no
`agent` row (the documented DMC AI gate) and no `crm` row, so those two can never resolve even with a
package. Seeding the pilot DMC therefore needs four SQL blocks (§4), not one checkbox.

## 1. The resolver, exactly as it runs

`effectivePermission()` (`server/permissions.ts:24-31`) and `fromRow()` (`:56-63`) compute one AND:

```
in_contract  AND  package_enabled  AND  role_allows  AND  toggle  AND  NOT user_denied
```

| Input | Source | Missing value means |
| --- | --- | --- |
| `in_contract` | `agencies.contract_services` (`073_permission_engine.sql:7`) | false |
| `package_enabled` | `package_modules` row for `agencies.package_id` (`:25-30`) | false (`COALESCE(...,false)`, `permissions.ts:70`) |
| `role_allows` | `department_permissions(role, module)` (`:36-39`) | false (`EXISTS`, `permissions.ts:71`) |
| `user_denied` | `user_permissions.allowed` (`:49-54`) | only narrows, never widens (S1.6) |
| `toggle` | `agency_module_toggles` (`:10-16`) | open, except `TOGGLE_GATED` (`permissions.ts:43,59`) |

`MODULES` (`permissions.ts:7`) has **9** values: hotel, transfer, flight, tour, finance, reservations,
reports, agent, crm.

`TOGGLE_GATED` (`:43`) has **4**: flight, hr, benchmark, crm — and **`hr` and `benchmark` are not in
`MODULES`**. `moduleToggles()` (`server/admin-routes.ts:672-676`) rejects any key outside `MODULES`, so
those two strings are unreachable: no route can write such a toggle, and a toggle row for a
non-`MODULES` name would never be joined to a module in `PERMISSION_SQL` (`permissions.ts:66-75`).

Operator roles (`system_admin`, `back_office`) do not use this engine for their own menu: the gate is
exempt when the session has no `agencyId` (`server/http.ts:122`) and the resolver returns early for
them (`server/permissions.ts:100`). Operator screen protection is per-route `roles(...)`, which is what
S1-011 asserts; the matrix below is the **DMC** matrix.

## 2. Table A — role × module, seeded vs spec

Seed is the only `INSERT INTO department_permissions` in `server/migrations`:
`073_permission_engine.sql:42-46`. Later migrations do **not** add rows (`grep -rn "INSERT INTO
department_permissions" server/` hits `073` plus test fixtures only).

| Role | Seeded modules | Missing vs spec | Effect at base |
| --- | --- | --- | --- |
| `master_agency` (DMC) | hotel, transfer, flight, tour, finance, reservations, reports (7) | **agent**, **crm**, hr, benchmark | AI Center and CRM cannot open for any DMC user, whatever the package says |
| `sub_agency` | hotel, reservations (2) | reports, agent, crm | sub-agency sees search + booking only |
| `system_admin` | none (platform-wide, bypass) | n/a | per-route `roles()` |
| `back_office` | none (platform-wide, bypass) | n/a | per-route `roles()` |

Mismatches, with the spec line they break:

| # | Mismatch | Evidence | Spec |
| --- | --- | --- | --- |
| A1 | `agent` is the documented DMC AI gate (`101_ai_agent_4desk.sql:3`: "The DMC package gate is the `agent` module") but `master_agency` has no `agent` row, so `role_allows = false` regardless | `073_permission_engine.sql:42-46`, `permissions.ts:71` | §S1.2 Management "AI Merkezi (…)" |
| A2 | `crm` has no `master_agency` row; the CRM tests insert it themselves (`crm2-pipeline.test.ts:71`, `crm3-reminders.test.ts:66`), so CI is green while production cannot resolve CRM | same | §S1.2 Commercial "CRM — müşteri 360" |
| A3 | `hr` and `benchmark` are toggle-gated but absent from `MODULES` | `permissions.ts:7,43` | §S1.2 HR department; §S1.2 D&P "fiyat benchmark … DMC bazında yetki — S1.13" |
| A4 | `sub_agency` has no `reports` row | `073:45` | §S1.3 sub-agency sees its own products; reports need a decision, not a fix (see §5 F4) |
| A5 | The DMC panel of §S1.3 lists Operations (transfer/tour/guide); `sub_agency` has neither `transfer` nor `tour` | `073:45` | §S1.3 line 50 — correct by design for a sub-agency, but it means "Operations" never renders for one |

## 3. Table B — packages at base

`packages` and `package_modules` are created at `073_permission_engine.sql:19-30`. **No migration seeds a
row in either table.** The only writers in the repo are tests
(`f2-package-matrix.integration.test.ts:44,60,90`, `s1-011-013-module-gate.integration.test.ts:63,66`,
`ai-agent-4desk.test.ts:46,53`, `ai-agent-4scout.test.ts:35,42`, `dmc-onboarding.integration.test.ts:36`,
`dmc-signatures.integration.test.ts:55`, `dmc-contract.integration.test.ts:54`,
`dmc-brand-domain.integration.test.ts:82`, `crm2/crm3`, `booking-note.ts:22-23`,
`f1-session-revocation.integration.test.ts:25-26`, `s1-024-flight-gate.integration.test.ts:29,54`).

| Fact | Consequence |
| --- | --- |
| `GET /api/admin/packages` returns `[]` on a fresh DB (`admin-routes.ts:664`) | operator sees an empty matrix |
| There is **no** `POST /api/admin/packages` — only `PUT /api/admin/packages/:id/modules` (`:679`) | a package can only be created by SQL today |
| No `web/` caller for `admin/packages` (`grep -c` = 0 in `web/*.js`) | the S1.6 matrix has no screen, only the API |
| `agencies.package_id` is nullable (`073:32`) | an agency without a package opens nothing |

Spec §S1.6 asks for rows = module, columns = package, cells = checkbox, and instant effect on every DMC
in that package. The server half exists (`:679` writes, `permissions.ts:70` reads per request). The
catalogue half (create/rename a package, matrix screen) does not.

## 4. Table C — what the pilot DMC needs for S01–S10

Scenarios S01–S10 (`docs/analysis/PILOT-ACCEPT.md`, #760) need: search (`hotel`), booking (`reservations`),
contract + documents, and finance; the AI scenarios also need the DMC AI Center (`agent`).

Order matters: contract services (`073:7`) must exist before the package is written, and the package before the
agency row is updated. Run as one transaction.

```sql
BEGIN;
-- 1. contract services granted to the pilot DMC (S1.5 step 2, 073:7)
UPDATE agencies SET contract_services = ARRAY['hotel','transfer','tour','flight','finance','reservations']
 WHERE name = 'Pilot DMC';

-- 2. the package and its modules (S1.6); `agent` is the DMC AI gate (101_ai_agent_4desk.sql:3)
INSERT INTO packages(name) VALUES ('Pilot V1') RETURNING id;   -- take the id below
INSERT INTO package_modules(package_id, module, enabled) VALUES
  (:pkg,'hotel',true), (:pkg,'transfer',true), (:pkg,'flight',true), (:pkg,'tour',true),
  (:pkg,'finance',true), (:pkg,'reservations',true), (:pkg,'reports',true),
  (:pkg,'agent',true), (:pkg,'crm',false);           -- crm is post-V1
UPDATE agencies SET package_id = :pkg WHERE name = 'Pilot DMC';

-- 3. the rows that today exist for nobody (F1/F2)
INSERT INTO department_permissions(role, module) VALUES ('master_agency','agent')
ON CONFLICT DO NOTHING;

-- 4. per-agency toggles (S1-013: Flight and CRM default off)
INSERT INTO agency_module_toggles(agency_id, module, enabled)
SELECT a.id, m, false FROM agencies a, unnest(ARRAY['flight','crm']) m
 WHERE a.name = 'Pilot DMC'
ON CONFLICT (agency_id, module) DO UPDATE SET enabled = EXCLUDED.enabled;
COMMIT;
```

JSON body for the plan route #855 is to build (`PUT /api/admin/agencies/:id/plan` does **not** exist at
base; `grep -rn "agencies/:id/plan" server/` = 0):

```json
{
  "contractServices": ["hotel","transfer","tour","flight","finance","reservations"],
  "package": { "name": "Pilot V1",
    "modules": { "hotel": true, "transfer": true, "flight": true, "tour": true,
                 "finance": true, "reservations": true, "reports": true,
                 "agent": true, "crm": false } },
  "departmentPermissionsAdd": [ { "role": "master_agency", "module": "agent" } ],
  "agencyToggles": { "flight": false, "crm": false }
}
```

Path A, if #855 is not merged before staging load: run the SQL above. Path B: `PUT` the modules first and
the services in the same request, or a DMC ends up with a package whose modules the contract does not
grant (`in_contract` false wins over everything).

## 5. Gap list with proposed fixes

| # | Fix | Where | Owner |
| --- | --- | --- | --- |
| F1 | Add `('master_agency','agent')` to the `department_permissions` seed | new migration | Jarvis-D |
| F2 | Add `('master_agency','crm')` the same way, or state in the spec that CRM ships as a package-only add-on with its own role row | new migration / spec | Jarvis-D + Claude |
| F3 | Add `hr` and `benchmark` to `MODULES`, or remove them from `TOGGLE_GATED` and record that HR/benchmark have no module yet | `server/permissions.ts:7,43` | Jarvis-D |
| F4 | Decide `sub_agency.reports`: add the row or state in §S1.3 that a sub-agency has no reports | seed / spec | Claude |
| F5 | Seed at least one `packages` row per contract tier, or add `POST /api/admin/packages` | migration / `admin-routes.ts` | Jarvis-D |
| F6 | Build the S1.6 matrix screen (`web/`); the API exists, the screen does not | `web/` | Claude-PC |

No fix is applied here. F1 and F5 are one migration each and unblock the pilot DMC immediately.

## 6. Verification notes

- Read from base `86bb4331`, not from a branch. `git diff --stat 86bb4331..origin/claude/clever-thompson-awnwcc -- server/permissions.ts server/migrations/073_permission_engine.sql` is empty.
- Seed inventory: `grep -rn "INSERT INTO department_permissions\|INSERT INTO packages\|INSERT INTO package_modules" server/` — the only non-test hit is `073:42` and `admin-routes.ts:685` (runtime write, not a seed).
- Module list cross-check: `MODULES` 9, `TOGGLE_GATED` 4, intersection 2 (`flight`, `crm`).
- `hr`/`benchmark` absence confirmed by `grep -n "hr\b\|benchmark" server/permissions.ts` — both appear only on line 43.
- Matrix tests exist and pass by seeding their own rows: `f2-package-matrix.integration.test.ts`,
  `s1-011-013-module-gate.integration.test.ts`. Green CI therefore proves the resolver, not the seed data.
- Not run: no database in this lane, so the counts above are static, not query results.
