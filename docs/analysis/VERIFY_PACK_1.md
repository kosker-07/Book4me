# VERIFY_PACK_1 - ChatGPT VERIFY packet for the ACCEPTED PRs

Task: #1475 (VERIFY-PACK-1). Base `claude/clever-thompson-awnwcc` @ `39a8cb61` (docs content `b963cab4`). Measured 2026-11-28T16:52Z.

Scope: this packet feeds a ChatGPT VERIFY, it does not replace one. Every block carries the exact
head, the last VERIFY sha on record, the net diff since that sha, the code ranges to read, one
question to answer and the CI run ids at that head. No verdict of mine is written here.

Two facts up front:

1. **All 27 PRs have `server` and `web` green at their exact head** (one exception: #470 is
   test-only, so only `server` runs). The run ids in each block are the ones whose `head_sha`
   equals the head above, so red CI is not the reason any of these waits.
2. **Only one of the 27 carries a ChatGPT-authored `[CHATGPT][VERIFY]` comment** (#469, 22 Nov, on an
   older sha). Every other "VERIFY OK" lives inside a CLAUDE comment. If the merge gate needs a
   ChatGPT comment, 26 of 27 do not have one - that is the gap this packet closes.

How to read a block: `Read:` gives the first hunk of each changed code file, with the hunk count
when the file has more than one. `own diff` is the PR against its own base at that head; a head that
moved with an unchanged own diff moved by base merges only.

## 1. The eight PRs the task names first

Order only: these are the ones #1475 asked to start with.

### 1. #1203 - pricing - customer markup on quote + booking
- Head `89e1a91a`, base `claude/clever-thompson-awnwcc`; own diff 5 files, +363/-15.
- Last VERIFY: an OK recorded at `c454f547` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (5 files, +363/-15 at both heads) - the head move is base merges only.
- Read: `server/app.ts:7-19` (+15 hunks), `server/migrations/167_customer_markup.sql:1-16`, `server/pricing.ts:42-59`, `server/quotes.ts:48-55`
- Ask ChatGPT: is the customer markup applied exactly once (quote -> booking), rounded in minor units from `currencies.minor_units`, with `customer_price` kept separate from `sell_price` and the marketplace buyer markup not stacked twice?
- CI at head: `web` 46147745277 success * `server` 46147745248 success.
- Verdict needed: carry.

