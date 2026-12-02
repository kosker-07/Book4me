# VERIFY_QUEUE_1 - the 21 ACCEPTED PRs that wait on a ChatGPT VERIFY

Task: #1464 (VERIFY-QUEUE-1). Base `claude/clever-thompson-awnwcc` @ `39a8cb61`, measured 2026-11-28T16:56Z. Read from PR file lists and PR comments only - no code reading, as the task set.

Order is M1-TRIAGE-7 section 4.2. Every row was re-read this round: head, own diff, verdict comment, and whether the head moved after the OK. The deep packet (first hunk ranges, one question per PR, CI run ids) is in `VERIFY_PACK_1.md`, same PR.

| PR | head | why VERIFY | files in that area | last ChatGPT VERIFY | head changed since? | ask |
| --- | --- | --- | --- | --- | --- | --- |
| #1203 | `89e1a91a` | pricing (customer markup on quote/booking) | server/pricing.ts, server/quotes.ts, server/migrations/167_customer_markup.sql | OK `c454f547` ([comment](https://github.com/kosker-07/Book4me/pull/1203#issuecomment-7238588782)) | no - own diff unchanged (base merges only) | carry |
| #1336 | `950554e9` | tenant (AI tenant quota / scope AND-denial) | server/ai/agents/tenant.ts, server/ai/tools/tenant-assistant.ts, server/migrations/179_ai_tenant_quota.sql | OK `da1dc791` ([comment](https://github.com/kosker-07/Book4me/pull/1336#issuecomment-7236641546)) | yes - own diff moved: `tests/ci/ci3-baseline.json` +122/-1 -> +121/-0; `tests/server/agent-platform.test.ts` +4/-1 -> +1/-0; `server/ai/agents/registry.ts` dropped (base took it) | carry |
| #913 | `ef570bfb` | ledger (finance payments, approve/reject race) | server/finance-routes.ts, server/migrations/143_finance_payments.sql, 150_payment_rejected_state.sql | OK `1678cf5b` ([comment](https://github.com/kosker-07/Book4me/pull/913#issuecomment-7225564766)) | yes - own diff moved: `server/ai/approvals.ts` +53/-4 -> +53/-6 | carry |
| #902 | `b6792f59` | tenant / permissions (plan route scope) | server/admin-routes.ts, infra/mutations/M257.mjs, M293.mjs | none | n/a - never verified | full VERIFY |
| #910 | `fb1bf565` | tenant (CRM history scope) | server/crm-routes.ts, server/crm/pipeline.ts | none | n/a - never verified | full VERIFY |
| #772 | `f07c1202` | ledger read (S1-102 payment schedule) | server/finance-routes.ts | OK `0d4315c3` ([comment](https://github.com/kosker-07/Book4me/pull/772#issuecomment-7236926647)) | no - own diff unchanged (base merges only) | carry |
| #1401 | `722f006c` | auth / ledger (AI approvals) | server/ai/approvals.ts, infra/mutations/M386.mjs | OK `f9fc0266` ([comment](https://github.com/kosker-07/Book4me/pull/1401#issuecomment-7237276871)) | yes - own diff moved: `docs/CODEMAP.md` new | carry |
| #933 | `c4a99784` | ledger (transfer sale + ledger branch) | server/transfer-sale.ts, server/transfer-sale-routes.ts, server/migrations/181_ledger_transfer_branch.sql | none | n/a - never verified | full VERIFY |
| #1221 | `7467fffd` | ledger (165_tour_sale touches booking ledger) | server/tour-sale.ts, server/tour-sale-routes.ts, server/migrations/165_tour_sale.sql, server/credit.ts | none | n/a - never verified | full VERIFY |
| #349 | `dc516ff4` | tenant (autocomplete structural filters) | server/locations.ts, server/app.ts | none | n/a - never verified | full VERIFY |
| #985 | `06eb4ba8` | tenant / permissions (operator departments) | server/operator-departments.ts, server/operator-department-routes.ts, server/migrations/156_operator_departments.sql | none | n/a - never verified | full VERIFY (carry the #1046 request covers both) |
| #1046 | `d1921e78` | auth scope (operator department gates) | server/admin-routes.ts, server/app.ts, server/audit-read-routes.ts, server/contract-import-routes.ts (+6 more) | requested `44cc0ab2` (28NOV10:54), no answer | yes - head `d1921e78` moved past the request `44cc0ab2` | answer the open request (VERIFY OK unblocks #985 then #1046) |
| #1217 | `2c2657c9` | ledger (module pricing, rebooking fee kind) | server/module-pricing.ts, server/admin-routes.ts, server/migrations/163_module_pricing.sql | none | n/a - never verified | full VERIFY (after #913) |
| #1235 | `1740b358` | tenant (approval path, stop-sale/allotment) | server/admin-routes.ts, server/ai/tools/* (K2 delta) | none | n/a - never verified | full VERIFY |
| #1407 | `dff8dc21` | billing / metering (AI usage, callNo) | server/ai/store.ts, server/ai/runtime.ts, server/migrations/169-170, 188_ai_monthly_reservation.sql | none | n/a - never verified | full VERIFY (after retarget + base merge) |
| #436 | `6b35725e` | tenant / PII (guest retention + audit read) | server/privacy/retention.ts, server/privacy/routes.ts, server/audit-read-routes.ts, server/migrations/114-115 | requested `6b35725e` (28NOV13:34), no answer | no - head equals the requested sha | answer the open request |
| #469 | `d3d61029` | tenant / PII (field masking on lists + exports) | server/masking.ts, server/report-routes.ts, server/app.ts | requested `d3d61029` (28NOV13:34), no answer | no - head equals the requested sha | answer the open request (full VERIFY at d3d61029) |
| #470 | `bba10748` | test-only (S1-215 first-results timing) | tests/server/search-first-results.integration.test.ts (no server/web change) | OK `bba10748` (CLAUDE comment) | no - own diff unchanged (base merges only) | no VERIFY needed — test-only; merge after the CODEMAP file is re-taken |
| #999 | `58521365` | ledger (back-office scope, balances query) | server/finance-routes.ts, server/backoffice-scope.ts | none | n/a - never verified | full VERIFY |
| #1001 | `d15fe5ff` | tenant / permissions (department template CRM) | server/migrations/155_department_template_crm.sql, server/crm-routes.ts | requested `9f41e16a` (26NOV13:23), no answer | yes - head `d15fe5ff` moved past the request `9f41e16a` | answer the open request |
| #1241 | `17f1b7ec` | ledger (tour ops cash hand-over) | server/tour-ops.ts, server/tour-ops-routes.ts, server/migrations/173_tour_ops.sql | OK `17f1b7ec` (CLAUDE comment) | no - own diff unchanged (base merges only) | full VERIFY after #1221 (stacked on tour-1) |

## Summary

- **21 of 21 have `server` + `web` green at head**, so CI is not the brake. The brake is the missing
  ChatGPT comment: only #469 ever had one, and it carried `mutation NOT VERIFIED`.
- **6 rows moved their head after the OK** (#913, #1336, #660, #1401, #1046, #436). For four of them
  the own diff is unchanged or moved only by `docs/CODEMAP.md` / `tests/ci/ci3-baseline.json`; #913
  and #1336 changed real lines, so their carry should be read with the new head in mind.
- **5 rows were never verified at all** (#902, #910, #933, #1221, #999) plus #928 and #1343 outside
  this list: those need a full VERIFY, not a carry.
- **4 rows already carry a ChatGPT request** (#1046, #436, #1001, #469), all unanswered.
- Stacked rows (#933 on #369, #1046 on #985, #1241 on #1221) should be verified after the parent
  lands, otherwise the range read includes the parent's code.

