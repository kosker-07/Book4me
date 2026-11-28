# CRM OpenAPI note — what `/api/crm` is today, and what the UI may plan for

**Base:** `claude/clever-thompson-awnwcc` @ `b1ff413d` (25 Nov 2026, UTC)
**Lane:** SERHAT, docs only. This file and `CRM-OPENAPI.yaml` change no `server/`, `web/` or spec text.
**Task:** #875 (follow-up to #864 / PR #868; serves #859 CRM-UI-1).
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21 (line 226); test IDs S1-180..S1-189 (line 253). S1-189 is the approvals clause, S1-182 the opportunity fields, S1-183 the stall flag, S1-184 the reminder rules.
**Files:** `docs/analysis/CRM-OPENAPI.yaml` (the contract), this note (why and how to use it).

**Method:** read the two CRM route files at base (`server/crm-routes.ts`, `server/crm/pipeline.ts`), the guard (`server/crm-approval.ts`), the reminder worker (`server/crm/reminders.ts`), the auth and error path (`server/http.ts`, `server/app.ts:1566-1573`), then wrote one path per route. Every field name, status code and error code in the YAML comes from that source; nothing is inferred from the UI.

---

## 1. What the YAML contains

| Kind | Count | How it is marked |
| --- | --- | --- |
| Operations on base | 9 | no `x-status` |
| Proposed operations | 7 | `x-status: proposed` + `x-task` |
| Proposed fields on an existing schema | 2 (`value`, `currency`) | `x-status: proposed` + `x-task: 873` |

A mock server may implement the nine base operations as written. The proposed ones are a shape to code against, not a promise: they are marked so a client can gate them.

## 2. The nine operations on base

| Method | Path | Roles that pass | Module gate | Source |
| --- | --- | --- | --- | --- |
| GET | `/api/crm/reminder-rules` | `system_admin`, `back_office`, `master_agency` | yes (DMC) | `crm-routes.ts:32` |
| POST | `/api/crm/reminder-rules` | same | yes (DMC) | `crm-routes.ts:40` |
| PUT | `/api/crm/reminder-rules/{id}` | same | yes (DMC) | `crm-routes.ts:63` |
| DELETE | `/api/crm/reminder-rules/{id}` | same | yes (DMC) | `crm-routes.ts:93` |
| GET | `/api/crm/opportunities` | same | yes (DMC) | `crm/pipeline.ts:94` |
| GET | `/api/crm/opportunities/{id}` | same | yes (DMC) | `crm/pipeline.ts:107` |
| POST | `/api/crm/opportunities` | `master_agency` only | yes | `crm/pipeline.ts:114` |
| PATCH | `/api/crm/opportunities/{id}` | `master_agency` only | yes | `crm/pipeline.ts:147` |
| PUT | `/api/admin/crm/settings/{id}` | `system_admin`, `back_office` | no (platform) | `crm/pipeline.ts:201` |

`sub_agency` passes no CRM route. A platform role reads both books; a DMC reads only its own.

## 3. Error catalogue

One envelope for everything: `{ "error": "<CODE>" }` (`server/app.ts:1572`). There is no `code`/`message` pair and no request id, so a client cannot quote a request id to support.

| Code | HTTP | When | Source |
| --- | --- | --- | --- |
| `INVALID_REMINDER_RULE` | 400 | unknown key, bad trigger, `daysBefore` outside 1..365 | `crm-routes.ts:45`, `:71` |
| `INVALID_OPPORTUNITY` | 400 | bad name, account, owner, next step or stage; empty/no-op PATCH | `crm/pipeline.ts:118-124`, `:152-164` |
| `INVALID_OPPORTUNITY` + `reason: STAGE_MUST_START_AT_LEAD` | 400 | create sent a stage other than `lead` | `crm/pipeline.ts:124` |
| `INVALID_TRANSITION` | 400 | backward or skipped stage, or `lost` from a terminal stage | `crm/pipeline.ts:169`, `:173` |
| `LOST_REASON_REQUIRED` | 400 | `stage: lost` without `lostReason` | `crm/pipeline.ts:170` |
| `LOST_NOTE_REQUIRED` | 400 | `lostReason: other` without a note | `crm/pipeline.ts:172` |
| `INVALID_STALL_DAYS` | 400 | not an integer in 1..365 | `crm/pipeline.ts:204` |
| `RULE_EXISTS` | 409 | duplicate owner + trigger (unique index) | `crm-routes.ts:54`, `:84` |
| `STAGE_CHANGED` | 409 | the stage moved between validation and update | `crm/pipeline.ts:192` |
| `NOT_FOUND` | 404 | missing row, another tenant's row, non-UUID id | `http.ts:151-155`, `crm/pipeline.ts:57-62` |
| `FORBIDDEN` | 403 | role not allowed on the route | `http.ts:17-18` |
| `CRM_NOT_ENABLED` | 403 | DMC module closed | `crm-routes.ts:20-24`, `crm/pipeline.ts:96-97` |
| `CSRF_CHECK_FAILED` | 403 | cookie request without `X-Requested-With: bed4book` | `http.ts:69-70` |
| `UNAUTHENTICATED` / `SESSION_REVOKED` | 401 | no token / revoked session | `http.ts:63-68`, `:85-87` |

`AGENCY_CONTEXT_REQUIRED`, `PASSWORD_CHANGE_REQUIRED`, `PARENT_SUSPENDED`, `DMC_CONTRACT_OUT_OF_TERM` and `DMC_PANEL_CLOSED` are global gates (`http.ts:118-146`) that can answer before the route does. A UI must handle them on every screen, not only on login.

## 4. Field traps the UI will hit

