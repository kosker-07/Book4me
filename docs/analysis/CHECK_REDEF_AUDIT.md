# CHECK / enum redefinition audit — base + open PRs

Task: #1299 (CHECK-REDEF-AUDIT). Base: `claude/clever-thompson-awnwcc` @ `7ce9c9d7`.
Snapshot: 2026-11-27T17:39Z. Scope: read-only analysis, no code change.

Trigger: #1217 / `163_module_pricing.sql:89` rebuilds `ledger_entries_kind_check` again,
one migration after #913 / `143_finance_payments.sql:62` added `payment`. The question is
whether that rebuild (and any other rebuild in the merge queue) drops a value somebody
already allowed.

## 1. Answer to the trigger

`163_module_pricing.sql:89` does **not** drop `payment`:

```
163 -> booking, reversal, ai_cost, booking_cancel_penalty, payment, rebooking_success_fee
143 -> booking, reversal, ai_cost, booking_cancel_penalty, payment
092 -> booking, reversal, ai_cost, booking_cancel_penalty                        (base)
```

163 is a strict superset of 143, and 143 is a strict superset of base 092. On a fresh
database the chain is safe. #1217 already carries the `payment` value, so the merge the
trigger warns about is clean.

## 2. The real hazard: applied-file order on an already-migrated database

`server/migrate.ts:23` applies **pending** files in filename order (`readdirSync().sort()`),
so a file that arrives later but sorts lower runs **after** the higher one that is already
live. A later rebuild therefore wins on staging/production, while a fresh database keeps the
highest-numbered list. Two constraints in the queue are rebuilt by two accepted PRs, so merge
order decides which list survives:

| constraint | first | second | fresh DB | if merged in the wrong order |
|---|---|---|---|---|
| `ledger_entries_kind_check` | #913 `143:62` — adds `payment` | #1217 `163:89` — adds `rebooking_success_fee` | 163 wins, superset (OK) | #1217 before #913: 143 applies later and **removes `rebooking_success_fee`**, so the fee insert from #1217 starts failing |
| `bookings_kind_fields_check` | #933 `146:22-28` — adds `kind='transfer'` branch | #1221 `165:20-27` — keeps transfer, adds `kind='tour'` branch | 165 wins, superset (OK) | #1221 before #933: 146 applies later, drops the `tour` branch, so **every tour booking insert violates the CHECK** |

Merge order is therefore a correctness rule, not a style preference:

1. merge **#913 (143)** before **#1217 (163)**;
2. merge **#933 (146)** before **#1221 (165)**.

Both pairs are already written as a superset chain, so the order above is the only order that
is safe for existing environments. A fresh database is safe in either order, which is why the
PR gates (fresh DB per run) do not catch this class.

Safe pair, verified by blob equality: #933 `153_transfer_ops.sql` and #1020
`155_transfer_ops.sql` are **byte-identical** (`diff` empty, `ALTER TABLE ... ADD CONSTRAINT`
absent from both, every table is `CREATE TABLE IF NOT EXISTS`). Merging both is a no-op; no
value can be lost whichever merges first.

## 3. Base rebuilds its own constraints

Four names are redefined more than once inside base. Each later file is a superset, so base
history is consistent:

| constraint | chain |
|---|---|
| `ai_runs_status_check` | `032_ai.sql:19` 5 values -> `112_ai_budget_caps.sql:22` 6 values (+`platform_budget_exceeded`) |
| `bookings_status_check` | `001_initial.sql:93` 4 -> `003_draft_sessions_vouchers.sql:18` 5 (+`draft`) -> `030_credit_limit_approval.sql:9` 6 (+`awaiting_credit_approval`) |
| `ledger_entries_kind_check` | `050_finance_ledger.sql:18` 2 -> `091_ai_cost_line.sql:33` (+`ai_cost`) -> `092_cancel_penalty.sql:25` (+`booking_cancel_penalty`) |
| `ledger_lines_party_kind_check` | `050_finance_ledger.sql:32` 3 -> `091_ai_cost_line.sql:35` (+`expense`, +`ai_provider_payable`) |

## 4. What the open PRs touch

