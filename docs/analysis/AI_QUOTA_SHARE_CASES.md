# AI quota share — worked cases for parallel DMC + sub-agency runs

Docs only. Supports #1291 / PR #1336 (`feature/assist-tenant-1`) after the ChatGPT VERIFY HOLD
(#753, 2026-11-27 22:40Z): *"the shared DMC quota is read then allocated without a reservation;
parallel DMC/sub runs can each get `quota - used`."*

- **Measured at:** PR #1336 head `c1eb319e` (branch `feature/assist-tenant-1`, base
  `1d24a985`). Not on base: `server/ai/agents/tenant.ts` and migration 179 exist only on that
  branch (`grep -c ai_daily_token_quota server/migrations/**` = 0 at base).
- **Spec:** `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md` — A1 header line 18, quota/paket row
  line 21, A1 acceptance 29-31, A2 header line 35, metering row 39, quota/warning row 40,
  A2 acceptance 44-47, test ids 49.
- **Scope:** worked cases only. No code, no spec edit, no `web/`. Case verdicts describe the
  branch head; a fix commit moves them.

## 1. What the head actually does

| Step | Code | Behaviour |
| --- | --- | --- |
| Gate | `tenant.ts:42-56` `tenantAssistantGate` | module owner = DMC (parent for a sub), permission via `PERMISSION_SQL`; `lock`ed → 404, off → 404 |
| Quota owner | `tenant.ts:34-40` `tenantModuleOwner` | `master` → self, `sub` with parent → parent id, else `null` |
| Quota value | `tenant.ts:67-71` `tenantQuota` | `agencies.ai_daily_token_quota`; `NULL` = unlimited |
| Used today | `tenant.ts:59-65` `tenantTokensUsedToday` | `SUM(input_tokens+output_tokens)` over `ai_runs` for the owner **and its direct subs**, `started_at >= date_trunc('day', now())` |
| Hard stop | `tenant.ts:94-95` | `used >= quota` → `budget_exceeded`, no model call |
| Per-run cap | `tenant.ts:96-98` | `runBudget = quota === null ? daily : min(daily, quota - used)` |
| Runtime guard | `runtime.ts:27,33,46,79` | `used = store.tokensUsedToday(agent.id)` compared with `agent.dailyTokenBudget` (= `runBudget`) |
| Usage write | `store.ts:30` | tokens added **after** the model call (`addUsage`), so an in-flight run contributes 0 |

## 2. Findings at `c1eb319e`

**F1 (root, High) — no reservation, so the overshoot bound is not 0.** Read-then-allocate: two
or three runs that start together all read the same `used`, and all get `quota - used`. With
`N` concurrent runs the tenant can spend `used + sum_i(runBudget_i)`, i.e. up to
`(N-1) x min(daily, quota-used)` past the cap. Because a run's tokens land only after each model
call (F3), the in-flight ones are invisible even when the second run starts seconds later.

**F2 (High) — the runtime guard reads a platform-wide counter, not the tenant's.** `runTenantAssistant`
passes `dailyTokenBudget: runBudget`, but `runtime.ts:27` computes `used = store.tokensUsedToday(agent.id)`
and `store.ts:18-20` sums `ai_runs` **for the agent id alone, all tenants**. Two consequences:
(a) a tenant with a fresh quota can be refused with `budget_exceeded` and no model call because
*other* tenants already spent the agent's day — the number leaks aggregate platform spend through
behaviour; (b) the runtime guard no longer means "this agent's day" at all, so the same field has
two meanings (configured daily budget on the platform path, tenant remainder here).

**F3 (Medium) — in-flight usage is counted as zero.** `addUsage` runs after the model reply
(`store.ts:30`), and a run that fails before its first `addUsage` writes nothing, so
`tenantTokensUsedToday` under-counts by exactly the work in flight. This is the same shape the
spec forbids for failures: A2 line 39 says unknown consumption must not be shown as zero.

**F4 (Medium, spec drift) — daily vs monthly.** A1 line 21 says *aylık kota* (monthly quota);
the column is `ai_daily_token_quota` (179:3) and the window is `date_trunc('day')`
(`tenant.ts:63`). One of the two must move; decide before the fix hardens the reservation key.

**F5 (Medium) — no 80 % warning on the tenant path.** A2 line 40 requires 80 %/100 % warnings.
The only warning code is `ALERT_LEVELS = [70, 90, 100]` (`server/ai/budget.ts:8`), called from
`server/ai/agents/runner.ts`. Tenant runs never pass through `runner.ts` (the route calls
`runTenantAssistant` directly, `owner-routes.ts:20`), so no warning fires for a DMC quota, and
the levels do not match the spec anyway.

