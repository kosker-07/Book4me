# ATLAS `findRecord` — data kind, column and secret-material audit

**Task:** #1365 ATLAS-FIND-CASES · **Lane:** docs only · **Measured at:** base `1d24a985` (27 Nov 2026)
**Source:** `server/ai/tools/atlas.ts` (169 lines) · **Branch:** `docs/atlas-find-cases`
**Spec:** S2 A3 `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md:51`; acceptance `:60` (S2-A3-AC01 cross-tenant), `:62` (S2-A3-AC03 redaction / data class); test IDs `:65` (`S2-A3-T01`, `S2-A3-T03`). Code comments call this slice "S2 A3a" (`server/ai/atlas-policy.ts:1`); the spec file itself has no A3a heading.

No secret value, token, digest or password hash is reproduced in this document.

## 1. How the tool resolves a kind

- `ATLAS_DATA_KINDS` = 13 kinds, `atlas.ts:6-9`.
- One SQL builder per kind, `atlas.ts:19-130`; a shared `QueryArgs` = `{query, id, tenantId, limit}` (`:15`).
- Runtime path, `atlas.ts:149-167`:
  1. `kind` must be in the list, else `INVALID_KIND` (`:151`).
  2. `id`, when given, must be a lowercase-hex UUID, else `INVALID_ID` (`:152-153`). This validator is shared by every kind.
  3. `tenantId !== null` plus `OPERATOR_ONLY` (`audit`, `query_log`, `:13`) returns an empty "not found" instead of rows (`:155-157`).
  4. `query` is trimmed and cut to 200 chars, `limit` defaults to 20 and clamps to 1..100 (`:158-159`).
  5. `like()` wraps the query in `%…%` and escapes `%` and `_` only (`:17`).
- Output envelope: `{ kind, found, items }` plus `message: "not found"` on an empty set (`:164-166`). Every kind returns raw DB rows; there is no column allow-list beyond the SELECT itself.

## 2. Kind table

Legend: **scope** is the predicate that limits rows for a tenant (`tenantId`); `NULL` means operator scope, which sees the whole platform. **Operator-only** = blocked for a tenant before SQL runs. All line numbers are `server/ai/tools/atlas.ts` unless a file is named.

| # | kind | source tables | returned columns | free-text match columns | tenant scope predicate | operator only | secret / token material | cross-tenant reach |
|---|------|---------------|------------------|-------------------------|------------------------|---------------|-------------------------|--------------------|
| 1 | `booking` | `bookings` + `hotels` + `agencies` (`:20-28`) | `id, booking_no, status, check_in, check_out, total, currency, created_at, hotel_name, agency_name` | `booking_no`, hotel name, agency name | `h.owner_agency_id = $1` | no | none | tight to owned hotels; reveals the booking agency name of other buyers on those hotels |
| 2 | `hotel` | `hotels` + `agencies` (`:29-36`) | `id, name, location, status, owner_agency_id, owner_name` | name, location | `h.owner_agency_id = $1` | no | none | tight |
| 3 | `contract` | `hotel_contracts` + `hotels` (`:37-44`) | `id, code, name, status, valid_from, valid_to, currency, hotel_id, hotel_name` | code, name, hotel name | `h.owner_agency_id = $1` | no | none | tight |
| 4 | `price` | `inventory_daily` + `rate_plans` + `rooms` + `hotels` (`:45-54`) | `rate_plan_id, stay_date, price, currency, board_name, hotel_id, hotel_name` | hotel name, board name | `h.owner_agency_id = $1` | no | none (sell-side price only; no net/margin column) | tight |
| 5 | `allotment` | same joins as `price` (`:55-64`) | `rate_plan_id, stay_date, allotment, board_name, hotel_id, hotel_name` | hotel name, board name | `h.owner_agency_id = $1` | no | none | tight |
| 6 | `agency` | `agencies` (`:65-72`) | `id, name, type, active, created_at` | name | `ag.id = $1` | no | none | tight; a sub-agency cannot see its parent, a DMC cannot see its subs here |
| 7 | `ledger` | `ledger_entries` (`:73-80`) | `id, kind, currency, description, posted_at, book_owner_id` | `description` | `e.book_owner_id = $1` | no | none | tight; the operator book (`book_owner_id NULL`) is never returned to a tenant |
| 8 | `credit` | `agencies` (`:81-88`) | `id, name, type, credit_limit_eur, active` | name | `ag.id = $1 OR ag.parent_agency_id = $1` | no | none | DMC sees itself and its sub-agencies; financial but not secret |
| 9 | `crm` | `crm_opportunities` (`:89-96`) | `id, name, stage, agency_id, account_agency_id, created_at` | `name` | `o.agency_id = $1` | no | none | tight (own book only); `account_agency_id` names a customer of that book |
| 10 | `case` | `operator_support_sessions` (**not** a case table) (`:97-104`) | `id, tenant_id, operator_id, token_version, expires_at` | **`token_digest`** | `s.tenant_id = $1` | no | **yes — matches the session-token digest column**; returns no digest but returns `operator_id`, `token_version`, expiry | tight, but discloses active operator-support sessions aimed at the tenant |
| 11 | `audit` | `ai_audit` (`:105-112`) | `id, agent_id, tenant_id, action, detail, created_at` | `action` | `a.tenant_id = $1` | **yes** (`:13`, `:155-157`) | possible: `detail` is `jsonb` and is returned whole | blocked for a tenant; operator sees all rows |
| 12 | `query_log` | `query_log` (`:113-121`) | `id, actor_kind, agency_id, result_count, created_at` | `actor_kind`, agency name (EXISTS subquery) | `q.agency_id = $1` | **yes** (`:13`) | none; guest mix (nationalities, check-in, rooms, hotel) is deliberately not selected | blocked for a tenant; operator sees all rows |
| 13 | `report` | `proformas` + `bookings` + `hotels` (`:122-130`) | `id, number, version, booking_status, payment_amount, payment_currency, issued_at, hotel_name` | `number` | `h.owner_agency_id = $1` | no | none | tight; the name says report, the rows are proformas |

