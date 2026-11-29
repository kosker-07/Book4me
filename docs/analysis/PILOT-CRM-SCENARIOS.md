# PILOT-CRM — CRM scenarios for the V1 pilot acceptance script

Base: `claude/clever-thompson-awnwcc` @ `b1ff413d` (2026-11-25). Docs only.
Companion: `docs/analysis/PILOT-ACCEPT.md` (PR #764) — same column shape, same dataset, no editing of that file.
Dataset: `docs/analysis/PILOT_DATA_V1.md` (PR #755), §5 logins and §5.6 bookings.
API inventory: `docs/analysis/CRM-API-GAP.md` (PR #868) — which CRM endpoints exist on base and which do not.
Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21, line 226; test IDs line 253 (`S1-180 … S1-189`); sales-model clause line 250.

Purpose: add the missing CRM block to the pilot script. The owner moved CRM into V1 on 25 Nov, but
PILOT-ACCEPT has no CRM scenario (its index stops at S18). Each scenario below is a checklist row:
role, start data, steps, expected result, spec ID, and the automated test that already proves it.

**Spec-ID note.** The task body says "S1-190 — CRM hidden when the operator switch is off". §S1.21's
test-ID list ends at **S1-189** (line 253). The operator package switch is §S1.21 **§9 satış modeli**
(line 250) and the menu rule is §S1.22 (line 285). Scenario S25 cites it as §S1.21 §9 + §S1.22 so the
pilot does not chase a test ID that does not exist.

## 1. How to run — four preconditions

1. **CRM must be switched on for the DMC, and that takes four rows, not one.** `fromRow()`
   (`server/permissions.ts:58-64`) returns true only when all four hold: `crm` in
   `agencies.contract_services`, a `package_modules` row with `crm` enabled, a
   `department_permissions('master_agency','crm')` row, and `agency_module_toggles.crm = true`.
   `crm` is in `TOGGLE_GATED` (`server/permissions.ts:43`), so a **missing toggle row means off**.
2. **As shipped, a fresh dataset cannot open CRM.** No migration inserts a `packages` row, and the
   `department_permissions` seed (`073_permission_engine.sql:42-46`) has no `crm` row for
   `master_agency`. Until the operator adds those rows, every CRM call answers
   `403 CRM_NOT_ENABLED` (`server/crm/pipeline.ts:97`, `server/crm-routes.ts:20-24`). This is the
   first thing the pilot will hit; it is a seed gap, not a CRM bug. Same finding as
   `docs/analysis/PERM-MATRIX.md` (PR #860).
3. **Operator setup before the run**, as `system_admin`:
   - a package that holds `crm`, assigned to DMCA and DMCL (`agencies.package_id`);
   - `PUT /api/admin/agencies/<dmc>/modules` with `{"crm": true}` (`server/admin-routes.ts:697`);
   - `department_permissions('master_agency','crm')` — seed/DB step, there is no route for it.
4. **Workers run in-process**, so staging needs no cron: `startCrmReminderWorker` every 15 min and
   `startCrmStallWorker` every 60 min, both started in `server/app.ts:1584-1591`.

There is **no CRM screen in `web/`** at this base (#859 CRM-UI-1 builds it). Every scenario below is
API-driven today; the verdict column says what the screen must show once #859 lands.

## 2. Roles

| Label | Login (PILOT-DATA §5.7) | Role | CRM access on base |
| --- | --- | --- | --- |
| OP | `pilot.operator@demo.bed4book.test` | `system_admin` | reads every book; sets stall days; cannot create or move an opportunity |
| DMCA | `admin@aegean.demo.bed4book.test` | `master_agency` (DMC Aegean) | full pipeline + rules, own book only |
| DMCL | `admin@levant.demo.bed4book.test` | `master_agency` (DMC Levant) | full pipeline + rules, own book only |
| A1 | `a1@aegean.demo.bed4book.test` | `sub_agency` | **none** — `readAccess` is `master_agency`/`system_admin`/`back_office` (`pipeline.ts:21`), so 403 `FORBIDDEN` |

Note for OP: create and stage-move are `dmcAccess` = `master_agency` only (`pipeline.ts:22`, `:114`,
`:147`). An operator session gets 403 on those two routes; only the settings route is operator-only
(`:201`).

## 3. Scenario index

| # | Area | Role | Spec IDs | API-only? | ID-tagged automated test | Status at base |
| --- | --- | --- | --- | --- | --- | --- |
| S19 | CRM tenant scope | DMCA, DMCL, A1 | S1-180 (tenant half) | yes | `crm2-pipeline.test.ts` | runnable |
| S20 | Pipeline move + loss reason | DMCA, OP | S1-182 | yes | `crm2-pipeline.test.ts` | runnable |
| S21 | Stalled item + escalation | OP, DMCA | S1-183 | yes + DB read | `crm2-pipeline.test.ts` | runnable with a back-dated `stage_since` |
| S22 | Reminder rule + DMC mail path | DMCA, OP | S1-184 | yes | `crm3-reminders.test.ts` | runnable for 2 of 4 triggers |
| S23 | Money-out approval | DMCA, OP | S1-189 | no endpoint | `crm-approval.integration.test.ts` (guard only) | **BLOCKED** |
| S24 | Post-stay survey and scores | DMCA, OP | S1-188 | after PR #671 | PR #671 tests | **after PR #671** |
| S25 | CRM off → API refuses | OP, DMCA | §S1.21 §9, §S1.22 | yes | none on base | runnable (setup above is the test) |

## 4. Scenarios

### S19 — The CRM book is DMC-scoped
- **Role:** DMCA (write), DMCL (cross-tenant read), A1 (role check).
- **Start data:** DMCA has the `crm` module on (precondition 1). A1 exists as a sub-agency of DMC
  Aegean; L1 as a sub-agency of DMC Levant.
- **Steps:**
  1. As DMCA: `POST /api/crm/opportunities` with `{"name":"A1 summer 2027","accountAgencyId":"<A1>"}`.
     Expect `201`, `stage:"lead"`, `stageDays:0`, `stalled:false`.
  2. As DMCA: `POST` again with `"accountAgencyId":"<L1>"` (DMC Levant's sub-agency).
  3. As DMCA: `GET /api/crm/opportunities`. As DMCL: the same call.
  4. As DMCL: `GET /api/crm/opportunities/<DMCA item id>`.
  5. As A1: `GET /api/crm/opportunities`.
- **Expected:** step 2 answers `404 NOT_FOUND` (`accountBook()` rejects a foreign book,
  `pipeline.ts:79-86`). DMCA's list holds only its own item; DMCL's list is empty. Step 4 answers
  `404 NOT_FOUND`, not 403 — a foreign id must not confirm it exists (`visibleOpportunity`,
  `pipeline.ts:57-63`). Step 5 answers `403 FORBIDDEN` from the role middleware.
- **Spec:** S1-180 — "DMC yalnız kendi alt acentelerini görür (başka DMC kaydı 404)", line 253.
- **Automated:** `tests/server/crm2-pipeline.test.ts` (15 `S1-18x` hits). The customer-360 half of
  S1-180 (12 metrics per account) is **not** on base; it is in PR #424 (`server/crm-360.ts`).
- **#859 must show:** no account picker entry for a foreign agency, and a 404 renders "not found",
  never an empty screen with the record's name.

### S20 — Stage moves forward only, and a lost deal needs a reason
- **Role:** DMCA (write), OP (negative check).
- **Start data:** the S19 item, `stage:"lead"`.
- **Steps:**
  1. `PATCH /api/crm/opportunities/<id>` `{"stage":"offer"}` (skips `meeting`).
  2. `PATCH` `{"stage":"meeting"}`; then `{"stage":"offer"}`, `{"stage":"agreement"}`.
  3. `PATCH` `{"stage":"lost"}` with no reason.
  4. `PATCH` `{"stage":"lost","lostReason":"other"}` with no note.
  5. `PATCH` `{"stage":"lost","lostReason":"price"}`.
  6. `PATCH` `{"nextStep":"   "}` on the same row; `PATCH` `{"stage":"lost"}` again.
  7. As OP: `PATCH` `{"stage":"meeting"}` on a fresh item.
  8. `POST /api/crm/opportunities` with `{"stage":"offer", …}`.
- **Expected:** 1 → `400 INVALID_TRANSITION` (`NEXT_STAGE`, `pipeline.ts:32-35`); a skip is never
  allowed. 2 → `200` each time and `stageSince` restarts (`stage_since = now()`, `:181`). 3 →
  `400 LOST_REASON_REQUIRED`. 4 → `400 LOST_NOTE_REQUIRED`. 5 → `200`, `lostReason:"price"`.
  6 → `nextStep` cleared to `null`, then `lost` from `lost` → `400 INVALID_TRANSITION`
  (lost is terminal, `OPEN_STAGES` excludes it). 7 → `403 FORBIDDEN` (operator is not `dmcAccess`).
  8 → `400 INVALID_OPPORTUNITY` with `reason:"STAGE_MUST_START_AT_LEAD"` (`:124`).
- **Audit:** every accepted write appends `crm.opportunity_created` / `crm.opportunity_updated` with
  a before/after snapshot; check with `GET /api/admin/audit` as OP.
- **Spec:** S1-182 (line 253), §S1.21 §2 (line 236).
- **Automated:** `tests/server/crm2-pipeline.test.ts`.
- **#859 must show:** the five forward stages plus `lost`; the loss dialog must force a reason and a
  note for `other`; a stale tab that loses the race gets `409 STAGE_CHANGED`, not a silent overwrite.

### S21 — A stalled item is flagged and escalated
- **Role:** OP (settings), DMCA (item), OP (escalation read via DB).
- **Start data:** the S20 item in `meeting`. To see the flag inside one run the item's `stage_since`
  must be older than the threshold: either wait one day with `stall_days=1`, or have the operator's
  DBA run `UPDATE crm_opportunities SET stage_since = now() - interval '3 days' WHERE id = …`.
  **The API cannot back-date it** — that is the honest limit of this scenario.
- **Steps:**
  1. As OP: `PUT /api/admin/crm/settings/<DMCA>` `{"stallDays":1}`.
  2. As OP: `{"stallDays":0}` and `{"stallDays":400}`.
  3. As DMCA: `GET /api/crm/opportunities`.
  4. Wait for one stall worker tick (60 min) or restart the app; then read
     `crm_stall_escalations` and `audit_logs` for the item.
- **Expected:** 1 → `200`. 2 → `400 INVALID_STALL_DAYS` (range 1..365, `pipeline.ts:201-205`).
  3 → `stalled:true` on the item (`stalled = open && stageDays > stallDays`, `publicItem`,
  `pipeline.ts:64-74`) and `stalled:false` on a `lost` item. 4 → one escalation row at level 1 to
  the owner, and after a further threshold one at level 2 to the owner's manager; the job never
  writes the same opportunity + level twice (`escalateStalledOpportunities`, `pipeline.ts:221`).
- **Gap:** there is **no read route** for the escalation history. The pilot proves it in the DB
  (`SELECT * FROM crm_stall_escalations`) or in the audit log.
- **Spec:** S1-183 (line 253), §S1.21 §2 (line 236).
- **Automated:** `tests/server/crm2-pipeline.test.ts` (injected clock).
- **#859 must show:** a stalled badge in the list and, when the escalation feed lands, the level and
  date of the last escalation.

### S22 — Reminder rule fires through the DMC's own mail path
- **Role:** DMCA (rule), OP (operator rule), DMCA (mail settings check).
- **Start data:** a DMC contract that ends in N days, or a booking with `payment_terms.dueDaysBeforeCheckIn`
  set and check-in in N days (PILOT-DATA §5.6 bookings carry rate plans; check one has payment terms).
- **Steps:**
  1. As DMCA: `POST /api/crm/reminder-rules` `{"trigger":"contract_ending","daysBefore":30}`.
  2. Repeat the same call.
  3. `{"trigger":"no_contact","daysBefore":30}`, `{"trigger":"contract_ending","daysBefore":0}`,
     `{"trigger":"contract_ending","daysBefore":366}`, and an extra key `{"trigger":"contract_ending","daysBefore":7,"active":true}`.
  4. `PUT` the rule to `{"active":false}`, then `DELETE` it.
  5. Wait for one reminder-worker tick (15 min) and inspect `crm_reminders`.
- **Expected:** 1 → `201`. 2 → `409 RULE_EXISTS` (unique per owner + trigger + days,
  `crm-routes.ts:54`). 3 → `400 INVALID_REMINDER_RULE` for a bad trigger, a day count outside
  1..365 (`MIN_DAYS`/`MAX_DAYS`, `crm/reminders.ts:19-20`) and for the extra key. 4 → `200` and
  `204`/`200`. 5 → a `scheduled` row on the computed day; on send, either one mail or
  `state='skipped'` with `skip_reason='NO_DMC_MAIL_SETTINGS'` when the DMC has no mail settings
  (`crm/reminders.ts:111`). The decision is recorded either way.
- **Gap:** only **2 of the 4 spec triggers** exist — `contract_ending` and `payment_due`
  (`TRIGGERS`, `crm/reminders.ts:15`). "Teklif X gün cevapsız" and "satış düştü" (spec line 238) are
  not implemented. Reminder history has no read route; read `crm_reminders` in the DB.
- **Language:** the two reminder templates are English for every recipient
  (`server/mail/templates.ts:34-46`, no language field). Do not mark a Turkish-language expectation
  as FAIL — it is not built. See `docs/analysis/MAIL-I18N.md` (PR #843).
- **Spec:** S1-184 (line 253), §S1.21 §3 (line 238).
- **Automated:** `tests/server/crm3-reminders.test.ts`.
- **#859 must show:** trigger + days + active toggle, and last-send state per rule once the history
  route exists.

### S23 — A money-out resolution waits for approval (not runnable)
- **Role:** DMCA, OP.
- **Status:** **BLOCKED.** Only the pure guard exists — `server/crm-approval.ts` (`MONEY_OUT_ACTIONS`
  `:11`, `requiresApproval` `:24`, `approverFor` `:29`, `canApprove` `:34`). There is no table, no
  queue, no route, so there is nothing to click and nothing to call.
- **Why it is in the script:** it is the one clause #859 step 4 will have to defer, and the pilot
  must not score it PASS from the guard's unit test.
- **Spec:** S1-189 (line 253), §S1.21 §8 (line 247).
- **Automated:** `tests/server/crm-approval.integration.test.ts` proves the decision function only.
- **Unblock:** `CRM-API-GAP.md` item B7 (decision surface) — pending-approval list, approve, reject,
  with the audit row.

### S24 — Post-stay survey and scores (after PR #671)
- **Role:** DMCA, OP.
- **Status:** **after PR #671** (`feature/crm5-surveys`, `136_crm_surveys.sql`, `server/crm/scores.ts`).
  Nothing on base: no route, no table.
- **What to run when it lands:** a stay ends → one survey mail leaves by the DMC's own channel →
  score aggregates per hotel / supplier / DMC / agency → a persistently low score raises an
  operator-side alert. Guest survey only with the selling side's permission (spec line 243).
- **Spec:** S1-188 (line 253), §S1.21 §5 (line 243).

### S25 — CRM switched off is refused by the API, not only hidden
- **Role:** OP (switch), DMCA (call).
- **Steps:**
  1. As DMCA: `GET /api/dmc/permissions` — `modules.crm` is `true`, `crm` is in `effective`.
  2. As OP: `PUT /api/admin/agencies/<DMCA>/modules` `{"crm": false}`.
  3. As DMCA: `GET /api/crm/opportunities` and `GET /api/crm/reminder-rules`.
  4. As DMCA: `GET /api/dmc/permissions` again.
  5. As OP: `{"crm": true}`; as DMCA: the list again.
- **Expected:** 1 → `crm:true`. 3 → `403 CRM_NOT_ENABLED` on **both** the pipeline
  (`pipeline.ts:97`) and the reminder routes (`crm-routes.ts:20-24`) — the module is refused by the
  API, which is what S25 is about. 4 → `modules.crm:false`, `crm` absent from `effective`, so the
  menu hides it. 5 → `200` again.
- **Spec:** §S1.21 §9 (line 250, the operator opens and prices the CRM package per DMC) and §S1.22
  (line 285, the menu follows the module state). **No test ID exists** for this pair; the list stops
  at S1-189.
- **Automated:** none on base (test pin #652 is ACCEPTED but CONFLICTING, so no test file landed).
- **#859 must show:** no CRM menu entry when the module is off, and the panel must not read as
  "empty CRM" when the API answered 403.

## 5. What the pilot cannot prove yet

| Gap | Clause | Blocker |
| --- | --- | --- |
| Customer-360 figures (12 metrics) | S1-180 | PR #424 (draft, CONFLICTING) |
| Loss-risk alert on falling sales/searches | S1-181 | PR #424 (`104_crm_churn_alerts.sql`) |
| Cases, SLA escalation, arrival-date ordering | S1-185 | PR #465 (draft, CONFLICTING) |
| Inbound complaint mail → case | S1-186 | PR #492 (draft, CONFLICTING) |
| Cross-company identity masking | S1-187 | PR #465 |
| Post-stay survey and score aggregation | S1-188 | PR #671 (ready, MERGEABLE, non-draft) |
| Money-out approval surface | S1-189 | not built anywhere |
| Two missing reminder triggers ("quote unanswered", "sales dropped") | S1-184 | not implemented |
| Any CRM screen | #859 | CRM-UI-1, queued |

So of the CRM block, **S19, S20, S21, S22 and S25 can run on staging today** once the module rows
exist. S21 needs one DB touch or a day of waiting, and S22's mail leg needs the DMC's SMTP.

## 6. Evidence table

| Behaviour | Code | Test |
| --- | --- | --- |
| module gate for CRM (4 conditions, missing toggle = off) | `server/permissions.ts:43`, `:58-64`, `:66-79` | `crm2-pipeline.test.ts` (seeds all four) |
| route roles: read `master_agency`/`system_admin`/`back_office`; write `master_agency` | `server/crm/pipeline.ts:21-23` | `crm2-pipeline.test.ts` |
| foreign book / foreign id → 404 | `pipeline.ts:57-63`, `:79-86` | `crm2-pipeline.test.ts` |
| forward-only stages, loss reason rules | `pipeline.ts:32-35`, `:161-173` | `crm2-pipeline.test.ts` |
| concurrent stage move → 409 `STAGE_CHANGED` | `pipeline.ts:186-193` | `crm2-pipeline.test.ts` |
| stalled flag and escalation job | `pipeline.ts:64-74`, `:221`, `:257` | `crm2-pipeline.test.ts` |
| stall days 1..365, operator-only | `pipeline.ts:201-205` | `crm2-pipeline.test.ts` |
| reminder CRUD, duplicates, day bounds | `server/crm-routes.ts:32-100`, `crm/reminders.ts:19-20` | `crm3-reminders.test.ts` |
| DMC mail path, skip reasons | `crm/reminders.ts:95-125` | `crm3-reminders.test.ts` |
| money-out approval decision | `server/crm-approval.ts:11-40` | `crm-approval.integration.test.ts` |
| workers start with the app | `server/app.ts:1584-1591` | none |
