# QA — Hotelbeds grant visibility (HB-GRANT #527 / QA-HB #542)

Staging QA plan for the Hotelbeds grant rule: the supplier product is visible to the platform
operator only, and the operator opens it per DMC / sub-agency.

- Task: #542 QA-HB. Source spec: #60 `[CLAUDE][SPEC]` 23 Nov 03:27 + S4.14.
- Implementation under test: #527 HB-GRANT = PR #539, branch `feature/hb-grant-visibility`.
- Reference contract: `tests/server/hotelbeds-grant.integration.test.ts` (HB-GRANT-1..8).
- Plan written at base `db58425`, PR head `7b04c466`.

Status: **step 1 (checklist) done. Step 2 (run on staging) blocked** — see §1.

---

## 1. Preconditions and current status (checked 2026-11-23 04:15Z)

| Precondition | Expected | Observed | Verdict |
|---|---|---|---|
| PR #539 merged into base | `mergedAt` set | `state=OPEN`, `mergedAt=null`, `mergeStateStatus=UNSTABLE` | **BLOCKED** |
| Staging runs the grant build | `/app/app.js` contains the grant behaviour | `app.js` 121 488 bytes, no supplier scope in the distribution screen | **BLOCKED** |
| Staging reachable | `/ready` 200 | 200 `{"ok":true,"database":"up"}` | PASS |
| Migration 126 applied on staging | column `supplier` exists | not deployed yet | **BLOCKED** |

PR #539 CI at the time of writing: `web` and `Graphify` SUCCESS; `server` run cancelled (not
failed); `mutation`, `mutation-final`, `nightly-alert` cancelled/skipped. `server` green at the
exact head is the missing gate.

Do not mark any case below PASS or FAIL until §1 rows 1, 2 and 4 read PASS.

---

## 2. What #539 actually ships (read before running)

Three facts change how this QA can be executed.

1. **Server only, no UI.** The PR diff against its merge base touches
   `server/app.ts`, `server/distribution-routes.ts`, `server/suppliers/visibility.ts`,
   `server/migrations/126_supplier_distribution_grants.sql` and tests. No `web/` file changes.
   Consequence: after #539 merges, the operator can grant access **only through the API**
   (`POST /api/admin/distribution-rules`). A UI switch is a separate task (#546 HB-GRANT-UI,
   "the switch #527 promised that #539 does not contain"). Case (b) and (c) therefore run with
   `curl`, not with a click path, until #546 lands.

2. **The DMC (`master_agency`) role cannot search at all.**
   `POST /api/agency/searches` is guarded by `roles("sub_agency", "system_admin")`
   (`server/app.ts:411`), and `web/app.js:447` hides the search screen from every non-operator.
   Consequence: "the granted DMC sees Hotelbeds" is observable only through that DMC's
   **sub-agencies**, or through the operator searching with `agencyId` set to the DMC. There is
   no DMC-own search to test. This is pre-existing, not a regression.

3. **The operator's own search always sees the supplier.** In `server/app.ts` the grant check is
   `agencyId === null ? operator : await supplierVisibleTo(...)`. Consequence: an operator search
   with no `agencyId` is not a visibility test. Always pass `agencyId` to observe a buyer scope.

---

## 3. Rule model under test

From migration `126_supplier_distribution_grants.sql` and `server/suppliers/visibility.ts`:

- A supplier rule is a row in `marketplace_distribution_rules` with `supplier='hotelbeds'`,
  `seller_agency_id IS NULL`, `hotel_id IS NULL`. One supplier row per (supplier, buyer-or-everyone).
- `buyer_agency_id NULL` = every buyer. A master id = that DMC **and** its sub-agencies. A sub id =
  that sub-agency only.
- Default with no rule = **closed** for every DMC and sub-agency.
- `deny` beats `allow`. An inactive (`active=false`) rule does not apply. An inactive buyer DMC or
  sub-agency gets nothing; a sub of a suspended DMC is refused with `403 PARENT_SUSPENDED`.
- No cache: a grant or revoke takes effect on the next request.
- Creating or changing a rule writes `distribution_rule.created` / `distribution_rule.updated`
  to `audit_logs` with `entity_type='distribution_rule'`.

---

## 4. Execution setup

### 4.1 Accounts

| Alias | Role | Agency | Purpose |
|---|---|---|---|
| `op` | `system_admin` | none | grant, revoke, operator searches |
| `office` | `back_office` | none | second operator role (may also manage rules) |
| `dmcA` | `master_agency` | DMC A | not searchable (§2.2) — used only as grant target |
| `subA1`, `subA2` | `sub_agency` | under DMC A | grant scope probe |
| `dmcB`, `subB1` | `master_agency` / `sub_agency` | DMC B, sub under B | negative control |

