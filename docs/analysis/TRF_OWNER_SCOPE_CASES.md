# TRF-OWNER-SCOPE-CASES - transfer upload: who uploads x step

Task: #1520. Docs only. Cases built from the spec text and the test titles in PR #369
(`feature/tr2a-transfer-contracts`); no server code was read.
Base: `claude/clever-thompson-awnwcc` @ `1e7b75b4` (transfer code lives only on PR #369).

Spec anchors: S1.23 = `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:320-328`
(decision 322, rules 323-326, test IDs 328 = S1-200..S1-203); S1.26 owner record = `:349-360`
(rule 1 operator -> BED4BOOK, rule 2 DMC -> self, rule 3 operator cannot upload for a DMC in V1);
S1.5 = contract scope decides whether the DMC module is open.

`S1-045b` is **not** in the docs at this base (`git grep 045b -- docs` = 0 hits). The case for it
below is derived from S1.26 rules 1-3 and is marked as derived, not as a tested clause.

Test titles come from `tests/server/tr2a-transfer-contracts.test.ts` (unit) and
`tests/server/tr2b-transfer-contract-routes.test.ts` (routes) on PR #369; every route test is
`{ skip }` today, so "covers" means the title exists, not that it runs on base.

## Matrix

| # | uploader | step | expected | what is written | test ID today |
|---|---|---|---|---|---|
| 1 | operator (BED4BOOK owner record) | form (valid) | 201; owner is the single BED4BOOK record; no owner picker on the form | contract + products, status draft, published nothing | S1-200 a; S1-203 c |
| 2 | operator | form, required field missing | 400 naming the field | nothing | S1-200 b |
| 3 | operator | form, duplicate (owner, code) | 409 | first contract kept, second not written | S1-200 b (duplicate title) |
| 4 | operator | preview (Excel) | 200; valid rows listed, bad row listed and skipped | import row staged only, no contract | S1-201 a |
| 5 | operator | confirm | 201; only valid rows become products | products for valid rows, draft; nothing published | S1-201 b |
| 6 | operator | confirm twice / second import | 409-style refusal on the replay | no second import | S1-201 c |
| 7 | operator | confirm of another owner's import | 404, same body as missing | nothing | S1-203 d |
| 8 | operator | confirm after scope narrowing | not applicable: the operator has no transfer scope to lose | - | no test needed |
| 9 | DMC with transfer in contract scope | form (valid) | 201; owner is that DMC | contract + products, draft | S1-203 b |
| 10 | DMC with transfer | preview | 200; rows listed | import staged only | S1-201 a (shared) |
| 11 | DMC with transfer | confirm | 201 | valid rows only, draft, unpublished | S1-201 b (shared) |
| 12 | DMC with transfer at preview, scope dropped before confirm | confirm | 403 | nothing (no contract, no products) | S1-203 e |
| 13 | DMC with transfer | confirm of another DMC's import | 404 | nothing | S1-203 d |
| 14 | DMC with transfer | same upload confirmed twice | refused | no duplicate products | S1-201 c (shared) |
| 15 | DMC without transfer in scope (hotel only) | form | 403 | nothing | S1-203 a |
| 16 | DMC without transfer | preview | 403 | nothing | no test (a covers form/upload only) |
| 17 | DMC without transfer | confirm | 403 | nothing | no test |
| 18 | DMC without transfer at preview, scope dropped before confirm | confirm | 403 | nothing | S1-203 e (same rule) |
| 19 | sub-agency | form | 403 by role | nothing | S1-203 c |
| 20 | sub-agency | preview / confirm | 403 by role | nothing | no test (role assert sits on form only) |
| 21 | another DMC (foreign tenant) | read or confirm a foreign contract | 404, indistinguishable from missing | nothing | S1-203 d |
| 22 | another DMC | preview of a foreign import | 404 | nothing | no test (d covers contract + import at confirm) |
| 23 | hotel uploader | any transfer import | transfer import invisible in the hotel list; hotel confirm cannot see it | nothing | S1-201 g |
| 24 | any uploader | cancellation type / validity | stored exactly as the uploader set it; missing or unknown type 400 | products with the given type and windows; none on error | S1-202 a / S1-202 b |
| 25 | operator form (derived) | owner picker absent (S1-045b) | no owner field on the transfer form; a posted foreign owner is ignored | owner = BED4BOOK | derived from S1.26 rules 1-3; no S1-045b test on base |

## Gaps

- Five cells have no test: preview/confirm for a DMC without transfer scope (16, 17), the
  sub-agency preview/confirm (20), and the foreign-import preview (22). The rule is the same as
  the tested row, but nothing asserts the later step.
- S1-045b has no test and no spec line at this base; the row is derived, so it cannot close a
  spec clause on its own.
- All route tests on PR #369 are `{ skip }` until the suite runs with a database, so a green
  local run means the titles were not executed.

## What this does not say

- No verdict on PR #369 itself; this is a case table for the owner rule.
- Not covered here: publish-to-market steps after upload (S1.26 rules 4-7), which is the
  `TRF_SCOPE_CASES.md` / market publication path, not the upload owner rule.