### 2. #1019 - ledger - transfer cancel reversal
- Head `a6f7d604`, base `feature/trf-sale-1`; own diff 16 files, +961/-0. Mutants: M244, M245, M246, M247, M248, M253, M254, M255, M256, M284, M287, M288.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/migrations/193_transfer_cancel.sql:1-208`, `server/transfer-sale-routes.ts:13-27` (+2 hunks)
- Ask ChatGPT: does a transfer cancel post the reversal exactly once into the shared journal, value the fee in minor units by the currency exponent, and allow cancel only from `draft` / `pending` / `awaiting_credit_approval`?
- CI at head: `server` 46162864152 success * `web` 46162864155 success.
- Verdict needed: full VERIFY.

### 3. #690 - auth/tenant - MA2 owner loss alert
- Head `b0ae2eac`, base `claude/clever-thompson-awnwcc`; own diff 8 files, +306/-1. Mutants: M180, M181.
- Last VERIFY: an OK recorded at `d0ab4a8b` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (8 files, +306/-1 at both heads) - the head move is base merges only.
- Read: `server/ai/alerts.ts:1-7` (+2 hunks), `server/ai/runtime.ts:63-70`, `server/app.ts:36-42` (+2 hunks)
- Ask ChatGPT: does the MA2 owner loss alert reach only the agency owner (tenant-scoped `email_outbox`), and does the mail body carry no net/margin breakdown?
- CI at head: `web` 46155780578 success * `server` 46155780628 success.
- Verdict needed: carry.

### 4. #686 - tenant - AI panel tenant scope
- Head `c1944d9e`, base `claude/clever-thompson-awnwcc`; own diff 8 files, +261/-6. Mutants: M170, M171.
- Last VERIFY: an OK recorded at `5f0eb935` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (8 files, +261/-6 at both heads) - the head move is base merges only.
- Read: `server/ai/owner-routes.ts:2-67`, `server/ai/tools/handlers.ts:80-92`, `server/ai/runtime.ts:14-20`, `server/app.ts:211-221`
- Ask ChatGPT: does a non-owner (DMC / sub-agency) get 404 - not 403 - on the owner-assistant routes, and can no caller read another tenant's run or conversation?
- CI at head: `server` 46156939004 success * `web` 46156939014 success.
- Verdict needed: carry.

### 5. #660 - ledger read - AI panel cost indicator
- Head `1d721cec`, base `claude/clever-thompson-awnwcc`; own diff 12 files, +272/-20. Mutants: M164, M165.
- Last VERIFY: an OK recorded at `c9cb1d63` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **moved** since the OK: `tests/ci/ci3-baseline.json` +35/-1 -> +34/-0.
- Read: `server/ai/runtime.ts:4-14` (+3 hunks), `server/ai/tools/platform.ts:1-4` (+5 hunks), `server/ai/center-routes.ts:5-11` (+2 hunks), `server/ai/agents/4desk.ts:63-72`
- Ask ChatGPT: is the AI cost list operator-only (`listAiCosts` refuses a tenant), and does the panel indicator never show supplier cost or EUR price data to a DMC?
- CI at head: `server` 46157108210 success * `web` 46157108199 success.
- Verdict needed: carry.

### 6. #928 - auth - e-mail OTP second factor
- Head `4648ff0d`, base `claude/clever-thompson-awnwcc`; own diff 11 files, +654/-8. Mutants: M264, M265, M266.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY / re-VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/email-otp-routes.ts:1-159`, `server/mail/templates.ts:13-20` (+2 hunks), `server/migrations/148_email_otp.sql:1-24`, `server/totp-routes.ts:15-41` (+2 hunks)
- Ask ChatGPT: is the e-mail OTP stored hashed, TTL-bounded and attempt-capped, absent from logs and from the response body, with the login path unchanged when the flag is off?
- CI at head: `web` 46129673607 success * `server` 46129673594 success.
- Verdict needed: full VERIFY / re-VERIFY.

### 7. #349 - tenant - location autocomplete
- Head `dc516ff4`, base `claude/clever-thompson-awnwcc`; own diff 3 files, +322/-0.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/locations.ts:1-85`, `server/app.ts:10-16` (+2 hunks)
- Ask ChatGPT: does location autocomplete return only the caller's own tenant and cap the result set, so no other agency's hotel name can be suggested?
- CI at head: `web` 46148354843 success * `server` 46148354738 success.
- Verdict needed: full VERIFY.

### 8. #1343 - tenant - server paging + list filters
- Head `24794697`, base `claude/clever-thompson-awnwcc`; own diff 16 files, +1230/-99. Mutants: M345, M346, M347, M370, M371.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/app.ts:16-23` (+4 hunks), `server/list-query.ts:1-126`, `server/hotel-list.ts:1-92`, `server/contract-import-routes.ts:11-18` (+2 hunks)
- Ask ChatGPT: do the new list helpers apply the tenant predicate before `LIMIT`, and does every converted list route keep its previous scope (no list widened by `list-query.ts`)?
- CI at head: `web` 46144139821 success * `server` 46144139658 success.
- Verdict needed: full VERIFY.

## 2. The rest of the #1468 order

Same shape, one line shorter. Order is the one in `VERIFY_QUEUE_1.md` section 4.2.

