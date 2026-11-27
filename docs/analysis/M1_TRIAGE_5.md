# M1 merge-list triage — 5

Measured 2026-11-27 21:57Z at base `1d24a985` (claude/clever-thompson-awnwcc).
Source of the list: `#1196` section 3 "Merge list", body version 28 Nov 2026 00:35 TRT.
Docs only. Metadata and comments were read; no diff was reviewed.

Section 3 mentions 102 distinct numbers. 51 resolve to an open PR and are triaged below (8 of them
are the docs-only batch). The rest are already merged, closed, or are issue numbers, not PRs.

## 1. Count line

| Bucket | n | PRs |
|---|---|---|
| READY — green, clean, verdict at head (or base merges only), VERIFY done or not asked | 19 | see 2.1 |
| needs base merge — dirty, but the author's fix is one merge | 13 | #369 #436 #772 #774 #831 #846 #913 #920 #928 #1068 #1217 #1235 #1261 |
| red CI | 6 | #349 #671 #907 #1221 #1225 #1230 |
| REJECTED at head | 3 | #933 #1233 #1336 |
| waiting ChatGPT VERIFY | 6 | #985 #1093 #1203 #1234 #1265 #1274 |
| no [CLAUDE] verdict at all | 4 | #758 #807 #1059 #1120 |
| docs batch (ACCEPTED, clean, docs-only) — inside the 19 above | 8 | #1272 #1280 #1281 #1285 #1293 #1306 #1307 #1308 |

A PR appears in one row only: the first row that applies in the order REJECTED, red, needs base
merge, waiting VERIFY, READY. #1233 is both REJECTED and red, #1225 red only because its server job
is still running.

M1 is 7 Dec. The work left is 13 base merges, 6 CI fixes, 3 reject fix-ups, 6 VERIFY passes, 4
verdicts and 19 merge-ready PRs — not 51 separate jobs.

## 2.1 READY — the merger can take these in any order

`CI` = exact-head `server/web` workflow conclusion; `-` means the workflow does not select this
PR's paths (docs and web-only PRs). `*` = the verdict names an older head and the commits since are
base merges only (the verdict carries).

| PR | what | CI | last verdict | VERIFY | blocker | next owner |
|---|---|---|---|---|---|---|
| #444 | S1-212 check-in 15:00 | ok/ok | READY TO MERGE | - | merger takes it | Codex-L (merge) |
| #447 | S1-210 residence country | ok/ok | ACCEPTED @84f2c09* | - | merger takes it | Codex-L (merge) |
| #484 | CI-11 codemap | ok/- | ACCEPTED @9219098d* | - | merger takes it | Codex-L (merge) |
| #747 | SEARCH-F1 | ok/ok | READY TO MERGE | - | merger takes it | Codex-L (merge) |
| #871 | CRM-UI-1 | -/cancel | ACCEPTED @a561998* | - | merger takes it | Codex-L (merge) |
| #932 | 2FA all roles | ok/ok | ACCEPTED @2938f05d | - | merger takes it | Codex-L (merge) |
| #1046 | OPS-DEPT-2 | ok/ok | ACCEPTED @4bd6e3fd | - | merger takes it | Codex-L (merge) |
| #1216 | site 1214-A | -/- | READY TO MERGE @1507f68c | - | merger takes it | Codex-L (merge) |
| #1220 | RESALE-SEAL-1 | ok/ok | ACCEPTED @74f5a1a5* | - | merger takes it | Codex-L (merge) |
| #1229 | ATLAS-EXPORT-1 | ok/ok | ACCEPTED @d818ffcb* | - | merger takes it | Codex-L (merge) |
| #1272 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1280 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1281 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1285 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1293 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1306 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1307 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1308 |  | -/- | ACCEPTED | - | merger takes it | Codex-L (merge) |
| #1334 | CI-CODEMAP-5 | run/- | READY TO MERGE @8f48027b* | - | server green now; UNSTABLE only from skipped checks | Codex-L (merge) |

Docs batch: #1272 #1280 #1281 #1285 #1293 #1306 #1307 #1308 — all ACCEPTED, clean, docs-only, no
workflow run by design. They go in the #1309 batches 5 and 7, not one by one.

## 2.2 Needs work before a merge

