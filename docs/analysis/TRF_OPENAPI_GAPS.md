# Transfer OpenAPI v1 draft and gap table (S1.27, S1.23)

Task: #1095. Draft specification: `docs/analysis/openapi/transfer.v1.yaml`.

Base at time of writing: `claude/clever-thompson-awnwcc` @ `a39becf4`.
Measured on: `feature/trf-sale-1` @ `6513632d`.

Transfer code is not on the base branch. Every endpoint and line number below refers to that
feature branch. PR #933 (the transfer contract stack) is the base-ward PR; #369 is the older
contract PR and still conflicts on `tests/ci/ci3-baseline.json`.

Spec reference: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`, section **S1.27** at
line 363, rules at 380-394, test IDs at 394; section **S1.23** at line 320 (S1-200..S1-203).

## 1. What the draft covers

The YAML describes **26 operations over 21 paths**, which is the complete route set of the three
transfer route modules on the branch:

| File | Routes | Lines |
| --- | --- | --- |
| `server/transfer-contract-routes.ts` | 6 | 65, 100, 111, 118, 150, 161 |
| `server/transfer-sale-routes.ts` | 4 | 51, 98, 231, 265 |
| `server/transfer-ops-routes.ts` | 16 | 139-510 |

Every operation was matched back to its route declaration with a script (`Router.(get|post|patch|put)`)
so no handler is missing from the document and none is invented. Result: 26 code operations, 26
documented operations, 0 unmatched on either side.

Validation: `uv tool run --from openapi-spec-validator openapi-spec-validator
docs/analysis/openapi/transfer.v1.yaml` answers `OK` (OpenAPI 3.1, so `type: [string, "null"]`,
never `nullable`).

## 2. Clause coverage

Status key: **COVERED** means an endpoint exists and at least one ID-tagged test on the branch
asserts the clause. **PARTIAL** means the endpoint exists but a named part of the clause has no
route. **MISSING** means no endpoint serves the clause.

| ID | Clause (short) | Endpoint(s) | Status | Evidence |
| --- | --- | --- | --- | --- |
| S1-260 | Transfer search and price chain | `POST /api/transfer/search` | COVERED | `transfer-sale-routes.ts:51`; tests `S1-260a..d` |
| S1-261 | Booking: credit, ledger, proforma, voucher, cancellation term of the uploader | `POST /api/transfer/bookings` | PARTIAL | `:98`; tests `S1-261a..j` cover sale, credit, proforma, voucher and idempotency. **No cancel endpoint**, so the stored cancellation term is printed in the documents but never applied to a cancellation |
| S1-262 | Flight added or changed later; audited; missing ones listed | `PATCH /api/transfer/bookings/{id}/flight`, `PATCH /api/transfer-ops/jobs/{id}`, `GET /api/transfer/bookings?flight=missing` | COVERED | `:231`, ops `:328`, `:265`; tests `S1-262a..c` |
| S1-263 | Daily screen: arrival / departure columns, grouped by flight, filters | `GET /api/transfer-ops/board` | COVERED | ops `:289`; test `S1-263` |
| S1-264 | Vehicle, driver, greeter assignment; one flight split over vehicles; capacity excess refused; clash warning | `POST /api/transfer-ops/jobs/{id}/assign`, `GET/POST /api/transfer-ops/vehicles`, `GET/POST /api/transfer-ops/crew` | COVERED | ops `:379`, `:139`, `:147`, `:170`, `:181`; test `S1-264` |
| S1-265 | Pick-up suggestion from the airport-region value; manual value kept; "review" on flight change | `GET/PUT /api/transfer-ops/pickup-times`, `POST /api/transfer-ops/jobs`, `PATCH /api/transfer-ops/jobs/{id}` | COVERED | ops `:200`, `:208`, `:231`, `:328`; tests `S1-265`, `S1-265b..d` |
| S1-266 | Status transitions and no-show, actor and time kept | `POST /api/transfer-ops/jobs/{id}/status`, `GET /api/transfer-ops/jobs/{id}/history` | COVERED | ops `:434`, `:452`; tests `S1-266`, `S1-266b` |
| S1-267 | Driver sheet, hotel pick-up list, greeting signs, daily report downloadable; e-mail notice | 4 `GET /api/transfer-ops/outputs/*.csv` | COVERED | ops `:493`, `:499`, `:505`, `:510`; tests `S1-267`, `S1-267b` |
| S1-268 | DMC without Transfer scope or module is refused; foreign record 404 | gate on every route (`transferScope`, `requireTransferModule`) | COVERED | `transfer-sale.ts:99-120`, ops `:13`, `:30`; tests `S1-268`, `S1-268a..c` |
| S1-269 | Manually opened transfer record | `POST /api/transfer-ops/jobs` | COVERED | ops `:231`; tests `S1-269 a..c` |

Contract side (S1.23):

| ID | Clause (short) | Endpoint(s) | Status | Evidence |
| --- | --- | --- | --- | --- |
| S1-200 | Transfer contract form | `POST /api/admin/transfers/contracts` | PARTIAL | `transfer-contract-routes.ts:65`; tests `S1-200 a/b`. Writes `status='draft'` only and no route ever changes it (see gap G1) |
| S1-201 | Excel upload: preview writes nothing, confirm writes valid rows | `POST /api/transfers/import/preview`, `POST /api/transfers/import/{id}/confirm` | COVERED | `:118`, `:161`; tests `S1-201a..d` |
| S1-202 | Cancellation type and policy chosen by the uploader | same confirm route | COVERED | `:161`; tests `S1-202 a/b` |
| S1-203 | Uploader scope must carry Transfer; foreign contract 404 | `requireTransferScope`, `contractScope` | COVERED | `:29`, `:53`; tests `S1-203a..d` |

Totals: 10 transfer-sale/ops clauses - 9 COVERED, 1 PARTIAL; 4 contract clauses - 3 COVERED,
1 PARTIAL.

## 3. Gaps

Each gap names the clause, what is missing, and what a client sees today. None of these is a bug
in the served routes; they are absent features.

| # | Clause | Gap | What the caller sees today | Suggested owner |
| --- | --- | --- | --- | --- |
| G1 | S1-200, S1-260 | **No publish route.** Nothing sets `transfer_contracts.status` or `transfer_products.status` to `active`; `grep -nE "transfer_contracts SET|transfer_products SET"` over `server/` returns no row. | A contract created by the form or confirmed from Excel stays `draft` forever. `transferOffers` reads `c.status = 'active'` and `p.status = 'active'` (`transfer-sale.ts:141`, `:146`), so `/api/transfer/search` answers `{"offers": []}` for every route. Only tests that insert `status='active'` directly ever see an offer (`trf-sale-1.integration.test.ts:84-86`). |
| G2 | S1-261 | **No agency-side transfer cancel.** No route in `server/transfer-*.ts` accepts a cancel. The hotel cancel path keys on `rate_plan_id`, which a transfer booking does not have. | `cancellation_type` and `cancellation_policy` are stored on the contract and copied onto the booking, and printed in proforma and voucher (`server/proforma.ts:116`, `server/voucher.ts:98`), but no endpoint applies them. A buyer cannot cancel, and no penalty can be computed. | code lane (transfer sale) + contract code lane |
| G3 | S1-261 | **No single transfer booking read.** `GET /api/transfer/bookings` requires a `date` and returns the day's list. | A client that holds a booking id has no route to read that one row; it must know the service date. | code lane (transfer sale) |
| G4 | S1-200, S1-202 | **No contract update, deactivate or delete,** and no product status route. | A wrong price or a retired route can only be fixed by a new contract; nothing can be switched off. | code lane (TR2b contracts) |
| G5 | S1-263 | **No single job read.** `GET /api/transfer-ops/jobs/{id}` does not exist; the job comes back from `PATCH`, `assign` and `status`. | After the board is loaded a client can refresh one row only by calling the board again. | code lane (transfer ops) |
| G6 | S1-264 | **No vehicle or crew update / deactivate.** `active` is read by the list queries but no route writes it, and plate/phone cannot be corrected. | A sold or broken vehicle stays in the assignment picker forever. | code lane (transfer ops) |
| G7 | S1-201 | **No import reject or delete.** A staged preview that is never confirmed stays in `contract_imports` and blocks the same file from being previewed again (`409 DUPLICATE_IMPORT` only checks confirmed rows, so a new preview is allowed, but stale rows accumulate). | Housekeeping only; no functional block. | code lane (TR2b import) |
| G8 | S1-265 | **Region is free text.** `PUT /api/transfer-ops/pickup-times` upper-cases whatever the caller sends, and the job takes the region from `hotels.location` (`transfer-ops-routes.ts:100`). | A typo stores a rule that never matches. There is no list of valid airport-region pairs. | code lane (transfer ops) |
| G9 | S1-264 | **Overlap window is fixed at plus or minus 2 hours** (`transfer-ops-routes.ts:404`) and only vehicle and driver are checked; the greeter is not. | A clash outside 2 hours, or a greeter double-booking, passes without a warning. | code lane (transfer ops) |
| G10 | S1-267 | **Pick-up notice is a fixed English sentence** (`transfer-ops-routes.ts:111`, subject `Transfer pick-up time`) with no locale. | TR/AR/RU guests get English mail, unlike the rest of the document set that already has four-language dictionaries. | i18n / mail lane |
| G11 | S1.27 §8 | **Package check fails open on a missing package.** `transferScope` treats `package_id IS NULL` as `package_ok = true` (`transfer-sale.ts:102-104`), while `server/permissions.ts` treats it as fail-closed. | An agency with no package can still search transfers, unlike every other module. This is a security-relevant inconsistency between two gates. | code review - align the two gates |
| G12 | S1.23 | **Contract publish state has no UI contract.** Because G1 has no route, the operations guide and the DMC panel cannot show "published". | Reporting only; resolves with G1. | resolves with G1 |

## 4. Divergences between spec text and code

Recorded so a reviewer does not have to rediscover them:

1. **Capacity excess.** S1.27 §4 prose says "capacity excess is not saved, a warning is given"
   while the S1-264 test ID says "capacity excess is refused". The code and the test refuse with
   `409 CAPACITY_EXCEEDED` (`transfer-ops-routes.ts:393`). The test ID is the binding one; the
   prose paragraph should be corrected by the spec owner.
2. **Greeter clash.** The spec asks for a warning when "the same vehicle or driver" overlaps; the
   code follows that, and greeters are out of the check on purpose.
3. **Routes.** The spec names three directions in §2: arrival, departure, inter-hotel. The sale
   booking accepts `arrival`, `departure`, `transfer`, while the operations job accepts
   `inter_hotel`. A client must map `transfer` to `inter_hotel` itself; the two enums should be
   one.
4. **Quote life.** `quoteId` is signed with the shared session secret and pins price, route and
   party, but the transfer sale does not add its own TTL; validity comes from the FX freeze and
   the product window that the booking re-checks. This differs from the hotel quote, which has a
   30-minute TTL (`server/quotes.ts:6`).

## 5. Authorisation matrix (from the code)

| Surface | system_admin | back_office | master_agency (DMC) | sub_agency |
| --- | --- | --- | --- | --- |
| Contract form / list / detail | yes, must pass `ownerAgencyId` | yes, must pass `ownerAgencyId` | own contracts | 403 |
| Import preview / list / confirm | yes, must pass `ownerAgencyId` | yes, must pass `ownerAgencyId` | own imports | 403 |
| Transfer search | 403 | 403 | yes (own products) | yes (parent DMC products) |
| Transfer booking / flight | 403 | 403 | yes | yes |
| Ops vehicles / crew / pick-up / board / jobs / outputs | yes, must pass `ownerAgencyId` | yes, must pass `ownerAgencyId` | own operation | 403 |

Source: `managers` (`server/admin-routes.ts:19`), `access` (`transfer-ops-routes.ts:13`),
`roles("sub_agency", "master_agency")` (`transfer-sale-routes.ts:51`, `:98`, `:231`, `:265`),
`importOwnerFor` (`server/contract-import-routes.ts:20`).

## 6. How to verify this document

```bash
# 1. every route is documented and nothing is invented
python3 - <<'PY'
import yaml, re, subprocess
d = yaml.safe_load(open('docs/analysis/openapi/transfer.v1.yaml'))
doc = {(m.upper(), p) for p, v in d['paths'].items() for m in v}
code = set()
for f in ('transfer-contract-routes', 'transfer-sale-routes', 'transfer-ops-routes'):
    src = subprocess.run(['git', 'show', f'origin/feature/trf-sale-1:server/{f}.ts'],
                         capture_output=True, text=True).stdout
    for m, p in re.findall(r'Router\.(post|get|patch|put|delete)\("([^"]+)"', src):
        code.add((m.upper(), p.replace(':id', '{id}').replace(':slug', '{slug}')))
print(len(doc), len(code), sorted(code - doc), sorted(doc - code))
PY

# 2. spec validity
uv tool run --from openapi-spec-validator openapi-spec-validator docs/analysis/openapi/transfer.v1.yaml
```
