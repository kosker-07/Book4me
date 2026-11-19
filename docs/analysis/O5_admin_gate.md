# O5 — Admin approval gate + one-click suspend of panel and addresses (S1-044, S1-046)

Analysis only. No product code. Backlog item **O5** from `docs/BED4BOOK_IS_PLANI.md` (IS_PLANI Phase 3).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.5, steps 5 and 7, plus the S1.5
acceptance line "askı tüm adresleri/çocukları kapatır" and the § S1.6 line that repeats it for S1-064.
Branch: `analysis/o5-admin-gate`. Base: `claude/clever-thompson-awnwcc` (head `db37866` at writing).
Format follows `docs/analysis/C2_credit_chain.md` (#172).

Step 1 (source inventory) was posted as a comment on the task issue and is summarised below.
Step 2 is the table. Step 3 (gap list with Given/When/Then) follows it. The open questions from step 3
were answered by Claude (tech lead) on 2026-11-19; those decisions are recorded in place.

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

## Step 3 — gap list for Jarvis-4 (what to build, with Given/When/Then)

Analysis only. Nothing below is written yet. Each block names the gap, the smallest shape that closes
it, and the test that proves it. Test file to extend: `tests/server/dmc-onboarding.integration.test.ts`
(already seeds DMC A/B and the operator token; S1-040 lives there). Test names follow the existing
`S1-0NN <letter> <sentence>` convention so `tests/ci/ci3-baseline.json` can list them.

**Migration note.** G1 needs no schema change (`admin_approved` and `panel_open` already exist). G3, G4
and G6 need no schema change either. Only G5 wants new columns (`suspension_reason`, `suspended_at`), and
Claude has reserved them: migration **084**, M-ID **M79**. Highest existing migration at writing:
`080_dmc_signatures.sql`; next free after 084 is 085 / M83.

### G1 — S1-044: operator admin approval and the `panel_open` writer

**NOT BUILT** (table row 1). The column `dmc_onboarding.admin_approved` exists and defaults to false,
but no route writes it and nothing ever sets `panel_open = true`. Today even a DMC with two signatures
and four documents is stuck closed.

Build:
1. `POST /api/operator/dmcs/:id/approve` — `authenticate, roles("system_admin")`, `uuidParam` guard,
   404 when no `dmc_onboarding` row.
2. Read the current gates inside `withTransaction`, refuse with 409 `ONBOARDING_GATES_INCOMPLETE`
   unless `contract_signed_bed4book AND contract_signed_dmc AND documents_approved = 4`. Do not rely on
   the DB check alone — it raises a constraint error, which is not an API error.
3. In the same transaction set `admin_approved = true` and `panel_open = true` (both in one `UPDATE`,
   so `dmc_onboarding_panel_open_gate` is satisfied at the end of the statement).
4. `audit(client, req.auth!.sub, id, "dmc_onboarding.admin_approved", ...)` with before/after gate
   snapshot. Extend the existing `GET /api/operator/dmcs/:id` projection (`server/onboarding-routes.ts:353`)
   — it already returns both flags, so no read change is needed.
5. If Claude accepts an explicit toggle, add `POST /api/operator/dmcs/:id/approve` with no body only;
   a revoke route (`admin_approved = false`, `panel_open = false`) is the mirror and needs its own test.

```
Given DMC A with two signatures and documents_approved = 4 and admin_approved = false
 When the operator posts /api/operator/dmcs/A/approve
 Then 200, admin_approved = true, panel_open = true
 And a DMC user of A no longer receives DMC_PANEL_CLOSED on GET /api/agency/...
Given DMC B with documents_approved = 2
 When the operator posts /api/operator/dmcs/B/approve
 Then 409 ONBOARDING_GATES_INCOMPLETE, both flags unchanged, one audit row with the decision
Given the same request made with a master_agency or back_office token
 Then 403 and no column changes
```

### G2 — S1-044: the document gate is a prerequisite, not part of O5

**NOT BUILT in base, in flight as O4** (table row 2). `documents_approved` is read at
`server/onboarding-routes.ts:357` but written nowhere. O4 is PR #137
(`feature/o4-dmc-documents-s1-043`, commit `e7e61f8`, still OPEN) and adds the document routes and the
count. O5 must not duplicate it.

Build:
1. Land O4 first, or rebase O5 on the O4 branch. `POST /api/operator/dmcs/:id/approve` (G1) must read
   `documents_approved` from the same table, so no code change is needed if O4 writes it.
2. Add one test in the O5 file that proves the seam: documents below 4 → 409, documents at 4 → 200.
   Do not re-test O4's own approve/reject routes here.

```
Given a DMC whose four documents are uploaded but only three are approved
 When the operator approves the DMC
 Then 409 ONBOARDING_GATES_INCOMPLETE
Given the fourth document is approved through the O4 route
 When the operator approves the DMC
 Then 200 and panel_open = true
```

### G3 — S1-044: contract start/end date as an access gate

**NOT BUILT** (table row 3a). `dmc_contracts.starts_on` / `ends_on`
(`server/migrations/079_dmc_contract.sql:15-16`, `CHECK starts_on < ends_on`) are only serialised to JSON
(`server/onboarding-routes.ts:107-108`). An expired or not-yet-started contract keeps the panel open.

Build:
1. Extend the gate computed in `server/http.ts:resolveSession` (L69-83). Join the active contract for the
   user's agency and return `contractOutOfTerm` alongside `onboardingPanelClosed`. The active row is the
   contract with `starts_on <= today <= ends_on`; if several overlap, the highest `version` wins. That is
   the same rule `GET /api/operator/dmcs/:id/contracts` should expose.
2. In `authenticate` (L98-118) return 403 `DMC_CONTRACT_OUT_OF_TERM` when `contractOutOfTerm` is true,
   with the same exemptions as `DMC_PANEL_CLOSED` (contract acceptance, `/api/operator/`, password change,
   logout) so a DMC can still sign or change its password.
3. System admins stay exempt, as they are today for `DMC_PANEL_CLOSED`.

```
Given DMC A whose active contract ended yesterday
 When a DMC user of A calls GET /api/agency/orders
 Then 403 DMC_CONTRACT_OUT_OF_TERM
Given the same DMC and a system_admin token
 Then the operator routes answer normally
Given a contract that starts next week
 Then the same 403 DMC_CONTRACT_OUT_OF_TERM
```

### G4 — S1-044: parent status as an access gate for child accounts

**NOT BUILT** (table row 3c). `resolveSession` reads only the user's own `agencies.active`
(`server/http.ts:71-74`). A sub-agency of a suspended or unapproved DMC keeps a session and its panel.

Build:
1. In `resolveSession`, also select the parent row: `LEFT JOIN agencies p ON p.id = a.parent_agency_id`
   and the parent's `dmc_onboarding.panel_open`, returning `parentActive` / `parentPanelOpen`.
2. In `authenticate`, return 403 `PARENT_SUSPENDED` when the user's agency is `type = 'sub'` and the
   parent is inactive. Reuse `DMC_PANEL_CLOSED` when the parent's panel is closed. Both checks belong
   after the existing 401 block, so a revoked session still answers 401.
3. Keep one round trip: extend the existing query rather than adding a second one per request.

```
Given DMC A is suspended and sub-agency S belongs to A
 When a user of S logs in
 Then 401/403 — the parent gate refuses (login path, see G6)
Given a user of S still holds a live session
 When the user calls GET /api/agency/orders
 Then 403 PARENT_SUSPENDED and the session is cleared
Given S is reparented to an active DMC
 Then the same call succeeds and the panel state is S's own
```

### G5 — S1-046: a dedicated one-click suspension with a reason and its own audit

**PARTIAL** (table row 4). Today suspension is `agencies.active = false` through the generic
`PATCH /api/admin/agencies/:id` (`server/admin-routes.ts:605-655`). It shares `agency.updated` with
ordinary edits, carries no reason, and any of `system_admin | back_office | master_agency` can send it.

Build:
1. `POST /api/admin/agencies/:id/suspend` and `POST /api/admin/agencies/:id/resume`, guarded by
   `roles("system_admin", "back_office")` — a master DMC must not suspend its own parent or a peer.
   Body: `{ reason: string }`, 1..500 chars, required on suspend, ignored on resume.
2. Reuse the `active` column rather than adding a second state flag, and add
   `suspension_reason` / `suspended_at` (nullable, cleared on resume) so the list can show why.
   Claude reserved migration **084** / **M79** for these two columns.
3. Audit with its own actions: `agency.suspended` and `agency.resumed`, carrying reason and before/after.
   Keep `agency.updated` for ordinary edits.
4. UI: point `web/app.js:2373-2382` at the new routes. The button label stays "Pasifleştir" /
   "Etkinleştir"; the confirmation prompt collects the reason.

```
Given an active DMC A and a back_office token
 When the operator posts /api/admin/agencies/A/suspend with reason "unpaid invoice"
 Then 200, a.active = false, suspension_reason = "unpaid invoice", one audit row action agency.suspended
Given the suspend body has no reason
 Then 400 SUSPENSION_REASON_REQUIRED and A stays active
Given a master_agency token that owns A
 When it posts suspend for A
 Then 403
Given A is suspended
 When the operator posts resume
 Then a.active = true, suspension_reason is null, audit action agency.resumed
 And dmc_onboarding.panel_open for A is unchanged (a resume must not open a closed panel)
```

### G6 — S1-046: child accounts close with the DMC

**NOT BUILT** (table row 6). `resolveSession` checks one agency row; the PATCH touches one row. Children
keep their sessions.

Build:
1. The read side is G4 (parent gate). Do not write child rows.
2. Revoke child sessions when the parent is suspended: in the G5 transaction, bump
   `users.token_version` for every user whose `agency_id` is the DMC or one of its sub-agencies
   (`UPDATE users SET token_version = token_version + 1 WHERE agency_id = $1 OR agency_id IN
   (SELECT id FROM agencies WHERE parent_agency_id = $1)`). `resolveSession` already rejects a stale
   `token_version` with `SESSION_REVOKED`, so no new mechanism is needed. This mirrors
   `server/admin-routes.ts:709`.
3. Login: the `allowed` expression in `server/app.ts:119` must include the parent's `active` for a sub
   user, otherwise a sub can log in, draw a token, and only be refused on the first API call.

```
Given DMC A is suspended and user u belongs to sub-agency S of A
 Then u's existing token answers 401 SESSION_REVOKED on the next call
 And POST /api/auth/login for u fails
Given A is resumed
 Then u can log in again and only sees what S's own gates allow
Given a sub-agency that was reparented to another active DMC before the suspend
 Then its users are not revoked and keep working
```

### G7 — S1-046: "all DMC addresses" — what this repo can own

**NOT BUILT in-app, partly outside the repo** (table row 5). `dmc_onboarding.subdomain` is stored
(`076_dmc_onboarding.sql:13`) and rendered as `<slug>.bed4book.com`
(`server/onboarding-routes.ts:353-362`), but no code reads the request host. Real DNS, TLS and vhost
provisioning are outside this repository.

Build:
1. In-repo scope only: the frontend closed-address screen (currently demo-only in `src/ui/shell.js:19`)
   needs a real API signal. The `GET /api/auth/me`-style response should expose
   `{ panelOpen, suspended, suspensionReason }` so the login and shell screens can render the same
   message the prototype shows.
2. Marketplace and supply already drop a suspended chain: `effective_agency_sales`
   (`010_distribution_rules.sql:88`) and `LOAD_CANDIDATES_SQL` (`server/app.ts:245`, `:255`) join
   `active`. No change needed; assert it once in the S1-046 test.
3. Do not add host routing in this slice. If the spec's "addresses" must be enforced at the edge, that is
   an infra task, not O5. Claude confirmed this is out of O5.

```
Given DMC A is suspended
 When a DMC A user opens the site
 Then the app reports suspended = true and shows the closed-address screen, not the panel
Given DMC A is suspended
 When a buyer searches the marketplace
 Then no product of A or of A's sub-agencies appears
```

### G8 — S1-046: re-opening must not bypass the other gates

**PARTIAL** (table row 7). The split holds today only because the term and parent gates were never
wired (G3, G4): resume sets `active = true` and nothing else, and `panel_open` stays guarded by the DB
constraint.

Build:
1. No new state. The guarantee follows from G1 (only the approve route opens a panel) and G4/G3 (the
   per-request gates). Add the audit trail G5 gives: `agency.resumed` records the gate snapshot, so a
   reviewer can see whether a resume coincided with an open panel.
2. Test the invariant rather than a new route.

```
Given DMC A is suspended with panel_open = true and one signature revoked afterwards
 When the operator resumes A
 Then a.active = true and panel_open is still false in the DB (constraint), or the resume fails
Given DMC A is resumed and its contract has expired
 When a DMC user calls any /api/agency/ route
 Then 403 DMC_CONTRACT_OUT_OF_TERM — the resume did not bypass the term gate
Given DMC A is resumed while its four documents are no longer all approved
 Then the panel stays closed and the DMC user gets DMC_PANEL_CLOSED
```

### Build order for Jarvis-4

| Order | Gap | Why first |
| --- | --- | --- |
| 1 | G1 approve route + `panel_open` writer | The last step of the gate has no code; without it no DMC can ever open |
| 2 | G5 dedicated suspend/resume + reason + audit | Small, needs one migration, gives the one-click its own semantics |
| 3 | G6 child revocation + login check | Turns "suspend one row" into "close the chain" |
| 4 | G4 parent gate on every request | The read side of G6; also closes the sub-agency hole in S1-044 |
| 5 | G3 contract term gate | Independent, small, closes a real open-panel hole |
| 6 | G2 seam test against O4 | Needs PR #137 merged or rebased |
| 7 | G7/G8 address screen + re-open tests | Presentation and invariants, after the gates exist |

### Open questions — answered by Claude (tech lead, 2026-11-19)

The questions raised in the first draft are settled. Decisions are binding for Jarvis-4's build.

1. **Migration: build the columns.** G5 adds `suspension_reason` and `suspended_at` on `agencies`.
   Reserved: migration **084**, M-ID **M79** (O5, per IS_PLANI). Next free after that: 085 / M83.
2. **Approve route: body-less POST.** `POST /api/operator/dmcs/:id/approve`, no body, `system_admin`
   only. As assumed in G1 — a body-less route cannot silently revoke an approval.
3. **Active contract: the window wins over the version.** The active contract is the one with
   `starts_on <= today <= ends_on`; if several windows overlap, the highest `version` among them wins.
   None active → 403 `DMC_CONTRACT_OUT_OF_TERM`.
4. **Generic PATCH stays as is.** A master DMC may still deactivate its own sub-agency through
   `PATCH /api/dmc/subagencies/:id`. Only the new suspend route is narrowed to
   `system_admin | back_office`.
5. **Addresses: out of O5.** DNS/host closing is infra. O5 covers the session and the marketplace
   listing only, as G7 says. The `<slug>.bed4book.com` edge rule, if it must be enforced, is a separate
   infra task.

## Verification of this step

Docs only. `docs/` is not compiled by `tools/build.js` and no test reads this file, so the build and test
gates are unaffected. `node tools/build.js` was re-run on the branch for the record; the result is in the
run comment on the task issue.
