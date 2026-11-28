# M3 status board — one row per item (21 Dec milestone)

Measured 2026-11-27 19:30-19:36Z at base `83bcbe5e`. Sources: PR pages (`pulls/<n>`, `issues/<n>/comments`,
`pulls/<n>/files`) and the live plan in #1196. No code reading; no `docs/CODEMAP.md`.

Scope: the 14 items named in #1326 — #1185 #1188 #1144 #1158 #1193 #1194 #1195 #1126 #1127 #1121 #1122
#1198 #1199 #1200. Spec: S2 A1/A2/A4, S1.6, S1.24b, S2 A3a, S4.15, S1-127..129.

Reading the columns: `state` is the GitHub state at the measuring time; a verdict is the newest comment
whose first line carries ACCEPTED / REJECTED / RETURNED / READY TO MERGE. "Test IDs named" means IDs that
appear in the PR body or in the test file the PR adds; it is not a coverage claim.

## 1. Board

| # | Task | Server PR / state | UI PR / state | Test IDs named | Gap | Blocker |
|---|---|---|---|---|---|---|
| #1185 | UI-INV-1: inventory tabs, allotment + price calendar, stop-sale | #292 MERGED `70b7f32a` 13:25Z (stop-sale S1-021) | #1197 open, **RETURNED** 12:59Z, head `eae79e18`, base `ui/claude-pc-positions` | S1-021 in PR body; `tests/e2e/inventory-ui.e2e.mjs` | web job red on the Excel import e2e step; S1-344..347 evidence (DMC tabs, operator parity, release-days UI) still to show | fix + re-review; UI base chain |
| #1188 | UI-SEAL-MODPRICE: Special Offer seal + module price | #1220 ACCEPTED `74f5a1a5`, open, 10 files | #1201 open, no verdict, head `f995c498`, base `ui/claude-pc-inv-1` | S1-258a/b, S1-259a/b/e (server body); S1-259 (UI body); `tests/e2e/seal-ui.e2e.mjs` | module-price half rides on #1217 (module pricing) | ChatGPT VERIFY; UI base chain |
| #1144 | MARKUP-2: customer markup field + net-hide toggle | #1203 ACCEPTED `76e670a1`, open, 5 files | #1219 open, no verdict, head `13813c53`, base `ui/claude-pc-app-bar` | S1-270/273/274 (server); S1-272 (UI); `tests/e2e/customer-markup.e2e.mjs` | net-hide toggle carries no ID in either body | ChatGPT VERIFY; UI base chain |
| #1158 | UI-OTP-1 minimum: 2FA login step + enrolment | #928 ACCEPTED `25a4fdab` (S1-127/S1-128) | #1158 itself, ACCEPTED `283b098b`, open, 13 files; alternate #1157 open | S1-127, S1-128 (server body); no S1 tag in the #1158 body; `tests/e2e/otp-trial.e2e.mjs` | trial scope only — full 2FA for all roles is #932 | waits #932 VERIFY |
| #1193 | ATLAS-CMD-1: owner command = approval (close DMC, margin, limits) | #1233 **REJECTED** `a1a500ca`; follow-up #1235 ACCEPTED `31867536` but dirty | none found | #1233 body names no S1 ID; #1235 adds `atlas-owner-command.integration.test.ts` | REJECTED on 7 points: no tool wiring for the four commands, 2FA not bound to the session, prompt-injection gap, close-DMC leaves NULL-buyer rules open, impact summary missing, emergency stop unhandled, base merge | largest M3 red: server rework first, UI does not exist |
| #1194 | QUERY-LIMIT-1: S4.15 supplier and client query limits | #1225 ACCEPTED `9f2fa363`, **READY**, 8 files | — (operator screen is #1195) | S4-050a/b, S4-051a/b/c, S4-055a/b; `tests/server/supplier-query-limits.integration.test.ts` | S4-052 cache-first, S4-053/054 client 429 stay deferred | follow-up #1266 is dirty |
| #1195 | UI-QUERY-LIMIT: Integrations > query limits screen | #1225 (above) | #1222 open, no verdict, head `9deb2c60`, base `ui/claude-pc-markup-2` | S4-048g in UI body; `tests/e2e/query-limits-ui.e2e.mjs` | live usage numbers arrive only after #1225 merges | UI base chain + server merge |
| #1126 | ATLAS-AUTO-1: operator ATLAS acts on K1-K3 within limits | #1172 **MERGED** 19:31:56Z (head was `e63579f9`) | — (feed is #1127) | `tests/server/atlas-autonomy.integration.test.ts` | K2 `setAllotment` follow-up lives in #1235 | none server side |
| #1127 | UI-ATLAS-AUTO: "ATLAS did" feed, undo, policy, emergency stop | #1172 merged 19:31Z | #1294 **REJECTED** `a12bd346`, head `a12bd346`, base `ui/claude-pc-listfilter` | S1-115; `tests/e2e/atlas-auto-ui.e2e.mjs` | REJECTED on 5 points: badge on the ATLAS icon not built, `undo_result` shown as raw JSON, hardcoded `#e30613`/`#b40d18`, muted note must name the server follow-up, state line mounts for `system_admin` only | 5 UI fixes; base chain |
| #1121 | ATLAS-EXPORT-1: reports as PDF/Excel via the export layer | #1229 ACCEPTED `d818ffcb`, clean, 16 files, base `feature/rep-export-1` | — (card is #1122) | S1-118/a/c, S1-119/a; `tests/server/atlas-export.integration.test.ts` | must retarget to base after #920 lands | #920 REP-EXPORT-1 still open (READY) |
| #1122 | UI-ATLAS-EXPORT: download card in the ATLAS chat | #1229 (above) | #1142 open, no verdict, head `aa6e50ef`, base `ui/claude-pc-fin-ann` | S1-118, S1-119; `tests/e2e/atlas-export-ui.e2e.mjs` | needs #1229 before a live download exists | UI base chain + #920 |
| #1198 | AI-PKG-METER-1: per-DMC AI package, usage meter, 80/100 % alerts | #1230 ACCEPTED `a768c51b`, open, 14 files | — (settings UI is #1200) | `tests/server/ai-pkg-meter.integration.test.ts` | alert levels are per-DMC here vs the platform-wide `[70,90,100]` ceiling (see `AGENTS_gap.md`) | ChatGPT VERIFY |
| #1199 | AI-ROUTER-1: provider-neutral paid model router (S2 A4) | #1234 **REJECTED** `35fdfa0b`, open, 13 files | — | `tests/server/ai-router.integration.test.ts` | late usage of a timed-out call is written to the in-memory attempt only, so it never reaches `ai_cost`; AC02e must assert the stored row | one fix + server re-run (perf p95 red is the only other failure) |
| #1200 | UI-AI-PKG: AI Center per-DMC settings, usage, providers | #1230 (above) | #1223 open, no verdict, head `7583d156`, base `ui/claude-pc-qlimit` | #1223 body names no S1 ID; `tests/e2e/ai-package-ui.e2e.mjs` | depends on #1230 and #1234 for real data | UI base chain, two server PRs unmerged |

