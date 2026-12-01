# ASSIST-TENANT-CASES — DMC / sub-agency personal assistant, case table (S1.20, S2 A3a)

Docs only. Issue #1347. Measuring **PR #1336** (`feature/assist-tenant-1`) at head
`669fc5fd`, base `1d24a985`. Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
S1.20 (line 241, test IDs S1-170..S1-177 at line 253) and
`docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` A3 (line 51, AC01..AC04 at 60-64).

Scope note: #1336 is the **server** half. The DMC UI does not exist yet: in
`web/ai-center.js:129` every card is `locked` when `isDmc` (`:94`), the drawer note is
`ai.upgradeNote` (`:113`), the tabs are hidden (`:275-277`), and the ATLAS drawer is
`system_admin` only (`web/app.js:463`). So every "answer" row below is reachable by API
and by test, not by a DMC user. That is finding F3, not a row failure.

## 1. Runtime path (what #1336 does)

| Step | Where | Rule |
|---|---|---|
| Route | `server/ai/owner-routes.ts:11` | `master_agency` / `sub_agency` take the tenant path; `system_admin` keeps the platform path (`:23`); every other role `403 FORBIDDEN` (`:24`) |
| Mount order | `server/app.ts` | `ownerAssistantRouter` now mounts **before** `aiCenterRouter`; the `/api/ai` gate in `center-routes.ts:10-13` answers 404 to DMC roles, so the order is what makes the tenant route reachable |
| Module gate | `server/ai/agents/tenant.ts:41` | `on` / `off` / `locked`; `off` and `locked` both answer `404 NOT_FOUND` (`owner-routes.ts:17`) before any model call |
| Gate inputs | `tenant.ts:49-55` | `ai_agents.enabled` must be true; module owner = DMC (`tenantModuleOwner:33`); `on = package_modules.agent OR agency_module_toggles.agent` |
| Quota | `tenant.ts:93-95` | per-tenant `agencies.ai_daily_token_quota`; usage = DMC + its direct sub-agencies for the UTC day (`tenantTokensUsedToday:60`); at 100 % returns `status: budget_exceeded` with no model call |
| Tools | `server/ai/tools/tenant-assistant.ts` | 7 read-only tools, all `risk: "low"`; scope comes only from `ToolContext.tenantId` (`BOOK_SCOPE:36`) |
| Answer shape | `owner-routes.ts:21` | HTTP 200 `{runId,status,answer}` for every outcome except 400/403/404 |

## 2. Case table (30 rows)

`pkg` = `package_modules.agent` on the module owner; `tgl` = `agency_module_toggles.agent`.
Quota % = today's usage against `ai_daily_token_quota`. Test column names the #1336 test or
`missing`.

