# QUOTA-GATES-CASES — the daily tenant quota (#1336) against the monthly package gate (#1230)

Task: #1377. Docs only. Measured 2026-11-27 23:36Z at base `1d24a985` by reading the two
unmerged PR heads:

- #1336 ASSIST-TENANT-1, head `63b54bdb` (`feature/assist-tenant-1`): the tenant personal
  assistant, `ai_daily_token_quota` plus `ai_quota_reservations`.
- #1230 AI-PKG-METER-1, head `65f19cd0` (`feature/ai-pkg-meter-1`): `ai_packages`,
  `ai_usage_records`, monthly quota, 80/100 % alerts.

Neither PR is on base and neither branch contains the other. So every row below is what the two
gates **would** do once both are merged, derived from code, not from a running system. No test on
either branch exercises the other gate: `ai_daily_token_quota` has 0 hits in the #1230 tests and
`quota_exceeded` has 0 hits in the #1336 tests.

Spec: S2 A1 (package, agent scope, monthly quota, 404 when off) and S2 A2 (metering, 80/100 %
alerts, stop at 100 %, booking unaffected), `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` lines
21-33 and 37-47; S1.20 owns the assistant surface.

## 1. The two gates in one page

| Gate | Owner of the number | Where the decision is made | Window | Meter source | Status on refusal | Alert |
| --- | --- | --- | --- | --- | --- | --- |
| Daily tenant quota (#1336) | `agencies.ai_daily_token_quota` of the DMC (resolved through `tenantModuleOwner`) | `reserveTenantQuota`, `server/ai/agents/tenant.ts:89-124`, called at `:155` | `date_trunc('day', now())` on `ai_runs.started_at` plus open reservations | `ai_runs.input_tokens + output_tokens` | `budget_exceeded`, runId null, HTTP 200 | none |
| Monthly package quota (#1230) | `ai_packages.monthly_quota` of `meterAgencyId(tenantId)` | `quotaExceeded`, `server/ai/package.ts:157-163`, wired through `runAgent` `quota` hook `server/ai/runtime.ts:29,33,58` | `date_trunc('month', now())` on `ai_usage_records.created_at` | per-call `ai_usage_records` rows | `quota_exceeded` plus `error: AI_QUOTA_EXCEEDED` | 80 and 100 % owner notification (`package.ts:135-151`) |

Module switch: #1336 asks the permission engine for the `agent` module (`tenant.ts:54`,
`PERMISSION_SQL`) and the platform `ai_agents` row (`:49-50`). #1230 asks `ai_packages.enabled`
(`package.ts:27-32`, `package-routes.ts:60-61`) and never the module. Two different definitions of
"AI is on".

Wiring gap, the headline: `runTenantAssistant` calls `runAgent({ store: pgRunStore(db), model },
agent, ...)` with **no `quota` callback** (`tenant.ts:166`), while #1230 wired the callback into
`4desk.ts:78`, `4scout.ts:73` and `runner.ts:46`. So the tenant assistant never consults the
monthly package quota.

## 2. Worked cases

Columns: case, inputs, #1336 result, #1230 result, spec says, gap.

| Case | Inputs | #1336 result | #1230 result | Spec says | Gap |
| --- | --- | --- | --- | --- | --- |
| Q01 assistant run, both gates open | DMC quota 1 000 000 per month, 100 000 used, `ai_daily_token_quota` NULL, package enabled, module on | answer, run metered to the tenant | not consulted (no hook) | A2: monthly quota monitored, stop at 100 % | G1 monthly gate bypassed on the assistant path |
| Q02 monthly quota already 100 % | same, 1 000 000 used, package enabled | answer, run spends more | would stop on 4desk/4scout/runner, not here | A2-AC03 stop AI at 100 % | G1, and no alert fires either |
| Q03 daily quota spent | `ai_daily_token_quota` 1000, 1000 used today | `budget_exceeded`, runId null, no run row | pct 40 %, no alert | A2: AI stops, booking continues | observation: refusal leaves no audit trail (G6) |
| Q04 one run over the daily remainder | quota 300, daily budget 1000 | claim budget 300, run stops at `used >= 300` with `budget_exceeded` | same numbers still counted monthly | A2 metering per run | two statuses must be read together to explain one stop |
| Q05 DMC and sub-agency in parallel | quota owner DMC, remaining 800, two runs asking 1000 each | serialized on the no-op row lock, first 800 then 0, second `budget_exceeded` | not consulted | A2: never hand out the same allowance twice | daily is correct, monthly would still be open |
| Q06 sub-agency run, monthly meter | sub-agency has no `ai_packages` row, parent has 1 000 000 | daily counts parent plus direct subs (`:59-65`, `:96-99`) | `meterAgencyId` returns the sub id, `used_pct` null, gate false | A2: aylik DMC kotasi | G3 monthly quota is per agency, daily is per DMC |
| Q07 sub-agency spend against the parent quota | sub sells 600 000 tokens this month | counted in the parent daily window | recorded under the sub `agency_id` (`store.ts:102`), so the parent monthly total ignores it | A2 monthly DMC quota | G3, parent can exceed its own monthly quota through its subs |
| Q08 80 % alert | DMC at 79 % monthly, then a run pushes it to 81 % | no alert by design | alert only if `quotaExceeded` is asked: false on the assistant path, true on the next 4desk/4scout/runner call | A2-AC03 80 % alert | G2 an assistant-only DMC never sees the 80 % alert |
| Q09 100 % alert and stop | DMC at 99.9 %, one call crosses it | run continues | alert row and notification at the next gate call; the run that crosses is stopped after that call (`runtime.ts:58`) | A2-AC03 | ordering is correct, but only for the wired agents |
| Q10 package allowlist | package `allowed_agents` = `["4desk"]`, assistant id `owner-assistant` | not checked | not checked anywhere: 0 hits outside the migration `170_ai_packages.sql:8` | A1: yetkili agent kapsami stored and enforced | G4 allowlist stored, never enforced |
| Q11 AI off by package, on by module | `ai_packages.enabled` false, `agent` module on, `ai_agents` enabled | assistant answers | `/api/agency/ai/usage` answers 404 | A1-AC01: off means 404 on AI routes | G5 two gates disagree in both directions |
| Q12 AI on by package, off by module | package enabled, module off, operator toggle off | 404 NOT_FOUND (`owner-routes.ts:9-14`) | usage page 200 with quota and billable | A1-AC01 | G5 the DMC sees usage for an assistant it cannot call |
| Q13 platform (operator) run | `tenantId` null | n/a | `meterAgencyId` falls back to the platform owner agency, which has no package row, so pct null and the gate is false | A1: platform path unchanged | platform AI stays uncapped by packages, only by `server/ai/budget.ts` |
| Q14 crashed run | process dies after the claim, before the release | reservation stays `reserved` for the rest of the day, `:100-102` counts it | no involvement | A2: allowance never handed out twice | G7 no expiry or reaper for reservations, so one crash can zero the day |
| Q15 quota set to 0 | operator wants a hard off | DB rejects 0: `CHECK (ai_daily_token_quota IS NULL OR ai_daily_token_quota > 0)`, `179_ai_tenant_quota.sql:3-4` | `monthly_quota >= 0` is legal and 0 means "used_pct divides by 0" is guarded at `package.ts:129` | A1: on/off is a boolean | G8 hard off must go through `enabled` or the module, not the quota |
| Q16 month boundary | run starts 23:59 on the last day, finishes 00:05 | counted in the previous day (`started_at`) | counted in the new month (`ai_usage_records.created_at`) | A2 monthly window | G9 same run lands in two different periods |
| Q17 retry of a meter write | same `idempotency_key` twice | n/a (ai_runs is one row per run) | second write is a no-op, `package.ts:184-193` | A2-AC02 | none |
| Q18 both quotas NULL | daily NULL, no package row | assistant unlimited, only `ai_agents.daily_token_budget` | gate false | A2 | G10 unlimited by default; there is no fail-closed floor |

## 3. Answering the three questions in the brief

**Which gate refuses first.** Today, in a tenant run, only the daily quota can refuse: module gate
(`tenant.ts:42-56`) gives 404, then the claim (`:89-124`) gives `budget_exceeded`. The monthly gate
is not in the path at all. Once the daily quota is NULL, nothing refuses and nothing warns.

**Double counting.** Not within one meter: the daily meter counts finished `ai_runs` by real tokens
and open reservations separately (`:96-104`), and the monthly meter counts call rows once through
the idempotency key (`package.ts:184-193`). Across the two meters one run is deliberately counted
twice, in two windows. The real double-count risk is the aggregation mismatch in Q06/Q07: a
sub-agency run is inside the DMC's daily number and outside the DMC's monthly number.

**Which run status and which alert.** `budget_exceeded` with `runId: null` (no row, no audit) for the
daily stop; `quota_exceeded` plus `AI_QUOTA_EXCEEDED` and a marker usage row for the monthly stop
(`runtime.ts:33-36`, `store.ts:82-108`). Alerts exist only for the monthly thresholds, and only
when the monthly gate is asked.

## 4. Proposal: one gate

Merge the two into one `AiGate` that the runtime always calls, so there is one place to read and one
place to test. Resolve the payer and the meter owner the same way for both windows: the DMC from
`tenantModuleOwner` (`tenant.ts:34-40`), so a sub-agency run is metered to the DMC row for the day
and for the month. Ask three things in a fixed order before the first model call and after every
call: module and package on (one function that ANDs `ai_packages.enabled`, the `agent` module and
`ai_agents.enabled`, and honours `allowed_agents`), then the daily window, then the monthly window,
each returning a reason instead of a bare boolean. Give both windows the same status vocabulary
(`quota_exceeded` with `reason: daily` or `monthly`), always open a run row so the refusal is
auditable, fire the 80/100 % alerts on both windows, and release reservations on a timeout as well
as in `finally`. Two numbers, two windows, one gate.

## 5. Evidence

| Claim | Anchor |
| --- | --- |
| daily claim and lock shape | `server/ai/agents/tenant.ts:89-124` |
| daily stop status and no run row | `server/ai/agents/tenant.ts:155-157` |
| monthly gate wired only for 4desk, 4scout, runner | `server/ai/agents/4desk.ts:78`, `4scout.ts:73`, `runner.ts:46` |
| monthly check before the first call and after each call | `server/ai/runtime.ts:33-36`, `:58` |
| alert thresholds and dedupe | `server/ai/package.ts:10`, `:135-151`, `170_ai_packages.sql:46-52` |
| meter owner falls back to the platform agency | `server/ai/package.ts:108-112` |
| usage rows keyed by the run tenant | `server/ai/store.ts:99-107` |
| `allowed_agents` unused | `170_ai_packages.sql:8`, 0 hits in `server/` |
| no stub test covers both gates | `tests/server/assist-tenant.integration.test.ts` (S1-20a..f, ASSIST-T6..T12), `tests/server/ai-pkg-meter.integration.test.ts` (A1-T01..A2-AC06) |
