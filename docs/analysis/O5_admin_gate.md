# O5 — Admin approval gate + one-click suspend of panel and addresses (S1-044, S1-046)

Analysis only. No product code. Backlog item **O5** from `docs/BED4BOOK_IS_PLANI.md` (IS_PLANI Phase 3).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.5, steps 5 and 7, plus the S1.5
acceptance line "askı tüm adresleri/çocukları kapatır" and the § S1.6 line that repeats it for S1-064.
Branch: `analysis/o5-admin-gate`. Base: `claude/clever-thompson-awnwcc` (head `db37866` at writing).
Format follows `docs/analysis/C2_credit_chain.md` (#172).

Step 1 (source inventory) was posted as a comment on the task issue and is summarised below.
Step 2 is the table. Step 3 (gap list with Given/When/Then) follows in the next run.

## Step 1 — source inventory (short)

Spec sentences in play:

- S1.5 step 5: "Son operatör admin onayı gerekir. Panel **iki imza + dört onaylı belge + admin onayı**
  tamamlanana kadar **KAPALI** kalır. Başlangıç/bitiş tarihi, askı ve ebeveyn durumu ayrıca erişim
  kapısıdır." → **S1-044**
- S1.5 step 7: "**Tek tık suspend** DMC panelini ve tüm DMC adreslerini kapatır; çocuk hesaplara erişim
  de kapanır. Yeniden açma, diğer etkinlik/onay şartlarını baypas etmez." → **S1-046**

Read scope, by name only (no repo-wide scan):

| Area | File |
| --- | --- |
| Gate state | `server/migrations/076_dmc_onboarding.sql` |
| Panel enforcement | `server/http.ts` (`resolveSession`, `authenticate`, `ONBOARDING_REACHABLE`) |
| Login gate | `server/app.ts` (`POST /api/auth/login`, `allowed` expression) |
| Onboarding API | `server/onboarding-routes.ts` |
| Suspension candidate | `server/admin-routes.ts` (`GET`/`PATCH /api/admin/agencies*`) |
| DMC view of subs | `server/dmc-routes.ts` (`/api/dmc/subagencies*`) |
| Supply filter | `server/migrations/010_distribution_rules.sql:effective_agency_sales`, `server/app.ts:LOAD_CANDIDATES_SQL` |
| UI | `web/app.js` (agency list toggle), `src/ui/shell.js` + `src/domain/tenants.js` (demo prototype) |
| Existing tests | `tests/server/dmc-onboarding.integration.test.ts`, `dmc-signatures.integration.test.ts`, `v1-flows.integration.test.ts`, `distribution-rules.integration.test.ts` |
| Preceding slice | PR #137, branch `feature/o4-dmc-documents-s1-043`, commit `e7e61f8` (tests only, still OPEN) |

Facts that drive the table:

1. `dmc_onboarding` already holds every gate and the DB invariant:
   `admin_approved` (L19, default false), `panel_open` (L21, default false), and constraint
   `dmc_onboarding_panel_open_gate` (L27-31) which forbids `panel_open=true` unless both signatures,
   `documents_approved = 4` and `admin_approved` are true.
2. **No code writes `admin_approved` or `panel_open`.** Every `panel_open` occurrence in `server/**/*.ts`
   is a read: `server/http.ts:72` and the `GET /api/operator/dmcs/:id` projection
   (`server/onboarding-routes.ts:357`). `server/onboarding-routes.ts` writes only
   `contract_signed_bed4book` / `contract_signed_dmc` (via `syncSignatureGates`, L258-268). So the
   final gate is a column with no operator action behind it.
3. The gate is enforced on every request: `server/http.ts:111-113` returns 403 `DMC_PANEL_CLOSED` for any
   agency user whose role is not `system_admin` when `panel_open` is false, with two exemptions —
   the DMC contract-acceptance endpoint (`ONBOARDING_REACHABLE`, L94, tested by S1-042e) and paths
   starting `/api/operator/`.
4. Suspension today is `agencies.active = false`, set by `PATCH /api/admin/agencies/:id`
   (`server/admin-routes.ts:605-655`; `active` guard at L619, `UPDATE` at L647, audit action
   `agency.updated` at L652). Roles: `system_admin | back_office | master_agency`. The one-click UI
   exists at `web/app.js:2373-2382` ("Pasifleştir" / "Etkinleştir" → the same PATCH).
5. `active=false` blocks login (`server/app.ts:119`, `allowed` includes `user.agency_active`) and revokes
   live sessions (`server/http.ts:76-78`, `SESSION_REVOKED`). Proven by
   `tests/server/v1-flows.integration.test.ts:301` "D2 logout, user deactivation and agency deactivation
   revoke existing sessions".
6. Child accounts are **not** covered. `resolveSession` reads only the user's own `agencies.active`
   (`server/http.ts:71-74`). A sub-agency of a suspended DMC still logs in and still reaches its own
   `/api/agency/*` panel. The only downstream effect is supply: `effective_agency_sales` joins
   `bp.active` on the parent (`010_distribution_rules.sql:88`) and `LOAD_CANDIDATES_SQL` joins
   `sa.active` / `oa.active` (`server/app.ts:245`, `:255`), so marketplace search drops the suspended
   DMC's chain. `tests/server/distribution-rules.integration.test.ts:281` "D7 an inactive buyer DMC or
   seller DMC gets nothing through a rule" asserts exactly that, and nothing more.
7. Contract term is stored but never enforced: `dmc_contracts.starts_on` / `ends_on` exist
   (`server/migrations/079_dmc_contract.sql:15-16`, `CHECK starts_on < ends_on` L28) and are only
   serialised to JSON in `server/onboarding-routes.ts:107-108`. No gate reads them.
8. Addresses/domains are **not in this repo's runtime**. `dmc_onboarding.subdomain` is stored and
   returned as `<slug>.bed4book.com` (`server/onboarding-routes.ts:353-362`); no host-header routing
   exists in `server/` (no read of `req.headers.host`, `x-forwarded-host` or `hostname`). DNS/TLS/vhost
   provisioning lives outside the repo.
9. The demo layer already prototypes the behaviour the spec wants, but it is dead code for the server:
   `src/domain/tenants.js:14-16` (`LIC.toggle` flips `Aktif` ⇄ `Askıda`, records a reason, logs, and
   says "DMC'nin tüm adresleri aynı anda kapandı"), and `src/ui/shell.js:19` renders a closed-address
   screen on login. Useful as the interaction shape; not a server-side gate.

## Step 2 — spec sentence → test ID → symbol → test

Legend: **BUILT** = a symbol performs this behaviour. **PARTIAL** = the state exists but nothing
exercises or enforces part of the sentence. **NOT BUILT** = no symbol performs it at all.

| # | Spec sentence (§ S1.5) | Test ID | Existing symbol `file:symbol` | Existing test |
| --- | --- | --- | --- | --- |
| 1 | step 5, clause 1: "Son operatör admin onayı gerekir." — the final operator admin approval is required before the panel opens. | **S1-044** | **NOT BUILT.** Column exists (`server/migrations/076_dmc_onboarding.sql:dmc_onboarding.admin_approved`, L19, default `false`), but no route writes it: `server/onboarding-routes.ts` defines 8 operator/DMC routes and none of them sets `admin_approved` or `panel_open`. There is no `/api/operator/dmcs/:id/approve`. | **NONE** |
| 2 | step 5, clause 2: "Panel iki imza + dört onaylı belge + admin onayı tamamlanana kadar KAPALI kalır." — the panel stays CLOSED until two signatures, four approved documents and the admin approval are complete. | **S1-044** | **PARTIAL.** Enforcement BUILT: `server/http.ts:authenticate` L111-113 → 403 `DMC_PANEL_CLOSED`; state read in `resolveSession` L72-74; DB invariant `076_dmc_onboarding.sql:dmc_onboarding_panel_open_gate` L27-31. Signature gates BUILT: `server/onboarding-routes.ts:syncSignatureGates` L258-268 (writes `contract_signed_bed4book` / `contract_signed_dmc`). Document gate **NOT BUILT in base**: `documents_approved` is read at `server/onboarding-routes.ts:357` but written nowhere; the O4 slice that writes it is PR #137 (`feature/o4-dmc-documents-s1-043`, `e7e61f8`) and is still OPEN. Admin gate NOT BUILT (row 1). Nothing ever sets `panel_open=true`, so a fully gated DMC is still closed — the last step of the gate has no code. | **PARTIAL:** `tests/server/dmc-onboarding.integration.test.ts:79` "S1-040 a DMC whose gates are incomplete is refused with DMC_PANEL_CLOSED, and the database refuses to open it" (DB constraint only), `:45` "S1-040 DMC is opened by the operator, starts closed"; `tests/server/dmc-signatures.integration.test.ts:88-94`, `:139-143`, `:184-189`. No test is named S1-044 and no test reaches an open panel through the API — `dmc-onboarding.integration.test.ts:97` opens it with a raw `UPDATE`. |
| 3 | step 5, clause 3: "Başlangıç/bitiş tarihi, askı ve ebeveyn durumu ayrıca erişim kapısıdır." — contract start/end date, suspension and parent status are additional access gates. | **S1-044** | **PARTIAL, three separate holes.** (a) Term: **NOT BUILT** — `dmc_contracts.starts_on`/`ends_on` (`079_dmc_contract.sql:15-16`) are only serialised (`server/onboarding-routes.ts:107-108`); no gate reads them, so an expired or not-yet-started contract keeps the panel open. (b) Suspension as a gate: **BUILT indirectly** through `agencies.active` (see rows 4-6); it is not a separate flag on `dmc_onboarding`. (c) Parent status: **NOT BUILT** — `server/http.ts:resolveSession` L71-74 selects only the user's own `agencies.active`, so a sub-agency of a suspended or unapproved DMC keeps its own panel open. | **NONE** for (a) and (c). (b) is covered only by `tests/server/v1-flows.integration.test.ts:301` (login/session revocation) — not by a gate test. |
| 4 | step 7, clause 1: "Tek tık suspend DMC panelini … kapatır." — one click suspends the DMC panel. | **S1-046** | **PARTIAL.** One click exists: `server/admin-routes.ts:PATCH /api/admin/agencies/:id` L605-655 (`active` L619, `UPDATE` L647, audit `agency.updated` L652) + UI `web/app.js:2373-2382`. Effect: login blocked (`server/app.ts:119`), live sessions revoked (`server/http.ts:76-78`). Missing: no distinct "suspended" state or reason text, no suspension-specific audit action (it is `agency.updated`), it does not touch `dmc_onboarding.panel_open`, and nothing separates suspend from an ordinary edit at the role level. | **PARTIAL:** `tests/server/v1-flows.integration.test.ts:301` "D2 … agency deactivation revoke existing sessions"; `tests/server/distribution-rules.integration.test.ts:281` "D7 an inactive buyer DMC or seller DMC gets nothing through a rule". No test named S1-046. |
| 5 | step 7, clause 2: "… ve tüm DMC adreslerini kapatır." — and closes all DMC addresses. | **S1-046** | **NOT BUILT (in-app).** `dmc_onboarding.subdomain` is stored (`076_dmc_onboarding.sql:13`) and returned as `<slug>.bed4book.com` (`server/onboarding-routes.ts:353-362`), but no host routing exists in `server/`. The login page's closed-address screen is demo-only (`src/ui/shell.js:19`, `src/domain/tenants.js:14-16`). Real DNS/TLS/site provisioning is outside this repo, so the app can only own the session and the marketplace listing. | **NONE** |
| 6 | step 7, clause 3: "… çocuk hesaplara erişim de kapanır." — access for child accounts closes too. | **S1-046** | **NOT BUILT.** `server/http.ts:resolveSession` L71-78 checks `user.agency_id` → that agency's `active` only. A sub-agency of a suspended DMC keeps a valid session and keeps calling `/api/agency/*`. `server/admin-routes.ts:PATCH /api/admin/agencies/:id` updates one row, never the child tree. Downstream, supply is filtered (`010_distribution_rules.sql:88` `bp.active`; `server/app.ts:245`, `:255`), so the children stop selling — but they are not "closed". | **NONE** (D7 asserts the supply effect only, `tests/server/distribution-rules.integration.test.ts:281`) |
| 7 | step 7, clause 4: "Yeniden açma, diğer etkinlik/onay şartlarını baypas etmez." — re-opening does not bypass the other activity/approval conditions. | **S1-046** | **PARTIAL.** The split already holds by construction: `active=true` restores login but does not touch `panel_open`, and `panel_open` is guarded by the DB constraint, so re-opening cannot open a panel with a missing signature/document/admin gate. It does, however, bypass the two gates that were never wired: contract term (row 3a) and parent status (row 3c). No audit trail records "reopened by X at T with the gates in state Y". | **NONE** |

### Row summary

| Test ID | Status | What exists | Gap lines |
| --- | --- | --- | --- |
| S1-044 | PARTIAL | gate state, DB invariant, signature gates, per-request 403 | operator approval route, document gate (PR #137), `panel_open` writer, term gate, parent gate, tests |
| S1-046 | PARTIAL | `agencies.active` one-click, login block, session revoke, supply filter | address/domain suspension, child-account closure, suspension reason + dedicated audit, re-open guard tests |

Step 3 (gap list with Given/When/Then per NOT BUILT row, and the migration note) follows in the next
run, as the task steps require one step per run.