**F6 (Low) — a zero quota cannot be stored.** 179:4 CHECK is `NULL OR > 0`, so "cap 1" is the
smallest storable value and "blocked" is expressed as module off, not quota 0.

**F7 (Low, confirm) — sharing is by parent link only.** `tenantModuleOwner` follows
`parent_agency_id`; a sub of another DMC resolves to that DMC, so no cross-DMC share. A `sub`
row with `parent_agency_id IS NULL` resolves to `null` → gate `locked` → 404, which is the safe
direction.

## 3. Cases

Notation: `Q` = owner quota, `U` = used today at t0, `d` = `ai_agents.daily_token_budget`,
`b_i` = per-run budget actually granted. "Admit" = a model call happens.

| # | Senaryo | Kurulum | Adimlar | Beklenen (fix sonrasi) | Head `c1eb319e` | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| Q01 | tek run, kota bol | Q=100k, U=0, d=10k | DMC 1 run | admit, b=10k, run sonu U=10k | PASS (admit, b=10k) | A1 21 |
| Q02 | tek run, kalan < d | Q=100k, U=95k, d=10k | DMC 1 run | admit, b=5k, cap asilmaz | PASS | A1 21 |
| Q03 | kota dolu | Q=100k, U=100k | DMC 1 run | refuse `budget_exceeded`, 0 token, rezervasyon etkilenmez | PASS (`tenant.ts:94`) | A2 40 |
| Q04 | kalan 1 token | Q=100k, U=99 999 | DMC 1 run | admit, b=1; ilk cagri sonrasi stop | PARTIAL: b=1 verilir, ilk cagri maliyeti 1'i asabilir | A2 40 |
| Q05 | cap 1 | Q=1, U=0 | DMC 1 run | admit, b=1, toplam ≤1 | PARTIAL (ayni sebep: model cagrisi b'den once yapilir) | A2 40 |
| Q06 | null kota = sinirsiz | Q=NULL, d=10k | DMC 3 run ardisik | her run b=10k; kota freni yok | PASS | A1 21 |
| Q07 | **paralel 2 (DMC + sub)** | Q=100k, U=0, d=10k | `Promise.all` DMC + sub, ayni anda | **sum(b) ≤ 100k; kayitli kullanim ≤ Q** | **FAIL: ikisi de b=10k okur; overshoot kapisi acik** | A1 21, A2 40 |
| Q08 | **paralel 3 (DMC + 2 sub)** | Q=100k, U=90k, d=10k | 3 run ayni anda | sum(b) ≤ 10k (oransal/adil bolusum), 1 refuse kabul | **FAIL: 3 x 10k = 30k; cap 3x asilir** | A1 21 |
| Q09 | paralel, kota tam dolu | Q=100k, U=100k | 2 run ayni anda | ikisi de refuse | PASS | A2 40 |
| Q10 | paralel, biri d=0 | Q=100k, U=0, d=0 | DMC + sub | d=0 run refuse/anında stop; digeri admit | PARTIAL: `min(0, ...)` = 0 → runtime ilk guard'da `budget_exceeded`; ama Q07 sinifi ayni | A1 21 |
| Q11 | **baska DMC'nin sub'u** | DMC-A Q=100k U=0; sub, DMC-B'nin altinda | DMC-B sub'u ile run | DMC-A kotasi **kullanilmaz**; B'nin kendi kotasi gecerli | PASS (parent link ile cozulur) | A1 21, A1-AC03 (30) |
| Q12 | **ayni DMC'nin 2 sub'u** | Q=50k, U=0, d=20k | 2 sub paralel | sum(b) ≤ 50k; overshoot 0 | **FAIL (Q07 sinifi)** | A1 21 |
| Q13 | pasif/askida sub | sub `status != 'active'` | sub ile run | 404 veya locked; kota harcanmaz | TBD: gate `agencies` satirini okur ama `status` kontrol etmez (`tenant.ts:30-31`) → run admit eder | A1 28 |
| Q14 | pasif DMC (owner) | owner `status != 'active'` | sub ile run | locked/404 | **FAIL-risk: kontrol yok, ayni satir** | A1 28 |
| Q15 | parent'siz sub | `type='sub'`, `parent_agency_id IS NULL` | run | 404 NOT_FOUND | PASS (`tenantModuleOwner` null) | A1 28 |
| Q16 | modul kapali | `ai_agents.enabled=false` | run | 404 once model cagrisi, 0 token | PASS (`tenant.ts:49-50`, `:90`) | A1 28, A1-AC01 |
| Q17 | paket/kontrat kapali | agent modulu yok | run | 404, 0 token | PASS (`PERMISSION_SQL`, `tenant.ts:54-55`) | A1 30 |
| Q18 | run hata ile biter | model 500 / tool throw | tek run, Q geniş | hata `failed`; **ayrilan rezervasyon serbest**, U gercek tuketime doner | **FAIL (bugun rezervasyon yok; fix ile T12)** | A2 39 |
| Q19 | run timeout | model yanit yok | tek run | timeout sonrasi rezervasyon serbest; bilinmeyen tuketim 0 gibi gosterilmez | **FAIL** (ayni: `addUsage` yazilmaz, U degismez) | A2 39 |
| Q20 | eskalasyon run'i | bir run icinde alt-run | DMC run + eskalasyon | her run ayri olculur; toplam yine Q'yu asmaz | KISMEN: tek run icinde olcum var; paylasim yok | A2 44 |
| Q21 | gun donumu | run 23:59'da baslar, 00:01'de usage yazar | 2 run ardisik | pencere run baslangicina gore (`started_at`); iki gune bolunmez | PARTIAL: `started_at` kullanilir, ama `addUsage` sonra geldigi icin onceki gundeki run ertesi gunun U'suna yazilir | A2 40 |
| Q22 | platform yolu | `system_admin` sorar | platform run + tenant run ayni anda | platform yolu `runner.ts` butcesi ile ayri; tenant U'su platform run'larini saymaz | **FAIL/F1 iliskili: `tokensUsedToday(agent.id)` platform run'larini da toplar; tenant run'lar platform kotasini yer** | A1 21, A2 46 |

### Verdict summary at `c1eb319e`

| Sonuc | Adet | Caseler |
| --- | --- | --- |
| PASS (head'de dogru) | 9 | Q01, Q02, Q03, Q06, Q09, Q11, Q15, Q16, Q17 |
| PARTIAL | 5 | Q04, Q05, Q10, Q20, Q21 |
| FAIL | 6 | Q07, Q08, Q12, Q18, Q19, Q22 |
| TBD (karar/teyit gerekli) | 2 | Q13, Q14 — `agencies.status` kontrolu spec'te var, `tenant.ts:30-31`'de gorunmuyor |

Toplam 22 case: 9 PASS / 5 PARTIAL / 6 FAIL / 2 TBD.

The single defect behind Q07, Q08, Q12 and half of Q22 is F1 (no reservation). Q18/Q19 need the
same reservation to exist before "release on failure" can be tested.

## 4. What the fix must provide (acceptance input for #1291)

1. **Reserve before the model call.** One transaction: no-op UPDATE on the quota owner's
   `agencies` row as the lock, then a *fresh* SELECT of `used` (finished runs) + `reserved`
   (open reservations), then write the reservation. No `FOR UPDATE` (owner rule). Migration 185
   is reserved for it.
2. **Count open reservations in the tenant total.** `tenantTokensUsedToday` must add
   `reserved` for `status='running'` rows, otherwise a parallel run is still invisible.
3. **Reconcile at run end and on failure** — replace `reserved` with the actual tokens; a failed
   or timed-out run releases the remainder (S2 A2 line 39: attainable usage is recorded,
   unknown consumption is not zero).
4. **Tenant-scoped guard.** The runtime comparison must use the tenant remainder, not
   `store.tokensUsedToday(agent.id)` (F2). Either pass a per-run budget plus a tenant-scoped
   used-counter, or keep the runtime guard platform-only and enforce the tenant cap entirely in
   the reservation step.
5. **Tests first:** ASSIST-T11 "parallel DMC + sub runs never exceed the shared quota"
   (`Promise.all`, `sum(budgets) <= Q - U`), ASSIST-T12 "a failed run releases its reservation".
   Current head has T1-T10 only (`tests/server/assist-tenant.integration.test.ts:95-219`,
   assets S1-20a..f + T6-T10). Mutant **M373** is reserved.
6. **Decide F4** (daily vs monthly) and **F5** (80 % warning) before the reservation key is
   frozen: a monthly window changes the key from `(owner, day)` to `(owner, month)`.

## 5. Limits of this sheet

- No test was run: the tenant suite is DB-backed and skips without `DATABASE_URL`
  (`assist-tenant.integration.test.ts:…` uses `{ skip }`), and the branch is not merged.
- Q07/Q08/Q12 verdicts are read from code order (`tenant.ts:92-98` then the model call), not
  from a concurrency run; that is exactly what T11 must convert into an executable check.
- `agencies.status` was checked only for the absence of a predicate in `tenant.ts:30-31`; the
  gate may inherit it through `PERMISSION_SQL`, in which case Q13/Q14 flip to PASS. Asked on
  the issue rather than guessed.
