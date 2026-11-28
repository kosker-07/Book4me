# P0 audit 2 — open P0 issues, evidence refresh for the Friday V1 calendar

Snapshot: 2026-11-26T18:41Z. Base `a39becf4` (`claude/clever-thompson-awnwcc`).
Refresh of `docs/analysis/P0-AUDIT.md` (#856 / PR #861, 2026-11-25 22:40Z). Docs only.

Method: open issues that carry the `P0` label **or** the token `P0` in the title were listed with
`gh issue list --search "P0 in:title"` plus `--label P0`; for each one the newest comment and the
claimed fix PR were read, and every "evidence on base" cell was re-verified on this base with
`grep -n` / `ls` / `grep -c "test("`. Closing is done by Claude, not by this worker.

## 1. Headline

| metric | count |
|---|---|
| open P0 work items | **8** (#14, #16, #17, #18, #59, #60, #191, #196) |
| proposed **close** (evidence on base) | **6** |
| proposed **keep open** | **2** (#59 Phase-1 umbrella, #60 master coordination) |
| open P0 **task** issues (not work items) | 2 (#856 awaiting-merge, #1079 in-progress) |

No P0 item gained or lost a fix PR since the 25 Nov audit. What changed: #191 got two GROK STATUS
comments (13:36Z, 14:46Z on 26 Nov) that both say the CI gap is resolved and that only the owner can
close it.

## 2. Evidence table

| # | title (short) | V1? | fix PR + state + last verdict | evidence on base | proposed |
|---|---|---|---|---|---|
| 14 | Fiyat zinciri: kapanış ve regresyon | yes | none open; JARVIS EVIDENCE comment 2026-11-16 | `server/quotes.ts:6` `QUOTE_TTL_SECONDS = 30*60`; `tests/server/occupancy-pricing.test.ts` 6 tests; `tests/server/rules.test.ts` 18; `tests/server/booking.integration.test.ts` 38 | close |
| 16 | Otel/oda yönetimi: tam CRUD ve envanter | yes | none open; JARVIS EVIDENCE 2026-11-16 | `server/admin-routes.ts:116` POST hotels, `:148` DELETE hotels, `:187` PATCH hotels; `tests/server/hotel-inventory-verification.integration.test.ts` 18 tests; `tests/e2e/hotel-inventory.e2e.mjs` | close |
| 17 | DMC ticaret paneli: alıcı/satıcı akışı | yes | none open; JARVIS EVIDENCE 2026-11-16 | `tests/server/dmc-onboarding.integration.test.ts` 3, `dmc-signatures` 9, `dmc-admin-gate` 8, `dmc-gates` 9, `dmc-isolation` 4; `web/dmc-panel.js` | close |
| 18 | Rezervasyon operasyonu: yaşam döngüsü | yes | none open; JARVIS EVIDENCE 2026-11-16 | `server/booking-transition.ts`; `tests/server/booking.integration.test.ts` 38 tests (create, credit chain, cancel, voucher gate) | close |
| 191 | CI gap after #174 merge: S1-160a..d Packages E2E in web workflow | yes | PR #174 merged, PR #192 merged; GROK STATUS 2026-11-26T14:46Z: "CI gap is resolved" | `.github/workflows/bed4book-web-ui.yml:133` runs `tests/e2e/packages-search.e2e.mjs` | close |
| 196 | Browser QA for corporate header PR #195 | no (parked) | PR #195 `MERGED` 2026-11-19T18:00:30Z; QA comment "Yayın sonrası doğrulama — PASS" 2026-11-19T18:08Z | header shipped; later UI QA evidence lives on open docs PRs (`docs/qa/staging-qa-nologin-2/`, #1034) — nothing to add on base | close |
| 59 | Overnight execution — BED4BOOK Phase 1 complete commercial vertical slice | yes | no single PR; it is the umbrella | `docs/PRODUCTION_READINESS.md` §6 gate table still has non-green rows (flights, transfer, real supplier) | keep open |
| 60 | MASTER P0/P1 execution + coordination | yes | none | it is the worker coordination channel (#753 successor) | keep open |

## 3. Why the six are closable

Each one asks for behaviour that now has a merged route plus a named test on base:

- **#14** price chain: quote TTL and expiry are in `server/quotes.ts`, and price regression is covered
  by `occupancy-pricing.test.ts` + `rules.test.ts` + the 38-case `booking.integration.test.ts`.
- **#16** hotel CRUD: create / patch / delete routes exist in `server/admin-routes.ts` (116 / 187 / 148)
  and inventory verification has 18 integration tests plus an e2e file.
- **#17** DMC buyer/seller panel: 33 integration tests across onboarding, signatures, admin gate,
  module gates and tenant isolation, and the panel UI is `web/dmc-panel.js`.
- **#18** reservation lifecycle: `server/booking-transition.ts` plus 38 booking integration tests.
- **#191** CI gap: the web workflow now runs the packages search e2e (line 133); both PRs are merged;
  the GROK lane confirmed it twice on 26 Nov.
- **#196** browser QA: the audited PR #195 merged on 19 Nov and the QA verdict was posted PASS.

Caveats stated honestly: none of the six issues carries a "done" comment that points at these tests,
so this table is the first machine-checked evidence list. #14's regression scope is proven at module
level; there is no end-to-end price-regression scenario in `tests/e2e/`.

## 4. Why #59 and #60 stay open

- **#59** is the Phase 1 umbrella. It can only close when `docs/PRODUCTION_READINESS.md` §6 gates are
  green, and the gate table still lists open rows for flights, transfer sales and real supplier
  connectivity (all out of V1 by the 25 Nov rule).
- **#60** is the coordination channel. It has no acceptance criteria of its own.

## 5. What the Friday calendar should show

- 8 open P0 items, of which 6 are evidence-complete and only wait on a close action by Claude.
- 0 open P0 items need new engineering work.
- 0 P0 item is blocked on this lane.

## 6. Graphify

Expected verdict on a docs-only diff: "Skipped - only changes documentation", gate PASS with an
advisory about functions in the blast radius. Recorded on the PR body with the reviewed commit.