## 2. Summary

- **Server: 2 of 12 merged.** #1172 (ATLAS-AUTO-1) merged today 19:31:56Z; #292 (stop-sale, for #1185)
  merged 13:25Z.
- **Server: 6 ACCEPTED, not merged** — #1220, #1203, #928, #1225, #1229, #1230. Four of the six wait on
  ChatGPT VERIFY or on a base retarget, not on rework.
- **Server: 2 REJECTED** — #1233 (ATLAS-CMD-1, 7 items) and #1234 (AI-ROUTER-1, 1 item). These two are
  the only M3 items with real code work left before 21 Dec.
- **UI: 0 of 8 merged.** #1197 RETURNED, #1294 REJECTED, #1158 ACCEPTED but unmerged, and #1201 #1219
  #1142 #1157 #1222 #1223 carry no verdict comment yet.
- **Stacked bases.** The UI PRs are a chain, not independent branches: #1197 sits on
  `ui/claude-pc-positions`, #1201 on `ui/claude-pc-inv-1`, #1219 on `ui/claude-pc-app-bar`, #1222 on
  `ui/claude-pc-markup-2`, #1223 on `ui/claude-pc-qlimit`, #1142 on `ui/claude-pc-fin-ann`, #1157 on
  `ui/claude-pc-atlas-export`, #1294 on `ui/claude-pc-listfilter`. So an M3 screen cannot land before
  the branch under it.

## 3. What M3 needs on 21 Dec

1. **ATLAS-CMD-1 (#1193)** — the only item with no path to green: #1233 needs tools wired into
   `owner-assistant`, a 2FA claim in the session token (coordinate with #928/#932), the injection
   binding, an impact summary, and a deny rule per seller for the target DMC.
2. **AI-ROUTER-1 (#1199)** — a one-item fix (meter late usage on the run), then a server re-run.
3. **UI chain** — start at the bottom of the stack. Two PRs need a second review cycle (#1197 web red,
   #1294 five fixes); six have no verdict at all, so the UI line is the thin half of M3.
4. **#920 first** for the export pair — #1229 cannot retarget to base until REP-EXPORT-1 merges.

## 4. Method and limits

- Every cell links a PR or an issue; nothing here is inferred from the code. Verdicts come from the
  newest ACCEPTED/REJECTED/RETURNED comment on the number, and "no verdict" is written as such rather
  than as a failure.
- `mergeable_state` was read live, so a row can read `unstable` for a PR that only fails a e2e step (the
  Excel import assertion for #1197/#1294/#1222) — that is CI, not merge conflict.
- Merge order stays with #1196; this board does not reorder it.
- Line count 66. Measured and written 2026-11-27.