Each sub-agency must have at least one published hotel (`agency_hotel_sales`) so a search returns
own rows independent of the supplier. Use a stay 40+ days ahead and a nationalities value the
contracts accept (the integration test uses `["TR"]`, 1 room, 2 adults).

### 4.2 Login and headers

```bash
BASE=https://agent.bed4book.com

token() { # $1=email $2=password
  curl -s -X POST "$BASE/api/auth/login" -H 'content-type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$2\"}" | python3 -c 'import json,sys;print(json.load(sys.stdin)["token"])'
}
OP=$(token "$OP_EMAIL" "$OP_PASSWORD")
SUB_A1=$(token "$SUBA1_EMAIL" "$SUBA1_PASSWORD")
```

`TOTP_ENFORCE=true` on staging gates `system_admin`, `back_office` and `master_agency` behind 2FA.
If login returns `{"twoFactorRequired":true,...}`, complete the TOTP step before continuing.

All non-GET calls need the CSRF header `x-requested-with: bed4book`
(`server/http.ts:69`). The scripts below send it.

### 4.3 Helpers

```bash
H=(-H 'content-type: application/json' -H 'x-requested-with: bed4book')
STAY='"checkIn":"2027-01-10","checkOut":"2027-01-12","rooms":1,"adults":2,"children":0,"childAges":[],"roomOccupancies":[{"adults":2,"children":0,"childAges":[]}],"nationalities":["TR"]'

search() { # $1=token $2=extra-json-fragment (may be empty)
  curl -s -X POST "$BASE/api/agency/searches" "${H[@]}" -H "authorization: Bearer $1" \
    -d "{${STAY}${2:+,$2}}"
}
supplier_count() { python3 -c 'import json,sys;d=json.load(sys.stdin);print(sum(1 for r in d.get("results",[]) if r.get("source")=="supplier"))'; }
grant() { # $1=buyerAgencyId ("" for every buyer) $2=effect
  # A deny rule must NOT carry platformMarginPercent (the route rejects it with 400).
  local margin='' ; [ "$2" = "allow" ] && margin=',"platformMarginPercent":0'
  curl -s -X POST "$BASE/api/admin/distribution-rules" "${H[@]}" -H "authorization: Bearer $OP" \
    -d "{\"supplier\":\"hotelbeds\",\"effect\":\"$2\",${1:+\"buyerAgencyId\":\"$1\",}\"note\":\"qa $2\"${margin}}"
}
```

`grant` returns the rule JSON including `id`; keep the `id` for case (c).

---

## 5. Test cases

Expected values come from the code and from HB-GRANT-1..8, not from guessing.

### Case (a) — default closed

| # | Action | Expected |
|---|---|---|
| a1 | `search "$OP" "\"agencyId\":\"$SUBA1\""` (no `supplier_test`) | `200`; supplier rows `0`; own rows ≥ 1 |
| a2 | `search "$OP" "\"agencyId\":\"$SUBA1\",\"supplier_test\":\"hotelbeds\""` | `200`; supplier rows `0` |
| a3 | compare a1 and a2 bodies with `quoteId` removed | byte-identical — the flag is ignored, no hint |
| a4 | `search "$SUB_A1" "\"supplier_test\":\"hotelbeds\""` vs `search "$SUB_A1"` | `200`; both supplier rows `0`; bodies equal without `quoteId` |
| a5 | confirm no outbound Hotelbeds call for a2/a4 | none (a closed scope never calls the supplier) |
| a6 | `search "$OP" "\"supplier_test\":\"hotelbeds\""` (no `agencyId`) | supplier rows ≥ 1 — operator's own search is exempt (§2.3) |

PASS when a1–a6 all hold. a6 is the control that proves the mock/real supplier path is alive; if
a6 also returns 0, the supplier itself is misconfigured and the case is INCONCLUSIVE, not FAIL.

### Case (b) — operator grants one DMC

| # | Action | Expected |
|---|---|---|
| b1 | `grant "$DMCA" allow` | `201`; body `supplier="hotelbeds"`, `seller_agency_id=null`, `effect="allow"`, `platform_margin_percent=0` (a number) |
| b2 | `GET /api/admin/distribution-rules` as `op` | the rule is listed with `supplier="hotelbeds"` |
| b3 | `search "$SUB_A1" "\"supplier_test\":\"hotelbeds\""` | `200`; supplier rows ≥ 1 — a sub of the granted DMC sees it |
| b4 | `search "$OP" "\"agencyId\":\"$SUBA1\",\"supplier_test\":\"hotelbeds\""` | supplier rows ≥ 1 |
| b5 | `search "$SUB_B1" "\"supplier_test\":\"hotelbeds\""` | `200`; supplier rows `0` — DMC B stays closed |
| b6 | `search "$OP" "\"agencyId\":\"$SUBB1\",\"supplier_test\":\"hotelbeds\""` | supplier rows `0` |
| b7 | `POST rules` with `sub` token, `{"supplier":"hotelbeds","buyerAgencyId":"$DMCB","effect":"allow","platformMarginPercent":0}` | `403` — a DMC/sub can never open the supplier for itself |
| b8 | same POST with `office` token | `201` — back office is an operator role |
| b9 | optional per-sub variant: `grant "$SUBA2" allow`, then b3 for subA2 ≥ 1 and subA1 unchanged | sibling sub stays closed unless separately granted |

