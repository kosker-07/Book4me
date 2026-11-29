# TRF-SCOPE-CASES - who may search, sell and see a transfer

Task #1111. Docs only, no code and no spec change. Base `a39becf4`; transfer code is measured on
`feature/trf-sale-1` @ `6513632d` (transfer has 0 files on base, `git ls-tree -r origin/<base> server | grep -c transfer` = 0).

Spec anchors (file `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`, 394 lines):

| Clause | Line | What it fixes here |
| --- | --- | --- |
| S1.3 DMC paneli | 60 | menu is filtered by ownership / contract / package / role; a DMC never sees another DMC's inventory |
| S1.6 modules | 105 | module matrix: contract service + package module + department role |
| S1.27 scope rule (8. Yetki ve kapsam) | 390-391 | no Transfer in contract, or no `transfer` in the package -> the DMC cannot see the menu, the search or the API; a foreign record is 404 |
| S1.27 IDs | 394 | S1-260..269; scope is **S1-268**, manual record is S1-269 |

## 1. The two gates that decide a transfer request

Every transfer route answers through one of two guards. They are not the same predicate, and that is
the finding of this document.

**(a) Role gate** - `roles()` in `server/http.ts:17-20`:

```
if (!req.auth || !allowed.includes(req.auth.role)) 403 { error: "FORBIDDEN" }
```

Sale routes use `roles("sub_agency","master_agency")`:
`POST /api/transfer/search` (`server/transfer-sale-routes.ts:51`) and
`POST /api/transfer/bookings` (`:98`). Ops routes use
`[authenticate, roles("system_admin","back_office","master_agency")]` (`server/transfer-ops-routes.ts:13`).

**(b) Module gate** - `transferScope()` in `server/transfer-sale.ts:99-119`, read from `agencies` by id:

```sql
CASE WHEN a.package_id IS NULL THEN true
     ELSE coalesce((SELECT pm.enabled FROM package_modules pm
                     WHERE pm.package_id = a.package_id AND pm.module = 'transfer'), false) END AS package_ok,
(SELECT t.enabled FROM agency_module_toggles t WHERE t.agency_id = a.id AND t.module = 'transfer') AS toggle
```

```
services   = contract_services (array, stringified)
toggleOff  = toggle === false          -- a missing row is OPEN
if (!package_ok || toggleOff || (services.length > 0 && !services.includes("transfer")))
   403 { error: "TRANSFER_MODULE_REQUIRED" }
```

Seller resolution then runs: `sellerAgencyId = type === "sub" ? parent_agency_id : id`, and a missing
parent answers `404 { error: "TRANSFER_SELLER_NOT_FOUND" }` (`:115`). A missing or inactive agency
row answers `403 { error: "AGENCY_CONTEXT_REQUIRED" }` (`:109`).

Ops routes call the same function through `requireTransferModule`, but only for non-platform-wide
roles (`server/transfer-ops-routes.ts:28-31`): `if (isPlatformWide(req.auth!.role)) return;`.

## 2. Divergences from the base permission engine (`server/permissions.ts:57-75`)

The base engine resolves a module from six inputs (`in_contract`, `package_enabled`, `role_allows`,
`user_permission`, `agency_toggle`) and is fail-closed:

```ts
const toggleEnabled = r.agency_toggle ?? !TOGGLE_GATED.includes(r.module);
return r.in_contract && r.package_enabled && roleAllows && toggleEnabled;
```

`MODULES` already contains `transfer` (`server/permissions.ts:7`), so the engine *can* gate it. The
transfer routes do not use it. Five differences follow.