### 9. #1336 - tenant (AI tenant quota / scope AND-denial)
- Head `950554e9`, base `claude/clever-thompson-awnwcc`; own diff 16 files, +905/-5. Mutants: M351, M352, M353, M354, M355, M373, M375.
- Last VERIFY: an OK recorded at `da1dc791` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **moved** since the OK: `tests/ci/ci3-baseline.json` +122/-1 -> +121/-0; `tests/server/agent-platform.test.ts` +4/-1 -> +1/-0; `server/ai/agents/registry.ts` dropped from the diff (base absorbed it).
- Read: `server/ai/agents/tenant.ts:1-193`, `server/ai/tools/tenant-assistant.ts:1-129`, `server/ai/owner-routes.ts:2-27`, `server/migrations/185_ai_quota_reservations.sql:1-15`
- Ask ChatGPT: does the AI tenant quota deny on the AND of tenant and scope, so a DMC can never spend the platform budget?
- CI at head: `web` 46149577281 success * `server` 46149577176 success; verdict needed: carry.

### 10. #913 - ledger (finance payments, approve/reject race)
- Head `ef570bfb`, base `claude/clever-thompson-awnwcc`; own diff 13 files, +1027/-8. Mutants: M240, M241, M242, M251, M252, M270, M271.
- Last VERIFY: an OK recorded at `1678cf5b` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **moved** since the OK: `server/ai/approvals.ts` +53/-4 -> +53/-6.
- Read: `server/finance-routes.ts:2-10` (+2 hunks), `server/migrations/143_finance_payments.sql:1-82`, `server/ai/approvals.ts:1-7` (+4 hunks), `server/migrations/150_payment_rejected_state.sql:1-38`
- Ask ChatGPT: does approve/reject on a finance payment stay single-transition under a race (one status change, one ledger entry, one audit row)?
- CI at head: `web` 46146191759 success * `server` 46146191744 success; verdict needed: carry.

### 11. #902 - tenant / permissions (plan route scope)
- Head `b6792f59`, base `claude/clever-thompson-awnwcc`; own diff 6 files, +416/-34. Mutants: M257, M293.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/admin-routes.ts:788-798` (+2 hunks)
- Ask ChatGPT: does the plan route resolve the agency from the session (never from the body) and refuse a platform-wide caller that has no agency scope?
- CI at head: `server` 46142490433 success * `web` 46142490409 success; verdict needed: full VERIFY.

### 12. #910 - tenant (CRM history scope)
- Head `fb1bf565`, base `claude/clever-thompson-awnwcc`; own diff 4 files, +341/-15.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/crm-routes.ts:9-32` (+2 hunks), `server/crm/pipeline.ts:38-45` (+2 hunks)
- Ask ChatGPT: is the CRM history read scoped to the caller's tenant subtree, with a foreign opportunity answering 404?
- CI at head: `web` 46113343790 success * `server` 46113343923 success; verdict needed: full VERIFY.

### 13. #772 - ledger read (S1-102 payment schedule)
- Head `f07c1202`, base `claude/clever-thompson-awnwcc`; own diff 4 files, +317/-0. Mutants: M229.
- Last VERIFY: an OK recorded at `0d4315c3` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (4 files, +317/-0 at both heads) - the head move is base merges only.
- Read: `server/finance-routes.ts:6-12` (+2 hunks)
- Ask ChatGPT: is the S1-102 payment schedule read scoped to the caller's own book, and are the due dates computed from the contract rather than stored?
- CI at head: `web` 46143569159 success * `server` 46143569160 success; verdict needed: carry.

### 14. #1401 - auth / ledger (AI approvals)
- Head `722f006c`, base `claude/clever-thompson-awnwcc`; own diff 5 files, +95/-3. Mutants: M386.
- Last VERIFY: an OK recorded at `f9fc0266` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **moved** since the OK: `docs/CODEMAP.md` +2/-2 (new since the OK).
- Read: `server/ai/approvals.ts:25-35`
- Ask ChatGPT: is an AI approval decision recorded once (audit row + state), and does a non-owner decision answer 404 rather than 403?
- CI at head: `server` 46142961476 success * `web` 46142961513 success; verdict needed: carry.