PASS when b1–b8 hold (b9 optional, note the result either way).

### Case (c) — operator closes again

| # | Action | Expected |
|---|---|---|
| c1 | `PATCH rules/$RULE_ID` `{"active":false}` as `op` | `200` |
| c2 | `search "$SUB_A1" "\"supplier_test\":\"hotelbeds\""` | supplier rows `0` at once — no cache |
| c3 | `GET rules` | rule still listed, `active=false` (a revoke keeps the row) |
| c4 | reopen with `{"active":true}` and repeat b3 | supplier rows ≥ 1 again |
| c5 | deny-beats-allow: `grant "$DMCA" allow` + `grant "$SUBA1" deny`, then search subA1 | `0`; subA2 still ≥ 1 |
| c6 | deactivate the deny rule, search subA1 again | ≥ 1 at once |

PASS when c1–c4 hold; c5–c6 are the precedence check and must hold too.

### Case (d) — no supplier leak to the customer

| # | Action | Expected |
|---|---|---|
| d1 | take a supplier offer from b3 | keys are exactly `adults, board, cancellationPolicy, checkIn, checkOut, children, currency, hotel, nights, quoteId, recheck, room, rooms, source, total` (plus `nationalities`/`roomOccupancies` only if present in own results) — no `net`, no `rateKey`, no supplier name |
| d2 | whole response body of b3, lowercased | does not contain `hotelbeds` |
| d3 | night prices of the offer | numeric sum of `nights[].price` (strings) equals numeric `total` |
| d4 | operator and buyer offers for the same stay | same `total` — one sell-price chain, no buyer-only margin |
| d5 | UI check on the search results | supplier rows are styled as normal results; no supplier badge or name anywhere |

PASS when d1–d5 hold. d5 can only run after #546 ships the UI; until then run d1–d4 through the API
and mark d5 `NOT RUN (no UI)`.

---

## 6. Results table (fill in step 2)

### 6.0 Local pre-verification against the PR #539 head (2026-11-23 04:40Z)

Before staging is available I ran the branch's own grant integration suite against a fresh
database built from that branch, so every case below has machine evidence already. This is not
a substitute for the staging run: it proves the rule logic, not the deployed environment.

```
branch   origin/feature/hb-grant-visibility (PR #539, head 7b04c46)
database bed4book_qa542 on localhost:55432, migrated from zero
         -> last migration applied: 126_supplier_distribution_grants.sql
command  CI=true npx tsx --test --test-concurrency=1 tests/server/hotelbeds-grant.integration.test.ts
result   8 pass / 0 fail / 0 skipped, twice in a row (36 s)
```

| Case | Covering test | Local result |
|---|---|---|
| (a) default closed | HB-GRANT-1 | PASS |
| (b) operator grants one DMC | HB-GRANT-2, HB-GRANT-3 | PASS |
| (b') buyer cannot self-open | HB-GRANT-4 | PASS |
| (c) operator closes again | HB-GRANT-5 (deny beats allow, immediate) | PASS |
| (c') grant and revoke audited | HB-GRANT-6 | PASS |
| (d) no supplier / no net leak | HB-GRANT-8 | PASS |
| extra: inactive buyer gets nothing | HB-GRANT-7 | PASS |

Still open on staging: D7 for a real suspended agency, the operator-search
(`agencyId` absent) path, UI case d5 after #546, and the deployed migration 126.


| Case | When (UTC) | Environment / sha | Result | Evidence |
|---|---|---|---|---|
| (a) default closed | | | NOT RUN | |
| (b) grant one DMC | | | NOT RUN | |
| (c) close again | | | NOT RUN | |
| (d) no leak | | | NOT RUN | |

`Result` is one of PASS / FAIL / NOT RUN / INCONCLUSIVE. Attach a redacted request and response
per case, and the rule `id` per grant.

---

## 7. Sign-off

The feature passes staging QA when:

1. §1 preconditions all read PASS (merged, deployed, migration 126 present).
2. Cases (a), (b), (c) PASS.
3. Case (d) d1–d4 PASS; d5 is recorded as `NOT RUN (no UI)` until #546 lands.
4. No `hotelbeds` string and no `net` / `rateKey` field appears in any buyer-facing response.

Known gaps to report, not to fix here (they are product work, not QA failures):

- No operator UI for supplier grants until #546.
- `master_agency` cannot call `/api/agency/searches`, so a DMC cannot use the product directly.
- `pagination.total` counts only own (non-supplier) winners; supplier rows are appended past it.
