# DEV-REQ-CASES — development request box cases (S1.20 / S1-177)

Task #1135. Docs only. Base `claude/clever-thompson-awnwcc`: **no dev-request code exists**
(`grep -rn "dev-request\|devRequest" server/` = 0 hits, no `125_ai_dev_requests.sql`). Everything below is
measured on PR #537 `feature/ai6-dev-request-box` @ `0e00f477` (OPEN, MERGEABLE): `server/ai/dev-requests.ts`,
`server/ai/center-routes.ts:192-234`, `server/migrations/125_ai_dev_requests.sql`,
`tests/server/ai6-dev-request-box.integration.test.ts`.

Flow as built: an assistant (or a user) opens a request with what/why/module -> the request belongs to the
asker's **DMC tenant** -> the operator decides -> approval sets `docs_pr_required = true` (R1), rejection
needs a reason -> every state change writes an `ai_dev_request_events` row.

## 1. Cases

Columns: case | who | action | server result | event/audit row | test ID.

| # | Case | Who | Action | Server result | Event row | Test |
| --- | --- | --- | --- | --- | --- | --- |
| DR-01 | Assistant opens a request, no action taken on the data | system_admin assistant | `POST /api/ai/dev-requests` `{what,why,module}` | `201` + the row (`state='pending'`) | `created` | S1-177a |
| DR-02 | Missing `what`/`why`/bad module | any | same POST, empty body | `400 INVALID_INPUT` (`validNewRequest` `:21`) | none | S1-177f |
| DR-03 | Module outside the pattern | any | `module = "HOTEL!"` | `400` (`MODULE_RE` `:16` = `^[a-z0-9][a-z0-9_-]{1,39}$`, mirrored by the DB CHECK `125:9`) | none | S1-177f |
| DR-04 | `what` over 200 chars, `why` over 1000, or an extra field | any | POST | `400 INVALID_INPUT` (`validNewRequest:25-29`: exact key set + length checks, mirrored by the DB CHECK `125:10-11`) | none | S1-177f (message shape); extra-field case untested |
| DR-05 | Request lands in the asker's DMC | sub_agency user | POST | `tenant_id` = the parent DMC (`tenantOf` `:40-44` `COALESCE(parent_agency_id,id)`) | `created` | S1-177a |
| DR-06 | Another DMC reads it | master_agency of DMC-B | `GET /api/ai/dev-requests/:id` | `404` (scope clause `:48-50`, `getDevRequest` `:69-75`) | none | S1-177b |
| DR-07 | Second DMC lists | master_agency B | `GET /api/ai/dev-requests` | only its own rows, last 200 (`:65`) | none | S1-177b |
| DR-08 | Operator lists | system_admin | GET list | every tenant | none | S1-177a/b |
| DR-09 | Operator approves | system_admin | `POST /:id/decision {decision:"approve"}` | `200`, `state='approved'`, **`docs_pr_required=true`** | `decision`, body `approved: docs PR required (R1)` | S1-177c |
| DR-10 | Non-operator approves | master_agency | same | `404` (`center-routes.ts:219` `!isOperator -> missing`) | none | S1-177c |
| DR-11 | Requester decides own request | sub_agency | same | `404` (same guard) | none | S1-177c |
| DR-12 | Reject without a reason | system_admin | `{decision:"reject"}` | `400 REASON_REQUIRED` (`:225-226`) | none | S1-177d |
| DR-13 | Reject with a reason | system_admin | `{decision:"reject",reason:"out of V1"}` | `200`, `state='rejected'`, reason stored; **the only "notification" is the event row** - `server/ai/dev-requests.ts` imports no notify helper and the route block calls none | `decision` with the reason | S1-177d (see gap) |
| DR-14 | Decide twice | system_admin | second decision | `409 ALREADY_DECIDED` (`:87`, `:93`) | none | **gap** |
| DR-15 | Decide a request that does not exist | system_admin | `POST /does-not-exist/decision` | `404` (`idOK` then `missing`) | none | **gap** |
| DR-16 | Report by module | system_admin | `GET /api/ai/dev-requests/report` | per-module counts (`:100-104`) | none | S1-177e |
| DR-17 | DMC asks for the report | master_agency | same | `404` (`devRequestReport` returns `null` `:101`) | none | S1-177e |
| DR-18 | Foreign id in the path | master_agency B | `GET /:id` with A's id | `404`, not `403` (deliberate: existence is not disclosed) | none | S1-177b |
| DR-19 | Approve after a docs PR exists | system_admin | approve | same as DR-09; nothing checks whether the docs PR exists - the flag is a reminder, not a gate | `decision` | **gap** (R1 is process, not code) |

## 2. Gaps worth a server task

1. **DR-13 "notified" is event-log only.** `dev-requests.ts` imports `Db` and nothing else (`:6`); neither
   the module nor the route block calls `sendNotification`/mail. S1-177d says the requester is notified, so
   either the test asserts only the event row (read it) or the notification is missing. Check
   `tests/server/ai6-dev-request-box.integration.test.ts:141` before writing the feature ticket.
2. **DR-14/15 have no test.** `409 ALREADY_DECIDED` and the `404` on an unknown id are implemented
   (`:87`, `:93`) but untested.
3. **The exact-key rule is strict and undocumented.** `validNewRequest:25-26` rejects any body with a key
   other than `what`/`why`/`module`, so a future `title` or `priority` field silently becomes a `400`. No
   test names that case.
4. **DR-19 approval is a flag, not a gate.** `docs_pr_required` is set and nothing reads it except the view
   (`view()` `:35`). If R1 must be enforced, a follow-up route or worker has to check it.
5. **List cap 200 has no paging.** `listDevRequests` `:65` `LIMIT 200` with no `before`/`offset`; a long
   backlog silently truncates.

## 3. Routes and anchors (branch `feature/ai6-dev-request-box`)

- `POST /api/ai/dev-requests` `center-routes.ts:201`, `GET` list `:205`, `GET /report` `:208`,
  `GET /:id` `:212`, `POST /:id/decision` `:218`.
- Table `ai_dev_requests` `125_ai_dev_requests.sql:5` (`state` CHECK `:12`, `docs_pr_required`,
  `decision_reason` `:14`, consistency CHECK `:18-19`), events `:25`.
- Decision writes `decision_reason` only on reject (`dev-requests.ts:92`) and stamps `decided_by/decided_at`.

## 4. Note on the queue description

The queue line for DEV-REQ-CASES says "development request flow case" (singular). This doc keeps the whole
flow because one case cannot show the tenant isolation, the operator-only guard and the docs-PR rule
together. ATLAS triage -> tech lead -> platform queue remains a process rule, not code; the only place code
touches it is `docs_pr_required`.
