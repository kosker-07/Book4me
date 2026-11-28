# OPS-DEPT-READ-CASES — operator department read gates (#995), case table

Task #1390. Non-code: analysis only. Base `165858b8` (`claude/clever-thompson-awnwcc`), measured
against PR #1046 `feature/ops-dept-2-gates` @ `d1921e78` (stacked on PR #985
`feature/ops-dept-1-permissions` @ `06eb4ba8`). Neither PR is on base: `git ls-tree -r
origin/claude/clever-thompson-awnwcc server` has no `operator-departments.ts`,
`operator-department-routes.ts` or `156_operator_departments.sql`.

Re-anchored 2026-11-28 on that base. The first measurement was taken at `84775839` / `ed349cbf`
with base `238ed47f`. The base then took CSV/PDF export (`server/export.ts`, PR #920), which moved
four of the files cited below: `server/app.ts` (first back-office route 1238 -> 1241, later routes
+5), `server/report-routes.ts` (sales 67 -> 70, `sales.csv` 82 -> 88, integrations
95/99/111 -> 101/105/117), `server/finance-routes.ts` (ledger 34 -> 37, balances 54 -> 65) and
`server/audit-read-routes.ts` (audit 32 -> 40). Every line number in this document is the
`d1921e78` value. `admin-routes.ts`, `contract-routes.ts`, `contract-import-routes.ts`,
`distribution-routes.ts`, `crm-routes.ts`, `operator-departments.ts` and the 156 migration did not
move.

Spec clause: S1.2b (department model, spec `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
line 45) with test IDs S1-014, S1-016, S1-017, S1-018 (ID line 50).

Gaps marked **GAP-n** are code or test gaps found while building this table. They are for the
Claude-PC / code lane; this document changes no code.

---

## 1. The gate itself (read this before the tables)

`requireDepartment(department, module, action = "view")` —
`server/operator-departments.ts:76-87` on #1046:

| line | behaviour |
|---|---|
| `:79` | no `req.auth` -> `403 FORBIDDEN` |
| `:80` | `system_admin` -> `next()`, never restricted |
| `:81` | role is not `back_office` -> `next()`: DMC roles (`master_agency`, `sub_agency`) and `agent` are governed by tenant + module rules, **not** by operator departments |
| `:82` | `loadOperatorAccess(req.auth.sub)` on every request (S1-053: no session cache) |
| `:83-84` | `canOperator(...)` false -> `403 {"error":"DEPARTMENT_FORBIDDEN","department":"<dept>"}` |

`canOperator` (`:37-42`) is fail-closed in three steps:

1. `!access.departments.includes(department)` -> false. **No membership row means no department**
   (migration 156 backfills every existing `back_office` user, `156_operator_departments.sql:53-70`).
2. a per-user revocation for the exact `(department, module, action)` key -> false. Revocation wins.
3. template ∪ per-user grant for that key, else false.

So a `back_office` user can hold `finance` and be refused `/api/backoffice/bookings` in the same
session: the department gate is per department, not a global "operator can read" flag.

`/api/me` (`server/app.ts:194-208` on #1046) reports the same source of truth:
`system_admin` gets all eleven `OPERATOR_DEPARTMENTS` and all `MODULES`; `back_office` gets
`access.departments` and `visibleOperatorModules(access)`; every other role gets two empty arrays.
`visibleOperatorModules` (`operator-departments.ts:47-55`) is the set of modules whose `view`
action resolves, so a department with a revocation on `view` hides its module from `/api/me` even
when the template grants it.

`/api/admin/users*` uses a second gate, `requireUserDepartment`
(`server/admin-routes.ts:43-56`), because the department depends on the **target** user:
`targetDepartment` (`:32-41`) answers `management` when the target has no agency and `commercial`
when the target belongs to an agency (`SELECT type FROM agencies` — any agency row, see GAP-6).
A `back_office` caller is checked against that department; `system_admin` and `master_agency` pass.

---

## 2. Route -> department -> module -> action map

Every call site on PR #1046 `d1921e78`, grouped by department. `action` is the third
`requireDepartment` argument (default `view`).

### product-contracts — module `hotel`

| route | action | source |
|---|---|---|
| `GET /api/admin/hotels` | view | `admin-routes.ts:130` |
| `POST /api/admin/hotels` | create | `:159` |
| `GET /api/admin/hotels/:id` | view | `:175` |
| `DELETE /api/admin/hotels/:id` | edit | `:200` |
| `PATCH /api/admin/hotels/:id` | edit | `:239` |
| `POST /api/admin/hotels/:id/rooms` | create | `:257` |
| `DELETE /api/admin/rooms/:id` | edit | `:271` |
| `PATCH /api/admin/rooms/:id` | edit | `:290` |
| `POST /api/admin/rooms/:id/rate-plans` | create | `:308` |
| `DELETE /api/admin/rate-plans/:id` | edit | `:338` |
| `PATCH /api/admin/rate-plans/:id` | edit | `:353` |
| `GET /api/admin/hotels/:id/special-offers` | view | `:435` |
| `POST /api/admin/hotels/:id/special-offers` | create | `:442` |
| `PATCH /api/admin/special-offers/:id` | edit | `:466` |
| `DELETE /api/admin/special-offers/:id` | edit | `:487` |
| `PUT /api/admin/rate-plans/:id/calendar` | edit | `:499` |
| `GET /api/admin/rate-plans/:id/calendar` | view | `:581` |
| `POST /api/admin/hotels/:id/contracts` | create | `contract-routes.ts:45` |
| `GET /api/admin/hotels/:id/contracts` | view | `:65` |
| `GET /api/admin/contracts/:id` | view | `:75` |
| `PATCH /api/admin/contracts/:id` | edit | `:85` |
| `POST /api/admin/contracts/:id/rate-plans` | create | `:110` |
| `POST /api/admin/contracts/:id/nationality-rules` | create | `:137` |
| `DELETE /api/admin/nationality-rules/:id` | edit | `:158` |
| `GET /api/admin/contracts/:id/eligibility` | view | `:170` |
| `POST /api/admin/market-groups` | create | `:182` |
| `PUT /api/admin/market-groups/:id/countries` | edit | `:195` |
| `GET /api/admin/market-groups` | view | `:209` |
| `GET /api/admin/currencies` | view | `:217` |
| `GET /api/admin/fx-rates` | view | `:235` |
| `POST /api/admin/fx-rates` | create | `:245` |
| `POST /api/contracts/import/preview` | create | `contract-import-routes.ts:34` |
| `GET /api/contracts/imports` | view | `:62` |
| `POST /api/contracts/import/:id/confirm` | edit | `:70` |

### distribution-pricing — module `distribution`

| route | action | source |
|---|---|---|
| `POST /api/admin/publications` | create | `admin-routes.ts:670` |
| `DELETE /api/admin/publications/:id` | edit | `:722` |
| `PATCH /api/admin/publications/:id` | edit | `:738` |
| `GET /api/admin/publication-agencies` | view | `:793` |
| `GET /api/admin/distribution-rules` | view | `distribution-routes.ts:39` |
| `POST /api/admin/distribution-rules` | create | `:44` |
| `PATCH /api/admin/distribution-rules/:id` | edit | `:87` |
| `DELETE /api/admin/distribution-rules/:id` | edit | `:128` |

### reservations — module `reservations`

| route | action | source |
|---|---|---|
| `GET /api/backoffice/bookings` | view | `app.ts:1241` |
| `GET /api/backoffice/bookings/:id` | view | `:1260` |
| `GET /api/backoffice/hotels` | view | `:1269` |
| `GET /api/backoffice/hotels/:id/rooms` | view | `:1283` |
| `PATCH /api/backoffice/bookings/:id/status` | edit | `:1308` |
| `PATCH /api/backoffice/bookings/:id/note` | edit | `:1330` |
| `POST /api/backoffice/bookings/:id/interventions` | edit | `:1470` |
| `GET /api/backoffice/bookings/:id/voucher` | export | `:1548` |
| `GET /api/backoffice/bookings/:id/proforma` | export | `:1640` |
| `POST /api/backoffice/bookings/:id/proforma/reissue` | edit | `:1645` |
| `GET /api/backoffice/bookings/:id/proformas` | view | `:1653` |

### commercial — module `commercial`

| route | action | source |
|---|---|---|
| `GET /api/admin/agencies` | view | `admin-routes.ts:865` |
| `PUT /api/admin/agencies/:id/modules` | edit | `:914` |
| `GET /api/admin/agencies/:id` | view | `:929` |
| `PATCH /api/admin/agencies/:id` | edit | `:983` |
| `POST /api/admin/agencies/:id/suspend` | approve | `:1052` |
| `POST /api/admin/agencies/:id/resume` | approve | `:1077` |
| `GET /api/crm/reminder-rules` | view | `crm-routes.ts:33` |
| `POST /api/crm/reminder-rules` | create | `:41` |
| `PUT /api/crm/reminder-rules/:id` | edit | `:64` |
| `DELETE /api/crm/reminder-rules/:id` | edit | `:94` |

### management — module `management`

| route | action | source |
|---|---|---|
| `GET /api/admin/platform-settings` | view | `admin-routes.ts:57` |
| `PUT /api/admin/platform-settings` | — | see GAP-1 |
| `GET /api/admin/users/:id` | view (target-dependent) | `:934` via `requireUserDepartment` |
| `GET /api/admin/users` | view (target-dependent) | `:945` |
| `PATCH /api/admin/users/:id` | edit (target-dependent) | `:1141` |
| `POST /api/admin/users` | — | see GAP-2 |
| `GET /api/admin/audit` | view | `audit-read-routes.ts:40` |

### integrations — module `integrations`

| route | action | source |
|---|---|---|
| `GET /api/mail/outbox`, `GET /api/mail/inbox` | view | `mail-routes.ts:46-56` (one loop, two paths) |
| `GET /api/mail/inbox/:id` | view | `:59` |
| `GET /api/mail/counters` | view | `:68` (also `roles("system_admin","back_office")` explicitly) |
| `GET` / `PUT /api/mail/settings` | — | `:82`/`:87`, `dmcOnly` (master_agency) — not an operator route |
| `GET /api/integrations`, `POST /api/integrations`, `PATCH /api/integrations/:id` | — | see GAP-3 |

### reports — module `reports`

| route | action | source |
|---|---|---|
| `GET /api/reports/sales` | view | `report-routes.ts:70` |
| `GET /api/reports/sales.csv` | export | `:88` |

### finance — module `finance`

| route | action | source |
|---|---|---|
| `GET /api/finance/ledger` | view (default) | `finance-routes.ts:37` |
| `GET /api/finance/balances` | view (default) | `:65` |

### operations / flight / hr — seeded, no gated route

Migration 156 seeds all five actions for `operations`, `flight` and `hr`
(`156_operator_departments.sql:38-42` cross-joined with `:47`), and `requireDepartment` accepts
them, but PR #1046 gates **no** route with those three departments. A member of `hr` therefore
sees the department in `/api/me` and reaches nothing extra. Transfer, tour-ops and flight routes
live only on `feature/trf-sale-1` / `feature/trf-ops-1` / `feature/tour-ops-1`, and none of them
imports `requireDepartment`.

---

## 3. Route group × caller role matrix (read side)

`Y` = reaches the handler, `403` = `DEPARTMENT_FORBIDDEN` unless a member of the owning
department, `404` = handler answers not-found, `n/a` = role gate refuses first.

| route group | system_admin | back_office (member) | back_office (not a member) | master_agency | sub_agency |
|---|---|---|---|---|---|
| `/api/backoffice/*` | Y | Y | 403 reservations | Y | n/a (`backoffice` = system_admin/back_office/master_agency) |
| `/api/admin/hotels*`, contracts, market-groups | Y | Y | 403 product-contracts | Y (`managers`) | n/a |
| `/api/admin/publications*`, distribution-rules | Y | Y | 403 distribution-pricing | Y (`operators` / `managers`) | n/a |
| `/api/admin/agencies*` | Y | Y | 403 commercial | Y (`managers` for GET/PATCH; `supportManagers` includes master) | n/a |
| `/api/admin/platform-settings` (GET) | Y | Y | 403 management | n/a (`roles` = system_admin, back_office) | n/a |
| `/api/admin/audit` | Y | Y | 403 management | n/a (`roles` = system_admin, back_office) | n/a |
| `/api/admin/users*` | Y | Y (department of the target) | 403 management or commercial | PATCH only (`roles` = system_admin, master_agency) | n/a |
| `/api/mail/*` | Y | Y | 403 integrations | Y (`MAIL_ROLES`) | n/a |
| `/api/reports/sales*` | Y | Y | 403 reports | Y (`supportManagers`) | n/a |
| `/api/finance/ledger`, `/api/finance/balances` | Y | Y | 403 finance | Y (`managers`) | n/a |
| `/api/crm/reminder-rules*` | Y | Y, then `CRM_NOT_ENABLED` | 403 commercial | Y, then `CRM_NOT_ENABLED` unless the module resolves | n/a |
| `/api/admin/operator/departments*`, `/api/admin/operator/users/*` | Y | n/a (`operatorAdmins` = system_admin) | n/a | n/a | n/a |
| `/api/dmc/credit-approvals*` | Y | Y (`creditApprovers`) | — no department gate | Y | n/a |
| `/api/agency/*` | search only | n/a | n/a | n/a | Y (`requireAgency`) |

Two rows deserve a note:

- **CRM**: `crm-routes.ts` runs `requireDepartment("commercial", "commercial", …)` **before**
  `requireCrmModule` (`:24-28`). So a `back_office` user outside commercial is refused with
  `DEPARTMENT_FORBIDDEN` (no module lookup), and a commercial member is then refused with
  `CRM_NOT_ENABLED` — the department gate has no way to open CRM by itself.
- **`/api/dmc/credit-approvals`** (`app.ts:1024/1036/1072`, `creditApprovers =
  system_admin, back_office, master_agency`) carries **no** department gate. A `back_office`
  user with no departments at all can list and decide DMC credit approvals. That is the single
  clearest exception in the read surface: money-moving read+write with no department check.
  See GAP-4.

- **Export does not widen the gate.** Base added `?format=csv|pdf` to `/api/admin/audit`,
  `/api/reports/sales`, `/api/finance/ledger` and `/api/finance/balances` (`server/export.ts`,
  PR #920). `requireDepartment` runs before the export branch in all four, so a file request is
  refused exactly like the screen — same department, same `reports/export` action on `sales.csv`
  — with `403 DEPARTMENT_FORBIDDEN` instead of a download.

---

## 4. Test coverage per row

Test file: `tests/server/s1-2b-operator-departments.integration.test.ts` — **6 test blocks on #985**
(212 lines, `:72`, `:97`, `:118`, `:149`, `:166`, `:194`). On PR #1046 the same file is 409 lines with
**13 test blocks**: `:150`, `:175`, `:196`, `:227`, `:244`, `:272`, `:336`, `:360`, `:378`, `:394`,
`:401`, plus two blocks that are generated inside a `for` loop — `:302` runs seven times (one member
department each) and `:326` runs four times (`operations`, `flight`, `finance`, `hr`). Runtime count
is therefore 11 + 7 + 4 = 22 tests. Every block carries `{ skip }` in its options object, evaluated
at file load, so without `DATABASE_URL` the whole suite reports skipped and a green pipeline run says
nothing about S1.2b.

| row / claim | covered by | status |
|---|---|---|
| `system_admin` bypasses every department gate | `:167-173` (200 on `/api/backoffice/bookings` and `/api/admin/agencies`), `:301-324` (every route, `assert.notEqual ... DEPARTMENT_FORBIDDEN`) | PASS |
| no membership row = no department | `:244-260` (`departments: []`, `modules: []`, 403 on bookings/balances/agencies) | PASS |
| `back_office` non-member -> 403 `DEPARTMENT_FORBIDDEN` naming the owning department | `:301-323` loop over `ROUTES` (`:70-118`, 33 routes) for owner member, HR outsider, department-less outsider | PASS |
| product-contracts reads/writes | `ROUTES["product-contracts"]` 7 rows (`:71-78`), `:360-377` (view revocation leaves `create` open), `:378-392` (per-user grant) | PARTIAL (7 of 34) |
| distribution-pricing | `ROUTES["distribution-pricing"]` 6 rows (`:93-100`) | PARTIAL (6 of 8) |
| reservations | `ROUTES["reservations"]` 5 rows (`:101-106`); `:244-260` covers status/note/interventions/reissue writes | PARTIAL (5 of 11) |
| commercial | `ROUTES["commercial"]` 5 rows (`:80-85`); `:261-265` suspend is commercial+approve, refused to Finance | PARTIAL (5 of 10) |
| management | `ROUTES["management"]` 4 rows (`:87-91`), `:336-357` (target split), `:401-409` (refused request writes no audit row) | PARTIAL (4 of 7) |
| integrations | `ROUTES["integrations"]` 4 rows (`:108-112`) | PASS (4 of 4) |
| reports | `ROUTES["reports"]` 2 rows (`:114-116`), `:394-399` (department disabled refuses members) | PASS (2 of 2) |
| finance `ledger` + `balances` | `:236-238` (403 to a reservist), `:255` (403 to the department-less user), `:159` (member 200), `:288-289` (new user: `ledger` 200 / `bookings` 403) | PASS (2 of 2) |
| a revocation wins over the template | `:175-194` (unit + API re-read), `:360-377` | PASS |
| a department disabled by management refuses its own members | `:394-399` | PASS |
| a refused request never reaches the handler | `:401-409` (audit row count unchanged) | PASS |
| `operations` / `flight` / `hr` member refused every gated route | `:326-334` loop over 4 departments x first route of each of the 7 owners | PASS |
| `/api/me` matches membership | `:150-173`, `:244-260`, `:284-289` | PASS |
| a new operator user needs >= 1 department | `:272-289` (`400 DEPARTMENTS_REQUIRED`, unknown name 400, duplicates collapse) | PASS |
| a member of one department never gets another department's module in `/api/me` | `:151-157`, `:286-287` | PASS |
| `/api/dmc/credit-approvals` **not** department-gated | none | **GAP-4** |
| `POST /api/admin/users` not department-gated | none (`:272-289` tests the handler's own `departments[]` rule, not a gate) | **GAP-2** |
| `PUT /api/admin/platform-settings` not department-gated | none | **GAP-1** |
| `/api/integrations` CRUD not department-gated | none | **GAP-3** |
| hotel stop-sales routes not department-gated | none | **GAP-5** |
| `agent` / `readonly` session on a gated route | none | **GAP-9** |

The `ROUTES` table (`:70-118`) is the load-bearing test data: 33 representative routes over seven
of the eight gated departments (all except `finance`), and the loop at `:302` asserts
three things per route — own department not refused,
a foreign department refused with the owning department name, `system_admin` not refused. Adding a
route to a gated file without adding it to `ROUTES` keeps CI green; that is the structural weakness
of the suite, not a bug in it.

---

## 5. Code / test gaps (for the code lane, not this doc)

- **GAP-1** `PUT /api/admin/platform-settings` (`admin-routes.ts:61`) is `roles("system_admin")`
  only while the `GET` at `:57` is `requireDepartment("management","management","view")`. A
  Management operator sees the settings page and cannot save it. Either gate the write with
  `management/edit` or accept that only the owner edits settings — decide, then test.
- **GAP-2** `POST /api/admin/users` (`:1107`) is `roles("system_admin","master_agency")` with no
  department gate, yet the handler requires `departments[]` for a `back_office` target
  (comment `156_operator_departments.sql:50-52`, test `tests/server/s1-2b-operator-departments.integration.test.ts:272-290`). Creating an operator user is a
  Management write and is not gated as one.
- **GAP-3** `/api/integrations` `GET`/`POST`/`PATCH` (`report-routes.ts:101/105/117`) are
  `adminOnly = system_admin` only. The `integrations` department therefore has the mail box and no
  integration settings. Either intentional (owner-only) or the module name is misleading.
- **GAP-4** `/api/dmc/credit-approvals` `GET`/`approve`/`reject` (`app.ts:1024/1036/1072`) have no
  `requireDepartment`. `back_office` is in `creditApprovers`. A department-less operator can
  approve DMC credit. This is the highest-risk read/write hole in the set.
- **GAP-5** `POST /api/admin/hotels/:id/stop-sales`, `GET .../stop-sales`,
  `DELETE .../stop-sales/:stopSaleId` (`admin-routes.ts:609/634/641`) keep `...managers` /
  `...supportManagers` and were **not** migrated to `requireDepartment` in this PR, although
  stop-sales is product-contracts/`hotel` `edit`. They are the only hotel-write routes left open
  to any `back_office` user.
- **GAP-6** `targetDepartment` (`admin-routes.ts:34-41`) selects `type FROM agencies` and then
  **discards the value**: any row that exists makes the target `commercial` (`:40`). So a sub-agency
  target, a DMC target and a `type='master'` target all land on `commercial`, which matches the
  comment at `:31-33` ("DMC or sub-agency user is Commercial") but not the code's own precision:
  the query looks like it means to branch on the type. No UUID check: a non-UUID `agencyId` string
  reaches Postgres as `$1::text` and simply matches no row, so it falls back to `management` — the
  cast is `id::text`, so nothing throws. A malformed id therefore opens Management instead of
  failing closed.
- **GAP-7** `visibleOperatorModules` (`operator-departments.ts:47-55`) rebuilds the key sets with
  `[...source].map(parseKey)` on every call — O(keys) allocations per `/api/me`, and it runs a third
  query (`operator_permission_overrides`) for every request through `requireDepartment`. No cache is
  a deliberate S1-053 choice; the allocation pattern is not.
- **GAP-8** `roles` sets differ from the department owner in three places, so "which department
  owns this route" is not readable from the role list: `PUT /api/admin/agencies/:id/modules`
  (`:914`) is `system_admin, back_office` + commercial/edit, while `PATCH /api/admin/agencies/:id`
  (`:983`) also admits `master_agency`; `POST /api/backoffice/bookings/:id/proforma/reissue`
  (`app.ts:1645`) is `roles(...)` + reservations/edit although its siblings use the `backoffice`
  tuple. Document them or normalise them.
- **GAP-9** `requireDepartment` lets every non-`back_office` role through (`operator-departments.ts:81`).
  That is right for `master_agency` / `sub_agency` / `agent`, but `readonly` is also in
  `users.scope` (`036_ui_state.sql:3-5`) and is neither operator nor tenant-scoped in the gate. No
  route currently admits `readonly`, so this is latent rather than live — confirm the intent, then
  either list the bypassed roles explicitly or test the `readonly` case.
- **GAP-10** the department gate runs **after** the role gate (`MAIL_ROLES` / `managers` /
  `supportManagers` / the `access` tuple) at every call site, so a role refusal always wins over
  `DEPARTMENT_FORBIDDEN`. `crm-routes.ts` differs on the *module* gate, not the role gate:
  `requireDepartment(...)` sits in the middleware chain (`:33`) while `requireCrmModule`
  (`:21-25`) runs inside the handler (called at `:34`), so a back_office CRM non-member with the
  module off gets `DEPARTMENT_FORBIDDEN`, not `CRM_NOT_ENABLED`. Consequence: the order of the two
  refusals differs by route group, so a test that asserts `error` must know which gate answers
  first. Normalise the order or document it per route — the current `ROUTES` loop asserts
  `DEPARTMENT_FORBIDDEN` for a member of another department, which holds only while the route's
  role tuple admits `back_office`.

---

## 6. The 403 message, in four languages

The server emits a bare machine code plus the department:

```
403 {"error":"DEPARTMENT_FORBIDDEN","department":"finance"}
```

Base `165858b8`:

| item | EN | TR | AR | RU | verdict |
|---|---|---|---|---|---|
| `web/service.js` `errText()` (`:44`) | — | `Yetkiniz yok.` for **every** 403 | — | — | 1 Turkish string for all 403s; the body code is never read |
| `web/i18n.js` key `err.forbidden` | absent | absent | absent | absent | no key exists |
| `web/i18n.js` key `err.departmentForbidden` | absent | absent | absent | absent | no key exists |
| `web/i18n.js` key `error.forbidden` | absent | absent | absent | absent | no key exists |
| `web/i18n.js` key `err.notAllowed` | absent | absent | absent | absent | no key exists |
| `web/i18n.js` key `auth.forbidden` | absent | absent | absent | absent | no key exists |

Measured: `node --input-type=module` import of `web/i18n.js` at `165858b8` gives
**506 keys per language** (`en=506 tr=506 ar=506 ru=506`), and none of the five probes above
resolves in any language. So the department name never reaches the screen: `errText` keys off
`e.status === 403`, not `e.code`, and returns the Turkish sentence for every refusal.

### Department names that do resolve

Nine of the eleven seeded departments resolve in all four languages at base; `flight` and
`hr` do not, because only the `soon-` prefixed menu keys exist for them:

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `department.dashboard` | Dashboard | Panel | (present) | (present) |
| `department.management` | Management | Yönetim | present | present |
| `department.reservations` | Reservations | Rezervasyonlar | present | present |
| `department.product-contracts` | present | present | present | present |
| `department.distribution-pricing` | present | present | present | present |
| `department.finance` | Finance | Finans | present | present |
| `department.commercial` | Commercial | Ticari | present | present |
| `department.operations` | Operations | Operasyon | present | present |
| `department.integrations` | Integrations | Entegrasyonlar | present | present |
| `department.reports` | Reports | Raporlar | present | present |
| `department.flight` | **absent** | **absent** | **absent** | **absent** |
| `department.hr` | **absent** | **absent** | **absent** | **absent** |
| `department.soon-flight` | Flight | Uçak | الطيران | Авиаперелёты |
| `department.soon-hr` | HR | İnsan Kaynakları | الموارد البشرية | Кадры |

So `flight` and `hr` reach the server as department ids (`OPERATOR_DEPARTMENTS`
`operator-departments.ts:12-15`) but only exist in the dictionary with the `soon-` prefix. A UI
that prints `t("department." + id)` for those two renders the key, not a label. This is the same
naming split recorded in `WEB-I18N-PARITY.md` (PR #853) — the `soon-` prefix is a menu convention,
not a department id.

### Proposed keys (not applied here)

`web/i18n.js` is not this lane, and S1.2b does not name a message. The minimum for a real refusal
notice, matching the existing flat `t()` map (no interpolation, no plural):

| proposed key | EN | TR | AR | RU |
|---|---|---|---|---|
| `err.department.forbidden` | You do not have access to this department. | Bu departmana erişim yetkiniz yok. | ليس لديك صلاحية الوصول إلى هذا القسم. | У вас нет доступа к этому отделу. |
| `department.flight` | Flight | Uçak | الطيران | Авиаперелёты |
| `department.hr` | HR | İnsan Kaynakları | الموارد البشرية | Кадры |

`department.flight` / `department.hr` can be copied verbatim from `department.soon-flight` /
`department.soon-hr` above, which already carry correct AR and RU text — introducing the plain keys
and pointing `navLabel`/`errText` at them is a two-line web change plus four dictionary rows.
Because `t()` is a flat map, the department name must be interpolated by the caller:
`errText` would need `t("err.department.forbidden") + " (" + t("department." + e.department) + ")"`,
or `i18n.js` gains `fmt(key, vars)` (already proposed in `FILTER_I18N.md`, PR #1296).

---

## 7. Evidence table

| claim | file:line | source |
|---|---|---|
| gate is fail-closed, three steps | `server/operator-departments.ts:37-42`, `:76-87` | PR #1046 @ `d1921e78` |
| revocation wins | `:40` | same |
| no session cache (S1-053) | `:57-72`, `:82` | same |
| `/api/me` departments + modules | `server/app.ts:194-208` | same |
| `visibleOperatorModules` = view-resolving modules | `operator-departments.ts:47-55` | same |
| 33-route representative matrix | `tests/server/s1-2b-operator-departments.integration.test.ts:70-118` | same |
| own / foreign / admin loop | `:301-323` | same |
| four-department refusal loop | `:325-334` | same |
| no-membership fail-closed | `:244-260` | same |
| department disabled refuses members | `:394-399` | same |
| refused request writes no audit row | `:401-409` | same |
| `/api/admin/users` target split | `:336-357`, `admin-routes.ts:34-56` | same |
| credit approvals not gated | `server/app.ts:1024/1036/1072` | same |
| stop-sales not gated | `admin-routes.ts:609/634/641` | same |
| integrations CRUD = system_admin | `report-routes.ts:97/101/105/117` | same |
| platform-settings write = system_admin | `admin-routes.ts:61` | same |
| create-user not gated | `admin-routes.ts:1107` | same |
| template seed, eleven departments x five actions | `server/migrations/156_operator_departments.sql:32-48` | PR #985 @ `06eb4ba8` |
| backfill of existing operators, audited | `:50-70` | same |
| six base tests | `tests/server/s1-2b-operator-departments.integration.test.ts:72/97/118/149/166/194` | PR #985 |
| 506 dictionary keys per language | `web/i18n.js` import at `165858b8` | base |
| `errText` returns one Turkish 403 sentence | `web/service.js:44` | base |
| no `err.forbidden` / `err.departmentForbidden` key | `web/i18n.js` probe | base |

---

## 8. Reading the table

Three questions this table is meant to answer, in order:

1. **"A back_office user says they cannot open Finance."** Check `operator_department_members` for
   that user — no membership row is `DEPARTMENT_FORBIDDEN` on every Finance route (`finance-routes.ts:37`,
   `:65`). `/api/me` is the fast check: an empty `departments` array is the cause, not a bug.
2. **"This operator opened X but not Y, both in Finance."** `GET /api/reports/sales.csv`
   is `reports/export`, not `finance` (`report-routes.ts:88`). Department is per route group, and
   `export` is a separate action from `view`.
3. **"The 403 screen says the same thing for every refusal."** Correct — `errText`
   (`web/service.js:44`) keys off the HTTP status. The department name is in the JSON body
   (`DEPARTMENT_FORBIDDEN` + `department`) and nowhere on screen yet. That is the i18n gap in §6.
