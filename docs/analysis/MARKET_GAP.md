# MKT1 — Market feature-gap note for B2B DMC booking

- Issue: [kosker-07/Book4me#535](https://github.com/kosker-07/Book4me/issues/535)
- Branch: `docs/mkt1-gap`, base `claude/clever-thompson-awnwcc`
- Written: 2026-11-23
- Author: SERHAT (research only, no product code)
- Status: **questions for the owner. Nothing here is added to scope.**

## Method and its limits — read this first

1. **Scope under test** is the R1 boundary only: `BED4BOOK_Proje_Sartnamesi.md`,
   `BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (S1.1–S1.24),
   `BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` (S4.1–S4.14), `PRODUCTION_READINESS.md`,
   `BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md`,
   `Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md`.
2. **Competitor evidence is second-hand in this run.** Outbound HTTP from the worker
   failed (`curl` exit 6, DNS). So every competitor claim below is taken from
   `docs/analysis/market-research-menus-flight-crm.md` (read 2026-11-20, public vendor
   pages, help centres and vendor PDFs). Source links there are the citation of record.
   No new page was opened for this note. Rows marked *unverified* in that document stay
   unverified here.
3. **No login-gated screen was opened.** Where a capability is inferred from a module
   list, the table says so.
4. A "gap" here means: **the spec is silent, or the spec says something the market does
   differently.** It is not a bug list and it is not a backlog.

## 1. BED4BOOK scope as the spec states it

| Area | What the spec fixes | Spec anchor |
|---|---|---|
| Tenancy | Operator → DMC → sub-agency. Hierarchy invisible upward. Foreign id = same 404. | S1.1, S1-001..005 |
| Operator menu | 8 departments (Product & Contracts, Distribution & Pricing, Reservations, Operations, Flight, Finance, Commercial, HR) + Integrations, plus Reports and Management as free top-level menus | S1.2, S1-010..013 |
| DMC menu | Dashboard, My Products, Reservations, Operations, Finance, My Sub-agencies, Management, Reports, Rebooking, CRM, AI, HR, Flight — each behind its own gate | S1.3, S1-020..024 |
| Credit | Two levels (operator→DMC, DMC→sub-agency). Over-limit never auto-approved. No ledger row before approval. | S1.4, S1-030..035 |
| Onboarding | Two signatures + four documents + admin gate. Panel closed until all pass. One-click suspend covers all addresses and children. | S1.5, S1-040..047 |
| Permissions | effective = contract service ∩ package module ∩ role/department ∩ per-user grant ∩ operator per-DMC toggle, re-checked per request | S1.6, S1-050..053 |
| Language | UI TR/EN/AR/RU by profile → browser → EN, **no IP sniffing**; contracts read in the reader's chosen language; `document_language` applies to voucher and proforma only | S1.8, S1-072 |
| Product | Manual contract loading (form + Excel), loader exception queue, stop-sale/SPO/EB, allotment | S1.9, S1.17 F1–F2, S1.23 |
| Flight | One sellable package, operator-owned, off by default per DMC. Charter block and scheduled net kept apart. Loader sets release and cancellation type. | S1.17, S1-150..159 |
| Search | Residence country ≠ nationality, max 5 rooms, 15:00 check-in, 21-night default, contract child policy, first results 3–5 s | S1.24, S1-210..215 |
| Packages | Flight → hotel dates → transfer, one price, no automatic change on flight change/cancel. Passenger count must match beds exactly. | S1.16, S1-160..163 |
| Suppliers | Adapter contract, parallel timeouts, circuit breaker, call log, credentials vault, no auto-switch to another supplier on failure | S4.1–S4.2, S1.17, S4-001..005 |
| Mapping | GIATA/JP codes, scoring, review queue, **no sale before mapping is final**, crisis flow | S4.5, S4-011..016 |
| Query log | System-wide, no personal data, 90-day raw / permanent daily summary, DMC access is a paid add-on, DMC sees only its own data | S4.6, S4-017..018 |
| Cache | Demand-driven best-price cache + live re-check before booking + quote FX lock | S4.7, S4-021..023 |
| Outbound API | v1 JSON REST, keys, rate limit, optional IP allow-list, per-customer products and markup, idempotency, credit chain | S4.3, S4-006..009 |
| CRM | Customer 360, pipeline with mandatory lost reason, rule-based follow-ups, cases with SLA, surveys, relationship timeline, approval limit | S1.21, S1-180..189 |
| AI | Personal assistant bounded by the user's own permissions, management assistant, cost visible to operator only, development request box | S1.18–S1.20, S1.22 |

## 2. Platforms used for comparison

Five platforms, chosen because they publish enough to check a claim and because they
cover the two shapes BED4BOOK sits between (operator back office and bedbank agent site):

| Platform | Shape | Why it is in this set |
|---|---|---|
| Lemax GO / Compass / Horizon | DMC / tour operator back office | Clearest published workflow split: **Create / Sell / Operate / Settle / Report** |
| Tourplan NX | Tour operator / DMC | Module split incl. quoting and AR/AP/GL; CRM is a setup area on the passenger |
| Juniper Booking Engine | DMC / bedbank operator | Back office config + accounting / branch / corporate / KPI add-ons; supplier-tools front end |
| Travel Compositor (Travelsoft) | Operator back office, incl. TMC edition | 20+ named modules; quote repricing, rebooking, contract inventories |
| TBO Holidays + RateHawk | Bedbank agent portal | Agent-side wallet, ledger, Excel orders, self-service booking changes |

Travelgate is used only where the comparison is about funnel instrumentation
(Search / Quote / Book / Cancel per connection), not as a booking system.

## 3. Comparison by area

Legend: **match** = spec and market shape agree · **spec stronger** = BED4BOOK fixes a
rule the public sources do not state · **differs** = the market does it another way ·
**silent** = the spec says nothing.

### 3.1 Menu shape

| Area | Market shape (per the 20 Nov note) | BED4BOOK | Read |
|---|---|---|---|
| Top-level grouping | Operator systems group by department (Lemax Create/Sell/Operate/Settle/Report; Tourplan product/quote/reserve/operate/accounting; Juniper config + add-on modules) | 8 departments + Reports + Management | **match** |
| Sales pipeline as its own menu | Lemax treats CRM/communications as part of *Sell*; Tourplan keeps CRM as passenger setup | Commercial → CRM, plus Support cases under Reservations | **differs** (defensible, but worth confirming) |
| Flight as a department | Dolphin and Lemax put air inside the booking/operations flow; only a few sell charter blocks as an owned product | Flight is its own department with its own gate | **differs** |
| HR inside the product | Not published by any of the five | HR department, off by default, operator opens per DMC | **spec stronger** (no market anchor) |

### 3.2 Commercial and credit

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| Agent wallet / credit | TBO: wallet, transactions, pending, add-money, limits. RateHawk: payment links per order | Full two-level credit chain with manual approval above limit, no ledger before approval | **spec stronger** |
| Agency profitability | Lemax: profit & margin planned vs actual. Tourplan: revenue and cost recognition, AR/AP/GL | Operator sees margin; DMC never sees supplier cost or operator margin | **spec stronger** on identity hiding, **silent** on planned-vs-actual margin for the DMC's own book |
| Markup control | RateHawk resale price / Shift+R, TBO "control your own markups" | Operator sets fee and markup per DMC, default 0 %; DMC sets sub-agency markup | **match** |
| Payment schedule | Not published as a rule by the five | Default = first Friday two weeks after check-out, editable per contract | **spec stronger** |

### 3.3 Product and pricing

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| Contract loading | Lemax/Tourplan import contract inventories; mapping is a first-class job (Juniper Supplier Tools has "Accommodation mapping") | Form + one standard Excel template, system code parses, AI only for exceptions | **match** |
| Mapping / dedupe | Juniper markets mapping as a standalone tool; GIATA codes are the trade norm | Mapping engine with scoring + review queue + no-sale gate + crisis flow | **match**, arguably stronger |
| Stop-sale / SPO / EB | Bedbanks publish rate plans, promotions, stop-sale | In spec (S1.9) | **match** |
| Price analysis / benchmark | Cirium-style and OAG tools are separate purchases; competitor price monitoring is an add-on elsewhere too | Price benchmark of the same hotel, gated per DMC, operator enables | **match** (same "paid add-on" shape) |
| Cache | Not published by the five | Demand-driven cache with live re-check and FX-locked quote | **spec stronger** |

### 3.4 Search and booking

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| Search shape | Bedbanks: product search first, then cart/cross-sell (Bedsonline), selections (RateHawk) | Tabs: Hotels / Packages / Transfer / Tours / Flights, single-line search card | **differs** (BED4BOOK is operator-first, not cart-first) |
| Self-service booking change | Bedsonline: change nights, rooms, names, board, guest allocation from the Bookings panel. TBO: amend requests via queues | Not a spec rule. Spec has intervention rights per user (S1.11) and supplier re-price before booking (S4.2) | **silent — the biggest agent-facing gap** |
| Cart / cross-sell | Bedsonline cart with cross-sell; RateHawk selections | Packages tab is the closest thing; no cart concept | **silent** |
| Complaint / case | TBO: request types incl. "booking issues", "my queries" with status. Bedsonline: help-desk ticket opened from the booking, stated as higher priority than e-mail | Cases bound to a booking, stages, SLA, auto-escalation, inbound complaint e-mail → case | **spec stronger** |
| Voucher / proforma | Bedsonline voucher logo setting; TBO invoice history | BED4BOOK-branded voucher/proforma, `document_language` per agency | **spec stronger** |

### 3.5 Operations

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| Transfers with flight times | Lemax/Tourplan treat transfer as an operations line; flight tracking is a paid external feed | Transfer times follow flight times, delay/change notification | **match** |
| Guide / cash box | Tourplan: resource assignment, supplier confirmation portal. Guide cash box is not published by the five | Guiding with guide list, assignment, voucher sales on/off per tour, guide cash box, guide/agency sales report | **spec stronger** |
| Supplier e-mail automation | Tourplan supplier confirmation portal; Lemax supplier inquiries | Automatic supplier e-mail on service, outgoing/incoming messages | **match** |

### 3.6 Connectivity and API

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| Adapter per supplier | Travelgate is built exactly this way (connections, per-connection stats) | Adapter contract + mock + circuit breaker + call log | **match** |
| Funnel instrumentation | Travelgate Stats: Search, Quote, Book, Cancel, Other per connection | Query log with look-to-book per API customer | **match** |
| Outbound API | Bedbank XML/JSON OUT is standard (Juniper XML OUT, Tourplan hostConnect/webConnect) | v1 JSON REST, keys, limit, sandbox, per-customer markup, idempotency | **match**, with XML explicitly deferred |
| API billing of look-to-book | Not published by the five | Query analysis is a paid DMC add-on; API customer look-to-book feeds "limit and pricing decision" | **spec stronger** |

### 3.7 CRM and AI

| Area | Market shape | BED4BOOK | Read |
|---|---|---|---|
| CRM scope | Lemax: owner + follow-up per inquiry, e-mail on the booking. Travefy/Tourplan: tasks, pipeline | Customer 360, pipeline with mandatory lost reason, surveys, relationship health | **spec stronger** |
| Search-to-book as a CRM metric | Absent from advisor CRMs; present in connectivity monitors | Customer 360 includes search count, look-to-book, lost demand | **spec stronger**, and the 20 Nov note warns not to conflate a search log with a client record |
| AI in the back office | HBX Group restructured organisation around AI (press release, 14 Oct 2025); none of the five publishes a permission-bounded assistant with a development request box | Personal assistant ⊆ user permissions, proposals need approval, loss-making actions go to owner, request box → docs PR | **spec stronger**, no market anchor to compare against |

## 4. Gaps — questions for the owner

Each item is a question, not a request. Nothing here changes R1.

**Q1 — Booking self-service for the sub-agency.** Bedsonline lets an agent change
nights, rooms, names, board and guest allocation from the booking panel; TBO routes an
"amend booking" request. The spec has per-user intervention rights (S1.11, S1-113) and a
re-price before booking (S4.2), but says nothing about what a sub-agency may change
itself after confirmation.
*Question:* is a post-confirmation amendment flow v1, later, or explicitly operator-only?

**Q2 — Cart / cross-sell.** Bedsonline and RateHawk both sell more than one product per
session. BED4BOOK has packages and a single booking screen, no cart. Is a multi-product
cart intended, or is "one package, one booking" the deliberate position?

**Q3 — Planned vs actual margin for the DMC's own book.** Lemax and Tourplan publish
planned (Compass) and actual (Horizon/Atlas) margin. The spec fixes that the DMC never
sees supplier cost or operator margin (S1.8), but does not say whether a DMC sees
planned-vs-actual margin on its own sub-agency sales. Where is that line drawn?

**Q4 — CRM placement.** The spec puts CRM under Commercial and cases under Reservations
→ Support. The market splits the same way (Lemax = Sell, Tourplan = passenger setup), so
either is defensible. Confirm which department owns the pipeline screen for a DMC user,
because S1.3 lists CRM as a top-level DMC menu item while S1.2 lists it as a Commercial
sub-module. Both statements cannot be literally true for the same user.

**Q5 — Flight as its own department vs a booking line.** Dolphin and Lemax treat air as
part of operations/booking. BED4BOOK gives Flight its own department and its own gate
(S1.17). That is a larger surface to build and to sell. Confirm this stays for v1, or
whether Flight is folded under Operations until the first flight deal exists.

**Q6 — Supplier failure experience.** Spec: no automatic switch to another supplier
(S4.2), search drops a slow supplier for that search only (S4.7). Market: Travelgate
exposes per-connection latency and error stats, which is what an operator uses to decide
a switch. The spec has the supplier performance report (S4-020) but no stated UI action
for "this supplier is failing right now, tell the booker". Is an operator-facing
supplier-health banner in v1?

**Q7 — Rate plan / promotion surface to the sub-agency.** Bedbanks surface rate plans,
promotions and stop-sale reasons in the agent UI. The spec fixes stop-sale/SPO/EB on the
product side (S1.9) and hides supplier identity, but does not state what explanation the
agent sees when a hotel is unavailable. Is "no availability, no reason" the intended
agent experience?

**Q8 — Look-to-book as a billable metric.** S4.6 says API customer look-to-book feeds the
"limit and charging decision", and query analysis is a paid DMC add-on. No price, quota or
metering unit is fixed. Does the owner set this commercially before OUT1 ships, or is the
raw metric enough for v1?

**Q9 — Query-log retention window.** Spec proposes 90 days raw + permanent daily summary
(S4.6). KVKK/GDPR retention is per data category (S1.12). These two rules do not conflict
today but will when a retention clock is implemented. Confirm 90 days is an owner
decision or a placeholder.

**Q10 — AI as a sellable DMC package.** S1.19/S1.20 say the operator prices the AI package
and bills the DMC the package fee; the DMC never sees cost or model price. None of the
five publishes a comparable metered assistant. Is AI part of the standard package, a
separate add-on, or unset for v1?

## 5. Secondary check — spec vs what the repo ships today

Verifiable locally from `docs/CODEMAP.md` (source commit `775a27a`), so this part does
not depend on the web. It is context for the questions above, not a gap claim.

| Spec area | Route evidence in `server/` | Note |
|---|---|---|
| Credit chain | `/api/dmc/credit-approvals` (+approve/reject), `/api/finance/ledger` | present |
| Query log | `/api/admin/query-log`, `/api/agency/searches` | present |
| CRM | `/api/crm/opportunities`, `/api/crm/reminder-rules` | pipeline + reminders present; no case or survey route yet |
| Mapping | no `/api/…mapping…` route | S4.5 not shipped |
| Outbound API (`/v1`) | no `/v1` prefix in the route list | OUT1 not shipped |
| Hotelbeds (S4.14) | `/api/operator/suppliers/hotelbeds/smoke`, `/test-bookings` | test connection present |
| Cart / amendment | no cart route; no booking-amend route | ties to Q1, Q2 |
| Flight department | no flight contract or fare route | ties to Q5 |
| Guiding / cash box | no guide or guide-cash route | ties to §3.5 |

This table only says which endpoints exist. It does not say a feature is missing from
the plan, because R1 explicitly defers OUT1, MAP1 and Flight until their gates.

## 6. What this note does not do

- It does not add, remove or reorder any spec item.
- It does not repeat competitor pricing, inventory counts or client counts. Those were
  left out of the 20 Nov note on purpose and stay out here.
- It does not treat an *unverified* label from the 20 Nov note as a fact. Where that note
  says a label or capability is unverified, this note either omits it or says so.
- It contains no recommendation to build anything. The answer to each question is the
  owner's, and a change to scope still needs a docs PR under R1 before any task opens.


## 7. Requirement → test traceability (R2)

This note adds nothing to scope, so the only executable requirement set is the one the
spec already defines. This section maps each spec area to the existing test IDs that
carry it, so a reviewer can check a comparison row without reading the whole repo.

How the table was built, so the numbers can be reproduced. Source: `tests/server/` at
`44f911d` — 103 test files, 665 `test()` blocks. IDs were read from the **test title**,
not from a code comment, because a comment can name an ID that no test asserts. The spec
side was read from the three specification files in `docs/`.

- Spec side: 168 distinct acceptance IDs — `S1-` 139, `S4-` 29.
- Test side: 147 distinct IDs appear in a title. 136 of them are spec IDs; the other 11
  are the invented `S4-050-1` … `S4-050-11` labels described in §7.1.
- Of the 168 spec IDs, **38 (23%) have a titled test today**. A sub-label counts for its
  parent: `S1-044a` covers `S1-044`.

| Spec area | Spec IDs | Tests that carry the ID | IDs covered |
|---|---|---|---|
| Panel scope / tenancy | S1-001..S1-005 | none | 0 / 5 |
| Department navigation | S1-010..S1-013 | none | 0 / 4 |
| DMC menu | S1-020..S1-024 | none | 0 / 5 |
| Operator → DMC credit limit | S1-030..S1-035 | `dmc-credit` | 2 / 6 |
| DMC onboarding and admin gate | S1-040..S1-047 | `dmc-admin-gate`, `dmc-contract`, `dmc-documents`, `dmc-gates`, `dmc-onboarding`, `dmc-signatures`, `subagency-onboarding` | 7 / 8 |
| Permission matrix | S1-050..S1-053 | `f1-session-revocation` | 1 / 4 |
| Brand, domain, mail isolation | S1-060..S1-064 | `f7-support-mode` | 1 / 5 |
| Marketplace privacy | S1-070..S1-073 | `user-language` | 1 / 4 |
| Documentation-only process | S1-080..S1-082 | none | 0 / 3 |
| Transfer, tour, guiding, cash box | S1-090..S1-098 | none | 0 / 9 |
| Commercial terms | S1-100..S1-103 | `commercial-terms`, `payment-schedule` | 3 / 4 |
| Booking, search, intervention | S1-110..S1-114 | `booking-history`, `booking-intervention`, `booking-note`, `global-search`, `reports`, `tenant-404-booking` | 4 / 5 |
| Retention and anonymisation | S1-120..S1-126 | `f5b-dmc-user-list` | 1 / 7 |
| RateRelay bid rules | S1-130..S1-138 | none | 0 / 9 |
| OCR scope, RateRelay spec | S1-140..S1-142 | none | 0 / 3 |
| Flight contracts | S1-150..S1-163 | none | 0 / 14 |
| AI assistant scope | S1-170..S1-177 | none | 0 / 8 |
| CRM | S1-180..S1-197 | `crm-approval`, `crm2-pipeline`, `crm3-reminders` | 4 / 18 |
| Transfer contracts and AI tools | S1-200..S1-207 | `ai-ma1` | 1 / 8 |
| Search, occupancy, nationality | S1-210..S1-219 | `booking`, `child-age-bands`, `occupancy-booking`, `occupancy-pricing` | 3 / 10 |
| Supplier adapter, API, mapping, query log, cache | S4-001..S4-024 | `hotelbeds-search`, `supplier-circuit-breaker`, `hotelbeds-quote-booking`, `query-log`, `hotelbeds-client` | 5 / 24 |
| Hotelbeds signed client | S4-026..S4-029 | `hotelbeds-client`, `hotelbeds-search` | 4 / 4 |
| Hotelbeds operator smoke | S4-048 | `hotelbeds-smoke` | 1 / 1 |

Four verbatim titles, so the mapping can be spot-checked without opening the repo:

- `S1-040 DMC is opened by the operator, starts closed, and its admin cannot reach the panel`
  — `dmc-onboarding.integration.test.ts`
- `S1-204 only the owner may approve a money-out action: a back-office approver is refused and writes no vote`
  — `ai-ma1.test.ts`
- `S4-024 signature is sha256 hex of key+secret+unix seconds at a fixed clock`
  — `hotelbeds-client.test.ts`
- `S4-048 the operator smoke run returns counts and timings, writes an audit row, and leaks no secrets`
  — `hotelbeds-smoke.test.ts`

### 7.1 Two ID problems a reviewer should know about

Test-label defects, not scope changes. No `server/` or `web/` line is touched; they are
recorded because a traceability table would mislead without them.

1. **`S4-016` is stretched over a different requirement.** The spec defines `S4-016` as
   "hotels that an API client did not map, or mapped wrongly, are reported"
   (`docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md:97`). But
   `hotelbeds-search.integration.test.ts` and `hotelbeds-quote-booking.integration.test.ts`
   use `S4-016-1` … `S4-016-24` as subtest numbers for the Hotelbeds-in-search work
   (issue #290; see the file header at line 1). So `grep S4-016` returns 24 supplier-search
   tests and no mapping test. The mapping requirement is effectively unlabelled.
2. **`S4-050-1` … `S4-050-11` are not in the spec.** The highest S4 ID in the spec is
   `S4-048`, so `S4-050` is undefined. `hotelbeds-test-bookings.integration.test.ts` uses
   these labels for the Hotelbeds test-booking flow (#285). Nothing is shadowed, so this is
   an invented namespace rather than a collision, but the IDs cannot be traced to the spec.

A third pattern worth a glance: `S1-044` ("last admin gate",
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:87`) is the only ID used by both
`dmc-admin-gate.integration.test.ts` (`S1-044a..c`) and `dmc-gates.integration.test.ts`
(`S1-044d..k`). Both files test gates that the same requirement covers, so this is a wide
label rather than a collision — unlike `S4-016`.

Zero coverage is not the same as "unbuilt". Some blocks are unbuilt (Outbound API `/v1`,
hotel mapping, flight contracts, RateRelay — see §5). Others have a route but no test that
carries the spec ID (tenancy, menus, cache and FX pin). The table measures ID coverage,
not feature completeness, and it is not a request to build anything.


## Source of record for competitor claims

`docs/analysis/market-research-menus-flight-crm.md` (issue #199, 2026-11-20). Its
"Sourced not used as proof" section applies here unchanged: vendor comparison blogs were
read as pointers only, and vendor figures are not repeated.
