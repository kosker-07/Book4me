# SPEC-DEL — Delete agency / user behind a grantable permission

Analysis and proposed spec text only. No product code.
Source: owner decision 25 Nov 2026, issue #722. Base measured:
`claude/clever-thompson-awnwcc` @ `867d71c`, 25 Nov 2026. Branch: `docs/spec-del`.
Schema numbers were measured at `99d9e34`; `server/` is unchanged through `867d71c`.
Format follows `docs/analysis/O5_admin_gate.md` and `docs/analysis/FL_GAP.md`.

Spec target: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`, § S1.1/S1.2 permissions area.
The proposed section number is § **S1.2a**, so no existing section is renumbered. It is marked
**PROPOSAL**: the spec is an R1 binding document and only the owner can promote it. Owner order
25 Nov 2026: spec text is written by the tech lead, so this PR carries analysis only - the S1.2a
lines were removed from the spec file and the tech lead writes them from the #722 comment.

## 1. Scope

The owner wants a Delete action on the agencies and users screen, with the right to delete granted
per user and off by default. The draft rules in the brief follow the existing guarded hotel delete.
This document does three things:

1. Records what the base actually allows today (there is no delete route at all).
2. Lists every table that references `agencies` or `users` and what each reference does on delete.
3. Marks the places where the draft rules collide with the real schema, so the owner can decide
   before anyone writes code.

## 2. Current state at base `867d71c`

### 2.1 No delete route exists

`grep -n 'delete("/api/admin/\(agencies\|users\)' server/*.ts` returns nothing. Neither resource
has a `DELETE` handler. What exists is a lifecycle by status:

| Route | Effect | Audit action |
| --- | --- | --- |
| `PATCH /api/admin/agencies/:id` with `active:false` (`admin-routes.ts:758`) | flips the single state flag | `agency.updated` |
| `POST /api/admin/agencies/:id/suspend` (`:819`) | `active=false` + `suspension_reason` + `suspended_at`, bumps `token_version` for the DMC **and** its children's users | `agency.suspended` |
| `POST /api/admin/agencies/:id/resume` (`:842`) | clears the suspension, never touches `dmc_onboarding.panel_open` | `agency.resumed` |
| `PATCH /api/admin/users/:id` with `active:false` (`:893`) | `active=false` + `token_version+1` | `user.deactivated` |

So "Pasifleştir" already exists for both resources. The 409 body in rule 2 should name these
routes, so the screen can offer the action instead of only printing an error.

### 2.2 The pattern to copy: guarded hotel delete

`admin-routes.ts:148-181` is the reference implementation the brief points at:

- Guard and delete are **one statement** inside one transaction, so two concurrent callers cannot
  both pass the check.
- The `DELETE ... WHERE ... AND NOT EXISTS (...)` matches at most one row. `rowCount !== 1` means
  "blocked", and the code then runs a second query that returns **counts per blocking table**.
- The failure is a `409` with a machine code (`HOTEL_NOT_EMPTY`) and a payload of counts, not a 500
  foreign-key error.
- A single `audit()` row is written in the same transaction.

Agency and user delete should look exactly like this.

### 2.3 Permission model: modules are not the right shape

`server/permissions.ts` resolves permission as
`contract ∩ package module ∩ role template ∩ per-user row ∩ per-agency toggle`.
`MODULES` is a closed list of nine product modules (`hotel`, `transfer`, `flight`, `tour`,
`finance`, `reservations`, `reports`, `agent`, `crm`). A **delete action is not a module**, so it
cannot be expressed in `user_permissions` (which is `user_id, module, allowed` and may only narrow
the role template — `effectivePermission()` returns false on any `userPermission === false`).

The base already has one action-grant table: `user_intervention_permissions`
(`user_id, action, granted`, migration `078`). It is the right *shape*, but it is not reusable as
it stands: `canIntervene()` hard-codes `role === "system_admin" || role === "back_office"` and the
`action` column has a `CHECK` list of four booking actions. Extending it would mix booking
intervention with destructive account rights.

**Proposal:** a sibling table, same shape, different actions:

```
user_action_permissions(user_id uuid REFERENCES users(id) ON DELETE CASCADE,
                        action text CHECK (action IN ('agency.delete','user.delete')),
                        granted boolean NOT NULL DEFAULT false,
                        granted_at timestamptz NOT NULL DEFAULT now(),
                        PRIMARY KEY (user_id, action))
```

Read on every request, like `INTERVENTION_SQL`, never cached in the session (S1-053).

## 3. Reference inventory (authoritative)

Method: fresh database `bed4book_specdel`, `server/migrate.ts` from zero at `99d9e34` (same schema as `867d71c`), then
`pg_constraint` with `confrelid IN (agencies, users)`. Do not trust grepping the migration files:
an inline-row parser found 29 of the agency references and missed `ledger_entries.book_owner_id`,
`ledger_lines.party_agency_id` and `crm_opportunities.agency_id`.

Counts at base: **32 foreign keys point at `agencies`, 27 at `users`.**

`confdeltype` legend: `c` = CASCADE, `a` = NO ACTION, `n` = SET NULL, `r` = RESTRICT.

### 3.1 References to `agencies`

| Table | Column | On delete | Class |
| --- | --- | --- | --- |
| `agencies` | `parent_agency_id` | NO ACTION | **blocks**: child agency exists |
| `bookings` | `agency_id` | NO ACTION | **blocks**: reservation history |
| `bookings` | `supplier_agency_id` | NO ACTION | **blocks**: intervention record |
| `ledger_entries` | `book_owner_id` | NO ACTION | **blocks**: financial history |
| `ledger_lines` | `party_agency_id` | NO ACTION | **blocks**: financial history |
| `dmc_contracts` | `agency_id` | **CASCADE** | **hazard**: see F2 |
| `hotels` | `owner_agency_id` | NO ACTION | **blocks** (not in the draft rules): see F3 |
| `agency_hotel_sales` | `agency_id` | NO ACTION | blocks: publication rows |
| `contract_imports` | `owner_agency_id` | NO ACTION | blocks: upload history |
| `audit_logs` | `agency_id` | NO ACTION | blocks: audit history |
| `audit_logs` | `target_agency_id` | NO ACTION | blocks: audit history |
| `users` | `agency_id` | NO ACTION | blocks: user rows (column nullable, but `users_role_agency_scope` CHECK, see F1/F1a) |
| `idempotency_keys` | `agency_id` | NO ACTION | operational; purge or block |
| `email_inbox` | `tenant_id` | NO ACTION | operational mail history |
| `email_outbox` | `tenant_id` | NO ACTION | operational mail history |
| `tenant_mail_settings` | `tenant_id` | NO ACTION | config, NO ACTION — delete explicitly |
| `ai_runs` | `tenant_id` | NO ACTION | AI usage history (S1.19 cost) |
| `approval_queue` | `tenant_id` | NO ACTION | AI approval history |
| `marketplace_distribution_rules` | `buyer_agency_id`, `seller_agency_id` | NO ACTION | distribution config |
| `crm_opportunities` | `account_agency_id`, `agency_id` | CASCADE | CRM history, see F4 |
| `crm_reminder_rules` | `owner_agency_id` | CASCADE | CRM config |
| `crm_reminders` | `recipient_agency_id` | CASCADE | CRM outbound log |
| `crm_settings` | `agency_id` | CASCADE | CRM config |
| `dmc_documents` | `agency_id` | CASCADE | onboarding documents, see F2 |
| `dmc_onboarding` | `agency_id` | CASCADE | onboarding state |
| `dmc_signatures` | `agency_id` | CASCADE | signature records, see F2 |
| `agency_module_toggles` | `agency_id` | CASCADE | config |
| `ai_agent_grants` | `tenant_id` | CASCADE | config |
| `operator_support_sessions` | `tenant_id` | CASCADE | transient session rows |

### 3.2 References to `users`

| Table | Column | On delete | Class |
| --- | --- | --- | --- |
| `audit_logs` | `actor_id` | NO ACTION | **blocks** every user that ever acted: see F1 |
| `bookings` | `taken_over_by`, `penalty_waived_by` | NO ACTION | **blocks** |
| `booking_status_history` | `actor_id` | NO ACTION | **blocks** |
| `vouchers` | `generated_by` | NO ACTION | **blocks** |
| `proformas` | `issued_by` | NO ACTION | **blocks** |
| `refund_requests` | `approved_by` | NO ACTION | **blocks** |
| `supplier_test_bookings` | `created_by`, `cancelled_by` | NO ACTION | **blocks** |
| `approval_votes` | `user_id` | NO ACTION | **blocks** |
| `contract_imports` | `uploaded_by` | NO ACTION | **blocks** |
| `contract_nationality_rules` | `created_by` | NO ACTION | **blocks** |
| `dmc_contracts` | `created_by` | NO ACTION | **blocks** |
| `dmc_documents` | `uploaded_by`, `decided_by` | NO ACTION | **blocks** |
| `dmc_signatures` | `signer_user_id` | NO ACTION | **blocks** |
| `marketplace_distribution_rules` | `created_by` | NO ACTION | **blocks** |
| `crm_reminder_rules` | `created_by` | NO ACTION | **blocks** |
| `users` | `manager_id` | SET NULL | clears itself |
| `crm_opportunities` | `created_by`, `owner_id` | SET NULL | clears itself |
| `crm_settings` | `updated_by` | SET NULL | clears itself |
| `crm_stall_escalations` | `user_id` | SET NULL | clears itself |
| `user_permissions` | `user_id` | CASCADE | per-user config |
| `user_intervention_permissions` | `user_id` | CASCADE | per-user config |
| `totp_attempts` | `user_id` | CASCADE | per-user config |
| `operator_support_sessions` | `operator_id` | CASCADE | transient |

## 4. Findings that change the draft rules

Each finding is either a contradiction or a missing case. The rule number in the brief is cited.

**F1 — Rule 3 and rule 4 cannot both hold as written.** Every successful login inserts an audit row
with the user as actor: `server/app.ts:143` `audit(pool, user.id, user.agency_id, "auth.login", "user", user.id)`,
and `audit_logs.actor_id` is `REFERENCES users(id)` with NO ACTION. Therefore **every user who has
ever logged in has an audit row and is not hard-deletable**. Rule 3's "an empty agency is deleted
with its users" is unreachable in practice, because any real agency's users have logged in.
The rule has to read: the agency row is deleted, each user row is **detached and anonymised**, and
the user rows stay so the audit trail keeps its reference.

**F1a — the detach is blocked by a table CHECK, not by the FK.** `users.agency_id` is nullable in
`001_initial.sql:13`, and the constraint that survives at base is `users_role_agency_scope` from
`002_v1_product_rules.sql:27` (it drops the original `001` check and replaces it):

```sql
ALTER TABLE users ADD CONSTRAINT users_role_agency_scope CHECK (
  (role IN ('system_admin', 'back_office') AND agency_id IS NULL) OR
  (role IN ('master_agency', 'sub_agency') AND agency_id IS NOT NULL)
);
```

so `UPDATE users SET agency_id = NULL` **aborts** for every `master_agency` / `sub_agency` row with
`23514 users_role_agency_scope`. Detaching the users of a deleted agency therefore needs a schema
change first. Two options, both owner decisions:

1. *Relax the CHECK for closed rows only* (recommended): allow `agency_id IS NULL` for a tenant role
   only when the row is closed and anonymised, e.g. add
   `OR (role IN ('master_agency','sub_agency') AND agency_id IS NULL AND NOT active AND email LIKE 'deleted+%@invalid')`.
   The original intent (no tenant-less active tenant user) survives; the trigger
   `users_role_matches_agency_type()` already returns early on `NEW.agency_id IS NULL`, so it does not
   need a change.
2. *Keep a tombstone agency row*: leave `agencies` in place with `active = false` and the name
   replaced by an anonymised placeholder, delete only its config rows. No constraint change, but the
   agency row is not actually gone, which is weaker than rule 3 promises.

Option 1 is what the proposed S1.2a text says (S1-227 covers it). Do not write "the column is nullable, so
detach works": the column is nullable, the constraint is not.

**F2 — `dmc_contracts` cascades, but rule 2 says contracts block.** `dmc_contracts.agency_id` is
`ON DELETE CASCADE`, and `dmc_documents` and `dmc_signatures` cascade from it in turn. A bare
`DELETE FROM agencies` would therefore destroy signed DMC contracts, onboarding documents and
signature rows silently. Rule 2 requires the opposite. Recommendation: keep the explicit guard
**and** change those three foreign keys to `RESTRICT` in the implementing migration, so the database
fails safe if a future code path forgets the guard.

**F3 — Hotels are a blocker that rule 2 does not list.** `hotels.owner_agency_id` is NO ACTION, so a
DMC that owns product hotels cannot be deleted. Rule 2 lists booking, ledger, contract, credit line
and child agency but not hotel. Either hotels and `agency_hotel_sales` publications join the blocker
list, or the rule says a DMC-owned hotel must be transferred first. Today the behaviour would be a
500 foreign-key error, not a 409.

**F4 — CRM rows cascade.** `crm_opportunities`, `crm_reminders`, `crm_reminder_rules` and
`crm_settings` are CASCADE on agency delete. CRM is a paid add-on; its pipeline and timeline are
relationship history, not config. If the owner wants "financial and audit history is never removed"
to extend to commercial history, these must become RESTRICT too. Flagged as a decision, not applied.

**F5 — There is no operator agency row.** `agencies.type` has a `CHECK (type IN ('master','sub'))`.
Platform roles (`system_admin`, `back_office`) carry `agency_id = NULL`. So rule 1's "operator admin
grants" is a platform-wide grant with no tenant scope, and "a DMC admin for its own sub-agencies"
needs a hierarchy check like `hierarchyAgency(req, id, true)` used by the existing user routes.

**F6 — "Credit line" is a column, not a table.** At base there is no credit-line table;
`agencies.credit_limit_eur` is a nullable numeric column with a `>= 0` CHECK. "Any credit line"
therefore means `credit_limit_eur IS NOT NULL`, and ledger rows already block separately. Migration
`083_dmc_credit_line.sql` exists only on an unmerged branch, not at base.

**F7 — `PRIV1` is not on base.** The brief cites "PRIV1 rules" for user anonymisation. No document,
issue or branch by that name exists at `867d71c`. The binding privacy anchor that does exist is
**S1-120** (retention / irreversible anonymisation, spec S1.12, lines 136 and 139), with S1-121 for
field masking. Rule 4 should cite S1-120, not PRIV1.

**F8 — Delete is an action grant, not a module.** See §2.3. `user_permissions` cannot express a
denial-or-grant that is independent of the nine modules.

**F9 — The guard is for the error body, not for safety.** Twenty-two of the twenty-nine agency
references and eighteen of the twenty-seven user references already refuse the delete at the
database. The explicit guard exists to turn that into a `409` with a reason list, exactly as
`HOTEL_NOT_EMPTY` does, and to run before the cascades in F2/F4 can fire.

## 5. Proposed guard shape (sketch, not code)

One statement, one transaction, mirroring the hotel delete:

```
DELETE FROM agencies a
 WHERE a.id = $1
   AND NOT EXISTS (SELECT 1 FROM bookings b          WHERE b.agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM ledger_entries le   WHERE le.book_owner_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM ledger_lines ll     WHERE ll.party_agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM dmc_contracts dc    WHERE dc.agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM hotels h            WHERE h.owner_agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM agency_hotel_sales s WHERE s.agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM contract_imports ci WHERE ci.owner_agency_id = a.id)
   AND NOT EXISTS (SELECT 1 FROM agencies c          WHERE c.parent_agency_id = a.id)
   AND a.credit_limit_eur IS NULL
```

`rowCount !== 1` → run the count query and answer
`409 AGENCY_NOT_DELETABLE { blockers: [{ table, count }, ...], alternatives: ["suspend","deactivate"] }`.
Then `UPDATE users SET ... , agency_id = NULL, active = false, token_version = token_version + 1`
for the agency's users, and one `audit(..., "agency.deleted", "agency", id, { targetAgencyId: id, before })`.
That `agency_id = NULL` write only works after the F1a CHECK relaxation; on today's schema it fails
with `23514 users_role_agency_scope`.

For a user delete: `409 USER_NOT_DELETABLE` when any of the blocking user tables has a row, plus the
two rule-4 refusals (`self`, `last admin of the agency`). Anonymisation keeps `id`, `role`,
`agency_id`, `created_at` and replaces `email` with a non-routable tombstone, clears `password_hash`,
`totp_secret_enc`, `totp_recovery_hashes`, `force_password_change`, and sets `active = false`
(users has no name column at base, so email is the only identity field to mask).

## 6. Proposed test IDs

The highest IDs in the spec at `867d71c` are S1-219 (§ S1.24). S1-220..S1-227 are unused anywhere in
the repository and in open issue bodies at the time of writing.

| ID | One line |
| --- | --- |
| S1-220 | `agency.delete` / `user.delete` are off for every role by default; an explicit grant turns them on; a removed grant closes on the next request, not the next login |
| S1-221 | An agency with a booking, ledger row, contract, credit limit, hotel, publication or child agency answers 409 with a per-table reason list and no row changes |
| S1-222 | An agency with no such references is deleted in one transaction together with its whole user set; a failure leaves no partial state; exactly one `agency.deleted` audit row |
| S1-223 | A user referenced by audit or booking is never hard-deleted: account closed and anonymised, reference kept, e-mail no longer resolvable |
| S1-224 | A user cannot delete itself and the last admin of an agency cannot be deleted (403/409 as specified) |
| S1-225 | A foreign agency or user ID returns the same 404 body and behaviour as a missing ID |
| S1-226 | A DMC admin can delete only inside its own hierarchy; a peer DMC or a parent is 404, and the operator role is required for a master DMC |
| S1-227 | A detached anonymised user is stored with `agency_id IS NULL`, while an active tenant user without an agency is still rejected by `users_role_agency_scope` |

## 7. Open questions for the owner

1. **`dmc_contracts` / `dmc_documents` / `dmc_signatures` are CASCADE.** Rule 2 says a contract
   blocks deletion. Do we (a) change the three FKs to RESTRICT and keep the block, or (b) allow a
   DMC's own signed contracts to be deleted with it? Recommendation: (a).
2. **Hotels and CRM are not in rule 2 but do block or vanish.** `hotels.owner_agency_id` blocks,
   CRM rows cascade. Add both to the never-delete list, or treat them as deletable?
3. **Where does the grant live?** New `user_action_permissions` table (recommended, keeps booking
   intervention separate) or extend `user_intervention_permissions` with two more actions and relax
   its operator-only role check?
4. **Does the CHECK get relaxed, or does a tombstone row stay?** Detaching the users of a deleted
   agency needs `users_role_agency_scope` to allow `agency_id IS NULL` for closed anonymised rows
   (F1a). Option 1 is a one-line migration; option 2 keeps the agency row alive as a tombstone and
   changes no constraint. Option 1 matches "the row is deleted", option 2 is the smaller change.

## 8. How the numbers in this document were produced

```bash
psql $BASE/postgres -c "DROP DATABASE IF EXISTS bed4book_specdel" -c "CREATE DATABASE bed4book_specdel OWNER bed4book"
DATABASE_URL=postgres://bed4book:bed4book@localhost:55432/bed4book_specdel npx tsx server/migrate.ts
psql $BASE/bed4book_specdel -c "SELECT c.conrelid::regclass::text, a.attname, c.confdeltype
  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
  WHERE c.contype='f' AND c.confrelid IN ('public.agencies'::regclass,'public.users'::regclass)
  ORDER BY 1,2"
```

Result at `99d9e34`: 32 rows for `agencies`, 27 for `users`, 59 total. Counts in §3 were taken from
that query, not from a text search.

F1a was checked, not read. On `bed4book_specdel` a `master_agency` user's `UPDATE ... SET
agency_id = NULL` aborts with

```
ERROR:  new row for relation "users" violates check constraint "users_role_agency_scope"
```

so the detach in rule 3 needs the constraint relaxation before the route can be written.