### 15. #933 - ledger (transfer sale + ledger branch)
- Head `c4a99784`, base `feature/tr2a-transfer-contracts`; own diff 26 files, +4929/-1894. Mutants: M18, M23, M24, M369.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/transfer-ops-routes.ts:1-517`, `server/transfer-sale-routes.ts:1-293`, `server/migrations/181_ledger_transfer_branch.sql:1-278`, `server/transfer-sale.ts:1-167`
- Ask ChatGPT: does the transfer sale post to the shared ledger once on the transfer branch of the journal, and refuse a currency whose exponent is not 2?
- CI at head: `server` 46117241102 success * `web` 46117241094 success; verdict needed: full VERIFY.

### 16. #1221 - ledger (165_tour_sale touches booking ledger)
- Head `7467fffd`, base `claude/clever-thompson-awnwcc`; own diff 17 files, +2366/-52. Mutants: M313, M314, M315.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/tour-sale.ts:1-354`, `server/tours.ts:1-227`, `server/migrations/165_tour_sale.sql:1-217`, `server/tour-sale-routes.ts:1-157`
- Ask ChatGPT: is tour money converted to minor units by the currency exponent at one single point (offer and cancel fee), and does the sale post the ledger once?
- CI at head: `server` 46142836346 success * `web` 46142836426 success; verdict needed: full VERIFY.

