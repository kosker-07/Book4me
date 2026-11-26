# TRF-MENU-RULE — who sees which transfer area (S1.27 §8 x S1.2)

Task: #1043. Lane: SERHAT (analysis only; no server/ or web/ change, no spec file edited).
Base: `claude/clever-thompson-awnwcc` @ `a39becf4` (2026-11-26).
Code read on the transfer branches, because transfer has **0 files on base**:

- `feature/trf-cancel-1` @ `76259b39` (supersets `feature/trf-ops-2` @ `27f00c86`)
- `feature/trf-sale-1` @ `9dd423f7` (line offsets differ by 4 in `transfer-sale-routes.ts`)

Spec lines are from `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` at base (394 lines):
S1.2 department table line 16 (rows 20-27), S1.2b line 45, S1.23 line 320, S1.27 line 363,
§7 outputs line 387, **§8 authority and scope line 390** (text on 391-392), acceptance line 393,
test IDs line 394.

## 1. What the code allows today

`isPlatformWide` = `system_admin` + `back_office` (`server/http.ts:15`). Every transfer router uses
plain `roles(...)`; **no route consults `department_permissions` or `user_permissions`.**

| Transfer area | Route (branch file:line) | Roles allowed | Contract / package gate | Menu entry at base |
| --- | --- | --- | --- | --- |
| Search | `POST /api/transfer/search` (`transfer-sale-routes.ts:55`) | `sub_agency`, `master_agency` | `transferScope` `:66` | none |
| Sale + flight change | `POST /api/transfer/bookings` `:102`, `PATCH /api/transfer/bookings/:id/flight` `:235` | `sub_agency`, `master_agency` | `transferScope` `:104`, `:243` | none |
| Agency booking list | `GET /api/transfer/bookings` `:314` | `sub_agency`, `master_agency` | `transferScope` `:316`; rows scoped `:327-328` (DMC sees its sub-agencies) | none |
| Cancel | `POST /api/transfer/bookings/:id/cancel` `:271` | `sub_agency`, `master_agency` | `transferScope` `:278` | none |
| Ops board + jobs | `transfer-ops-routes.ts` `access` `:13`, routes `:231`, `:289`, `:328`, `:379`, `:434`, `:452` | `system_admin`, `back_office`, `master_agency` | `requireTransferModule` `:29-33` (platform roles bypass) | `soon-transfer` (`web/app.js:118`) |
| Ops outputs (4 CSV) | `:493`, `:499`, `:505`, `:510` | same `access` | same | none (inside the ops screen) |
| Vehicles, crew, pickup times | `:139`, `:147`, `:170`, `:181`, `:200`, `:208` | same `access` | same | none |
| Contract load / import | `transfer-contract-routes.ts` `:65`, `:100`, `:111`, `:118`, `:150`, `:161` | `managers` = `system_admin`, `back_office`, `master_agency` (`admin-routes.ts:19`) | `requireTransferScope` `:23`; owner = own agency, or any agency for platform roles (`:38`) | none |

Menu today: the only transfer string in `web/app.js` is the placeholder `soon-transfer`
`"Transfer · Yakında"` (`:118`), listed in the operator Operations group (`:135`) and the DMC
Operations group (`:145`), mapped to module `transfer` (`:156`). No transfer screen, tab or route
exists for any role, and neither transfer branch adds a `web/` file.

Sub-agency view of its own transfer bookings exists only through the sale route above; the general
agency list `GET /api/agency/bookings` (`server/app.ts:992` at base) joins `hotels` and selects no
`kind`, so a transfer row (hotel_id NULL) cannot appear there.

## 2. What the spec says

- **§8 (line 391-392):** "Sözleşmesinde Transfer kapsamı ve paketinde transfer modülü olmayan DMC
  transfer menüsünü, aramayı ve API'yi göremez (S1.5, S1.6). Her taraf yalnız kendi transfer
  operasyonunu görür; yabancı kayıt 404 döner (S1.1)." So the gate is **contract scope + package
  module**, and the visibility rule is *own data only, foreign id = 404*.
- **S1.2 (line 23, Operations):** "Uçuş saatleriyle transferler (uçuş takibi uyarıları, S1.17 F4)".
  Transfer appears in the spec **only** in the Operations row: the Distribution & Pricing row
  (line 22) lists marketplace distribution, visibility rules, margins, currency price chain and
  price benchmark - no transfer sales.
- **S1.2b point 4 (line 51):** an unauthorised department's screen is hidden **and its API call is
  rejected**; S1-018 pins it: "yetkisiz departman API çağrısı reddedilir, yabancı kayıt 404
  eşdeğerliği korunur".