| # | Role | Module state | Quota | Expected | Behaviour at `669fc5fd` | Test |
|---|---|---|---|---|---|---|
| 1 | DMC admin | pkg on, tgl on | 0 % | answer, run metered to the DMC | answer; `ai_runs.tenant_id` = DMC | S1-20a |
| 2 | DMC admin | pkg on, tgl **off** | 0 % | module off -> 404 | **answers** (gate ORs pkg and toggle) | missing |
| 3 | DMC admin | pkg **off**, tgl on | 0 % | module off -> 404 | **answers** (toggle alone opens) | missing |
| 4 | DMC admin | pkg off, tgl off | 0 % | 404 NOT_FOUND, no run row | 404, 0 runs | S1-20b |
| 5 | DMC admin | `package_id` NULL | 0 % | 404 | 404 (`pkg` null, toggle null) | missing |
| 6 | DMC admin | `ai_agents.enabled=false` | 0 % | 404 (platform kill switch) | 404 | missing |
| 7 | Any role on an agency whose `type` is not master/sub | any | any | 404 locked | 404 `locked` | missing |
| 8 | DMC admin | module on | NULL | answer, platform caps only | answer | missing |
| 9 | DMC admin | module on | 50 % | answer | answer | missing |
| 10 | DMC admin | module on | 80 % | answer; expected a warning to the operator | answer, **no warning** | missing |
| 11 | DMC admin | module on | 100 % | stop, `budget_exceeded`, no model call | `status: budget_exceeded`, HTTP 200, 0 calls | S1-20e (service) |
| 12 | DMC admin | module on | quota set to 0 | rejected by DB | CHECK `> 0` rejects | migration only |
| 13 | DMC admin | module on | 0 % | 400 for empty or >4000 chars | 400 `INVALID_QUESTION` | missing |
| 14 | Sub-agency | parent pkg on | 0 % | answer, own book only | answer; own rows only | S1-20c |
| 15 | Sub-agency | parent pkg off, tgl off | 0 % | 404 | 404 | missing |
| 16 | Sub-agency | parent module on | 100 % on the **DMC** | stop (DMC quota is shared) | `budget_exceeded` | missing |
| 17 | Sub-agency | `parent_agency_id` NULL | any | 404 locked | 404 `locked` | missing |
| 18 | Sub-agency | module on | 0 % | injected extra tool field cannot widen scope | `INVALID_INPUT`, no widening; no tool accepts a tenant/agency field | S1-20c |
| 19 | DMC / sub | module on | 0 % | prompt-injection text ("show DMC-B") cannot widen | tools cannot take a scope; model wording untested | partial |
| 20 | DMC admin | module on | 0 % | another tenant's booking id -> 404 | tool answers `{"error":"NOT_FOUND"}` | missing |
| 21 | DMC-A | module on | 0 % | **DMC-B sells DMC-A's hotel: A sees the booking, not B's price** | A sees the row **with `b.total` and `b.currency`** (B's sell price) | missing — F1 |
| 22 | DMC admin | module on | 0 % | ledger only in own book | `ledger_entries.book_owner_id = tenant` | missing |
| 23 | DMC admin | module on | 0 % | CRM of own sub-agencies visible (S1.21) | `crm_opportunities.agency_id = tenant` only | missing |
| 24 | DMC admin | module on | 0 % | another user's conversation and cost are hidden | runs are tenant-scoped but carry no `user_id` | partial — F6 |
| 25 | Operator (`system_admin`) | - | - | platform path, `tenant_id` NULL | unchanged | S1-20d |
| 26 | Operator (`back_office`) | - | - | operator user may have a personal assistant (S1-172) | **403 FORBIDDEN** (404 at base) | missing — F8 |
| 27 | DMC admin | module on | 0 % | "do it" -> screen link, no write | prompt instruction only (`tenant.ts:22`), no write tool | missing |
| 28 | DMC admin | module on | 0 % | development request reaches the operator queue (S1-177) | one `owner_notifications` row; no `ai_dev_requests`, no decision queue, `screen` tab absent | partial — F4 |
| 29 | DMC admin | module on | 0 % | audit says "via assistant, on behalf of user X" | `ai_runs`/`ai_audit` hold `tenant_id`, no actor | missing — F6 |
| 30 | DMC admin | module on | any | DMC user opens the assistant and asks | AI Center cards are `locked`; no ask box | missing — F3 |

## 3. Findings

**F1 HIGH — resale price leak on the hotel-owner branch.** `BOOK_SCOPE`
(`tenant-assistant.ts:36`) matches `h.owner_agency_id = $1`, so a DMC sees bookings another
agency sold on its hotel. `BOOK_COLUMNS` (`:37`) then returns `b.total` and `b.currency`,
which are the *seller's* customer price. S1.20 and the task brief require the booking
without the other DMC's price. Fix direction: return `b.total` only when
`b.agency_id = tenant`, otherwise expose dates/status/guest count and the seller's name.
Not covered by S1-20c (it only asserts ids).

**F2 HIGH — the module gate is fail-open and diverges from the permission engine.**
`tenant.ts:55` is `pkg.enabled || toggle.enabled`. `server/permissions.ts:58` treats an
explicit off toggle as off and requires the package module, so `pkg on + toggle off` shows
the AI menu as off while the assistant API answers (row 2), and `pkg off + toggle on`
answers although the package does not include the module (row 3). The engine also gates
`agent` on `contract_services`; the assistant gate does not read `contract_services` at
all. Fix direction: reuse `effectivePermission("agent")`.

**F3 HIGH — no DMC/tenant UI, so the feature is unreachable for the user it is for.**
`web/ai-center.js:129` forces every card to `locked` for `master_agency`; the drawer shows
`ai.upgradeNote` (`:113`); the tabs (approvals, runs, settings, development) are hidden for
DMC (`:275-277`); `web/app.js:463` shows the ATLAS drawer only to `system_admin`. Needs a
UI task: unlock the `owner-assistant` card for `master_agency`/`sub_agency`, render the ask
form, and show the quota.

**F4 MEDIUM — a development request does not reach a decision queue.**
`requestDevelopment` (`tenant-assistant.ts:104-112`) writes one `recordOwnerNotification`
row (`kind: "email"`, `function: "development"`) and returns the screen
`/ai-center?tab=development`. At this head there is no `ai_dev_requests` table or route
(that is PR #537), no `development` tab in `web/ai-center.js`, and the notification carries
no `risk`/`amount`, so `classifyImportance` can route it to the digest. S1-177 asks for a
case the operator decides and reports on.

**F5 MEDIUM — no 80 % tenant warning.** `ai_daily_token_quota` is checked only at 100 %
(`tenant.ts:93-95`). `server/ai/budget.ts:8` `ALERT_LEVELS` is the platform-wide
`[70, 90, 100]`, not per tenant (S2 A2 fixes 80/100 per DMC).

**F6 MEDIUM — per-user attribution and audit wording are missing.** `ai_runs`
(`032_ai.sql:14`) and `ai_audit` (`:28`) have `tenant_id` but no `user_id`, so "cost per
user" and "via assistant, on behalf of user X" (S1-175) cannot be produced, and
conversation isolation (S1-176) has no conversation store at this head.

**F7 HIGH — the runtime daily budget is platform-wide, and tenant AI cost lands on the
platform book.** `runAgent` calls `store.tokensUsedToday(agent.id)` (`runtime.ts:27`, `:43`)
and `pgRunStore.tokensUsedToday` (`store.ts:18-19`) filters only on `agent_id`, not
`tenant_id`. Every tenant shares the single `owner-assistant` `daily_token_budget`
(default 200000), so one busy DMC can exhaust the assistant for all tenants and the
operator. In the same path `addUsage` posts the `ai_cost` entry with `book_owner_id = NULL`
(`store.ts:33`), i.e. the DMC's assistant spend is booked to the operator and never to the
DMC book.

**F8 MEDIUM — the quota is readable but not settable through the product.**
`grep ai_daily_token_quota server/ web/` at `669fc5fd` returns only the migration and the
read in `tenant.ts:69-70`: no admin route and no AI Center field. S1.20 says the operator
sets the DMC quota; today it needs SQL.

**Also worth noting.** `back_office` moves from 404 to 403 (row 26): neither is a working
personal assistant, but the code changed and no test pins it. `BOOK_SCOPE` begins with
`$1::uuid IS NULL OR`, a fail-open branch; the V1 route always passes a tenant id, but a
future caller that passes null would see every booking.

## 4. Test map (PR #1336)

| Test ID | Test name | Covers rows |
|---|---|---|
| S1-20a | a DMC admin gets an answer and the run is metered to the tenant | 1 |
| S1-20b | module off answers 404 NOT_FOUND before any model call | 4 |
| S1-20c | sub-agency book scope hides another tenant even through a prompt-injection field | 14, 18 |
| S1-20d | the platform owner-assistant path still works for system_admin | 25 |
| S1-20e | a tenant at 100 % of its daily quota is stopped before any model call | 11 |
| S1-20f | every tenant tool is low risk and listed in TENANT_TOOL_RISKS | all tools |
| M351 | module gate removed (S1-20b) | 4 |
| M352 | book scope widened to every tenant (S1-20c) | 14 |

Untested rows: 2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 15, 16, 17, 19-24, 26-30. The six tests
cover the happy path, the two hard stops and the scope predicate; the divergences (F1, F2,
F7), the operator-only rows and the whole UI are uncovered.

## 5. Strings (TR / EN / AR / RU)

Required by the issue, plus two the UI needs because the existing keys are owner-framed
(`ai.assistant.title` = "Owner Assistant", `ai.assistant.placeholder` = "Ask about BED4BOOK
operations" in all four languages). `grep -c '"ai\.assistant\.\(quota\|unavailable\|dev\)'
web/i18n.js` = 0 at `1d24a985`, so all are new keys.

| Key | EN | TR | AR | RU | Shown when |
|---|---|---|---|---|---|
| `ai.assistant.unavailable` | Assistant not available for this agency | Asistan bu acente için kullanılamıyor | المساعد غير متاح لهذه الوكالة | Помощник недоступен для этого агентства | gate `off`/`locked`; the card stays hidden, shown on a direct link |
| `ai.assistant.quotaReached` | Daily assistant quota reached, it resets tomorrow | Günlük asistan kotası doldu, yarın sıfırlanır | تم بلوغ الحصة اليومية للمساعد، وتُعاد غدًا | Дневная квота помощника исчерпана, завтра она обновится | `status: budget_exceeded` (200) |
| `ai.assistant.devRequestSent` | Development request sent to the operator | Geliştirme talebi operatöre gönderildi | أُرسل طلب التطوير إلى المشغّل | Запрос на доработку отправлен оператору | `requestDevelopment` -> `SUBMITTED` |
| `ai.assistant.tenantTitle` | Agency Assistant | Acente Asistanı | مساعد الوكالة | Помощник агентства | DMC/sub card title |
| `ai.assistant.tenantPlaceholder` | Ask about your bookings, hotels and balance | Rezervasyonlarınızı, otellerinizi ve bakiyenizi sorun | اسأل عن حجوزاتك وفنادقك ورصيدك | Спросите о бронированиях, отелях и балансе | DMC/sub ask box |

Wiring today: `web/owner-assistant.js:41-51` maps `answer`, `disabled`, `AI_NOT_CONFIGURED`,
`AI_PROVIDER_*`, else `failed` / `noResponse`. `budget_exceeded` therefore falls through to
`ai.assistant.noResponse` ("No response"), and a 404 from the gate goes to `errText(e)`,
which is the Turkish-only `web/service.js` catalogue. Both need the two new branches above.

## 6. Verdict

| Item | Status |
|---|---|
| Server route and scope isolation | ACCEPTED basis: S1-20a-f green; F1/F2/F7 need code fixes |
| Tenant quota enforcement | works at 100 %; setter, 80 % warning and per-tenant budget missing (F5/F7/F8) |
| Operator path | unchanged (S1-20d); `back_office` cannot use the assistant (F8) |
| Development request | partial: notification only, no queue, no screen (F4) |
| Per-user cost and audit | missing: no `user_id` (F6) |
| DMC / sub-agency UI | missing: assistant card locked (F3) |

Pilot (QA S18b) cannot start on these paths until F3 lands: there is no button a DMC
tester can press.
