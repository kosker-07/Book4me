## [CLAUDE][TECH LEAD] MASTER WORK PLAN v1 — binding (owner-approved, 15 Nov 2026)

### Binding rules (no exceptions)
- **R1 — Spec boundary:** work only from these documents: `BED4BOOK_Proje_Sartnamesi.md` (incl. the language rule), `BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (S1), `BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md`, `PRODUCTION_READINESS.md`, `BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` (S4, added 18 Nov 2026), `Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md` (search engine; added 18 Nov 2026 — on conflict S1/S4 owner decisions win). Anything that is not in them is **not built**. If something is missing, the owner decides first, the spec is updated by a docs PR, and only then is the task opened.
- **R2 — Traceability:** every task and PR names its spec section and its test IDs (e.g. `S1.5 / S1-040..047`). A PR without them is rejected.
- **R3 — Conflicts:** if the demo, old code or an old doc disagrees with the spec, the spec wins. If two specs disagree, stop and ask the owner.
- **R4 — Unchanged process:** green = exact-head server + web fast checks with 0 skips (mutation per R4b); merge method `merge`; product-code PRs need Claude ACCEPTED; test/CI/docs PRs may be merged by ChatGPT; `web/app.js` PRs merge one at a time.
- **R4b — CI (owner order v2 §6, 20 Nov 2026):** PR CI = server + web fast checks. Mutation runs nightly
  (23:00 UTC cron) and on the integration branch, or on demand when a PR carries the label `mutation`
  (affected-only, `--affected $PR_BASE_SHA`); `mutation-plan` follows the same gate. A red nightly
  opens or updates ONE issue `NIGHTLY RED — mutation` (run URL, base sha, escaped IDs) and comments the
  same summary on Issue #60; a green nightly closes it. Contract: `tests/ci/ci6-nightly-mutation.test.mjs`
  (CI6-T1..T4), details in `docs/analysis/CI6_nightly_mutation.md`.
- **R5 — Roles:** Jarvis = implementation + all git work (sync, conflicts). ChatGPT = implementation via connector, tests, docs, i18n, CI watching, merge + staging deploy check. Claude = tasks + accept/reject only.

### V1 — first commercial release: scope, order and calendar (owner-approved, 25 Nov 2026)

This block has priority over the phase order below until V1 is live. Dates are targets; they are reviewed every Friday on Issue #60 and moved only with a written reason.

**In V1:** hotel flow end to end on own contracts (contract and rate loading, allotment, SPO, stop-sale, search with filters, booking, voucher, cancellation) · DMC and sub-agency onboarding (contract, documents, approval, suspend) · credit chain, ledger, payment schedule, proforma · permission engine, tenant isolation, 2FA, audit · redesigned UI (search, filters, shell and languages, dashboard, lists, AI Center) · ATLAS in read and propose mode · corporate site landing page · the seven pre-live gates of docs/PRODUCTION_READINESS.md section 6.

**After V1 (code may exist, it is not released and gets no new tasks until V1 is live):** flight package, transfer and tour sales · Rebooking and RateRelay · CRM · real external supplier connection and outbound API (Hotelbeds stays test-only) · agent autonomy (S2 A5–A9 draft).

**Order and targets** (compressed on 25 Nov 2026 at the owner's request; three owner commitments below make it possible)
| # | Milestone | Done when | Target |
|---|---|---|---|
| M1 | V1 merge backlog cleared | every V1 PR merged or rejected; PRs outside V1 stay open and parked | Mon 30 Nov 2026 |
| M4a | Owner actions for production | separate production DB, DNS, outbound e-mail, AI budget (owner pack #526) | Wed 2 Dec 2026 |
| M2 | Hotel flow hardened | SEARCH-F1 (#729), DASH-1 (#731) and the top-10 list of SEARCH-GAP (#726) merged | Mon 7 Dec 2026 |
| M3 | UI redesign approved by the owner | #709 + #730 by 30 Nov · #716 by 2 Dec · #732 by 4 Dec · #721 by 7 Dec · #723 by 8 Dec · #725 by 9 Dec | Wed 9 Dec 2026 |
| M4 | All seven pre-live gates green | PRODUCTION_READINESS section 6, zero open P0 | Fri 11 Dec 2026 |
| M5 | Pilot (two weeks) | one DMC and a few agencies on production | starts Mon 14 Dec 2026 |
| M6 | General launch | pilot findings fixed, owner go | Mon 28 Dec 2026 |

**Owner commitments (25 Nov 2026):** (1) Codex-L may merge as well as ChatGPT, under the same gates; (2) the owner does the production actions by 2 Dec; (3) the owner answers every UI preview within 24 hours.
**Not shortened:** the seven pre-live gates, T1–T4 and the review rules stay exactly as they are. There is no slack in this calendar: a late milestone moves every later one by the same number of days.

**Working rules until V1 is live**
1. Assignment priority for every worker: (a) its own open PR returned by the merge train or rejected in review, (b) a V1 task, (c) nothing else. Tasks outside V1 stay parked.
2. No new feature starts while a worker has an own PR that is not mergeable.
3. The free Evren model of Jarvis-L ends on 1 Jan 2027; the owner decides its replacement before M4.

### Phase 0 — finish what is in flight (now)
#65 sync → #48 sync → #75 (i18n, app.js) · #77 J22 · #52 · #69 · #80 J16b · #81 J23 · J16c · J24 proforma issuer check (409 if incomplete) · S1 follow-up: contract = reader's chosen language, document_language = voucher/proforma.

### Phase 1 — Foundation: permissions and tenancy (S1.1, S1.6, S1.7, S1.12)
- **F1** Permission engine: effective = contract scope ∩ package module ∩ role/department template ∩ per-user permission ∩ operator per-DMC toggle; re-checked on every request (S1-011, S1-052, S1-053)
- **F2** Package × module matrix + per-DMC toggles (Flight, HR, benchmark) (S1-050..053, S1-013)
- **F3** One child type `alt acente` + `can_load_products`; remove direct sales accounts (S1.3)
- **F4** TOTP 2FA for operator and DMC admins (S1-122) · **F5** admin password reset chain (S1-123)
- **F6** Audit log screen per panel (S1-124) · **F7** support mode logged only in the operator audit (S1-063)

### Phase 2 — Menu and shell (S1.2, S1.3, S1.11) — after the app.js queue
- **U1** Operator department menu · **U2** DMC panel menu · **U3** Sub-agency menu (S1-010, S1-020)
- **U4** Notification bell, global search, My Work, saved filters, column choice, deep links (S1-110, S1-111)
- **U7** Menu v2 per S1.2/S1.3 tables (18 Nov) + AI panel on every screen (S1-190..197)
- **U5** Single booking screen (S1-112) · **U6** clickable dashboard + CSV (S1-114)

### Phase 3 — DMC onboarding and contracts (S1.5, S1.7)
- **O1** Open DMC (company, admin e-mail, package, `firma.bed4book.com`), closed by default (S1-040)
- **O2** Contract: term, scope, currencies, extra terms, versions + Legal (S1-041, S1-045)
- **O3** Two signatures (S1-042) · **O4** 4 documents: upload/approve/reject with reason (S1-043)
- **O5** Admin approval gate + one-click suspend of panel and addresses (S1-044, S1-046)
- **O6** The same flow DMC → sub-agency (S1-047) · **O7** own domain DNS/SSL, own mail (S1-060, S1-061, S1-064)

### Phase 4 — Commercial terms and finance (S1.4, S1.9, S1.10)
- **C1** Per-DMC fee + markup, default 0 % (S1-100, S1-101) · **C2** credit chain operator → DMC, operator approval of DMC over-limit (S1-030..035)
- **C3** DMC payment schedule (S1-102) · **C4** collections, single invoice, prepayment/balance blocking
- **C5** Bank/statements, payment approvals, ageing + e-mail reminders · **C6** commission invoice and offset
- **C7** HR module behind its toggle + per-country chart of accounts and rates (S1-095)

### Phase 5 — Product (S1.3)
SPO / EB / stop-sale · combination prices · location database · .xls/.csv/Crystal import · market from the file · price analysis
- ⚠ **OPEN OWNER DECISION — Tour contract loading (S1.23 note):** not decided yet. Do NOT ask now. Remind the owner when Phase 5 work starts, or at the end of the work if it is forgotten. Not built until the owner decides.
- **TR1** Transfer contract loading: form + Excel, loader exception queue, loader-set cancellation/validity, contract-scope gate (S1.23, S1-200..203)

### Phase 6 — Reservations (S1.11)
Multi-service orders (hotel + transfer + tour) · intervention rights (S1-113) · payment deadline + auto-cancel · DMC sales screen
- **SR1** Search rules: residence country, max 5 rooms, check-in 15:00, 21-night default, contract child policy, first results 3–5 s (S1.24, S1-210..215)

### Phase 7 — Operations (S1.9)
Transfer + routes with flight times (S1-090) · tours · guiding: guide products, guides, assignment, voucher sales open/close, cash box, reports (S1-091) · service suppliers + automatic e-mail (S1-092) · outgoing/incoming messages

### Phase 8 — Flight package (S1.9, S1.16, S1.17 — owner decisions 18 Nov 2026)
One sellable package, operator-owned, per-DMC toggle (default off). Starts after the BACKLOG FIRST list is empty. Order:
- **FL1** Flight contract + net fare: charter block vs scheduled net fare, form + standard Excel template; release and cancellation type set by the loader; DMC upload only with operator permission and mandatory marketplace price (S1-150..154, S1-156, S1-093)
- **FL2** Upload agent: system code parses, AI only for exceptions with user approval (S1-151)
- **FL3** Sales: markup chain, PNR, passenger list (S1-155)
- **FL4** Packages tab: flight → hotel dates → transfer, one price; no automatic change on flight change/cancel (S1-160..162)
- **FL5** Own analytics: load factor, sales pace, profit per seat, rotation/aircraft profitability → management assistant (S1-158)
- **FL6** Flight tracking via external API → transfer times + notifications (S1-157); API chosen in this phase
- **FL7** Competitor flight analysis, separate paid add-on and toggle; credentials vault + audit (S1-159); legal side owner

### Phase 8b — Personal AI assistant (S1.20 — owner decision 18 Nov 2026)
Depends on the Phase 1 permission engine (F1) and the S2 AI router. Starts after the BACKLOG FIRST list is empty.
- **AI1** Assistant acts as the user through the same permission engine; scope can be a subset (read / read+draft / read+approved action) (S1-170, S1-171)
- **AI2** Who enables: operator admin for operator users; DMC admin for its own users within the operator-set quota and scope; operator sets pricing (S1-172, S1-173)
- **AI3** Changes need user approval; loss-making actions go to the owner (S1-174)
- **AI4** Audit "via assistant, on behalf of user X" + per-user AI cost in Giderler (S1-175)
- **AI5** User and tenant isolation (S1-176)
- **AI6** Development request box: assistant uses existing tools only; a new capability opens a request → operator decides → docs PR (R1) → developer task; assistant never tasks the developer agent directly; request reporting (S1-177)

### Phase 8a — Management assistant + AI cost (S1.18, S1.19 — owner decisions 16 and 18 Nov 2026)
- **MA1** Loss warning + owner-only approval, allotment/credit critical alerts (panel + e-mail), chat + e-mail channels together, no live/financial action without approval (S1-204..207)
- **AIC1** AI cost metered to ledger, visible only to the operator (Giderler); DMCs billed the package fee only, never see cost/model price/margin (S1-216..219)

### Phase 8a+ — Named AI agents (owner decision 20 Nov 2026; AI Center #296, runtime #294)
All agents run on the #294 runtime (provider switch DeepSeek/Anthropic, knowledge base + feedback log, owner-only approval for loss-making actions, AIC1 cost metering). Read-only tools first; any change = proposal into approvals. Order:
- **AG1 4ATLAS** management assistant (#294) — daily brief, loss warnings, owner approval
- **AG2 4GUARD** allotment + credit guard — critical thresholds → panel + e-mail alert, proposals (stop-sale, credit hold)
- **AG3 4DESK** reservations follow-up — problem bookings (pending too long, SUPPLIER_UNKNOWN, missing names), daily list
- **AG4 4LEDGER** finance — overdue DMC balances, reconciliation gaps, collection reminder drafts
- **AG5 4LINK** supplier monitor — Hotelbeds errors/timeouts/look-to-book from the supplier call log (S4.6/S4.11)
- **AG6 4SCOUT** search analytics — lost demand, most searched destinations/hotels, zero-result searches (S4.6 query log)
- **AG7 4YIELD** price + margin suggestions — same-hotel benchmark rules (11 Nov decisions), proposals only
- **AG8 4CARE** CRM — after Phase 8c CRM1–CRM5 exist
Each AG item: own task issue, tests first with mocked model, tenant isolation, DMC sees only its own book and only agents in its package.

### Phase 8c — CRM, system-supervised (S1.21 — owner decision 18 Nov 2026)
Built on existing data (bookings, ledger, credit, S4.6 query log, mail). Automatic monitoring 24/7; owner can view and intervene any time.
- **CRM1** Customer 360 screen + churn-risk alert (S1-180, S1-181)
- **CRM2** Sales pipeline with stages, owner, next step, mandatory lost reason, auto-escalation (S1-182, S1-183)
- **CRM3** Rule-based follow-ups and reminders; DMC mail via DMC's own settings (S1-184)
- **CRM4** Booking cases with SLA + auto-escalation, inbound complaint → case, identity hidden across DMCs (S1-185..187)
- **CRM5** Satisfaction surveys + scores + low-score alerts; relationship timeline + health indicator (S1-188)
- **CRM6** Approval limit: money-out/loss → owner (operator) or DMC admin (DMC book) (S1-189)

### Phase 9 — Privacy and production (S1.12, PRODUCTION_READINESS)
KVKK/GDPR retention, anonymisation, masking (S1-120, S1-121) · production environment · PITR + backups + restore drill (S1-125) · go-live gates

### Phase 10 — Rebooking and RateRelay (S1.13 + RateRelay spec): RR-S1-01..10, S1-130..138. Benchmark = later phase.

### Phase 11 — Integrations (S4 — owner decision 18 Nov 2026)
Built ready now, connected later: the first supplier and the first API customer are chosen when the commercial deal is set.
- **IN1** Common adapter contract + mock supplier, timeouts/circuit breaker, call log + credentials vault (S4-001, S4-002, S4-010)
- **IN2** Hotel matching into the existing grouping + operator review queue (S4-003)
- **IN3** Net price → our margin chain, supplier hidden, re-price before booking, no open booking on supplier failure (S4-004, S4-005)
- **OUT1** Outbound API v1: keys, rate limit, sandbox, per-customer products + markup, identity hidden (S4-006, S4-007)
- **OUT2** Idempotent booking + credit chain for API customers (S4-008, S4-009)
- **MAP1** Mapping engine: external codes (GIATA/JP), scoring, review queue, sale gate, daily notifications (S4-011..013)
- **MAP2** Suspicious-mapping detection + crisis flow (freeze, affected bookings, fix, audit) (S4-014, S4-015)
- **MAP3** Customer-side mapping check for outbound API customers (S4-016)
- **LOG1** Query log system-wide (no personal data) + demand / lost demand / look-to-book analytics; DMC access = paid add-on (S4-017, S4-018)
- **PERF1** Supplier calls in parallel with timeout, own results never wait, supplier performance report + threshold alerts (S4-019, S4-020)
- **CACHE1** Demand-driven cache (top-sold/most-searched per region from LOG1) + live re-check before booking + quote FX lock (S4-021..023)
- First real supplier / GDS-NDC flight connection: after the commercial deal (IATA or consolidator is the owner's prerequisite)

### Later (not v1): PDF/photo OCR (S1-140)

Order: Phase 0 → 1 → 2 → 3 → 4, then 5–8 in parallel where files do not collide, then 9 → 10. Every task posted on Issue #60 uses its ID (F1, U2, O4…).


---
_Generated by [Claude Code](https://claude.ai/code)_