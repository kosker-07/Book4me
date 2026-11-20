# O6 — DMC → sub-agency onboarding flow (S1-047)

Analysis only. No product code, no migration. Backlog item **O6** from `docs/BED4BOOK_IS_PLANI.md`
(IS_PLANI Phase 3).
Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § S1.5 step 8, plus § S1.3
(one child kind, parent owns its subs, sub cannot join another DMC, sub products ⊂ parent scope).
Branch: `analysis/o6-subagency`. Base: `claude/clever-thompson-awnwcc` (`049f1e5` at writing).
Format follows `docs/analysis/O5_admin_gate.md` (#): spec sentence → test ID → existing `file:symbol`
or **NOT BUILT** → existing test. Then gaps G1..Gn with Given/When/Then and a slice plan.
Migration numbers and M-IDs are reserved by Claude; this doc proposes shapes, never numbers.

## Step 1 — source inventory

### Spec sentences in play

From § S1.5 step 8 (the item itself):

> **S1-047** "Aynı akış **DMC → kendi alt hesapları** için geçerlidir: ebeveyn taraf imzası, alt hesap
> imzası, dört belge onayı, ebeveyn admin onayı. Alt hesabın hizmetleri/para birimleri ebeveynin
> kapsamını aşamaz; ebeveyn kapanırsa alt hesap da kapanır."

From § S1.3 (context the same test must honour):

> "Operatör yalnızca DMC oluşturur… Tek çocuk türü `alt acente`dir; ayrı `alt DMC` türü yoktur."
> "`can load products` yalnızca ilgili alt acenteye ürün yükleme izni verir ve ebeveynin
> sözleşme/ürün kapsamını aşamaz."
> "DMC kendi alt acentelerini yönetir; alt acente başka DMC'ye bağlanamaz."
> "Alt acentenin görünür ürünleri DMC'nin izinli kapsamının alt kümesidir."

Sentence decomposition used as the table rows below:

- **s1** same flow applies to DMC → own sub-accounts
- **s2** parent-side signature
- **s3** sub-account signature
- **s4** four documents approved
- **s5** parent admin approval
- **s6** sub services/currencies cannot exceed the parent's scope
- **s7** if the parent closes, the sub closes too

### Read scope, by name only (no repo-wide scan)

| Area | File / symbol |
| --- | --- |
| Sub-agency API (parent side) | `server/dmc-routes.ts` — `dmcRouter`, `access`, `GET /api/dmc/subagencies`, `GET /:id`, `POST`, `PATCH /:id`, `PUT /:id/markup` |
| Operator onboarding chain O1–O5 | `server/onboarding-routes.ts` — `POST /api/operator/dmcs`, `.../contracts`, `.../contracts/:version/sign`, `/api/dmc/contracts/:version/sign`, `.../documents`, `decideDocument`, `syncSignatureGates`, `syncDocumentGate` |
| Gate + session | `server/http.ts` — `resolveSession` (L58-90), `authenticate` (L95-118), `ONBOARDING_REACHABLE` (L94) |
| Login | `server/app.ts` — `POST /api/auth/login`, `allowed` expression |
| Suspension | `server/admin-routes.ts` — `PATCH /api/admin/agencies/:id` (~L605-655), `POST /api/admin/users` (L665-702) |
| Permission resolver | `server/permissions.ts` — `effectivePermission`, `PERMISSION_SQL` |
| Schema | `076_dmc_onboarding.sql`, `073_permission_engine.sql` (`agencies.contract_services`), `079_dmc_contract.sql`, `080_dmc_signatures.sql`, `081_dmc_documents.sql`, `001_initial.sql` (`agencies.type IN ('master','sub')`, `users.role`) |
| Prior analysis | `docs/analysis/O5_admin_gate.md` (findings 2, 4, 6, 7 reused below) |
| Existing tests | `tests/server/dmc-isolation.integration.test.ts`, `dmc-credit.integration.test.ts`, `dmc-markup.integration.test.ts`, `dmc-onboarding.integration.test.ts`, `dmc-signatures.integration.test.ts`, `v1-flows.integration.test.ts`, `distribution-rules.integration.test.ts` |
| Demo prototype | `src/domain/tenants.js` (licence/brand only), `src/ui/shell.js` (closed-address screen) |
| Old branch | `origin/feature/dmc-subagency-management-pr1` |

### Facts that drive the table

1. **A sub-agency today is a row with a name and nothing else.** `POST /api/dmc/subagencies`
   (`dmc-routes.ts:29-42`) accepts `name` + optional `canLoadProducts` and inserts
   `agencies(type='sub', parent_agency_id=<caller>)`. No admin e-mail, no package, no subdomain,
   no contract, no documents, no onboarding row, no user. The response is `{id,name,active,
   can_load_products}`.
2. **All O2–O5 tables are already keyed by `agency_id` and would accept a sub row as data.**
   `dmc_contracts.agency_id` (079:11), `dmc_signatures.agency_id` (080:14),
   `dmc_documents.agency_id` (081). Nothing in the DDL requires `type='master'`.
3. **Every O2–O5 route is gated on a `dmc_onboarding` row**, e.g. `onboarding-routes.ts:153`
   (`SELECT 1 FROM dmc_onboarding WHERE agency_id=$1` → 404), and the same guard repeats in the
   contract, signature, document and decision handlers. `dmc_onboarding` is only ever written by
   `POST /api/operator/dmcs`, which inserts `type='master'` and requires `packageId` +
   `adminEmail` + `subdomain` (all NOT NULL, 076:5-8). **A sub can therefore never enter the
   O1–O5 chain.**
4. **The panel gate fails open for subs.** `resolveSession` (http.ts:73-74) reads
   `o.panel_open` via a `LEFT JOIN dmc_onboarding`, then returns
   `onboardingPanelClosed: user.onboarding_panel_open === false` (L89). With no onboarding row the
   column is `NULL`, `NULL === false` is false, so the sub is **not** "closed". `authenticate`
   (L109-113) only blocks when `onboardingPanelClosed` is true. A `sub_agency` user therefore gets
   the full panel with zero signatures and zero documents. This is the largest single gap.
5. **The signature vocabulary is two-sided and hardcoded to operator/DMC.** `dmc_signatures.side
   CHECK (side IN ('bed4book','dmc'))` (080:17); `syncSignatureGates` writes
   `contract_signed_bed4book` / `contract_signed_dmc` (onboarding-routes.ts:258-268); the DMC-side
   route is `/api/dmc/contracts/:version/sign` with `roles("master_agency")` (L304). There is no
   "parent" side and no "sub" side.
6. **A parent may not upload or decide its sub's documents.** `POST
   /api/operator/dmcs/:id/documents` allows `master_agency` only when `req.auth.agencyId ===
   :id` (L402) — i.e. its own DMC. `approve`/`reject` are `system_admin` only (L456-457). The
   spec wants the **parent** to approve the sub's four documents; no route allows it.
7. **No code writes `admin_approved` or `panel_open`** (O5 finding 2, still true). The final gate
   for the operator→DMC chain is a column with no action behind it. O6 inherits that: "ebeveyn
   admin onayı" has no writer even if the row existed.
8. **Closure does not cascade.** `resolveSession` reads only the user's own `agencies.active`
   (http.ts:71-74). `PATCH /api/admin/agencies/:id` sets that one row. A sub of a suspended DMC
   still logs in and still reaches `/api/agency/*`. Only supply drops
   (`effective_agency_sales` joins parent `active`, `010_distribution_rules.sql:88`; asserted by
   `distribution-rules.integration.test.ts:281` D7). O5 recorded this for children; S1-047 s7 makes
   it a gate, not a supply side effect.
9. **Scope intersection is missing at both levels.** `agencies.contract_services`
   (`073_permission_engine.sql:7`) is the resolver's contract input (`permissions.ts:67`) and **no
   product code writes it** — only tests seed it. There is no column and no API for a sub's
   services or currencies, so "sub scope ⊂ parent scope" has nothing to compare. `can_load_products`
   is an independent boolean and does not narrow scope by construction.
10. **Re-parenting is impossible by construction.** `POST` always sets `parent_agency_id = caller`;
    `PATCH /api/dmc/subagencies/:id` accepts only `active`, `creditLimitEur`,
    `documentLanguage`, `canLoadProducts` (dmc-routes.ts:45-53) — no parent field. Tested indirectly
    by `dmc-isolation.integration.test.ts` (foreign sub → 404).
11. **Tenant isolation for `subagencies` already exists and is tested**:
    `dmc-isolation.integration.test.ts:37-65` covers foreign/absent GET, foreign PATCH,
    list filtering and search leakage. O6 must keep the same "foreign is 404" rule on every new
    parent-side route.
12. **A parent can create a `sub_agency` user** (`admin-routes.ts:666-702`), but the parent invents
    the password. There is no invite/reset-first-login path inside sub onboarding, while O1
    deliberately avoids operator-chosen passwords for DMCs (comment at onboarding-routes.ts:64-68).
13. **The demo has no sub-agency onboarding.** `src/domain/tenants.js` covers licence, package,
    brand, domain, support; `src/ui/shell.js` renders the closed-address screen. There is no
    demo screen for creating a sub and walking it through contract + documents. The demo is out of
    this lane but the product worker will need it eventually.
14. **`origin/feature/dmc-subagency-management-pr1` is empty.** `git log <base>..<branch>` returns
    nothing and the diffstat against the base is empty. Nothing to reuse.

## Step 2 — spec sentence → test ID → symbol → test

Test IDs: existing IDs stay (S1-047 is the single ID the spec assigns to this item). Sub-cases use
the repo convention `<ID><letter>` used by earlier slices (S1-042c, S1-043b, S1-102a).

| # | Sentence | Test ID | Existing symbol | Existing test |
| --- | --- | --- | --- | --- |
| s1 | same flow for DMC → subs | S1-047a | **NOT BUILT** — `POST /api/dmc/subagencies` (`dmc-routes.ts:29`) creates no onboarding state | `dmc-isolation.integration.test.ts` (creation + isolation only) |
| s2 | parent-side signature | S1-047b | **NOT BUILT** — `dmc_signatures.side` has no parent value (080:17); `syncSignatureGates` (onboarding-routes.ts:258) writes only bed4book/dmc | `dmc-signatures.integration.test.ts` (DMC side only) |
| s3 | sub-account signature | S1-047c | **NOT BUILT** — DMC acceptance route binds `req.auth.agencyId` (onboarding-routes.ts:305) and requires a `dmc_onboarding` row (L310/L318) | `dmc-signatures.integration.test.ts` S1-042d/e |
| s4 | four documents approved | S1-047d | **NOT BUILT** — documents are per-agency and reusable in schema (081), but the route guard requires a `dmc_onboarding` row (L410); decision is `system_admin` only (L456-457) | `dmc-onboarding.integration.test.ts` (S1-043a/b/c) |
| s5 | parent admin approval | S1-047e | **NOT BUILT** — no writer for `admin_approved` / `panel_open` at all (O5 finding 2) | none |
| s6 | sub scope ⊂ parent scope | S1-047f | **NOT BUILT** — `agencies.contract_services` (073:7) has no writer; no sub services/currencies column; `can_load_products` is unrelated (dmc-routes.ts:31,52) | none; `permissions.ts` unit tests cover the resolver only |
| s7 | parent closed ⇒ sub closed | S1-047g | **NOT BUILT** — `resolveSession` reads own `agencies.active` only (http.ts:71-74); cascade absent | `distribution-rules.integration.test.ts:281` (supply only) |
| — | child kind is only `alt acente` | S1-047h | enforced by `agencies.type CHECK ('master','sub')` (001:6) | implicit in every sub test |
| — | sub cannot join another DMC | S1-047i | enforced by construction: `POST` binds caller as parent, `PATCH` has no parent field (`dmc-routes.ts:37,45-53`) | `dmc-isolation.integration.test.ts:37-47` (404 on foreign) |
| — | tenant isolation, DMC A never sees DMC B's sub, same 404 | S1-047j | `dmc-routes.ts:14,22,43` (`WHERE parent_agency_id=$caller`) | `dmc-isolation.integration.test.ts:37-65` — **already passing**; new routes must repeat it |

Summary: **one of the eight spec sentences is enforced today** (s7 is not, s1–s6 are not), two
structural rules are enforced by construction, and tenant isolation is already covered.

## Step 3 — gaps with Given/When/Then

Each gap names the sentence, the current behaviour and the test that must exist before the code.

**G1 — the sub panel is open with no onboarding (s1, gate).**
*Given* a `sub_agency` user whose agency has no `dmc_onboarding` row,
*when* it calls `GET /api/agency/bookings`,
*then* it must get `403 DMC_PANEL_CLOSED` — today it gets `200` because `resolveSession` maps a
missing row to `onboardingPanelClosed=false` (http.ts:89). Test: **S1-047a1**. Must be fail-closed
for `master_agency` and `sub_agency` roles, while `system_admin`/`back_office` stay reachable.
Note the blast radius: every existing test fixture that inserts `agencies` directly (without an
onboarding row) will start returning 403. The worker must either seed the header in the fixture
helper or scope the change to `type='sub'` in the first slice.

**G2 — no onboarding header for a sub (s1, s2–s5 container).**
*Given* an active parent DMC, *when* it creates a sub with company name and admin e-mail, *then* a
closed onboarding record must exist for the child, with all gates false and `panel_open=false`, and
the parent must be recorded as the issuer. Today `POST /api/dmc/subagencies` writes only
`agencies` (dmc-routes.ts:37). Test: **S1-047a2** (child created → `panel_open=false`, all gates
false, exactly one row).

**G3 — the parent cannot sign, and the sub cannot counter-sign (s2, s3).**
*Given* a child with an unsigned contract, *when* the parent's admin signs on the parent side and the
child's admin reads it in a chosen language and ticks accept, *then* both gates are true, the
contract version and language are recorded, and a second signature on either side returns `409`.
Today `side` is limited to `bed4book|dmc` and the parent has no route. Tests: **S1-047b1**
(parent sign → gate true, audit row), **S1-047b2** (child sign before parent → `409
PARENT_SIGNATURE_REQUIRED`), **S1-047c1** (accept box + language required → `400`), **S1-047c2**
(one signature per side → `409 ALREADY_SIGNED`, mirroring 080:23).

**G4 — the parent cannot upload or decide the child's four documents (s4).**
*Given* a child with a pending document, *when* the parent's admin approves it, *then* the decision is
recorded with signer and time and the count moves to 1; *when* it rejects without a reason, *then*
`400`; *when* it approves a foreign sub's document, *then* `404` (not 403). Today the upload route
forbids `master_agency` on any agency but its own (L402) and the decision route is
`system_admin`-only. Tests: **S1-047d1** (parent approve), **S1-047d2** (reject requires reason),
**S1-047d3** (re-upload of a rejected slot returns to pending and clears the reason — the 081
`ON CONFLICT` path, now reachable by a parent), **S1-047d4** (foreign sub's document → 404).

**G5 — no final parent gate (s5).**
*Given* two signatures and four approved documents, *when* the parent's admin opens the panel,
*then* `panel_open=true`; *when* one gate is missing, *then* the DB constraint blocks it
(`dmc_onboarding_panel_open_gate`, 076:27-31) and the API returns `409 GATES_INCOMPLETE`. Today no
route writes `admin_approved` or `panel_open`, for DMCs either (O5 finding 2). Tests: **S1-047e1**
(happy path), **S1-047e2** (missing document → 409 and the constraint still holds), **S1-047e3**
(open is audited with actor and time).

**G6 — sub scope is not bounded by the parent contract (s6).**
*Given* a parent contract allowing `Hotel, Transfer` and `EUR, TRY`,
*when* the parent sets its child's services to `Hotel, Flight`, *then* the request is rejected
(`409 SCOPE_EXCEEDS_PARENT`) or silently narrowed — the owner picks which; *when* the parent
shrinks its own contract, *then* the child's effective modules shrink on the next request without a
new sign-in. Today there is no child services/currencies storage and `contract_services` is never
written, so the comparison cannot be made. Tests: **S1-047f1** (superset rejected), **S1-047f2**
(effective modules = parent ∩ child ∩ package ∩ role), **S1-047f3** (parent shrink is immediate;
`permissions.ts` already resolves per request, which is why no session refresh is needed).

**G7 — closing the parent leaves the child open (s7).**
*Given* an active child of an active parent, *when* the parent is suspended, *then* the child's
session is revoked (`401 SESSION_REVOKED`) and login returns `403`, and *when* the parent is
resumed, *then* the child does **not** come back automatically if any of its own gates or
`suspend` state says closed. Today only supply is cut. Tests: **S1-047g1** (suspend parent → child
session dies on the next request), **S1-047g2** (child login blocked with `PARENT_SUSPENDED`),
**S1-047g3** (resume does not bypass the child's own closed gate).

**G8 — no first-user path for the sub admin (s1, usability).**
*Given* a sub created with an admin e-mail, *when* onboarding starts, *then* the sub's admin sets
their own password through the reset chain — the parent must not invent one. Today the parent creates
a `sub_agency` user with a password it chooses (`admin-routes.ts:678`). Test: **S1-047h1** (created
user has `force_password_change=true` and no plaintext password is returned or audited), mirroring
the O1 comment at onboarding-routes.ts:64-68.

**G9 — re-parenting and cross-tenant leaks on the new routes (guard rails).**
*Given* parent A and parent B, *when* A calls any new child onboarding route with B's child id,
*then* `404 NOT_FOUND` — identical body and status to a random UUID. Test: **S1-047j1**, extending
`dmc-isolation.integration.test.ts` to every new route (contract, sign, documents, decide, open).

### Model options for the sub onboarding container

All three options keep `dmc_documents` unchanged (already per-agency) and differ only in where the
gates live.

- **Option A — `sub_onboarding` table (sibling of `dmc_onboarding`).** Columns mirror the DMC header
  without `subdomain`/`admin_email` uniqueness needs, plus `parent_agency_id` and a parent-side
  signature gate name. No change to 076, no NULL-ability of `subdomain`, and the existing constraint
  pattern is copied verbatim. Cost: `resolveSession` and `syncSignatureGates` must read two tables
  (a `UNION ALL` view or one derived gate query), and every O2–O5 guard changes from
  `dmc_onboarding` to "issuer header".
- **Option B — one `agency_onboarding` table with `issuer_agency_id` (nullable = operator).**
  Cleanest conceptually: one gate vocabulary (`side` becomes the issuer side), one constraint, one
  resolver join. Cost: a table rename/migration on a live gate table for DMCs, and the historical
  `dmc_onboarding` rows must be copied. Highest risk of touching O1–O5 behaviour that #137 and #205
  already test.
- **Option C — extend `dmc_onboarding` with `issuer_agency_id` and make `subdomain`/`admin_email`
  NULL-able.** Fewest new symbols; the gate query and the O5 constraint stay in place. Cost: two
  columns become optional for a child that legitimately has no standard address (spec gives the sub
  the parent's brand), and the table name starts to lie.

**Recommendation: Option A**, because it is purely additive, keeps `dmc_onboarding` and its
constraint untouched (no regression risk against the tested O1–O5 chain), and lets the first slice
ship the fail-closed gate independently of the table. Option B is the better long-term model and can
be reached from A later by a view. Option C is the cheapest but encodes "a sub is a DMC without an
address", which the spec rejects (§ S1.3: one child kind, parent brand).

### Slice plan (C-first, one PR each, Claude assigns migration numbers)

| Slice | Content | Migration | Depends on |
| --- | --- | --- | --- |
| **O6-1** | Fail-closed panel gate: missing onboarding state means closed for `master_agency`/`sub_agency`. Tests S1-047a1. Fixture helper change is part of the slice. | **no** | — |
| **O6-2** | `sub_onboarding` header + creation from `POST /api/dmc/subagencies` (name + admin e-mail, no subdomain, no package). Tests S1-047a2, S1-047h1. | yes (Claude reserves) | O6-1 |
| **O6-3** | Parent-side contract v1 + parent signature + child counter-signature (`side` vocabulary). Tests S1-047b1/b2/c1/c2. | yes | O6-2 |
| **O6-4** | Parent upload/decide rights for the child's four documents. Tests S1-047d1–d4. | no | O6-3 |
| **O6-5** | Parent admin approval + panel open, audit. Tests S1-047e1–e3. | no | O6-4 |
| **O6-6** | Scope intersection (child services/currencies ⊂ parent) + immediate recompute. Tests S1-047f1–f3. | yes | O6-5 |
| **O6-7** | Cascade closure (parent suspend → child closed, resume does not bypass). Tests S1-047g1–g3. | no | O6-1 |

O6-1 is shippable on its own and closes the real security hole (an ungated sub panel). O6-7 can be
pulled forward if the owner wants the security closure before the onboarding chain exists, since it
only needs the gate, not the header.

### Owner / lead QUESTIONS

- **Q1** Does closing the parent block the child's *login* only, or also kill live sessions? (G7
  assumes both, matching the DMC suspension behaviour in `v1-flows.integration.test.ts:301`.)
- **Q2** When the parent shrinks its contract, is the child's oversized scope (a) rejected,
  (b) narrowed with an audit warning, or (c) left until the parent edits the child? (G6 assumes b.)
- **Q3** Does a sub get its own address? § S1.3 says the parent's brand, so Option A leaves the
  child without a subdomain. Confirm no `<slug>.bed4book.com` for subs.
- **Q4** Can the operator (system admin) also open/approve a child, or is that strictly the parent?
  (`decideDocument` is operator-only today; the spec gives the decision to the parent.)
- **Q5** Does the sub need its own *package*, or does it inherit the parent's? Today `agencies.package_id`
  is nullable and `PERMISSION_SQL` resolves `package_id` of the agency itself (permissions.ts:67).
- **Q6** Which side signs first — parent, as with BED4BOOK, or either? (G3 assumes parent first, for
  parity with S1-042.)

None of these blocks O6-1.

## What already exists and must not be broken

- `dmc-isolation.integration.test.ts` — foreign/absent `404` and list/search scoping for
  `/api/dmc/subagencies*`.
- `dmc-credit.integration.test.ts` — `creditLimitEur` validation and parent-only writes.
- `dmc-markup.integration.test.ts` — bulk margin per sub (`PUT /api/dmc/subagencies/:id/markup`).
- `dmc-signatures.integration.test.ts`, `dmc-onboarding.integration.test.ts` — the operator→DMC
  chain that O6 reuses; any shared symbol change must keep these green.
- `distribution-rules.integration.test.ts:281` (D7) — supply already drops with an inactive parent.