| # | Input | Base engine | `transferScope` | Effect |
| --- | --- | --- | --- | --- |
| D1 | `package_id IS NULL` | `COALESCE(pm.enabled,false)` -> module **off** | `true` -> **open** | an agency with no package sells and books transfers. No migration seeds a `packages` row, so on a fresh database this is the default state (same finding as `PERM_MATRIX.md`, PR #860) |
| D2 | `department_permissions.role_allows` | consulted; seed `073_permission_engine.sql:42-46` gives `sub_agency` only `hotel` + `reservations` -> transfer **denied** | **not consulted** -> allowed | base menu hides Transfer from a sub-agency while the API sells it |
| D3 | `contract_services` empty | `= ANY('{}')` -> in_contract false -> **off** | only blocks when the array is **non-empty** and lacks `transfer` -> **open** | a contract that grants nothing still sells transfers |
| D4 | `user_permissions.allowed = false` | denial wins | **not consulted** | a per-user deny cannot stop a transfer sale |
| D5 | toggle row missing | transfer is not in `TOGGLE_GATED` (`:43`), so missing = open | missing = open | consistent - this one is correct |

D5 is the only input that agrees. The spec text at S1.27 line 390 asks for the base rule ("no contract
scope and no package module -> cannot see the menu, the search or the API"), so D1, D2 and D3 are gaps
against the spec, not a design choice.

## 3. Case table - sale API by role

`S` = `POST /api/transfer/search`, `B` = `POST /api/transfer/bookings`,
`L` = `GET /api/transfer/bookings?date=...`, `F` = `PATCH /api/transfer/bookings/:id/flight`.

| # | Caller | S | B | L | F | Error / note |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | no session | 401 | 401 | 401 | 401 | `AUTH_REQUIRED` from `authenticate` |
| R2 | `sub_agency`, own DMC has transfer | 200 | 200 | 200 | 200 own only | happy path, S1-260a |
| R3 | `master_agency` (the DMC itself) | 200 | 200 | 200 | 200 own only | seller = self, buyer markup 0 (`buyerMarkupFor`, `:123`) |
| R4 | `back_office` (operator) | 403 | 403 | 403 | 403 | `FORBIDDEN` - the operator cannot sell; role gate, before any module check |
| R5 | `system_admin` (operator) | 403 | 403 | 403 | 403 | same as R4; the platform-wide bypass exists only on ops routes |
| R6 | `sub_agency`, foreign booking id | 200 | 200 | 200 | 404 | S1-268c: `PATCH` on another DMC's row is 404, and the row is absent from `L` |

## 4. Case table - agency state (the module gate)

Rows assume a valid session with role `sub_agency` or `master_agency`, i.e. the role gate already passed.

| # | package_id | `transfer` in package | `contract_services` | toggle row | Expected | Covered by |
| --- | --- | --- | --- | --- | --- | --- |
| M1 | set | enabled | `['hotel','transfer']` | none | 200 | S1-260a |
| M2 | set | **disabled** | `['hotel','transfer']` | none | 403 `TRANSFER_MODULE_REQUIRED` | S1-268a (search + sell + list) |
| M3 | set | enabled | `['hotel']` (non-empty, no transfer) | none | 403 `TRANSFER_MODULE_REQUIRED` | S1-268b (search only) |
| M4 | set | enabled | `[]` (empty) | none | 200 - **D3: base engine would say 403** | none |
| M5 | **NULL** | n/a | `[]` | none | 200 - **D1** | none |
| M6 | **NULL** | n/a | `['hotel']` | none | 403 (contract rule fires) | none |
| M7 | set | enabled | `['hotel','transfer']` | **false** | 403 (toggle off wins) | none |
| M8 | set | enabled | `['hotel','transfer']` | true | 200 | implied by S1-260a fixture |
| M9 | any | any | any | any, agency `active=false` | 403 `AGENCY_CONTEXT_REQUIRED` | none |
| M10 | any | any | any | any, `type='sub'`, `parent_agency_id` NULL | 404 `TRANSFER_SELLER_NOT_FOUND` | none |

M9 and M10 are cheap to test: one `UPDATE agencies SET active=false` and one `UPDATE ... SET parent_agency_id=NULL`.

## 5. Case table - operations routes

Ops access is `system_admin`, `back_office`, `master_agency` (`server/transfer-ops-routes.ts:13`), and
`requireTransferModule` (:29-31) skips the module gate for the two platform-wide roles.

| # | Caller | Own DMC has transfer | Result |
| --- | --- | --- | --- |
| O1 | `sub_agency` | - | 403 `FORBIDDEN` (role gate). A sub-agent has no ops screen |
| O2 | `master_agency` | yes | 200 |
| O3 | `master_agency` | **no** | 403 `TRANSFER_MODULE_REQUIRED` |
| O4 | `master_agency`, foreign job id | - | 404 (S1-268 rule, recorded in `TRF_OPS_GUIDE.md` section 9 of PR #1032) |
| O5 | `system_admin` / `back_office` | n/a | 200 on read routes; on writes that need an owner, 400 `OWNER_AGENCY_REQUIRED` unless `ownerAgencyId` is named (`ownerFrom`, `:19-27`) |

O5 is the platform bypass: the operator sees every DMC's operations and must name the tenant it acts
for. It is the one place where "operator has no transfer module" is deliberately ignored.

## 6. What the branch actually tests

`tests/server/trf-sale-1.integration.test.ts` on `feature/trf-sale-1` has three scope tests, all
tagged S1-268:

| Test | Line | Covers |
| --- | --- | --- |
| S1-268a | 467 | M2 - package module off blocks search, sell **and** list, all 403 `TRANSFER_MODULE_REQUIRED` |
| S1-268b | 478 | M3 - contract without `transfer` blocks search (403) |
| S1-268c | 485 | R6 - a foreign booking is 404 on `PATCH` and absent from the list |

`tests/server/transfer-ops.integration.test.ts` covers operation-side behaviour (S1-262..S1-269), but
no test names O3: an ops caller whose own DMC has the module off is refused by `requireTransferModule`.

Missing rows, in the order worth writing them:

1. **M4 + M5** - the two inverted branches. These are the rows that would have caught D1/D3; a test
   that seeds `package_id = NULL` and `contract_services = '{}'` and expects 403 is currently red.
2. **M9** - inactive agency -> 403 `AGENCY_CONTEXT_REQUIRED`.
3. **M10** - sub-agency with no parent -> 404 `TRANSFER_SELLER_NOT_FOUND`.
4. **O3** - ops caller with the module off -> 403.
5. **M7** - toggle false with everything else open -> 403 (D5 says the missing-row case is right, so
   only the explicit `false` row is untested).
6. **R4/R5** - operator on the sale API -> 403. Cheap, and it pins that the bypass stays ops-only.

Proposed IDs for the spec (proposal only, posted on #1111, not edited into the spec file):
S1-268d package-less agency (`package_id NULL`) is refused; S1-268e empty `contract_services` is
refused; S1-268f inactive agency / parent-less sub-agency error codes; S1-268g operator sale call is
`FORBIDDEN`.

## 7. One-line conclusion

The role gate is correct and already tested. The module gate is not the base permission engine: it
opens on `package_id NULL` (D1) and on an empty `contract_services` (D3), and it ignores the
department-role and per-user layers (D2, D4). Either `transferScope` is rewritten on top of
`effectivePermission("transfer", ...)`, or the two inverted `CASE`/`length` branches are fixed and the
role layer is added. Tests M4/M5 are the acceptance rows for that fix.
