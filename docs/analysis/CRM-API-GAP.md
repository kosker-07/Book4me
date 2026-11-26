# CRM API gap — what #859 (CRM-UI-1) needs vs what the server has

**Base:** `claude/clever-thompson-awnwcc` @ `b1ff413d` (26 Nov 2026)
**Lane:** SERHAT, docs only — this file changes no `server/` or `web/` code and no spec text.
**Task:** #864, follow-up to #859 (CRM-UI-1, Claude-PC). Owner decision 25 Nov 2026: CRM is in V1, interface first.
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21 (line 226), test IDs line 253 (S1-180 … S1-189); menu line 27 and line 56 (Commercial → CRM; cases under Reservations → Support); DMC CRM scope line 56.
**Method:** read the seven CRM source files at base, listed every `/api/crm` route with `grep -rn '"/api/crm' server/`, then read each open CRM PR's changed files and route strings. No server, database or spec change was made.

> **Spec-ID note (one correction to the task body).** #864 says "test IDs … S1-180 … S1-190". §S1.21 ends at **S1-189** (line 253). **S1-190 is §S1.22 line 285** (menus follow the S1.2 / S1.3 tables). It is kept in Table A because #859 step 5 asks for module visibility, but it is not a CRM clause.

---

## 1. Summary

| Measure | Count |
| --- | --- |
| S1.21 test IDs in scope (S1-180 … S1-189) | 10 |
| Plus S1-190 (§S1.22, asked by #859 step 5) | 1 |
| **On base, usable by the UI now** | **4** (S1-182, S1-183, S1-184, S1-190) — two of them partial |
| **On an open PR, not on base** | **6** (S1-180, S1-181, S1-185, S1-186, S1-187, S1-188) — 5 sit on CONFLICTING PRs (#424 x2, #465 x2, #492), 1 (#671, S1-188) is MERGEABLE but unreviewed; the test PR #698 for S1-185/S1-187 also sits on a draft base |
| **Missing everywhere** | **1** (S1-189 decision surface) |
| `/api/crm/*` routes on base | **9** |
| CRM tables on base | **5** (`crm_reminder_rules`, `crm_reminders`, `crm_opportunities`, `crm_settings`, `crm_stall_escalations`) |

The pipeline and the reminder-rule screens (#859 steps 2 and 3) can be built today. Everything else in #859 step 4 is a "soon" panel until the CRM server PRs are rebased, and one flow (money-out approval, S1-189) has no endpoint at all.

**Open CRM PRs, state at 25 Nov 2026 23:55 UTC**

| PR | Branch @ head | Draft | Mergeable | Last Claude / ChatGPT verdict |
| --- | --- | --- | --- | --- |
| #424 | `feature/crm1-customer-360@51ba70a2` | yes | CONFLICTING | none |
| #465 | `feature/crm4a-booking-cases@ce9b48f6` | yes | CONFLICTING | none |
| #492 | `feature/crm4b-complaint-mail@d84695b1` | yes | CONFLICTING | CI failure 22 Nov (server run) |

#492 is stacked on #465 (`git merge-base --is-ancestor` holds; both carry the same
`100_crm_cases.sql` blob `a1ef7b59`), so merge #465 first and #492 second. The shared
migration number is a stack, not a collision.
| #698 | `test/s1-185-187-case-coverage@6df8d994` | no | MERGEABLE | **HOLD** @6df8d99 — base is #492 (draft), not base branch |
| #671 | `feature/crm5-surveys@79264b81` | no | MERGEABLE | none |
| #652 | `test/s1-190-module-gating@3748a5ac` | no | CONFLICTING | **ACCEPTED** @3748a5a |
| #389 | `feature/codex-l-crm3-reminder-rules-ui@59d85c3c` | no | MERGEABLE | none |
| #564 | `feature/ag8-4care-a@ebc94e82` | no | MERGEABLE | ACCEPTED @ebc94e8 (4CARE, post-V1 autonomy) |
| #565 | `feature/ag8-4care-b@2cfb8b3e` | no | MERGEABLE | VERIFY: server + web success (4CARE, post-V1) |

The five CONFLICTING ones are all older than the current base and none of them has a rebase round. That is the real blocker for #859 step 4, not missing design.

---

## 2. Table A — spec ID → behaviour → endpoints the UI needs → status

| ID | Required behaviour (one line) | Endpoint(s) the UI needs | Status |
| --- | --- | --- | --- |
| S1-180 | Customer 360: revenue, profit, bookings, cancellation rate, searches, look-to-book, lost demand, open balance, credit usage, open cases, satisfaction, last interactions; a DMC sees only its own sub-agencies, another DMC's record is 404 | `GET /api/crm/customers` (list with the 12 metrics), `GET /api/crm/customers/:id` (one account + recent interactions) | **In PR #424** — adds `server/crm-360.ts` and `/api/crm/customers`, `/api/crm/customers/:id`; draft + CONFLICTING, no verdict. Not on base |
| S1-181 | Loss-risk alert when sales or searches drop for an account | `GET /api/crm/churn/scan` (or `alerts` on the 360 payload) | **In PR #424** — `/api/crm/churn/scan` + `104_crm_churn_alerts.sql` |
| S1-182 | Opportunity stores stage, owner, next step; lost needs a reason (`other` needs a note); stage moves forward only; audit with before/after | `GET/POST /api/crm/opportunities`, `GET/PATCH /api/crm/opportunities/:id` | **On base** — `server/crm/pipeline.ts:94,107,114,147`. Partial for the UI: payload has no account name, no owner name and **no deal value** (§5) |
| S1-183 | An item that sits too long in one stage is flagged, then escalated to the owner, then to the owner's manager, once | flag: `stalled` on the opportunity payload; feed: escalation history | **On base, partial** — flag `publicItem().stalled` (`pipeline.ts:64`), worker `escalateStalledOpportunities` (`:221`) + `startCrmStallWorker` (`:257`) write `crm_stall_escalations` (`110_crm_pipeline.sql:46`); **no route exposes the escalations**, and the DMC cannot set its own stall days (§5) |
| S1-184 | Rule-based reminder mail fires on its day, once per subject and period; DMC mail leaves with the DMC's own settings; operator rule covers DMC customers only | `GET/POST/PUT/DELETE /api/crm/reminder-rules`; history `GET /api/crm/reminders` | **On base, partial** — CRUD at `server/crm-routes.ts:32,40,63,93`; worker `server/crm/reminders.ts:50,95`; only **2 of the 4 spec triggers** exist (§5); reminder history is not exposed |
| S1-185 | Case is opened against a booking, has stage/priority/SLA, escalates on SLA breach, imminent check-in first | `GET/POST /api/crm/cases`, `GET/PATCH /api/crm/cases/:id` | **In PR #465** (`server/crm/cases.ts`, `100_crm_cases.sql`), draft + CONFLICTING. Test pin in #698 is on HOLD |
| S1-186 | Inbound complaint mail becomes a case on the right booking, prioritised | inbound webhook + `POST /api/crm/cases` | **In PR #492** (`server/crm/complaint-mail.ts`, `119_crm_complaint_mail.sql`), draft + CONFLICTING |
| S1-187 | In a case that touches another DMC's or supplier's product, buyer and seller identities stay hidden; supplier/DMC scores are operator-only | same case endpoints with masked DTOs | **In PR #465** (identity mask) + tests #698. Same blocker |
| S1-188 | Post-stay survey goes out automatically; scores aggregated per hotel/supplier/DMC/agency; low score raises an alert | `GET /api/crm/scores` (+ survey worker) | **In PR #671** (`server/crm/surveys.ts`, `server/crm/scores.ts`, `136_crm_surveys.sql`) — ready but CONFLICTING, no verdict |
| S1-189 | A refund/compensation/loss-making resolution is never applied without approval: owner on the operator book, DMC admin on the DMC book; everything else is automatic and audited | decision surface: list pending, approve, reject | **Missing** — only the pure guard exists: `server/crm-approval.ts:11` (`MONEY_OUT_ACTIONS`), `:24` (`requiresApproval`), `:29` (`approverFor`), `:34` (`canApprove`). No table, no route, no queue |
| S1-190 | Menus follow the S1.2 / S1.3 tables; a closed or unauthorised module is not just hidden in the menu but refused by the API | guard on the CRM API; effective module list for the menu | **On base** — `requireCrmModule` (`server/crm-routes.ts:20-24`, 403 `CRM_NOT_ENABLED`) and `crmAllowed` (`pipeline.ts:45`); DMC menu flag `GET /api/dmc/permissions` (`server/dmc-routes.ts:132`). Test pin #652 is ACCEPTED but CONFLICTING, so no test file on base |

---

## 3. Table B — proposed server tasks for the gaps

Proposed work units for the endpoint gaps Table A and Table C expose. Migration numbers are **not** picked here; the tech lead reserves them (two open PRs already claim `100_crm_cases.sql`, see §5).

| # | Title | Serves | Lane (product code) | Tests to add | Migration |
| --- | --- | --- | --- | --- | --- |
| B1 | CRM-360-API — rebase and finish #424 (customer 360 + churn scan) | S1-180, S1-181 | product code (server) | S1-180a..c, S1-181a (already in #424) | yes — `104_crm_churn_alerts.sql` travels with #424 |
| B2 | CRM-CASES-API — rebase #465, land cases + SLA escalation + identity mask | S1-185, S1-187 | product code (server) | S1-185a..d, S1-187a (pin in #698, currently HOLD) | yes — `100_crm_cases.sql` (number clash with #492) |
| B3 | CRM-COMPLAINT-MAIL — rebase #492 (inbound mail → case) on top of B2 | S1-186 | product code (server) | S1-186a..b | yes — `119_crm_complaint_mail.sql` |
| B4 | CRM-SURVEYS — rebase #671 (post-stay survey, scores, low-score alert) | S1-188 | product code (server) | S1-188a..c | yes — `136_crm_surveys.sql` |
| B5 | CRM-APPROVALS — pending/approve/reject surface for money-out resolutions, reusing `crm-approval.ts` | S1-189 | product code (server) | S1-189a..d (guard tests exist in `tests/server/crm-approval.integration.test.ts`; the HTTP surface has none) | yes — one table for pending decisions |
| B6 | CRM-REMINDER-HISTORY — `GET /api/crm/reminders` (scheduled/sent/skipped, filter by rule, tenant-scoped) | S1-184 | product code (server) | S1-184e | no — reads `crm_reminders` (`102_crm_reminder_rules.sql:19`) |
| B7 | CRM-SETTINGS-SELF — DMC reads and sets its own stall days; operator keeps `PUT /api/admin/crm/settings/:id` | S1-183 | product code (server) | S1-183d | no — `crm_settings` exists (`110_crm_pipeline.sql:37`) |
| B8 | CRM-OPP-VALUE — add the deal value (+ currency) to an opportunity and to the payload, or compute it from linked bookings | S1-182 | product code (server) | S1-182 (extension of existing tests) | yes — `crm_opportunities` has no value column (`110_crm_pipeline.sql:11-31`) |
| B9 | CRM-TIMELINE — one interaction timeline per company (calls, notes, mails, contracts, cases, payments) | S1.21 §6 (no test ID yet) | product code (server) | new IDs needed from the spec owner | yes |

B1–B4 are rebases of work that already exists; B5 and B9 are new builds; B6–B8 are small. If #859 must ship now, B6 and B7 are the only ones that unblock a screen already in scope (reminder history; DMC stall setting).

---

## 4. Table C — #859 screens → endpoints → shown / "soon"

`Shown` means every field the screen needs is on base. `Soon` means #859 step 4 applies: muted panel with the field list, and the missing endpoint named on #753.

| #859 screen | Endpoint(s) | Status |
| --- | --- | --- |
| Pipeline (S1-182): columns by stage, card per opportunity, create, move stage, lost reason, overdue highlight | `GET /api/crm/opportunities`, `POST /api/crm/opportunities`, `PATCH /api/crm/opportunities/:id`; account names from `GET /api/dmc/subagencies` (`server/dmc-routes.ts:14`) or `GET /api/admin/agencies` (`server/admin-routes.ts:648`); owner names from `GET /api/dmc/users` (`server/password-reset-routes.ts:27`) or `GET /api/admin/users` (`admin-routes.ts:728`) | **Shown** — with two caveats: the payload carries ids only (client-side name mapping), and **"value" on the card has no field at all** (B8) |
| Reminder rules (S1-184): list, create, enable/disable, delete; note that DMC mail uses the DMC's own settings | `GET/POST/PUT/DELETE /api/crm/reminder-rules`; mail-settings state from `GET /api/mail/settings` (`server/mail-routes.ts:81`) | **Shown** — trigger picker must be limited to the two that exist: `contract_ending`, `payment_due` (`server/crm/reminders.ts:15`) |
| Reminder history (S1-184, "did it go out?") | `GET /api/crm/reminders` | **Soon** — no route (B6); `crm_reminders.state` / `skip_reason` exist (`reminders.ts:111,118,124`) |
| Customer 360 (S1-180) + loss-risk (S1-181) | `GET /api/crm/customers`, `/api/crm/customers/:id`, `/api/crm/churn/scan` | **Soon** — only in PR #424 (draft, CONFLICTING) |
| Cases under Reservations → Support (S1-185..187) | `GET/POST /api/crm/cases`, `PATCH /api/crm/cases/:id` | **Soon** — only in PR #465 / #492 |
| Satisfaction (S1-188) | `GET /api/crm/scores` | **Soon** — only in PR #671 |
| Money-out approval (S1-189) | none | **Soon** — guard only, no route (B5) |
| Visibility (S1-190): operator always; DMC only when the operator opened the module | operator: role check; DMC: `GET /api/dmc/permissions` → `modules.crm` (`server/dmc-routes.ts:132`) | **Shown** — `GET /api/me` returns no module list (`server/app.ts:190-196`), so the DMC screen must call `/api/dmc/permissions` |

---

## 5. What is on base, exactly

**Routes (9).** All are mounted in `server/app.ts:208` (`crmRouter`) and `:220` (pipeline router).

| Route | File:line | Roles |
| --- | --- | --- |
| `GET /api/crm/reminder-rules` | `server/crm-routes.ts:32` | `system_admin`, `back_office`, `master_agency` |
| `POST /api/crm/reminder-rules` | `:40` | same |
| `PUT /api/crm/reminder-rules/:id` | `:63` | same |
| `DELETE /api/crm/reminder-rules/:id` | `:93` | same |
| `GET /api/crm/opportunities` | `server/crm/pipeline.ts:94` | `master_agency`, `system_admin`, `back_office` |
| `GET /api/crm/opportunities/:id` | `:107` | same |
| `POST /api/crm/opportunities` | `:114` | `master_agency` only |
| `PATCH /api/crm/opportunities/:id` | `:147` | `master_agency` only |
| `PUT /api/admin/crm/settings/:id` | `:201` | `system_admin`, `back_office` |

**Scope and gates.** Read scope comes from the caller, never the body: operator roles see every book, a DMC sees only rows with its own `agency_id`, and another tenant's row is 404 (`crm-routes.ts:17,29`, `pipeline.ts:57-63`). The module matrix is re-resolved per request (`crm-routes.ts:20-24`, `pipeline.ts:45`), so closing CRM closes reads and writes, not just the menu. A sub-agency has no CRM access at all (`crm-routes.ts:15`).

**Worker jobs.** `startCrmReminderWorker` (`server/app.ts:26`) plans and sends reminders; `startCrmStallWorker` (`:34`, hourly by default, `pipeline.ts:257`) escalates stalled opportunities. Neither writes to the UI today.

**Routes that do not exist** (each is a proposed task in Table B): customers/360, churn, cases, survey scores, reminder history, escalation feed, DMC self-settings, approval decisions, timeline, opportunity delete, opportunity value.

---

## 6. Traps and honest limits

1. **S1-189 is a guard, not a queue.** `server/crm-approval.ts` is a pure module with no table and no route. Any screen that says "refund waiting for owner approval" would be fiction until B5 lands. The AI refund path does read the guard (`tests/server/crm-approval.integration.test.ts:43`), so the rule is enforced where the AI acts; the human decision surface is what is missing.
2. **Only two reminder triggers exist.** `TRIGGERS = ["contract_ending", "payment_due"]` (`reminders.ts:15`) implements §3 partly: "offer unanswered X days" needs the opportunity/quote link (B8/§6) and "sales dropped" needs the 360 aggregation (B1). A UI dropdown with four options would offer two dead choices.
3. **Stall days are operator-only.** `PUT /api/admin/crm/settings/:id` is `system_admin` + `back_office` (`pipeline.ts:24,201`), while §3 of the spec says the DMC sets its own rules for its own CRM. A DMC sees the 14-day default (`DEFAULT_STALL_DAYS`, `pipeline.ts:36`) and cannot change it (B7).
4. **Escalations are write-only.** `crm_stall_escalations` is populated (`pipeline.ts:241,249`) and joined inside the worker query (`:230-231`) but never returned by an endpoint.
5. **The payload has ids, not names, and no value.** `publicItem()` (`pipeline.ts:64`) returns `accountAgencyId`, `ownerId`, `stageDays`, `stalled`. The card in #859 step 2 asks for customer, **value**, owner and due date: customer and owner can be mapped client-side, value cannot be shown at all (B8).
6. **Two open PRs claim the same migration number.** #465 and #492 both add `server/migrations/100_crm_cases.sql` (identical purpose, different branch). This is a number-owner decision for the tech lead, not something this doc resolves. #424 brings `104`, #671 brings `136`.
7. **#698 must be re-based before review.** Its body says the base is `feature/crm4b-complaint-mail` (#492, draft). Claude's HOLD at `6df8d99` says exactly that: base must be `claude/clever-thompson-awnwcc`. The S1-185/S1-187 mutant pins (M116–M119) stay useful once B2 lands.
8. **#652's content is already on base functionally.** `S1-190` gating exists in `crm-routes.ts:20-24`; what #652 adds is the test file `tests/server/s1-190-module-gating.test.ts`, which is **not** on base (`ls tests/server/ | grep s1-190` → empty). Accepted but conflicting, so the only S1-190 evidence today is `crm3-reminders.test.ts:60` and `crm2-pipeline.test.ts:215,287`.
9. **4CARE is not a CRM gap.** #564/#565 are the post-V1 autonomy slice (agent reads CRM, proposes follow-ups). They are listed for completeness and are out of the V1 rule.
10. **No CRM UI at base.** `grep -rln crm web/` matches only `web/assets/*` images. The reminder-rules UI exists only in #389 (`web/crm-reminders.js`), which is MERGEABLE and unblocked, so #859 does not have to rebuild that screen from zero.

---

## 7. Test evidence on base

| Test file | Covers | Note |
| --- | --- | --- |
| `tests/server/crm2-pipeline.test.ts` | S1-182 stages/lost/no-op/404/audit, S1-183 escalation + `stalled` flag, S1-182 module gate | 12 tests, tagged |
| `tests/server/crm3-reminders.test.ts` | S1-184a rules CRUD/tenant/audit, S1-184b fire-on-day-once, S1-184c DMC mail path, S1-184d operator scope | 4 tests, tagged; `:60` is the module-gate comment |
| `tests/server/crm-approval.integration.test.ts` | S1-189 guard on both books, automatic steps audited, AI refund path | 6 tests, tagged |
| `tests/server/ai-ma1.test.ts` | 4CARE / AI CRM brief | adjacent, not S1.21 |

Gaps with **no** test on base: S1-180, S1-181, S1-185, S1-186, S1-187, S1-188 (their tests live in #424, #465, #492, #698, #671) and the HTTP side of S1-189. S1-190's only pin is #652, which is not on base.

---

## 8. What this means for #859 (one paragraph)

Build the pipeline screen and the reminder-rules screen now; they are fully served. For value on the pipeline card, show the customer, owner, next step and stage age, and leave the value cell as "—" with a note pointing at B8, rather than inventing a number. Put customer 360, cases, satisfaction and the money-out approval in the muted "soon" panel with the field list the spec asks for, and name B1–B5 on #753 so Claude can turn them into server tasks. Do not wire the DMC settings screen until B7 lands, because a DMC would be reading the operator's 14-day default and could not change it.
