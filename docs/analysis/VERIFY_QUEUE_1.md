# VERIFY_QUEUE_1 - ChatGPT VERIFY board for the 21 ACCEPTED PRs

Task: #1464 (VERIFY-QUEUE-1). Base `claude/clever-thompson-awnnwcc` is wrong - base is
`claude/clever-thompson-awnwcc` @ `39a8cb61` (docs content `b963cab4`). Measured 2026-11-28T16:20Z.

Scope: this board reads PR file lists and PR comments only. No server or web code was read, so
every "why VERIFY" and every "carry" verdict quotes the existing CLAUDE review comment and links
to it. The 21 PRs are the ones named in `docs/analysis/M1_PR_TRIAGE_7.md` section 4.2, in that order.

## 1. Summary

| Ask | Count | PRs |
| --- | --- | --- |
| carry - an OK is on record and the head delta is base merges only | 5 | #1203 #1336 #913 #772 #1401 |
| answer an open VERIFY request (no answer yet) | 4 | #1046 #436 #469 #1001 |
| full VERIFY - never verified | 10 | #902 #910 #933 #1221 #349 #985 #1217 #1235 #1407 #999 |
| no VERIFY needed (test-only) | 1 | #470 |
| full VERIFY after the stack parent lands | 1 | #1241 |

Two facts that shape the board:

1. **Only one `[CHATGPT][VERIFY]` comment exists across these 21 PRs** (#469, 22 Nov 621fc32).
   Every other "ChatGPT VERIFY OK" lives inside a CLAUDE comment. That is why the column text
   says where the verdict is written. If the merge gate needs a ChatGPT-authored comment, 20 of 21
   PRs do not have one.
2. **A head move is almost always base drift, not new code.** The compare from the OK sha to the
   head returns 16 to 437 commits, but the non-merge commits in that range are base commits
   (`chore(codemap)`, #888 export layer, mutation retargets). #469's own file set does not change
   at all across 437 commits.

## 2. Board

| PR | head sha | why VERIFY (ledger / auth / tenant / pricing) | files in that area (paths only) | last ChatGPT VERIFY: sha + OK/HOLD + link | head changed since? (pure base merge yes/no) | ask for ChatGPT (carry / full VERIFY) |
| --- | --- | --- | --- | --- | --- | --- |
| #1203 | `89e1a91a` | pricing (customer markup on quote/booking) | server/pricing.ts, server/quotes.ts, server/migrations/167_customer_markup.sql | OK @c454f547 — Claude 28 Nov 11:29Z records "ChatGPT VERIFY OK on this head"; no [CHATGPT] comment on the PR [OK @c454f547](https://github.com/kosker-07/Book4me/pull/1203#issuecomment-7238588782) | yes — pure base merges (16 commits, 0 own) | **carry** |
| #1336 | `950554e9` | tenant (AI tenant quota / scope AND-denial) | server/ai/agents/tenant.ts, server/ai/tools/tenant-assistant.ts, server/migrations/179_ai_tenant_quota.sql | OK @da1dc791 — Claude 28 Nov 00:30Z; no [CHATGPT] comment [OK @da1dc791](https://github.com/kosker-07/Book4me/pull/1336#issuecomment-7236641546) | yes — 37 commits, base merges; head is the FIXED base merge of 165858b8 | **carry** |
| #913 | `ef570bfb` | ledger (finance payments, approve/reject race) | server/finance-routes.ts, server/migrations/143_finance_payments.sql, 150_payment_rejected_state.sql | OK (ledger) — Claude 27 Nov 18:30Z at 1678cf5b; no [CHATGPT] comment on the PR [OK @1678cf5b](https://github.com/kosker-07/Book4me/pull/913#issuecomment-7225564766) | yes — 211 commits of base drift; own finance code unchanged per Claude 13:01Z | **carry** |
| #902 | `b6792f59` | tenant / permissions (plan route scope) | server/admin-routes.ts, infra/mutations/M257.mjs, M293.mjs | none — never verified; Claude 28 Nov 09:29Z "waits ChatGPT VERIFY, then READY after T1" | n/a | **full VERIFY** |
| #910 | `fb1bf565` | tenant (CRM history scope) | server/crm-routes.ts, server/crm/pipeline.ts | none — Claude 28 Nov 08:31Z "next: ChatGPT VERIFY (history scope)" | n/a | **full VERIFY** |
| #772 | `f07c1202` | ledger read (S1-102 payment schedule) | server/finance-routes.ts | OK @0d4315c3 — Claude 28 Nov 08:58Z "ChatGPT VERIFY OK @0d4315c3" [OK @0d4315c3](https://github.com/kosker-07/Book4me/pull/772#issuecomment-7236926647) | yes — base merges only; Claude 12:29Z "needs VERIFY carry" | **carry** |
| #1401 | `722f006c` | auth / ledger (AI approvals) | server/ai/approvals.ts, infra/mutations/M386.mjs | OK @f9fc0266 — Claude 28 Nov 09:29Z READY TO MERGE records it [OK @f9fc0266](https://github.com/kosker-07/Book4me/pull/1401#issuecomment-7237276871) | yes — 16 commits, base merges (head 722f006c, dirty) | **carry** |
| #933 | `c4a99784` | ledger (transfer sale + ledger branch) | server/transfer-sale.ts, server/transfer-sale-routes.ts, server/migrations/181_ledger_transfer_branch.sql | none — Claude 28 Nov 07:01Z order "#369 then #933 (ChatGPT VERIFY ledger)" | n/a | **full VERIFY** |
| #1221 | `7467fffd` | ledger (165_tour_sale touches booking ledger) | server/tour-sale.ts, server/tour-sale-routes.ts, server/migrations/165_tour_sale.sql, server/credit.ts | none — Claude 27 Nov 18:58Z "still needed: ChatGPT VERIFY (ledger)" | n/a | **full VERIFY** |
| #349 | `dc516ff4` | tenant (autocomplete structural filters) | server/locations.ts, server/app.ts | none — Claude 28 Nov 13:29Z ACCEPTED "next: ChatGPT VERIFY (tenant scope)" | n/a | **full VERIFY** |
| #985 | `06eb4ba8` | tenant / permissions (operator departments) | server/operator-departments.ts, server/operator-department-routes.ts, server/migrations/156_operator_departments.sql | none — Claude 28 Nov 12:29Z "needs ChatGPT VERIFY carry (auth)" | n/a | **full VERIFY** (carry the #1046 request covers both) |
| #1046 | `d1921e78` | auth scope (operator department gates) | server/admin-routes.ts, server/app.ts, server/audit-read-routes.ts, server/contract-import-routes.ts (+6 more) | requested @44cc0ab2 — 28 Nov 10:54Z, no answer yet [requested @44cc0ab2](https://github.com/kosker-07/Book4me/pull/1046#issuecomment-7238200604) | yes — 44cc0ab2 → d1921e78 base merge only | **answer the open request** (VERIFY OK unblocks #985 then #1046) |
| #1217 | `2c2657c9` | ledger (module pricing, rebooking fee kind) | server/module-pricing.ts, server/admin-routes.ts, server/migrations/163_module_pricing.sql | none — Claude 28 Nov 05:29Z "merges after #913, then ChatGPT VERIFY" | n/a | **full VERIFY** (after #913) |
| #1235 | `1740b358` | tenant (approval path, stop-sale/allotment) | server/admin-routes.ts, server/ai/tools/* (K2 delta) | none — Claude 28 Nov 13:01Z "gates left: exact-head CI, ChatGPT VERIFY (approval path)" | n/a | **full VERIFY** |
| #1407 | `dff8dc21` | billing / metering (AI usage, callNo) | server/ai/store.ts, server/ai/runtime.ts, server/migrations/169-170, 188_ai_monthly_reservation.sql | none — Claude 28 Nov 12:02Z "then ChatGPT VERIFY (billing/metering)" | n/a | **full VERIFY** (after retarget + base merge) |
| #436 | `6b35725e` | tenant / PII (guest retention + audit read) | server/privacy/retention.ts, server/privacy/routes.ts, server/audit-read-routes.ts, server/migrations/114-115 | requested @6b35725e — 28 Nov 13:34Z, no answer yet [requested @6b35725e](https://github.com/kosker-07/Book4me/pull/436#issuecomment-7240036292) | yes — base 165858b8 merge only since @916b1bb | **answer the open request** |
| #469 | `d3d61029` | tenant / PII (field masking on lists + exports) | server/masking.ts, server/report-routes.ts, server/app.ts | HOLD-ish @621fc32 — [CHATGPT][VERIFY] 22 Nov: server+web SUCCESS, mutation "NOT VERIFIED"; new request 28 Nov 13:34Z @d3d61029 ([22 Nov](https://github.com/kosker-07/Book4me/pull/469#issuecomment-7083028163), [28 Nov](https://github.com/kosker-07/Book4me/pull/469#issuecomment-7240036020)) | yes — 437 commits of base drift, own files unchanged | **answer the open request** (full VERIFY at d3d61029) |
| #470 | `bba10748` | test-only (S1-215 first-results timing) | tests/server/search-first-results.integration.test.ts (no server/web change) | none — test-only, no runtime surface to verify; Claude 28 Nov 14:30Z ACCEPTED carries @bba10748 | n/a | **no VERIFY needed** — test-only; merge after the CODEMAP file is re-taken |
| #999 | `58521365` | ledger (back-office scope, balances query) | server/finance-routes.ts, server/backoffice-scope.ts | none — Claude 28 Nov 14:30Z "finance read then ChatGPT VERIFY" | n/a | **full VERIFY** |
| #1001 | `d15fe5ff` | tenant / permissions (department template CRM) | server/migrations/155_department_template_crm.sql, server/crm-routes.ts | requested @9f41e16a — 26 Nov 13:23Z by JARVIS-D, no answer [requested @9f41e16a](https://github.com/kosker-07/Book4me/pull/1001#issuecomment-7193288523) | yes — own diff identical to ACCEPTED @9f41e16a (base merges only) | **answer the open request** |
| #1241 | `17f1b7ec` | ledger (tour ops cash hand-over) | server/tour-ops.ts, server/tour-ops-routes.ts, server/migrations/173_tour_ops.sql | none — Claude 28 Nov 12:29Z ACCEPTED carries @17f1b7ec (base `feature/tour-1`) | yes — pure base merge 165858b8 | **full VERIFY after #1221** (stacked on tour-1) |
## 3. Merge order the comments already state

Read from the PR threads, not invented:

- `#369` then `#933` (transfer contracts, ledger). #369 is clean and green at `1b95cfb0`.
- `#913` then `#1217` (finance payments then module pricing, both ledger).
- `#985` then `#1046` (operator departments then the gates on top; #1046 is stacked).
- `#1221` (tour-1 sale) then `#1241` (tour ops; #1241's base is `feature/tour-1` = #1221).
- T1 HOLD gates four READY statements (#1336, #902, #1401, #772). A VERIFY OK does not lift T1.
- #470 is dirty only on `docs/CODEMAP.md`: take base's copy, then it can go with the docs train.

## 4. What to check when a "carry" is accepted

A carry is honest only when the PR's own diff did not move. Cheap proof for the reader:

```bash
gh api repos/kosker-07/Book4me/compare/<ok_sha>...<head> --jq '[.commits[]|select((.parents|length)<2)|.commit.message|split("\n")[0]]'
```

Any line in that output that looks like the PR's own work (a `feat(`, `fix(`, `test(` subject that
belongs to this PR, not to base) means the carry is wrong and the PR needs a full VERIFY. On the
five carry rows the only such lines are base work: `chore(codemap): refresh`, the #888 export layer,
and mutation retargets landed on base.

## 5. Gaps

- #470 carries no runtime surface (test-only, S1-215 timing). If the gate demands a VERIFY anyway,
  the cheapest answer is one sentence: no server or web file in the diff.
- #1241 is stacked on `feature/tour-1`; a VERIFY at `17f1b7ec` is cheap but the base must be retargeted
  first, otherwise the verifier reads 54 files that mostly belong to the parent.
- #469's 22 Nov VERIFY explicitly says the mutation run was SKIPPED, not passed. A "carry" here would
  carry an incomplete verification; the fresh request at `d3d61029` is the right path.
- No ChatGPT answer exists on #1046 (requested 10:54Z), #436 and #469 (13:34Z), #1001 (26 Nov).
  Those four are the cheapest wins today: one reply each unblocks a merge.