| PR | what | CI | last verdict | VERIFY | blocker | next owner |
|---|---|---|---|---|---|---|
| #1068 | SRCH-3.2 flexDays | ok/ok | ACCEPTED @293a8a07 | - | dirty -> base merge | author/Codex-L |
| #436 | PRIV1 retention | ok/ok | ACCEPTED @916b1bb | - | 1 code commit after ACCEPTED @916b1bb -> needs re-review | author/Codex-L |
| #928 | e-mail OTP | ok/ok | ACCEPTED @25a4fdab | needed | dirty -> base merge | author/Codex-L |
| #1217 | module pricing | ok/ok | ACCEPTED @af398d09 | - | dirty -> base merge | author/Codex-L |
| #920 | REP-EXPORT-1 | ok/ok | READY TO MERGE @a8b5fd7b | OK | dirty -> base merge | author/Codex-L |
| #831 | stay limit S1-213 | ok/ok | READY TO MERGE | - | dirty -> base merge | author/Codex-L |
| #846 | search state 8 | ok/ok | READY TO MERGE | - | dirty -> base merge | author/Codex-L |
| #1235 | ATLAS K2 setAllotment | ok/ok | ACCEPTED @31867536 | - | dirty -> base merge | author/Codex-L |
| #772 | PAYSCHED-1 | ok/ok | ACCEPTED @4313d8f3 | needed | dirty -> base merge | author/Codex-L |
| #913 | FIN-PAY-1 ledger | ok/ok | READY TO MERGE @1678cf5b | OK | dirty -> base merge | author/Codex-L |
| #1261 | SITE-APPLY-1 | ok/ok | ACCEPTED @ae3d518a | - | dirty -> base merge | author/Codex-L |
| #774 | DASH-1 | ok/ok | ACCEPTED @a21c8f3c | - | dirty -> base merge | author/Codex-L |
| #369 | TR2A contracts | ok/ok | ACCEPTED @e75b5f2b* | - | dirty -> base merge | author/Codex-L |
| #1120 | spec S1.118/119 ATLAS output | -/- | - | - | no [CLAUDE] verdict on PR | Claude |
| #758 | AGENTS.md rule | -/- | - | - | no [CLAUDE] verdict on PR | Claude |
| #807 | DASH-R1 | -/ok | - | - | no [CLAUDE] verdict on PR | Claude |
| #1059 | UI-TRF-1 | -/ok | - | - | no [CLAUDE] verdict on PR | Claude |
| #671 | CRM5 surveys | FAIL/ok | ACCEPTED @8c22650d | - | perf p95 red (server job step 'Basic performance smoke test'); PR dirty | author |
| #1221 | TOUR-1 | FAIL/ok | ACCEPTED @8ded9a7e | - | CI policy contracts red (tests/ci); dirty-independent | author |
| #1225 | QUERY-LIMIT-1 | run/ok | ACCEPTED @9f2fa363* | - | server job in_progress at head (4 commit base merge) | author |
| #1230 | AI-PKG-METER-1 | FAIL/ok | ACCEPTED @a768c51b* | - | CI policy contracts red (tests/ci) | author |
| #907 | SEC tenant isolation | FAIL/- | READY TO MERGE @21274dd5* | - | perf p95 red; verdict was at older head (merge only) | author |
| #349 | LOC1 | FAIL/ok | ACCEPTED @2bf93f43 | - | perf p95 red -> one re-run | author |
| #1233 | ATLAS-CMD-1 | FAIL/ok | REJECTED @a1a500ca | - | REJECTED; CI policy contracts red; dirty | Jarvis-G fix |
| #1336 | ASSIST-TENANT-1 | ok/ok | REJECTED @669fc5fd | - |  | Jarvis-G fix |
| #933 | TRF-STACK-1 ledger | FAIL/ok | REJECTED @dad0de80 | - | REJECTED (transfer bookings post no ledger entry) | Jarvis-D fix |
| #985 | OPS-DEPT-1 | ok/ok | ACCEPTED @43e7aa83 | needed | ChatGPT VERIFY | ChatGPT |
| #1234 | AI-ROUTER-1 | ok/ok | ACCEPTED @84e6d0a1 | needed | ChatGPT VERIFY | ChatGPT |
| #1265 | OWN-2 | ok/ok | ACCEPTED @0e61b680 | needed | ChatGPT VERIFY | ChatGPT |
| #1274 | PROD-PERM-1 | ok/ok | ACCEPTED @d668066d | needed | ChatGPT VERIFY | ChatGPT |
| #1093 | FIN-STMT-1 | ok/ok | ACCEPTED @3cbd5210* | needed | ChatGPT VERIFY | ChatGPT |
| #1203 | MARKUP-1 | ok/ok | ACCEPTED @76e670a1* | needed | ChatGPT VERIFY | ChatGPT |

## 3. Verdict head vs current head

One PR has real (non-merge) commits after its accepted head:

- **#436 PRIV1 retention** — ACCEPTED at `916b1bb`, head `96e6d0b5`, one ordinary commit in
  between. It needs a re-review, not a merge. The rest of the "older verdict" rows moved by base
  merge only (`#447 #484 #871 #907 #1093 #1203 #1220 #1229 #1225 #1230 #369 #1220 #1334`), so the
  verdict stands.

#1334 was ACCEPTED at `8f48027b`; its head `188e6c5f` is a base merge and exact-head server is
green now, so the READY condition in section 3 is met.

## 4. Repeated CI failure, not 6 separate bugs

- **perf p95** (`Basic performance smoke test (search p95 must stay under 500 ms)`): #349 #671 #907.
  One re-run each, or a host with a free runner. The same step failed on base pushes earlier today,
  so it is pool contention.
- **CI policy contracts (tests/ci, no database)**: #1221 #1230 #1233 #933. That step fails when the
  mutation baseline or a policy contract is not satisfied at the head; it is fixed in the branch, not
  in the app code.
- **#1225** has no failure: its server job was still running when this table was taken.

## 5. Method and limits

- State: `pullRequest.mergeable`, `mergeStateStatus`, `headRefOid` from GraphQL, one query per 5 PRs.
- CI: `commits/<head>/check-runs`; the failing job and step were read from `actions/jobs/<id>`.
- Verdict: newest comment whose first line starts with `[CLAUDE]` and carries ACCEPTED / REJECTED /
  HOLD / READY TO MERGE, from the full comment list (not the last 14).
- VERIFY: a `[CHATGPT][VERIFY]` comment, or the "VERIFY OK / after ChatGPT VERIFY" wording that the
  #1196 body itself carries for that PR.
- Limits: a docs PR triggers no workflow, so its CI cell is `-` and that is correct, not a gap. A
  web-only PR gets no `server` run by design. `mergeStateStatus: UNSTABLE` on #932 #1234 #1203
  comes from skipped or neutral checks (Graphify formal verification), not from a red test.
- Section 3 mixes PR numbers and issue numbers (#781, #1072, #1196 are issues). Only numbers that
  resolve to a pull request were counted; 102 mentions became 51 open PRs.
