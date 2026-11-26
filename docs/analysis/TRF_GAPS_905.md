# Transfer: 7 gaps from #1004, mapped to spec, V1 scope and owner task

Base: `93b06085` (`claude/clever-thompson-awnwcc`); verified again at `a39becf4`, transfer still has
**no code on base** (`git ls-tree -r origin/claude/clever-thompson-awnwcc server | grep -c transfer` = 0).
Code evidence read on the transfer branches: `feature/trf-ops-1` @ `2e2eb448`, merged into
`feature/trf-sale-1` @ `9dd423f7` by PR #943 on 2026-11-26T13:36Z. `server/transfer-sale-routes.ts`
is byte-identical at both heads (`36442d04`) and the cited ops lines were re-read at `2e2eb448`.
Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` (394 lines after #881).

This document answers one question per gap: which spec line asks for it, is it V1, and which task
already owns it. It does not restate the screens; those are in `docs/analysis/UI_TRF_E2E_PLAN.md`
(PR #1004). Proposed spec wordings are posted on issue #1009, not written into the spec file.

## 1. Summary

| # | Gap (as listed in #1004) | Spec line that asks for it | Spec ID | V1 | Owner task |
|---|---|---|---|---|---|
| 1 | Agency / back-office transfer booking list | S1.27 §1 line 368 (sale) + §2 line 372 (bagli rezervasyon); no line says "list" | S1-261, S1-268 | yes | #994 TRF-LIST-1 |
| 2 | Cancel a sold transfer + penalty | S1.27 §1 line 368, §6 line 385, S1.23 line 325 | S1-261, S1-202 | yes | #1005 TRF-CANCEL-1 |
| 3 | Deactivate a transfer contract | S1.23 line 326 ("pazara acabilir"); no deactivate line | S1-254 (product-level), no S1-20x | yes | none |
| 4 | Offer silently dropped when FX is stale | S1.27 §1 line 367 (fiyat zinciri) | S1-260, S1-215 | yes | none |
| 5 | Job lookup by booking id | S1.27 §2 line 372, §1 line 369 (ucus bilgisi) | S1-262 | yes | #1006 TRF-OPS-2 |
| 6 | Pick-up regions are free text | S1.27 §5 line 382 ("her havalimani-bolge cifti") | S1-265 | yes | #1006 TRF-OPS-2 |
| 7 | `back_office` can run ops but cannot sell | S1.27 §8 line 391 (kapsam) + S1.2 department table | S1-268 | yes | #906 UI-TRF-2 (partial) |

Rows 3 and 4 have no owner. They are the two that need a decision before #905/#906 UI work finishes,
because both change what the screen must show.

## 2. Per-gap detail

### Gap 1 - transfer bookings are invisible in both booking lists

**Spec.** S1.27 §1 line 368: *"Rezervasyon: transfer tek basina veya bir otel rezervasyonuna bagli
satilir."* S1.27 §2 line 372 lists *"bagli rezervasyon"* as a job field. Test ID S1-261 covers
"transfer rezervasyonu: kredi, defter, proforma, voucher"; S1-268 covers scope and the 404.
No line names an agency list screen, so the list itself is an implied consequence of S1-261 (a sold
booking must be findable to cancel, voucher or ask for support). That is why a proposal is posted on
the issue instead of a claim that the spec already covers it.

**What the code does today.** The sale writes one `bookings` row with `kind = 'transfer'` and
`hotel_id = NULL` (`feature/trf-sale-1:server/transfer-sale-routes.ts:172-178`). Both existing
booking lists inner-join hotels:

- sub-agency: `FROM bookings b JOIN hotels h ON h.id = b.hotel_id`
  (`server/app.ts:996-998`, `GET /api/agency/bookings`);
- back office: `FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ...`
  (`server/app.ts:1150`, `GET /api/backoffice/bookings`).

An inner join on a NULL `hotel_id` drops the row. So a sold transfer is **not** merely unlabelled, it
is absent from both lists, and the 500-row cap (`LIMIT 500`) hides the loss further because nothing
in the payload says a row is missing. This refines #1004, which said the agency list "shows rows via
`bookings.kind='transfer'`": it does not.

A dedicated endpoint does exist on the sale branch: `GET /api/transfer/bookings`
(`transfer-sale-routes.ts:265`, roles `sub_agency` + `master_agency`). There is no `web/` caller, and
no back-office equivalent.

**Owner.** #994 TRF-LIST-1 ("transfer bookings in the agency and back-office booking lists",
S1-261 + S1-268). The correct fix is a LEFT JOIN plus `kind` and transfer fields in both queries, not
a second screen.

### Gap 2 - no way to cancel a sold transfer

**Spec.** S1.27 §1 line 368 says the cancellation condition comes from the uploader; §6 line 385:
*"No-show ve iptalin ucret etkisi fiyati yukleyenin kosuluna goredir (S1.23)"*; S1.23 line 325 fixes
the cancellation types (`tam no-show` / `iptal edilebilir` / `kismen iptal edilebilir`). Test ID
S1-261 repeats *"iptal kosulu yukleyenin kosuluyla"*, S1-202 the same rule at contract level.

**What the code does today.** `transfer-sale-routes.ts` has four write routes (search, create
booking, flight patch, list) and no cancel path: `grep -ni cancel` returns only the stored
`cancellation_type` / `cancellation_policy` columns (`:80`, `:91`, `:183`, `:190`). The ops route
`POST /api/transfer-ops/jobs/:id/status` (`transfer-ops-routes.ts:434`) can set `iptal`, but that is
the operations job, not the sale: it does not price the penalty nor touch credit, ledger or proforma.
The hotel equivalent that does is `GET/POST /api/bookings/:id/cancel-quote` and the cancel route in
`server/cancel-penalty-routes.ts:28` - transfer needs the same shape.

**Owner.** #1005 TRF-CANCEL-1 (jarvis-l2 lane): "cancel a sold transfer with the uploader's terms; ops
job follows (S1-261, S1.27 §6)". Correctly scoped; nothing to add here except the penalty parity.

### Gap 3 - a transfer contract cannot be deactivated

**Spec.** S1.23 line 326: *"DMC transfer yukleyebilir ve pazara acabilir"* plus S1.8 market rules.
S1-254 (line 361) states the product-level rule: *"DMC pazara acar / pasife alir, pasifte yeni satis
yok, mevcut rezervasyon korunur"*. There is no transfer-contract deactivate rule and no `S1-20x` ID
for it. Read strictly, S1-254 is about products, and transfer contracts are the product container, so
the behaviour is required by analogy only.

**What the code does today.** `server/transfer-contract-routes.ts` exposes create (`:65`), list
(`:100`), read (`:111`), import preview (`:118`), import list (`:150`) and import confirm (`:161`).
There is no `PATCH` and no `DELETE`. Once a contract is imported and selling, the only lever is a
database write. `managers` (from `server/admin-routes.ts`) guards every route, so the operator and a
DMC both reach it.

**Owner.** None. Recommendation: one `PATCH /api/admin/transfers/contracts/:id` with
`{ active: false }` that keeps existing bookings and removes the products from search, matching
S1-254. Needs a decision on whether the DMC or only the operator may deactivate.

### Gap 4 - a stale FX rate silently removes a currency's offers

**Spec.** S1.27 §1 line 367 requires the transfer price chain and markup to follow the hotel rules;
S1-260 is *"transfer arama ve fiyat zinciri"*. S1-215 (line 339) sets a first-results target, which a
silent empty answer meets while returning nothing useful. No line asks for a silent drop; the honest
reading is that the price chain must be correct or say why it is not.

**What the code does today.**
`transfer-sale-routes.ts:68-70`:

```
const fxRates = await loadCachedFreshRates(pool);
const fxRate = fxRates.get(currency);
...
if (!fxRate) return [];      // :70
```

A contract in a currency with no fresh rate contributes zero offers and no error, no warning and no
trace. The user sees "no results" for a route that exists. Hotel search has the same class of
problem, but there the empty list is at least a single-currency context.

**Owner.** None. Recommendation: return the search with a `warnings: [{ currency, code:
"FX_RATE_UNAVAILABLE" }]` block, or answer `409 FX_RATE_UNAVAILABLE` when every contract was
dropped. Do not fix by widening the FX cache TTL (that is a pricing-correctness decision).

### Gap 5 - the ops board cannot find a job by its booking id

**Spec.** S1.27 §2 line 372 lists *"bagli rezervasyon"* among the job fields; S1.27 §1 line 369 says
a transfer with missing flight data must appear separately as *"ucus bilgisi bekleniyor"*. S1-262 is
the matching test ID. A support call starts with a booking number, so lookup by booking is the
implied path.

**What the code does today.** `booking_id` is stored (`transfer-ops-routes.ts:272`) and used for the
mail lookup (`:111`), but the board accepts only `date`, `airport`, `region`, `hotel`, `type`,
`status`, `unassigned` (`:294-300`). There is no `bookingId` filter, and no second route that takes a
booking id. A support agent must guess the service date first.

**Owner.** #1006 TRF-OPS-2 ("job lookup by booking, region list, missing-flight list"). Covered.

### Gap 6 - regions are free text in three places

**Spec.** S1.27 §5 line 382: *"Her havalimani-bolge cifti icin 'ucustan kac dakika once otelden
alinir' degeri tanimlanir."* §3 line 375 makes `bolge` a board filter. S1-265 tests the suggestion
and the manual override. A free-text region cannot satisfy a per-pair table for long.

**What the code does today.** Three writers accept arbitrary text: `PUT
/api/transfer-ops/pickup-times` (`:212`, `text(body.region, 80).toUpperCase()`), manual job creation
(`:260`), and the hotel-derived fallback `upper(btrim(location))` from `hotels.location` (`:100-102`).
The board filter is an exact match on the same upper-cased text (`:296`). One typo therefore creates a
second region: its pickup times never apply, and the board filter shows half the jobs.

**Owner.** #1006 TRF-OPS-2 ("region list"). Covered. Note the fix must also map existing free-text
rows, and the hotel fallback should read a region column rather than `location`.

### Gap 7 - `back_office` runs operations but cannot sell

**Spec.** S1.27 §8 line 391: a DMC without transfer scope/module does not see the menu, search or API.
S1.2's department table puts Transfer sales under Distribution & Pricing and transfer operations under
Operations. S1-268 tests the scope rule.

**What the code does today.** Split by role, not by department:

- sale: `roles("sub_agency", "master_agency")` on search (`:51`), create booking (`:98`), flight
  patch (`:231`) and list (`:265`);
- ops: `const access = [authenticate, roles("system_admin", "back_office", "master_agency")]` (`:13`).

So an operator-side `back_office` user can open the ops board, assign vehicles and close jobs, but
gets `403 FORBIDDEN` the moment a guest asks about a price or a booking. That is defensible (sales are
commercial), but it is not written anywhere the panel can follow, and the menu cannot be built from
the route roles alone.

**Owner.** #906 UI-TRF-2 builds the operations panel and #905 UI-TRF-1 the sale tab. Neither task
states the menu rule. Recommendation: one line in S1.27 §8 - "Transfer sales is visible to
`master_agency` and `sub_agency` users; operations to operator operations staff and to the DMC's own
users; a user who has only operations sees the panel without the search tab" - then the menu can be
driven by the same scope check.

## 3. Order of work

1. #994 (list) and #1005 (cancel) first: both are corrections to a sale that already ships. #994 is a
   query change plus two payload fields; #1005 unblocks the agency cancel button.
2. #1006 (lookup, region list, missing flight) next: it makes the ops panel usable during a support
   call and fixes the pickup-time table.
3. Decisions needed before #905/#906 finish: deactivate (gap 3) and the `back_office` menu rule
   (gap 7). Gap 4 needs no decision but should not be closed as "no results is fine".
4. #905/#906 (Claude-PC lane) can start on the screens now; the two decisions affect menu rules and
   one button, not the layout.

## 4. Evidence index

| Claim | Where |
|---|---|
| No transfer code on base | `git ls-tree -r origin/claude/clever-thompson-awnwcc server \| grep -c transfer` = 0 |
| Transfer sale writes `kind='transfer'`, `hotel_id=NULL` | `feature/trf-sale-1:server/transfer-sale-routes.ts:172-178` |
| Agency list inner-joins hotels | `server/app.ts:996-998` |
| Back-office list inner-joins hotels | `server/app.ts:1150` |
| Dedicated list exists, no caller | `transfer-sale-routes.ts:265`, `grep -rn "/api/transfer/bookings" web/` = 0 |
| No transfer cancel route | `grep -niE "cancel\|penalty" transfer-sale-routes.ts` -> policy columns only |
| Hotel penalty route to mirror | `server/cancel-penalty-routes.ts:28` |
| Ops status can set `iptal` | `transfer-ops-routes.ts:434` |
| No contract PATCH/DELETE | `transfer-contract-routes.ts` route list `:65`, `:100`, `:111`, `:118`, `:150`, `:161` |
| Stale FX drops offers | `transfer-sale-routes.ts:68-70` |
| Board filters, no bookingId | `transfer-ops-routes.ts:294-300` |
| Region free text (3 writers) | `transfer-ops-routes.ts:100-102`, `:212`, `:260` |
| Role split sale vs ops | `transfer-sale-routes.ts:51`, `:98`, `:231`, `:265`; `transfer-ops-routes.ts:13` |
| S1.27 rules and test IDs | spec `:363-394`; S1.23 at `:320-328` |

## 5. Out of scope

- Building any of the above: this lane writes analysis documents only.
- Renumbering spec sections. The proposed lines are posted on #1009 for the owner to accept; the spec
  file is not edited here.
- The tur (tour) contract question, which S1.23 line 327 leaves explicitly open, and flight package /
  live tracking, which S1.27 line 364 puts after V1.