### 17. #985 - tenant / permissions (operator departments)
- Head `06eb4ba8`, base `claude/clever-thompson-awnwcc`; own diff 26 files, +810/-118. Mutants: M280, M281.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY (carry the #1046 request covers both)".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/operator-department-routes.ts:1-135`, `server/operator-departments.ts:1-87`, `server/migrations/156_operator_departments.sql:1-70`, `server/admin-routes.ts:11-17` (+8 hunks)
- Ask ChatGPT: do the operator department rows gate each route by (department, module, action), and does the backfill give all 11 departments to existing `back_office` users only?
- CI at head: `server` 46143135342 success * `web` 46143135370 success; verdict needed: full VERIFY (carry the #1046 request covers both).

### 18. #1046 - auth scope (operator department gates)
- Head `d1921e78`, base `feature/ops-dept-1-permissions`; own diff 16 files, +568/-345.
- Last VERIFY: a ChatGPT VERIFY request at `44cc0ab2` (28 Nov 10:54Z), no answer yet.
- Net diff since that sha: own diff **moved** since the request: `docs/CODEMAP.md` +136/-143 (new since the request).
- Read: `server/admin-routes.ts:11-23` (+26 hunks), `server/operator-department-routes.ts:0-0`, `server/contract-routes.ts:18-24` (+14 hunks), `server/app.ts:36-41` (+8 hunks)
- Ask ChatGPT: does `requireDepartment` deny with 403 on every gated route, and does `/api/me` return only the caller's visible departments and modules?
- CI at head: `web` 46143541842 success * `server` 46143541844 success; verdict needed: answer the open request (VERIFY OK unblocks #985 then #1046).

### 19. #1217 - ledger (module pricing, rebooking fee kind)
- Head `2c2657c9`, base `claude/clever-thompson-awnwcc`; own diff 8 files, +910/-55. Mutants: M311, M312.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY (after #913)".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/module-pricing.ts:1-206`, `server/migrations/163_module_pricing.sql:1-89`, `server/admin-routes.ts:11-17` (+2 hunks)
- Ask ChatGPT: is the module price applied once per module per period, and does the rebooking fee post under a distinct ledger kind?
- CI at head: `server` 46142578365 success * `web` 46142578611 success; verdict needed: full VERIFY (after #913).

### 20. #1235 - tenant (approval path, stop-sale/allotment)
- Head `1740b358`, base `feature/atlas-cmd-1`; own diff 22 files, +1290/-139. Mutants: M262, M263, M372.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/export.ts:1-211`, `server/inventory-daily.ts:1-80`, `server/ai/tools/handlers.ts:1-8` (+3 hunks), `server/ai/tools/atlas.ts:165-229`
- Ask ChatGPT: does the approval path re-read stop-sale and allotment inside the transaction before it approves?
- CI at head: `web` 46146794665 success * `server` 46146794705 success; verdict needed: full VERIFY.

### 21. #1407 - billing / metering (AI usage, callNo)
- Head `dff8dc21`, base `claude/clever-thompson-awnwcc`; own diff 27 files, +2203/-35. Mutants: M321, M322, M323, M324, M339, M383, M385, M387.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY (after retarget + base merge)".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/ai/router.ts:1-336`, `server/ai/package.ts:1-323`, `server/ai/package-routes.ts:1-78`, `server/ai/store.ts:21-76` (+2 hunks)
- Ask ChatGPT: is AI usage metered once per run (`callNo` idempotent), and can the monthly token reservation never double-count?
- CI at head: `web` 46140253699 success * `server` 46140253712 success; verdict needed: full VERIFY (after retarget + base merge).

### 22. #436 - PII - guest retention + audit read
- Head `6b35725e`, base `claude/clever-thompson-awnwcc`; own diff 10 files, +753/-5. Mutants: M117.
- Last VERIFY: a ChatGPT VERIFY request at `6b35725e` (28 Nov 13:34Z), no answer yet.
- Net diff since that sha: own diff **moved** since the request: `server/audit-read-routes.ts` +3/-1 -> +6/-4; `tests/ci/ci3-baseline.json` +17/-0 -> +18/-0; `docs/CODEMAP.md` dropped from the diff (base absorbed it).
- Read: `server/privacy/retention.ts:1-150`, `server/migrations/114_guest_data_retention.sql:1-68`, `server/privacy/routes.ts:1-62`, `server/migrations/115_guest_data_retention_rules_unique.sql:1-12`
- Ask ChatGPT: does guest-data retention delete only expired/anonymised rows, and does the audit read stay role-fixed in SQL (not in JS)?
- CI at head: `web` 46148285281 success * `server` 46148285283 success; verdict needed: answer the open request.

### 23. #469 - PII - field masking on lists + exports
- Head `d3d61029`, base `claude/clever-thompson-awnwcc`; own diff 7 files, +262/-6. Mutants: M120.
- Last VERIFY: a ChatGPT VERIFY request at `d3d61029` (28 Nov 13:34Z), no answer yet. A real [CHATGPT][VERIFY] comment exists at `621fc32` (22 Nov): server+web SUCCESS, mutation line "NOT VERIFIED"; the later request is at the head.
- Net diff since that sha: own diff **moved** since the request: `server/app.ts` +5/-2 -> +8/-3; `tests/ci/ci3-baseline.json` +19/-1 -> +19/-0; `docs/CODEMAP.md` dropped from the diff (base absorbed it).
- Read: `server/masking.ts:1-43`, `server/app.ts:14-20` (+3 hunks), `server/report-routes.ts:8-14` (+4 hunks)
- Ask ChatGPT: does field masking apply on every read path that returns the field, and can a masked value never reach an export file?
- CI at head: `server` 46148064428 success * `web` 46148064436 success; verdict needed: answer the open request (full VERIFY at d3d61029).

### 24. #470 - test-only - S1-215 first-results timing
- Head `bba10748`, base `claude/clever-thompson-awnwcc`; own diff 2 files, +117/-2.
- Last VERIFY: an OK recorded at `bba10748` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (2 files, +117/-2 at both heads) - the head move is base merges only.
- Read: (no server/ or infra/ code file in the diff)
- Ask ChatGPT: test-only: no VERIFY. Check only that the new spec asserts the current contract and does not encode the old timing.
- CI at head: `server` 46152306681 success; verdict needed: no VERIFY needed — test-only; merge after the CODEMAP file is re-taken.

### 25. #999 - ledger read - back-office scope, balances
- Head `58521365`, base `claude/clever-thompson-awnwcc`; own diff 7 files, +297/-28. Mutants: M282.
- Last VERIFY: **none** - never verified; the board ask is "full VERIFY".
- Net diff since that sha: n/a - never verified, so the whole own diff is the object of the VERIFY.
- Read: `server/finance-routes.ts:10-17` (+2 hunks), `server/department-monitor-routes.ts:1-51`, `server/app.ts:27-34` (+4 hunks), `server/backoffice-scope.ts:1-25`
- Ask ChatGPT: is the back-office balance query scoped to the caller's own book, and does it sum ledger entries rather than a cached total?
- CI at head: `web` 46149176362 success * `server` 46149176380 success; verdict needed: full VERIFY.

### 26. #1001 - permissions - department template (CRM)
- Head `d15fe5ff`, base `claude/clever-thompson-awnwcc`; own diff 4 files, +168/-0. Mutants: M278.
- Last VERIFY: a ChatGPT VERIFY request at `9f41e16a` (26 Nov 13:23Z by JARVIS-D), no answer yet.
- Net diff since that sha: own diff **unchanged** since the request (4 files, +168/-0 at both heads) - the head move is base merges only.
- Read: `server/migrations/155_department_template_crm.sql:1-9`
- Ask ChatGPT: does the department template grant CRM to the intended departments only, stay idempotent when re-applied, and never grant a module that is absent from `MODULES`?
- CI at head: `web` 46150274226 success * `server` 46150274231 success; verdict needed: answer the open request.

### 27. #1241 - ledger - tour ops cash hand-over
- Head `17f1b7ec`, base `feature/tour-1`; own diff 54 files, +5269/-152. Mutants: M100, M106, M107, M18, M23, M24, M244, M245, M246, M247, M248, M253, M254, M255, M256, M284, M333, M334, M335.
- Last VERIFY: an OK recorded at `17f1b7ec` in a CLAUDE comment (no [CHATGPT][VERIFY] comment on the PR).
- Net diff since that sha: own diff **unchanged** since the OK (54 files, +5269/-152 at both heads) - the head move is base merges only.
- Read: `server/transfer-ops-routes.ts:1-519`, `server/tour-ops.ts:1-323`, `server/transfer-sale-routes.ts:1-291`, `server/transfer-contract-routes.ts:1-222`
- Ask ChatGPT: does the tour ops cash hand-over refuse an amount above the open balance, store minor units as decimal strings, and post the ledger once?
- CI at head: `web` 46143683246 success * `server` 46143683253 success; verdict needed: full VERIFY after #1221 (stacked on tour-1).

## 3. What this packet deliberately does not claim

- **No verdicts.** Where a block says "carry", that is the ask recorded on the #1468 board, not my
  approval. Only a ChatGPT VERIFY comment unblocks a merge.
- **No claim that green CI proves the area.** `server` + `web` green says the suite passed at that
  head; ledger, auth, tenant and PII lines are the reason each PR is on this list.
- **Base drift is not a re-verify trigger by itself.** Five PRs moved their head with no own-code
  change since the OK (#1203, #772, #1401 CODEMAP only, #470, #1241). Those are carries unless
  ChatGPT wants to re-read anyway.
- **#470 is test-only** (`tests/server/search-first-results.integration.test.ts`), so it needs no
  VERIFY; its blocker is the stale `docs/CODEMAP.md` copy on the branch.
- **Stacked PRs.** #1241 sits on `feature/tour-1` (#1221), #933 on `feature/tr2a-transfer-contracts`
  (#369), #1046 on `feature/ops-dept-1-permissions` (#985), #928 on `feature/otp-1-email`. Verify
  after the parent lands: until then the range read includes the parent's code, which is why their
  own-diff counts look large.
- **#469's older ChatGPT VERIFY carried a "mutation NOT VERIFIED" line.** A new VERIFY should say
  which mutation run it accepts, not just "green".