68 open PRs change `server/migrations/`; they hold 205 constraint/enum events over 86
distinct names. Verdicts on those 68: 36 ACCEPTED, 2 READY (#1225, #1234), 2 VERIFIED
(#447, #624), 10 REJECTED, 18 with no verdict.

Two names are divergent across PRs, both with the later number being the superset:

| constraint | sources | shape |
|---|---|---|
| `ledger_entries_kind_check` | base 4; #560 REJECTED 129 adds `booking_price_adjust`; #913 ACCEPTED 143 adds `payment`; #1217 ACCEPTED 163 adds `rebooking_success_fee` | 143 and 163 are supersets of base; **`booking_price_adjust` exists only on rejected #560** |
| `supplier_hotels_status_check` | #500 ACCEPTED `121:31` 4 values; #503 REJECTED / #509 `123:14` add `frozen` | 123 superset of 121 |

No PR removes a value that base already allows: for all 86 names, `base_values - pr_values`
is empty. The one value that would be lost is `booking_price_adjust`, and it is only proposed
by the rejected #560. If #560 is ever revived **and** #913 or #1217 merges, `143:62`/`163:89`
must be edited to carry `booking_price_adjust`; today nobody has to act.

## 5. Pattern-based `DROP CONSTRAINT` sweep

Seven migration sites drop every CHECK that matches a `LIKE` pattern and then re-add a fixed
list. This is the mechanism that can silently delete a constraint added by another PR:

| source | file:line | table | LIKE pattern |
|---|---|---|---|
| base | `002_v1_product_rules.sql:13` | — | `%agency_id%` |
| base | `003_draft_sessions_vouchers.sql:6` | — | `%pending%` |
| base | `091_ai_cost_line.sql:15` | `ledger_entries` | `%kind%` NOT `%reverses_id%`, NOT `%party_kind%` |
| base | `092_cancel_penalty.sql:14` | `ledger_entries` | `%kind%` NOT `%reverses_id%` |
| #913 | `143_finance_payments.sql:45` | `ledger_entries` | `%kind%` NOT `%reverses_id%`, NOT `%party_kind%` |
| #913 | `150_payment_rejected_state.sql:10` | `payments` | `%pending_approval%` |
| #1217 | `163_module_pricing.sql:78` | `ledger_entries` | `%kind%` NOT `%reverses_id%` |

Rule for authors: never add a named CHECK to `ledger_entries` or `payments` that mentions
`kind` (or `pending_approval`) without also updating `143` and `163`, because those files
re-add only their own list. The `reverses_id`-based constraint is protected by the `NOT LIKE`
guard; everything else in that family is not.

## 6. Migration number reuse

Four numbers are claimed by two or more sources with different file names. Both files apply
(filenames differ, so `schema_migrations` records both), and ordering falls back to the full
filename:

| number | files |
|---|---|
| 114 | `114_ai_assistant_enable.sql` (#493) / `114_guest_data_retention.sql` (#436) |
| 115 | `115_fx_rate_overrides.sql` (#478) / `115_guest_data_retention_rules_unique.sql` (#436) |
| 153 | `153_platform_owner_agency.sql` (base) / `153_transfer_ops.sql` (#933, #1241) |
| 155 | `155_department_template_crm.sql` (#1001) / `155_transfer_ops.sql` (#1020) |

None of these pairs defines the same constraint name, so no value is dropped. The pairs do
mean the effective apply order inside one number is alphabetical, which is worth knowing when
a later PR reuses the number.

## 7. Editing an already-applied migration (sha256 guard)

`server/migrate.ts:55` aborts with "Migration ... was modified after it was applied (sha256
differs). Write a new migration instead." Five PR/base path pairs looked like in-place edits;
all five blobs are **identical** to base, so none of the 68 PRs would trip the guard:

| file | branch checked | base blob | branch blob |
|---|---|---|---|
| `081_dmc_documents.sql` | #230 `feature/codex-l-u5a` | `06aef924` | `06aef924` |
| `084_hotel_stop_sales.sql` | #1235 `feature/atlas-k2-tools` | `3001db1f` | `3001db1f` |
| `084_hotel_stop_sales.sql` | #1266 `feature/query-limit-1b` | `3001db1f` | `3001db1f` |
| `153_platform_owner_agency.sql` | #1020 `fix/trf-ops-1-review-fixes` | `4456dc29` | `4456dc29` |
| `154_platform_owner_ledger.sql` | #1020 `fix/trf-ops-1-review-fixes` | `60adbace` | `60adbace` |

The API reports them as `added` because the PR merge base predates base's own copy; the blobs
are equal, so the merge is a no-op.

## 8. Merge checklist

For any migration-touching PR, before merging:

1. does it rebuild a constraint another **accepted** PR also rebuilds? If yes, merge in
   ascending migration order (section 2);
2. does its value list contain every value of the base chain (section 3) and of the other
   accepted PR? `git show origin/<base>:server/migrations/<file>` and diff the `IN (...)`;
3. does it `DROP CONSTRAINT ... WHERE ... LIKE`? if so, confirm every constraint the pattern
   can match is re-added (section 5);
4. does it edit an existing migration file, or add one with a number somebody else uses?
   (sections 6 and 7);
5. REJECTED PRs do not constrain anything, but note the values they propose
   (`booking_price_adjust`, `frozen`) so a later rebuild does not drop them if the PR is
   revived.

## 9. Method and limits

Script: `/tmp/s1299` (`scan.py` collects `server/migrations/**` from base and from each open
PR head, `analyze3.py` folds `CREATE TABLE ... CHECK (x IN ...)`, `ALTER TABLE ... ADD
CONSTRAINT`, and `ALTER TYPE ... ADD VALUE` into ordered value lists, `gen_appendix.py`
renders Appendix A).

Limits a reviewer should know:

- the audit reads the **head** of each open PR, so a PR that changes its migration after this
  snapshot is not covered;
- only `IN (...)` lists and enum `ADD VALUE` are compared. Free-form CHECK expressions
  (`bookings_kind_fields_check`, `*_non_negative`) are listed but compared by text presence,
  not semantically, apart from the two pairs called out in section 2;
- `DROP CONSTRAINT ... LIKE` sites are reported, but the audit cannot know which constraints
  will exist at apply time on a database that already ran a rejected branch;
- verdict tags come from the newest ACCEPTED/REJECTED/HOLD comment on each PR at 17:39Z.

## Appendix A — every constraint/enum an open PR touches

Shape legend: `new` = not on base, `adds` = superset of base, `same` = identical to base,
`NARROWS` = would remove a base value (none found).

| constraint / enum | base values | PR source, verdict, migration:line, shape |
|---|---|---|
| `agency_module_prices_price_type_check` | (new) | #1217 ACCEPTED 163:70 new |
| `ai_assistant_users_scope_check` | (new) | #493 - 114:14 new |
| `ai_conversation_messages_channel_check` | (new) | #485 ACCEPTED 116:17 new ; #522 - 116:17 new ; #560 REJECTED 116:17 new |
| `ai_dev_request_events_kind_check` | (new) | #537 ACCEPTED 125:28 new |
| `ai_dev_requests_state_check` | (new) | #537 ACCEPTED 125:12 new |
| `ai_feedback_decision_check` | (new) | #397 - 099:23 new |
| `ai_guard_alerts_kind_check` | (new) | #350 ACCEPTED 094:11 new |
| `ai_knowledge_source_check` | (new) | #397 - 099:6 new |
| `ai_providers_id_check` | (new) | #1234 READY 169:5 new |
| `ai_quota_alerts_threshold_check` | (new) | #1230 ACCEPTED 170:48 new |
| `ai_runs_status_check` | running, done, failed, budget_exceeded, step_limit, platform_budget_exceeded | #1230 ACCEPTED 170:57 adds quota_exceeded |
| `ai_usage_records_status_check` | (new) | #1230 ACCEPTED 170:31 new |
| `announcements_audience_type_check` | (new) | #901 ACCEPTED 142:21 new |
| `announcements_importance_check` | (new) | #901 ACCEPTED 142:24 new |
| `approval_queue_command_source_check` | (new) | #1233 REJECTED 172:10 new ; #1235 ACCEPTED 172:10 new |
| `atlas_policy_events_event_check` | (new) | #1172 ACCEPTED 161:26 new |
| `atlas_policy_operator_only` | (new) | #1172 ACCEPTED 161:10 new |
| `atlas_undo_source_check` | (new) | #1233 REJECTED 172:20 new ; #1235 ACCEPTED 172:20 new |
| `atlas_undo_state_check` | (new) | #1172 ACCEPTED 161:53 new |
| `bookings_kind_check` | (new) | #1221 ACCEPTED 165:19 new ; #1241 REJECTED 165:19 new |
| `crm_approvals_book_id` | (new) | #936 REJECTED 140:5 new |
| `crm_approvals_status_check` | (new) | #936 REJECTED 140:13 new |
| `crm_case_escalations_level_check` | (new) | #465 REJECTED 100:66 new ; #492 - 100:66 new |
| `crm_case_events_kind_check` | (new) | #465 REJECTED 100:55 new ; #492 - 100:55 new |
| `crm_case_sla_priority_check` | (new) | #465 REJECTED 100:15 new ; #492 - 100:15 new |
| `crm_cases_escalation_level_check` | (new) | #465 REJECTED 100:37 new ; #492 - 100:37 new |
| `crm_cases_priority_check` | (new) | #465 REJECTED 100:31 new ; #492 - 100:31 new |
| `crm_cases_stage_check` | (new) | #465 REJECTED 100:33 new ; #492 - 100:33 new |
| `crm_churn_alerts_reason_check` | (new) | #424 - 104:7 new |
| `crm_mail_triage_reason_check` | (new) | #492 - 119:13 new |
| `crm_score_alerts_rule_check` | (new) | #671 REJECTED 136:85 new |
| `crm_score_alerts_state_check` | (new) | #671 REJECTED 136:89 new |
| `crm_score_alerts_subject_kind_check` | (new) | #671 REJECTED 136:83 new |
| `crm_score_events_subject_kind_check` | (new) | #671 REJECTED 136:61 new |
| `data_retention_rules_action_check` | (new) | #436 ACCEPTED 114:12 new |
| `dmc_documents_status_check` | pending, approved, rejected | #230 - 081:17 same |
| `dmc_documents_type_check` | signed_contract, company_info, tax_certificate, bank_info | #230 - 081:15 same |
| `export_files_format_check` | (new) | #1229 ACCEPTED 171:10 new |
| `flight_bookings_status_check` | (new) | #668 - 134:32 new |
| `flight_contracts_cancellation_type_check` | (new) | #551 ACCEPTED 128:16 new |
| `flight_contracts_status_check` | (new) | #551 ACCEPTED 128:19 new |
| `flight_departures_kind_check` | (new) | #668 - 134:10 new |
| `flight_departures_status_check` | (new) | #668 - 134:13 new |
| `flight_fares_kind_check` | (new) | #551 ACCEPTED 128:32 new |
| `flight_fares_status_check` | (new) | #551 ACCEPTED 128:43 new |
| `ledger_entries_kind_check` | booking, reversal, ai_cost, booking_cancel_penalty | #560 REJECTED 129:13 adds booking_price_adjust ; #913 ACCEPTED 143:62 adds payment ; #1217 ACCEPTED 163:89 adds payment, rebooking_success_fee |
| `ledger_lines_party_kind_check` | dmc, sub, platform_revenue, expense, ai_provider_payable | #913 ACCEPTED 143:64 adds cash |
| `mapping_alerts_kind_check` | (new) | #503 REJECTED 123:18 new ; #509 - 123:18 new |
| `mapping_alerts_status_check` | (new) | #503 REJECTED 123:22 new ; #509 - 123:22 new |
| `module_price_catalogue_price_type_check` | (new) | #1217 ACCEPTED 163:26 new |
| `operator_departments_action_check` | (new) | #985 ACCEPTED 156:10 new |
| `operator_permission_overrides_action_check` | (new) | #985 ACCEPTED 156:25 new |
| `package_modules_price_shape_check` | (new) | #1217 ACCEPTED 163:49 new |
| `package_modules_price_type_check` | (new) | #1217 ACCEPTED 163:46 new |
| `payments_direction_check` | (new) | #913 ACCEPTED 143:22 new |
| `payments_state_check` | (new) | #913 ACCEPTED 150:21 new |
| `public_applications_language_check` | (new) | #1261 ACCEPTED 175:11 new |
| `public_applications_status_check` | (new) | #1261 ACCEPTED 175:12 new |
| `public_applications_type_check` | (new) | #1261 ACCEPTED 175:5 new |
| `rate_relay_requests_status_check` | (new) | #615 ACCEPTED 120:14 new |
| `supplier_call_log_outcome_check` | (new) | #339 - 090:13 new ; #624 VERIFIED 090:13 new |
| `supplier_hotels_status_check` | (new) | #500 ACCEPTED 121:31 new ; #503 REJECTED 123:14 new ; #509 - 123:14 new |
| `survey_invitations_audience_check` | (new) | #671 REJECTED 136:32 new |
| `survey_invitations_state_check` | (new) | #671 REJECTED 136:37 new |
| `survey_templates_audience_check` | (new) | #671 REJECTED 136:18 new |
| `survey_templates_lang_check` | (new) | #671 REJECTED 136:19 new |
| `tour_departures_ops_status_check` | (new) | #1241 REJECTED 173:17 new |
| `tour_guide_cash_kind_check` | (new) | #1273 - 174:23 new |
| `tour_guide_cash_state_check` | (new) | #1273 - 174:26 new |
| `tour_imports_status_check` | (new) | #1221 ACCEPTED 164:75 new ; #1241 REJECTED 164:75 new |
| `tour_ops_assignments_ref` | (new) | #1241 REJECTED 173:22 new |
| `tours_kind_check` | (new) | #1221 ACCEPTED 164:15 new ; #1241 REJECTED 164:15 new |
| `transfer_bookings_cancellation_type_check` | (new) | #933 ACCEPTED 146:46 new ; #1241 REJECTED 146:46 new |
| `transfer_bookings_direction_check` | (new) | #933 ACCEPTED 146:35 new ; #1241 REJECTED 146:35 new |
| `transfer_bookings_service_class_check` | (new) | #933 ACCEPTED 146:41 new ; #1241 REJECTED 146:41 new |
| `transfer_contracts_cancellation_type_check` | (new) | #369 ACCEPTED 098:20 new ; #1241 REJECTED 098:20 new |
| `transfer_contracts_status_check` | (new) | #369 ACCEPTED 098:23 new ; #1241 REJECTED 098:23 new |
| `transfer_crew_role_check` | (new) | #933 ACCEPTED 153:21 new ; #1020 ACCEPTED 155:21 new ; #1241 REJECTED 153:21 new |
| `transfer_ops_jobs_direction_check` | (new) | #933 ACCEPTED 153:47 new ; #1020 ACCEPTED 155:47 new ; #1241 REJECTED 153:47 new |
| `transfer_ops_jobs_pickup_source_check` | (new) | #933 ACCEPTED 153:57 new ; #1020 ACCEPTED 155:57 new ; #1241 REJECTED 153:57 new |
| `transfer_ops_jobs_service_class_check` | (new) | #933 ACCEPTED 153:65 new ; #1020 ACCEPTED 155:65 new ; #1241 REJECTED 153:65 new |
| `transfer_ops_jobs_source_link` | (new) | #933 ACCEPTED 153:44 new ; #1020 ACCEPTED 155:44 new ; #1241 REJECTED 153:44 new |
| `transfer_ops_jobs_status_check` | (new) | #933 ACCEPTED 153:69 new ; #1020 ACCEPTED 155:69 new ; #1241 REJECTED 153:69 new |
| `transfer_products_price_basis_check` | (new) | #369 ACCEPTED 098:46 new ; #1241 REJECTED 098:46 new |
| `transfer_products_status_check` | (new) | #369 ACCEPTED 098:49 new ; #1241 REJECTED 098:49 new |
| `users_second_factor_supported` | (new) | #928 ACCEPTED 148:5 new |