- **S1-268 (line 394):** the DMC without transfer scope or module cannot reach it; foreign record 404.

## 3. Mismatches

1. **No department gate on any transfer route.** Every handler is `roles(...)` only, so a
   `back_office` user outside Operations reaches the ops board, the outputs and contract loading.
   S1.2b point 4 / S1-018 require the API to refuse it. Platform roles bypass even the module check
   (`transfer-ops-routes.ts:30`), which is correct for the operator but not a substitute for the
   department check.
2. **Operator cannot sell, and cannot cancel a transfer.** Search, sale, list and cancel allow only
   `sub_agency` + `master_agency`; an operator session (`system_admin`, `back_office`) gets
   `403 FORBIDDEN`. §8 does not assign selling to the operator either, so the code follows §8 - but
   then §8 should say so explicitly, because S1.2 gives Operations the transfer screen and the
   operator desk will read that as "we can book for a customer".
3. **Transfer cancel is wider than hotel cancel.** `POST /api/transfer/bookings/:id/cancel` allows
   `sub_agency` + `master_agency`, while the hotel equivalent `POST /api/agency/bookings/:id/cancel`
   (`server/app.ts:1109`) allows `sub_agency` only. So a DMC can cancel its sub-agency's transfer but
   not its hotel booking. One of the two is wrong; §8 says nothing about who cancels.
4. **Scope check is fail-open in two places.** `transferScope` (`transfer-sale.ts:112`) throws only
   when `contract_services` is **non-empty and lacks** `transfer`; an empty array passes. A missing
   package (`package_id IS NULL`) is treated as `package_ok = true` (`:102-104`). The menu resolver
   (`server/permissions.ts`) is fail-closed, so the API and the menu disagree for an agency with no
   contract services or no package.
5. **Second scope source is not enforced on sale.** `server/transfer-scope.ts` requires `transfer`
   in **both** `agencies.contract_services` and the latest `dmc_contracts.services`; only the
   contract routes and `tests/server/tr2a-transfer-contracts.test.ts` use it. Sale and ops use the
   single-source check, so a DMC whose signed contract version lacks transfer still sells.
6. **Sub-agency transfer visibility is unspecified.** §8's "her taraf yalnız kendi transfer
   operasyonunu görür" can be read as the sub-agency seeing its own transfer booking status and
   pickup time. Today the sub-agency can list and cancel its own transfer bookings but has no ops
   view, and `GET /api/agency/bookings` cannot show transfer rows at all. This is a product decision,
   not a bug.
7. **Menu placement contradicts the task brief.** The brief says transfer sales sit under
   Distribution & Pricing; the spec has transfer only under Operations (S1.2 line 23). Both screens
   are unreachable today (placeholder only), so the decision is free - but it must be written down.

## 4. Proposed spec sentence for S1.27 §8

> **Öneri (TR):** Transfer satış ekranı DMC panelinde kendi satış grubunda, transfer operasyon ekranı
> DMC panelinde ve operatörde Operations grubunda yer alır; satış, liste ve iptal uçları yalnız
> transfer kapsamı ve paket modülü olan DMC ile onun alt acentelerine açıktır, operatör satış yapmaz,
> kapsamı boş sözleşme veya paketsiz DMC hiçbir transfer ucunu kullanamaz, operatörün operasyon
> erişimi S1.2b departman yetkisine tabidir.

EN gloss: the transfer sale screen sits in the DMC panel's own sales group; the transfer operations
screen sits under Operations in both the DMC panel and the operator; sale, list and cancel
endpoints are open only to a DMC with transfer scope and package module and to its sub-agencies;
the operator does not sell; an agency with an empty contract scope or no package is denied every
transfer endpoint; operator access to operations is subject to the S1.2b department permission.

Spec text is written by Claude only; this sentence is a proposal posted on #1043, no spec file was
edited by this task.

## 5. How to re-check

```bash
git show origin/feature/trf-cancel-1:server/transfer-sale-routes.ts | grep -nE "router\.(get|post|patch)\(|roles\("
git show origin/feature/trf-cancel-1:server/transfer-ops-routes.ts | sed -n '13p;29,33p'
git show origin/feature/trf-cancel-1:server/transfer-sale.ts | sed -n '99,116p'
git show origin/claude/clever-thompson-awnwcc:server/app.ts | sed -n '1109p'
git show origin/claude/clever-thompson-awnwcc:docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md | sed -n '22,23p;51p;390,394p'
```

Route line numbers move when a neighbouring route is added; re-read before quoting them in a later
document.