Schema anchors: `bookings` `server/migrations/001_initial.sql:82-104` (no guest name/e-mail in the SELECT); `ledger_entries` `server/migrations/050_finance_ledger.sql:14-24` and `ledger_lines` `:29-33`; `operator_support_sessions` `server/migrations/075_operator_support_sessions.sql:2-9`; `ai_audit` `server/migrations/032_ai.sql:28-36`; `query_log` `server/migrations/093_query_log.sql:6-20`; `crm_opportunities` `server/migrations/110_crm_pipeline.sql:11-27`.

## 3. Findings

### F1 — HIGH — `case` reads a support-session table and matches the token digest

`atlas.ts:97-104` is labelled `case` but selects from `operator_support_sessions` and adds `s.token_digest ILIKE $3` to the free-text filter. Two defects in one block:

- **Wrong data.** There is no case table on base (`crm_cases` is PR #465, unmerged), so `case` answers with support-mode session rows. An ATLAS question about cases returns impersonation sessions.
- **Credential material in the query path.** The digest is `sha256(randomBytes(32))` hex (`server/support-mode.ts:11`, written at `:27-31`). Free-text matching lets a caller probe digest substrings; with 256 bits of entropy that does not recover a token, but a credential-derived column must not be reachable from model-supplied text at all. The same block also returns `operator_id`, `token_version` and `expires_at`, so a tenant-scoped caller learns that an operator is supporting it and when the session ends.

The only test pins the defect: `tests/server/atlas-autonomy.integration.test.ts:112` drives `["case", "digest-sun"]` and asserts `found === true`. Fixing F1 turns that row red, so the fix commit must change the test row too.

### F2 — HIGH — `findRecord` is unusable in production (tool risk not registered)

`findRecord` declares `risk: "low"` (`atlas.ts:137`) but the name is absent from `TOOL_RISKS` (`server/ai/agents/registry.ts:20-34`). `makePlatformAgent` keeps low-risk tools (`:76-78`) and then throws `INVALID_TOOL_RISK` for any kept tool that is missing from the map (`:79-83`). `toolsForAgent("owner-assistant")` appends `atlasTools` (`server/ai/agents/tools-map.ts:28`), so `loadAgent("owner-assistant")` throws before a model call and `POST /api/ai/assistant/ask` (`server/ai/owner-routes.ts:6-15`) never reaches `findRecord`. This is the P0 tracked as #1361.

### F3 — MEDIUM — "Always scoped to your tenant" is false for the only caller

`findRecord`'s description promises tenant scoping (`atlas.ts:136`). The only production path sets `tenantId: null` unconditionally (`server/ai/agents/runner.ts:46`), and the only route that runs that agent is `system_admin` (`server/ai/owner-routes.ts:7-11`; a DMC or sub-agency gets 404). So every reachable call is operator scope with whole-platform reach, and the tenant branch in the SQL is exercised only by tests. Any future DMC-facing agent that reuses `atlasTools` inherits operator reach unless the caller passes a tenant id; the decision should be explicit, not incidental.

### F4 — MEDIUM — `audit` id lookup cannot succeed

`ai_audit.id` is `bigserial` (`server/migrations/032_ai.sql:29`), but the shared id validator requires a canonical UUID (`atlas.ts:152-153`) and the audit SQL compares `a.id::text = $2` (`:108`). A numeric audit id is rejected as `INVALID_ID` before SQL, so the exact-id path of `audit` is dead; only the free-text `action` search works. The same validator is correct for the other twelve kinds, whose id columns are UUIDs.

### F5 — MEDIUM — `audit.detail` is returned without a redaction pass

`audit` returns `detail jsonb` whole (`atlas.ts:106`). `ai_audit` records run/approval context; whatever a producer stores there (tool payloads, prompts) reaches the model and the chat answer verbatim. S2-A3-AC03 requires prompt/log redaction and data-class rules for every tool, and this kind is the one that can echo back captured payloads. Owner-only scope limits the blast radius but does not satisfy the criterion.

### F6 — LOW — `ledger` returns no money

`ledger` selects `kind, currency, description, posted_at, book_owner_id` (`atlas.ts:74`). Amounts live in `ledger_lines` (`server/migrations/050_finance_ledger.sql:29-33`: `party_kind`, `amount_minor`), and `booking_id` / `reverses_id` are not returned either. An ATLAS answer about a ledger entry can name it but cannot state the amount or link it to a booking. This is a completeness gap, not a leak.

### F7 — LOW — `allotment` returns the cap but not the reservation

`allotment` returns `allotment` only (`atlas.ts:56`). Availability is `allotment - reserved` (`server/app.ts:283`), and `reserved` is not selected, so the model cannot compute what is actually sellable. `listCriticalAllotment` is a separate low-risk tool and covers the critical case, but this kind's rows look more complete than they are.

### F8 — LOW — `report` means proforma

Kind `report` reads `proformas` (`atlas.ts:123-129`). The real report download on base is `GET /api/reports/sales.csv` (`server/report-routes.ts:81`). A question phrased "find the report …" reaches proforma numbers, and there is no sales-report kind.

### F9 — LOW — `like()` leaves the escape character unescaped

`like()` escapes `%` and `_` with a backslash (`atlas.ts:17`) but does not escape a backslash the caller supplies. A query ending in a single `\` produces a pattern that ends with the escape character, which PostgreSQL rejects (`LIKE pattern must not end with escape character`). The tool then surfaces a database error instead of `not found`. Same class applies to any model-generated query with a trailing backslash.

### F10 — INFO — guest PII is not exposed, and two kinds are deliberately narrow

- `booking` omits `guest_first_name`, `guest_last_name`, `guest_email` although the base table has them (`server/migrations/001_initial.sql:98-100`).
- `query_log` omits `nationalities`, `check_in`, `check_out`, `rooms`, `adults`, `children`, `hotel_id`, `zero_result` (`server/migrations/093_query_log.sql:11-20`), returning only counts and the actor kind.
- `agency` omits contact, credit and contract fields.
- `OPERATOR_ONLY` correctly blocks `audit` and `query_log` for a tenant before SQL (`atlas.ts:155-157`), and the block returns "not found" rather than an error, so it does not confirm the kind exists.

Two scope inconsistencies worth a decision: `agency` is own-row only (`ag.id = $1`) while `credit` includes sub-agencies (`ag.id = $1 OR ag.parent_agency_id = $1`), and `booking` returns `agency_name` for bookings that other agencies made on the tenant's hotels. Neither leaks another DMC's inventory, but both cross the identity line that S1-187 draws for buyer/seller hiding; state the intended rule rather than leave it to the SQL.

## 4. Fix status (from #1361 ATLAS-FIND-FIX-1)

| Item | Owner | State at 27 Nov 2026 |
|------|-------|----------------------|
| `findRecord` missing from `TOOL_RISKS` (F2) | Jarvis-L2, #1361 | OPEN, `in-progress`; branch `fix/atlas-findrecord-risk` from `1d24a985`, mutant M372 reserved. No PR and no branch on origin yet at 22:45Z. |
| `case` matches `token_digest` (F1) | same task | same state; the task text names `atlas.ts` L97-104 and the two new tests `S2-A3a-T20` / `T21`. |
| F3-F9 | not assigned | open; this document is the evidence. F4 (audit id) and F9 (trailing backslash) are small enough to fold into #1361 if the owner wants one pass. |

`#1361`'s code map points at `registry.ts` L18-34 and `atlas.ts` L97-104; both still match this base. Note that F1's fix must edit the existing row at `tests/server/atlas-autonomy.integration.test.ts:112` or T01 stays green on the defect.

## 5. Test coverage at base

- `tests/server/atlas-autonomy.integration.test.ts:104` (S2-A3a-T01) walks 12 of the 13 kinds as operator and checks two tenant cases: a DMC must not see a foreign booking, and `hotel` rows must all be the tenant's. `report` is checked only for "not found".
- No test covers: tenant scope for `ledger`, `credit`, `crm`, `case`, `query_log`; the `audit` id path (F4); ledger amounts (F6); allotment availability (F7); the trailing-backslash pattern (F9).
- The file skips when `DATABASE_URL` is unset (`:20`) and throws in CI without it (`:19`), so these gaps do not show in a local run without a database.
- No test builds the owner assistant through `runner.ts` with `findRecord` in the tool list; that is `S2-A3a-T20` in #1361.

## 6. Recommendation

1. Land #1361 (F1 + F2) first; it unblocks the tool at all and removes the credential-column match.
2. Fold F4 (accept a numeric id for `audit`, or drop the id branch) and F9 (escape the backslash) into the same pass; both are a few lines.
3. Decide F3 explicitly: either add a tenant-scoped caller that passes `ctx.tenantId`, or change the tool description to say "operator scope" so the prompt does not promise isolation the code does not apply.
4. Treat `case` as unbuilt until a case table exists; on base it answers from support sessions. When #465 lands, repoint the kind and add the tenant test.
5. Add one red-spec row per gap in §5 before the next autonomy slice, so the def-use of `findRecord` is covered per kind rather than by one operator sweep.