1. **The reminder-rule timestamp key is `created_at`.** `RULE_COLUMNS` aliases `days_before` but not `created_at` (`crm-routes.ts:16`). A `createdAt` mock will not match the real server.
2. **`stageDays` is fractional on PATCH.** The list and read routes floor it; PATCH divides by `86_400_000` and returns a float (`crm/pipeline.ts:197-198`). Format it, do not compare it to an integer.
3. **The opportunity payload carries ids only.** No account name, no owner name (`crm/pipeline.ts:64-73`). #859 maps them from `GET /api/dmc/subagencies` / `GET /api/dmc/users` (operator: `GET /api/admin/agencies`, `GET /api/admin/users`).
4. **The operator cannot write an opportunity.** POST and PATCH are `master_agency` only (`crm/pipeline.ts:23`). `system_admin` gets 403 `FORBIDDEN`. Reads include the operator.
5. **The owner must be a user of the same book.** An owner from another DMC answers 404, not 400 (`crm/pipeline.ts:132-133`).
6. **A new opportunity always starts at `lead`.** `stage` may be sent but only as `lead`; the insert hardcodes `'lead'`.
7. **Stages only move forward.** `lead -> meeting -> offer -> agreement -> active_customer`; `lost` from any open stage (`crm/pipeline.ts:32-35`).
8. **Only two of the four spec triggers exist.** `contract_ending` and `payment_due` (`crm/reminders.ts:15`). The picker must not offer others; the server answers 400 if it does.
9. **Settings are an upsert.** `PUT /api/admin/crm/settings/{id}` creates the row when it is missing (`crm/pipeline.ts:206-211`), so a UI cannot rely on a 404 to mean "not configured". The effective default is 14 days (`crm/pipeline.ts:36`).
10. **Deleting a rule is a hard delete** with the row kept only in the audit snapshot (`crm-routes.ts:99-101`). There is no soft-delete flag to filter.

## 5. Proposed paths

| Path | Task | Why | Shape confidence |
| --- | --- | --- | --- |
| `GET /api/crm/approvals` | #872 | S1-189 has a guard but no decision surface | fields from `crm-approval.ts` (`action` set, `book`, `approverFor`); state/pagination open |
| `POST /api/crm/approvals` | #872 | request a money-out decision | action set is fixed (`refund`, `compensation`, `loss_making`); subject fields open |
| `POST /api/crm/approvals/{id}/approve` | #872 | owner on the operator book, DMC admin on the DMC book | `canApprove()` rules are fixed |
| `POST /api/crm/approvals/{id}/reject` | #872 | keep the rejection reason for the audit | reason is required; 409 when already decided |
| `GET /api/crm/reminders` | #874 | reminder history; `crm_reminders` already has `state` and `skip_reason` | table exists, DTO open |
| `GET` / `PUT /api/crm/settings` | #874 | a DMC sets its own stall days | validation is fixed (1..365), route shape open |
| `value` / `currency` on an opportunity | #873 | the pipeline card needs an amount | migration 141 is reserved; nullability fixed (both nullable) |

`x-status: proposed` is the only marker; a proposed path has no `deprecated` flag because it was never live.

## 6. How to use it

- **Mock server for #859/#871 e2e:** implement the nine base operations first. Point the UI at the mock only for the proposed routes, and keep a switch so the real base answers 404 for them.
- **YAML validation:** `uv tool run --quiet --from openapi-spec-validator openapi-spec-validator docs/analysis/CRM-OPENAPI.yaml` prints `OK`. The file is OpenAPI **3.1**: nullable values use `type: [string, 'null']`, never `nullable: true`.
- **Paste-safe:** no secrets, no tokens, no real agency ids in the examples.

## 7. What this file does not model

- **Customer 360 (S1-180) and churn (S1-181)** live only in PR #424 (`server/crm-360.ts`), draft and CONFLICTING.
- **Cases (S1-185..S1-187)** live only in PR #465 / #492 (`server/crm/cases.ts`, `server/crm/complaint-mail.ts`), both CONFLICTING.
- **Satisfaction (S1-188)** lives only in PR #671 (`server/crm/scores.ts`), MERGEABLE and non-draft (state re-read 2026-11-25T23:55Z).
- **Timeline (B9)** has no route and no test ID yet; task #876 covers the proposal.

Modelling a conflicting PR would freeze a shape that may change on rebase. The base surface is the only part a client can rely on today, and that is what the nine operations above describe.

## 8. Evidence table

| Behaviour | Code | Test on base |
| --- | --- | --- |
| Rule CRUD, tenant scope, duplicate 409 | `crm-routes.ts:32-104` | `tests/server/crm3-reminders.test.ts` |
| Reminder fires once per subject and period | `crm/reminders.ts:50,95` | `tests/server/crm3-reminders.test.ts` |
| Opportunity pipeline, forward-only stages, lost rules | `crm/pipeline.ts:114-193` | `tests/server/crm2-pipeline.test.ts` |
| Stall flag and escalation, once per level | `crm/pipeline.ts:64-73`, `:221-254` | `tests/server/crm2-pipeline.test.ts` (S1-183) |
| Operator sets stall days, 1..365 | `crm/pipeline.ts:201-219` | `tests/server/crm2-pipeline.test.ts` |
| CRM module gate (403 `CRM_NOT_ENABLED`) | `crm-routes.ts:20-24`, `crm/pipeline.ts:45-50` | `tests/server/crm2-pipeline.test.ts`, `crm3-reminders.test.ts` |
| Money-out guard (pure functions, no HTTP) | `crm-approval.ts:11-35` | `tests/server/crm-approval.integration.test.ts` (guard only) |
| Error envelope | `app.ts:1566-1573`, `http.ts:12` | covered indirectly by the CRM suites |
