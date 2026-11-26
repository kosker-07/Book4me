# FL-GAP — Flight module gap table and slice plan (FL1–FL7, S1-150..162)

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § **S1.17** (S1-150..S1-159, owner
decisions 18 Nov 2026) and § **S1.16** (S1-160..S1-163, package link).
Plan slot: `docs/BED4BOOK_IS_PLANI.md` Phase 8 (FL1..FL7).
Base measured: `claude/clever-thompson-awnwcc` @ `fb27277`, 24 Nov 2026.

> **Spec pointer note.** The task brief says "S1.15". § S1.15 is a different section; the Flight
> content lives in § **S1.17** (module list F1–F6 + test IDs S1-150..S1-159). This document uses
> S1.17 and says so wherever the difference matters. `docs/analysis/FL1_flight.md` (PR #245,
> branch `analysis/fl1-flight`) already cites § S1.17.

Lane: analysis only. No `server/` or `web/` change comes from this document.
Every "code" claim below was checked against the tree at `fb27277`, plus the open FL1a branch
`feature/fl1a-flight-contracts` (PR #551, head `1d5ae52`).

Status legend: **PR** = implemented only on an open PR branch (not on base) ·
**QUEUED** = owned by another open task · **MISSING** = no code, no test at base ·
**N/A** = document-level criterion.

## 1. Headline

At base `fb27277` the Flight module is **menu text only**. There is no `server/` flight code and no
flight table:

```
$ git ls-tree -r --name-only fb27277 | grep -i flight
corporate-site/products/06-flight-charter.md
corporate-site/products/flight-charter-ai-flow.svg
docs/analysis/market-research-menus-flight-crm.md
src/data/demo/flights.csv
src/updates/u011-flight-ui.js            # legacy demo, not in tools/build.js
tests/e2e/screenshots/search-pickers-288/five-tabs/*-flights.png
```

The only live product surface is the disabled menu entry `soon-flight` (`web/app.js:120` operator,
`:136` department group) and `"soon-flight": "Uçak · Yakında"` in `navAdmin`. Two e2e tests assert
the *absence*: `tests/e2e/department-menu.e2e.mjs` (`S1-010` operator menu shows "Flight" as a
department, `S1-020` DMC menu has no Flight screen) and `tests/e2e/compact-five-tabs.e2e.mjs`
(five search tabs, flight tab is a demo strip).

The permission skeleton is already correct and must not be rebuilt:
`MODULES` includes `"flight"` and `TOGGLE_GATED` includes `"flight"`
(`server/permissions.ts:7`, `:43`), so Flight is **default off** and per-DMC toggle-gated.
`server/migrations/073_permission_engine.sql` holds `agencies.contract_services`; `060` already
allows `kind = 'flight'` in `supplier_connections`; `web/reports.js:40` already maps a
`flight` integration row.

**Conclusion:** FL1a is the only flight slice with code, and that code is unmerged. Everything
else is open. Do not read the `soon-flight` menu text as partial delivery.

## 2. Gap table — FL1

Columns: Spec ID | requirement | in IS_PLANI Phase 8? | existing code/test at `fb27277` | gap |
proposed task slice | test IDs.

| Spec ID | Requirement (short) | IS_PLANI | Existing code / test at base | Gap | Slice | Test IDs |
|---|---|---|---|---|---|---|
| **S1-150** | Flight contract form: required fields, 400 + nothing written when a field is missing | FL1 | none. PR #551: `server/flight-routes.ts`, `server/migrations/128_flight_contracts.sql`, `tests/server/flight-contract.integration.test.ts` (`S1-150a…f`, currently `skip`) | **PR, unmerged.** No form route on base | FL1a (#545) | `S1-150a…f` |
| **S1-151** | Excel upload: valid rows load, invalid rows listed and stay offline | FL2 | none. Hotel twin exists: `server/contract-import/{excel-reader,grid-reader,plan}.ts`, `contract_imports` (`020_contract_imports.sql`) with **no `kind` column** | **MISSING.** Needs `contract_imports.kind`, `flight-reader.ts`, `flight-plan.ts`, `/api/flights/import/*` | FL1c | `S1-151a…m` |
| **S1-152** | Charter block vs scheduled net fare; block overrun rejected | FL1 | none. `flight_fares.kind` exists on PR #551 (`CHECK kind IN ('charter','scheduled')`) but no `flight_departures` table, no allotment trigger | **MISSING.** Model half unmerged (FL1b never started); booking rejection needs FL1g | FL1b + FL1g | `S1-152a…g` |
| **S1-153** | Flight off ⇒ no menu / no operation / no API; another DMC's flight ⇒ 404 as if absent | FL1 | none on base. PR #551 has the **API half**: `ownedFlight()` in `flight-routes.ts`, tests `S1-153a…d`; `M146` mutates `ownedFlight` | **PR (API half only).** Menu half needs a real `web/` route | FL1a + menu task | `S1-153a…f` |
| **S1-154** | DMC upload must carry a marketplace price; a block without a price is not saved | FL1 | none. `marketplace_price_minor` column not created; trigger not created | **MISSING** | FL1d | `S1-154a…e` |
| **S1-155** | Net fare + markup chain (default 0%) | FL3 | reusable: `server/pricing.ts` (`nightlySellMinor`, `parseMinor`, `formatMinor`), `agencies.marketplace_markup_percent` / `platform_fee_percent` (`011_marketplace_price_chain.sql`, both `DEFAULT 0`) | **MISSING (flight wiring only).** No flight pricing call, no net/markup/sale display | FL1e | `S1-155a…e` |
| **S1-156** | Release + cancellation type follow the loader; release is editable | FL1 | `128` has `cancellation_type CHECK IN ('no_show','cancellable','partially_cancellable')` and `release_days` on PR #551 | **PR (model only).** No `PATCH` release route, no audit, no edit UI | FL1f | `S1-156a…f` |
| **S1-157** | Flight time change ⇒ transfer time updated + 4 notifications | FL6 | none. `supplier_connections` allows `kind='flight'` (`060`); no `flight_departure_changes` table; transfer sales do not exist on base (TR2a is PR #369) | **MISSING and BLOCKED.** Needs external flight API decision + transfer sale | FL1i | `S1-157a…e` |
| **S1-158** | Load factor / sales pace / profit per seat / rotation & aircraft profitability, consistent with sales | FL5 | none. Depends on `flight_bookings`, which does not exist | **MISSING** | FL1h | `S1-158a…f` |
| **S1-159** | F6 separate key: closed key ⇒ no screen; credentials encrypted; every use audited | FL7 | none. Reusable: `server/mail/crypto.ts` (`encryptSecret`/`decryptSecret`), `audit_logs` (`001_initial.sql:114`, append-only after `004_audit_extension.sql`), `TOGGLE_GATED` pattern (`permissions.ts:43`) | **MISSING.** No `flight_competitor` module id, no vault table | FL1j | `S1-159a…f` |
| **S1-093** | Booking: PNR, ticket, passenger list managed | FL1 (listed) | none. `ledger_entries` / `ledger_lines` exist (`050_finance_ledger.sql:14,29`) for the money leg | **MISSING** | FL1g | `S1-093a…g` |

### 2a. FL1 slice plan (dependency order, ≤ 1 migration each)

This restates `FL1_flight.md` § 2.11 and is the accepted plan for FL1. Keep the slice ids; do not
renumber, tests are already named against them.

| Slice | Scope | Migration | Closes | Depends on |
|---|---|---|---|---|
| **FL1a** | `flight_contracts` + `flight_fares`; `POST/GET /api/admin/flights/contracts`; `ownedFlight()`; `effectivePermission("flight")` gate; audit | `128` (PR #551) | S1-150 full, S1-153 API half, S1-152 kind column | — |
| **FL1b** | `flight_departures`; charter ⇒ allotment, scheduled ⇒ no allotment; `allotment <= capacity`; release default | 1 | S1-152 model | FL1a |
| **FL1c** | `contract_imports.kind`, `flight-reader.ts`, `flight-plan.ts`, `/api/flights/import/*`; `web/` import screen | 1 | S1-151 full | FL1a |
| **FL1d** | `marketplace_price_minor` / `marketplace_currency` mandatory for DMC-loaded departures | 1 ALTER | S1-154 full | FL1a, FL1b |
| **FL1e** | Markup chain on net fare via `pricing.ts`; net/markup/sale display | 0 | S1-155 full | FL1a |
| **FL1f** | Release + cancellation type: loader-set, `PATCH` release with audit, edit UI | 0–1 | S1-156 full | FL1a, FL1b |
| **FL1g** | `flight_bookings` + `flight_booking_passengers`; atomic allotment decrement (409 `BLOCK_OVERRUN`); PNR/ticket/pax; ledger + audit | 1 | S1-093 full, S1-152 full | FL1a, FL1b |
| **FL1h** | F5 read model + `/api/flights/analytics` | 0 | S1-158 full | FL1g |
| **FL1i** | F4 tracking: connection row, `flight_departure_changes`, transfer-time update, 4 notifications | 1 | S1-157 full | FL1g, transfer sale, API decision |
| **FL1j** | F6 competitor: `flight_competitor` key, credentials vault, audit, screen | 1 | S1-159 full | FL1a |
| **FL1k** | Package link (S1.16 stream) | 1 | S1-160e, S1-161..S1-163 | FL1g + hotel/transfer sale |

Rules that already hold from `FL1_flight.md` and must stay:

- S1-152 is **not** closable after FL1b alone. FL1b proves the triggers; FL1g rejects at booking.
- S1-153 UI half is a `web/` menu task. Name it in FL1a's acceptance so it is not hidden; the API
  half alone does not satisfy the criterion.
- FL1e adds no column. A per-contract markup override, if ever needed, is a later ALTER and a new
  slice.
- F6 (FL1j) is a separately priced add-on on its **own** module key. It must not reuse `flight`.

## 3. Gap table — FL2..FL7 (IS_PLANI Phase 8 order)

| Plan item | IS_PLANI text (short) | Spec IDs | Status at base | Slice(s) | Notes |
|---|---|---|---|---|---|
| **FL1** Contract + net fare | charter vs scheduled, form + Excel template, loader sets release/cancel, DMC upload only with permission + mandatory marketplace price | S1-150..154, S1-156, S1-093 | S1-150 / S1-153 API / S1-156 model on **PR #551**; rest MISSING | FL1a..FL1g | Only item with code, and it is unmerged |
| **FL2** Upload agent | system code parses; AI only for exceptions with user approval; bad rows never published | S1-151 | MISSING | FL1c | Plane: deterministic reader first, AI second. The agent is an *exception* path, not the loader |
| **FL3** Sales | markup chain, PNR, passenger list | S1-155, S1-093 | MISSING | FL1e, FL1g | PNR/ticket are FL1g; markup display is FL1e |
| **FL4** Packages tab | flight → hotel dates → transfer, one price; no automatic change on flight change/cancel | S1-160..162, S1-163 | MISSING. `tests/e2e/packages-search.e2e.mjs` has `S1-160a…d` (tabs, 5-room cap, header shrink, RTL) against a demo strip | FL1k | Belongs to the S1.16 package stream, not to flight-only work |
| **FL5** Own analytics | load factor, sales pace, profit per seat, rotation/aircraft profitability → management assistant | S1-158 | MISSING | FL1h | Pure read model over `flight_bookings` |
| **FL6** Flight tracking | external API → transfer time update + notifications; API chosen in this phase | S1-157 | MISSING, BLOCKED | FL1i | Blocked on provider choice **and** on transfer sales existing |
| **FL7** Competitor analysis | separate paid add-on and toggle; credentials vault + audit; legal side owner | S1-159 | MISSING | FL1j | Own module key; never shares the `flight` toggle |

## 4. Dependencies (FL2..FL7)

Hard edges — a slice cannot start before its dependency lands on base:

| Slice | Must exist first | Why |
|---|---|---|
| FL1b, FL1c, FL1d, FL1e, FL1f, FL1j | FL1a on base | They read/write `flight_contracts` / `flight_fares`, and every write uses the `requireFlight` gate + `ownedFlight` from `server/flight-routes.ts` (PR #551). `FL1_flight.md` names that gate `assertFlightScope`; the shipped name is `requireFlight` and is module-private, so a sibling slice must import it from FL1a rather than copy it |
| FL1d | FL1b | The mandatory-price trigger is defined on `flight_departures` |
| FL1f | FL1b | Release applies per departure; the column comes with FL1b |
| FL1g | FL1a + FL1b | Booking decrements an allotment that FL1b creates |
| FL1h | FL1g | Read model over `flight_bookings` |
| FL1i | FL1g + transfer sale + flight API decision | Change must write through a transfer that exists; the API is unnamed today |
| FL1k | FL1g + hotel sale + transfer sale | Package composes three sellable products |
| FL1j | FL1a only | F6 is contract-adjacent, not booking-adjacent; it can run in parallel with FL1b..FL1g |

Soft edges / open questions carried from `FL1_flight.md`:

- **Q19b** — which source decides flight scope (`dmc_contracts.services` vs
  `agencies.contract_services`). `S1-153e` is deliberately unwritten until this is answered.
- **Q13** — is the marketplace price per departure or per fare? `S1-154b` is written against the
  per-departure column and is revisited if the answer changes.
- **Q18** — markup chain order (platform margin → agency markup → platform fee in hotels). Confirm
  before FL1e writes display strings.
- **Q6** — flight data provider. Gates FL1i.
- **Q7** — cost basis for "profit per seat". Gates FL1h.
- **Q8** — competitor credential legal scope. Gates FL1j.

## 5. Parallel safety and file collisions vs FL1a (#545)

`S1-150..162` rows are cheap to write, but the *files* are not independent. This is where parallel
flight work will conflict.

### 5a. Files FL1a (#545, PR #551) already owns — do not touch in a parallel slice

| File | Who will also want it | Collision risk | Mitigation |
|---|---|---|---|
| `server/app.ts` | FL1c (`/api/flights/import/*`), FL1g (booking routes), FL1h (analytics), FL1j (competitor) | **High.** Every slice that adds a route edits the same line region (`import { flightRouter }`, `app.use(flightRouter)` at `:18` / `:205`) | Rebase on FL1a before starting; keep new routers in their own file and add exactly one `app.use` line |
| `server/migrations/128_flight_contracts.sql` | nobody: `128` is FL1a's | **High if reused.** Adding `flight_departures` into `128` would make FL1b a rewrite of a merged file | FL1b..FL1j each take a **new** migration number ≥ `129` |
| `tests/server/flight-contract.integration.test.ts` | FL1d? FL1f? | Medium — new `S1-154` / `S1-156` rows read well in this file, but it is FL1a's file and its tests are `skip`ped until the route exists | Put departure-level tests in `flight-departures.integration.test.ts` as planned |
| `tests/ci/ci3-baseline.json` | every slice that adds a mutation | **High.** All sides append after the last entry; a conflict is normal | Append in id order; after resolving, `node -e 'JSON.parse(...)'` to prove valid JSON |
| `infra/mutations/M146.mjs`, `M147.mjs` | each slice adds M-entries | **Medium.** Ids must not be reused: M146/M147 belong to FL1a | Take the next free id at the moment of the rebase, not from a plan |
| `server/flight-routes.ts` | FL1c, FL1g, FL1h, FL1j | **High.** One router file for the whole module | Option: slice-specific files `flight-import-routes.ts`, `flight-booking-routes.ts`; one mount each |
| `web/app.js` | every slice with a screen | **High.** `navAdmin`, `dmcDepartments`, `dmcRouteModules` | One menu entry edit; screens in their own `web/flight-*.js` |

### 5b. Cross-lane collisions (not flight slices)

| Other work | Also touches | Note |
|---|---|---|
| **TR2a transfer contracts** (PR #369, `server/migrations/098_transfer_contracts.sql`) | migration number space; `server/app.ts` | TR2a reserves `098`. Flight must not take `098`..`127` blindly; check `git ls-tree origin/claude/clever-thompson-awnwcc server/migrations` at the time of the slice |
| **Hotel mapping** (PR #503, `121`, `123`), **CRM cases** (PR #465, `100`), **DMC AI settings** (PR #460, `113`) | migration number space | Same rule: read the branch list before choosing a number |
| **Package stream (S1.16)** | `packages*` tables, `packages-search.e2e.mjs` | FL1k must be planned by the package owner, not by the flight owner. `S1-160e` is the only flight-side row |
| **AI agents lane (AG-GAP #558)** | `server/ai/agents/`, `docs/analysis/` | FL5 feeds the management assistant. Coordinate the read-model shape with that lane; do not write into their files |

### 5c. Numbering and merge rules for a parallel flight slice

1. `git fetch origin feature/fl1a-flight-contracts`, start your branch **on FL1a's head**, not on
   base, if FL1a is still unmerged. State the stacking in the PR body.
2. Migration: `129`+ and a fresh filename. Never append to `128`.
3. Mutation: take the next free id at rebase time from `tests/ci/ci3-baseline.json`
   (`87` entries, max `M115` at `fb27277`; M146/M147 exist only on PR #551). Reserve nothing by
   plan.
4. Baseline entry: append after the highest existing id; never insert in the middle.
5. Always run `node -e 'JSON.parse(require("fs").readFileSync("tests/ci/ci3-baseline.json","utf8"))'`
   after a conflict resolution.
6. Keep `server/app.ts` edits to one import + one `app.use` line per slice.

## 6. Counts

| Status | Spec IDs |
|---|---|
| On PR #551 (FL1a, unmerged) | S1-150, S1-153 (API half), S1-156 (model columns only) |
| MISSING at base | S1-151, S1-152, S1-154, S1-155, S1-157, S1-158, S1-159, S1-093, S1-160e, S1-161..S1-163 |
| DONE at base | none of S1-150..162. Only the *permission* skeleton (`flight` in `MODULES` / `TOGGLE_GATED`) and the disabled menu entry |
| N/A here | S1-163 (owner decision text, implemented with FL1k) |

Totals: 13 flight spec IDs, **0** delivered on base, **3** partial on an unmerged PR branch,
**10** with no code.

## 7. Next action

FL1a (#545, PR #551) is the gate. It is OPEN and `MERGEABLE`; `#545` the issue is already CLOSED.
Until PR #551 merges, every other flight slice is either stacked work or blocked. Suggested order
after merge: FL1b → FL1d → FL1f (cheap model closure) → FL1c → FL1g → FL1e → FL1h → FL1j → FL1i →
FL1k (package owner).

Do not start a flight slice from this document alone: the acceptance text lives in
`docs/analysis/FL1_flight.md` (PR #245, unmerged draft) § G1..G11 and is the source of truth for the Given/When/Then rows.
This document only maps spec ID → status → slice → files.
