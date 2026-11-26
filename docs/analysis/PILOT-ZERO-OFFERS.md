# PILOT-ZERO-OFFERS — why a pilot sub-agency search returns 0 offers, and why the pilot DMC sees no modules

**Status:** analysis, docs only. **Base:** `d7d9b233` (`claude/clever-thompson-awnwcc`).
**Re-anchor:** `onboarding-routes.ts` refs are quoted at base `a39becf4` (2026-11-26); #1000 inserted 40 lines at `:207`, so `:534-556` is `:574-596` today.
**Source:** Claude-PC staging login check #811 / PR #822, results F5 and F6 FAIL.
**Scope:** V1 — hotel search and DMC onboarding. No file outside `docs/analysis/` is touched.
**Companion docs:** `PILOT_DATA_V1.md` (§5, seed prerequisites), `PILOT_ACCEPT.md` (scenarios S01–S08, S10),
`STAGING-QA-1.md` (18-row matrix, access list).

---

## 0. Türkçe özet

Pilot alt acentenin araması **0 teklif** döndürüyor ve pilot DMC hesabı **Product / Reservation / Finance**
menülerini görmüyor. Bu doküman iki sorunu kodun gerçek sırasına göre ayırır: önce oturum kapıları, sonra
görünürlük, sonra aday SQL'i, sonra teklif filtreleri, en sonda fiyat/döviz. Sonuç:

1. **0 teklif bir hata mesajı üretmez.** Sorgu boş küme döndürür ve ekran "Bu koşullarda sonuç bulunamadı."
   yazar (`web/app.js:2235`). Bu yüzden 0 teklif, 15 otelin görünmesiyle aynı anda olabilir: otel listesi
   (`GET /api/agency/hotels`, `server/app.ts:223`) teklif üretmez, sadece yayın/görünürlük zincirini okur.
   Otel listesi dolu + arama boş ise hata **görünürlükten sonraki** 20 koşuldan birindedir (§3).
2. **En güçlü tek şüpheli döviz kuru.** EUR dışı her rate plan, `fx_rates` içinde son 96 saatten taze bir
   satır bulamazsa `eurCents = null` olur ve `chooseWinners()` onu **sessizce** atar
   (`server/pricing.ts:114-116`, `:127`, `server/fx.ts:10-13`). Kur tablosunu yalnızca
   `npm run fx:import-ecb` CLI'ı doldurur (`server/cli/import-ecb-rates.ts:2`). Seed'den sonra bu komut
   çalıştırılmadıysa veya 4 günden eskiyse, TRY/GBP/USD planlı otellerin **tamamı** kaybolur — tarihten ve
   lokasyondan bağımsız olarak. Bu, "Antalya ve boş lokasyon aynı sonucu verdi, 2027-03 ve 2027-06 aynı
   sonucu verdi" tablosunu tek başına açıklar.
3. **İkinci şüpheli sözleşme penceresi.** `hotel_contracts.valid_to` 2026'da bitiyorsa 2027 tarihli iki
   sorgu da boş döner (`server/app.ts:276`). 2026 tarihli bir kontrol sorgusu bunu bir dakikada ayırır.
4. **Üçüncü şüpheli envanter.** `inventory_daily` her gece için satır istemez; her gece satırı **ve**
   `allotment - reserved >= oda sayısı` ister; tek eksik gece teklifi komple düşürür
   (`server/app.ts:280-281`, `HAVING count(*) = nights` `:285`).
5. **DMC menüsü ayrı bir zincirdir.** Modül görünürlüğü `contract_services ∩ package_modules ∩
   department_permissions ∩ user_permissions ∩ agency_module_toggles` kesişimidir
   (`server/permissions.ts:56-75`). Onboarding API'si DMC'yi `contract_services = '{}'` ve `package_id = NULL`
   ile yaratır (`server/migrations/073_permission_engine.sql:7`, `server/onboarding-routes.ts:60-120`) ve
   paket oluşturacak bir `POST` yoktur (`server/admin-routes.ts:664` yalnız GET, `:679` yalnız modül PUT).
   Bu yüzden yeni açılan bir DMC'de menü üç satıra düşer — kod hatası değil, eksik veri.
6. Aşağıda **10 adımlık TR operatör kontrol listesi** (§6) ve **Claude-PC'nin staging'de bakacağı tek
   satırlık kontroller** (§7) var. Hiçbiri şifre/e-posta içermez.

---

## 1. Question and method

Two questions:

- **F5.** Why does a pilot sub-agency search return 0 offers while 15 hotels are active (Antalya, empty
  destination, 2027-03, 2027-06)?
- **F6.** Why does the pilot DMC account show no product, reservation or finance module?

Method: read the product's own elimination order in code and turn each `WHERE`, `JOIN` and `filter()` into
one row with a file:line, the operator-visible symptom and the value the operator must set. Nothing here is
inferred from screenshots: every claim points at a line on base `d7d9b233`.

One structural fact drives the whole analysis. A search is a single `POST /api/agency/searches`
(`server/app.ts:411`) that resolves every candidate and then prices it. There is no partial result, no
server-side location filter and no diagnostic body. A zero-offer response is indistinguishable from a
correctly-empty one, so the operator has to check the gates in order. §8 gives the read-only probes.

---

## 2. What "0 offers" can and cannot be

The panel separates three outcomes, and that separation is the first diagnostic:

| What the user sees | Server signal | Meaning |
|---|---|---|
| "Arama başarısız." + panel-closed screen | `403 DMC_PANEL_CLOSED` (`server/http.ts:137-140`, handled at `web/app.js:527`) | Onboarding gate, not search. §3 rows 5-6. |
| "Arama başarısız." + red toast | any other 4xx/5xx (`web/app.js:2079-2082`) | Request rejected before or during search. |
| **"Bu koşullarda sonuç bulunamadı."** | `200` with `results: []` (`web/app.js:2235`) | Every candidate was eliminated. §3 rows 9-27. |

The reported symptom is the third one: the page renders the search form and the result area, so the session,
the panel gate and the DMC contract window all pass. That already rules out rows 1-6 of §3 and pushes the
fault into visibility, candidate SQL, filters or pricing.

Also worth knowing: the client filters the returned offers by a **substring** of hotel name + location
(`web/app.js:2212-2218`). An empty destination filters nothing. So "empty destination also returns 0" is
not a client-side artefact — the server really sent nothing.

---

## 3. Every condition that removes a hotel or an offer (search)

Ordered as the request executes. Refusals marked **silent** return `200` with fewer offers; the operator
sees only "no results".

### A. Session and gates

| # | Stage | Condition to pass | Code | Failure signal | What the operator must set |
|---|---|---|---|---|---|
| 1 | Role | Caller is `sub_agency` (or `system_admin`) | `server/app.ts:411` `roles("sub_agency","system_admin")` | `403 FORBIDDEN` | Use a sub-agency user for the pilot check |
| 2 | Agency context | Session carries an `agencyId` | `server/app.ts:427`, `server/http.ts:145-146` | `403 AGENCY_CONTEXT_REQUIRED` | User must belong to the sub-agency |
| 3 | Temp password | `users.force_password_change = false` | `server/http.ts:118` | `403 PASSWORD_CHANGE_REQUIRED` | Change the first-login password |
| 4 | Parent DMC active | `agencies.active` of the parent | `server/http.ts:99`, `:126` | `403 PARENT_SUSPENDED` | Reactivate the DMC |
| 5 | Panel open | `dmc_onboarding.panel_open` of the sub's parent DMC | `server/http.ts:96-105`, `:131-140`, `server/migrations/076_dmc_onboarding.sql:21`, `:28-31` | `403 DMC_PANEL_CLOSED` | Two signatures + four approved documents + operator approval (§4.3) |
| 6 | DMC contract in term | today inside one `dmc_contracts` window | `server/http.ts:128-130` | `403 DMC_CONTRACT_OUT_OF_TERM` | Contract window must cover today |
| 7 | Stay input | valid dates, `checkIn >= today`, 1-60 nights, 1-5 rooms, ≥1 adult per room, occupancy arrays | `server/validation.ts:31-49` | `400 VALIDATION_FAILED` | Correct the form. 2027-03 and 2027-06 are legal values |
| 8 | Nationality input | at least one ISO country, count matches guests | `server/app.ts:420-421` | `400 NATIONALITY_REQUIRED` | Fill nationalities |
| 9 | Payment currency | requested currency is allow-listed and active | `server/app.ts:437-438`, `:468-469` | `400 PAYMENT_CURRENCY_NOT_SUPPORTED`, `409 FX_RATE_UNAVAILABLE` | Only when the form sends `paymentCurrency` |

### B. Visibility — does the sub-agency have a sale for this rate plan at all?

`effective_agency_sales(agency)` is a `UNION ALL` of two sources
(`server/migrations/010_distribution_rules.sql:79`). A rate plan is visible if **either** source yields a
row, and the publication source wins the markup.

| # | Stage | Condition to pass | Code | Failure signal | What the operator must set |
|---|---|---|---|---|---|
| 10 | Publication | active `agency_hotel_sales` row for (sub-agency, rate plan) | `010_distribution_rules.sql:80-84` | silent | DMC: "Acenteye yayınla" / `publishAll` (§6 step 9) |
| 11 | Distribution rule | parent is an active `master`, hotel is owned by another agency, **terms valid**, **no publication row for that rate plan**, an active `allow` rule (`buyer_agency_id` NULL or the parent DMC), and no active `deny` rule | `010_distribution_rules.sql:85-100` | silent | Operator: marketplace rule for the seller hotel |
| 12 | No deny override | a `deny` rule beats every `allow` | `010_distribution_rules.sql:52-55` (trigger), resolver `:96-100` | silent | Remove the deny rule |

Row 11 is the reason most pilot hotels are invisible: **a DMC's own hotels are never published by a
distribution rule** (`h.owner_agency_id <> bp.id`), and the sub-agency does not own them either. Own hotels
reach a sub-agency only through an explicit publication (row 10), i.e. the DMC must press
"Yayınla"/"Acenteye yayınla" per rate plan or use `publishAll`.

### C. Candidate SQL — `LOAD_CANDIDATES_SQL` (`server/app.ts:257-286`)

Each join below drops the row. All failures are silent.

| # | Join / predicate | Condition to pass | Code | What the operator must set |
|---|---|---|---|---|
| 13 | `effective_agency_sales($1) s` | a visible sale exists | `server/app.ts:269` | §3-B |
| 14 | `agencies sa ... AND sa.active` | the **sub-agency** row is active | `:270` | Activate the sub-agency |
| 15 | `rate_plans rp ... AND rp.active` | no stop-sale on that rate plan | `:272` (written as `rate_plan.stop_sale`, `server/admin-routes.ts:319`) | Lift the stop-sale |
| 16 | `currencies cur ... AND cur.active` | rate-plan currency is allow-listed and active | `:273`, seed `server/migrations/005_currencies_fx_precision.sql:265-280` | Use EUR/USD/GBP/TRY/… or activate the currency |
| 17 | `contract_rate_plans crp` | the rate plan is attached to a contract | `:274` | Import/create the contract link |
| 18 | `hotel_contracts hc ... hc.status = 'active'` | contract is active (signed/approved) | `:275` | Approve the contract |
| 19 | contract validity window | `valid_from <= checkIn` and `valid_to >= checkOut - 1` | `:276` | Extend `valid_to` to cover 2027-03 / 2027-06 |
| 20 | `rooms r ... AND r.active` | room type active | `:277` | Activate the room |
| 21 | `hotels h ... AND h.status = 'active'` | hotel active | `:278` | Activate the hotel |
| 22 | `agencies oa ... AND oa.active` | the **hotel owner** agency is active | `:279` | Activate the owner DMC |
| 23 | `inventory_daily d` — date range | a row for **every** night of the stay | `:280-281` | Save the calendar for those dates (§6 step 8) |
| 24 | `inventory_daily d` — allotment | `allotment - reserved >= rooms` on every night | `:281` | Raise allotment; a 0-allotment night also fails |
| 25 | `HAVING count(*) = $5` | one surviving night is not enough; the count must equal `nights` | `:285` | Fill every night of the requested stay |

Rows 23-25 are the shape most staging seeds get wrong: a calendar saved for "the next N months" from the
seed date silently produces zero offers for the far season, and a stay that straddles one empty night is
dropped in full even if the other nights are priced.

### D. Per-offer filters (post-SQL)

| # | Filter | Condition to pass | Code | What the operator must set |
|---|---|---|---|---|
| 26 | Occupancy fits the room | every room's adults ≤ `rooms.max_adults`, children ≤ `rooms.max_children` | `server/app.ts:312-313`, applied `:478` | Request a fitting occupancy, or widen the room capacity |
| 27 | Nationality / market rules | contract eligibility: an `exclude` wins over `include`; with an include list the market must be in it | `server/eligibility.ts:54`, applied `server/app.ts:480-483` | Add the market to the contract rules |
| 28 | Minimum stay | `nights >= min` read from the **arrival** night | `server/app.ts:321-327`, applied `:484` | Longer stay |
| 29 | Maximum stay | `nights <= contract.max_stay_nights` (default 21) | `server/app.ts:319`, `:326` | Shorter stay |
| 30 | Release days | `today` to `checkIn` ≥ `release_days` | `server/app.ts:327` | Later arrival |
| 31 | Occupancy-priced nights | if a night carries per-room prices, **every** room must be priced | `server/app.ts:488` | Prices for that occupancy |

### E. Pricing and serialisation

| # | Step | Condition to pass | Code | What the operator must set |
|---|---|---|---|---|
| 32 | EUR normalisation | EUR plan, or a `fx_rates` row with `valid_at` inside the freshness window (default **96 h**, `FX_MAX_AGE_HOURS`) | `server/pricing.ts:114-116`; `server/fx.ts:10-13`; rows loaded `server/fx.ts:37-48` | Run `npm run fx:import-ecb`, or price in EUR |
| 33 | Non-EUR without a rate | `eurCents = null` → **dropped silently** by `chooseWinners()` | `server/pricing.ts:127` | Same as row 32 |
| 34 | One winner per equivalence key | lowest EUR total per (hotel group, room, board, policy, occupancy, dates, nationality) | `server/pricing.ts:124-135` | Informational: a hotel with 5 rate plans shows 1 card per equivalence key |
| 35 | Pagination | page slice after winner selection | `server/app.ts:499`, `:570` | Use "load more" |

Row 32/33 is the only silent elimination that is **currency-wide**: one stale rate deletes every offer of
that currency in every hotel, at every date, for every destination. Nothing else in the pipeline has that
blast radius. It is therefore the first thing to check on staging (§7-E, §7-G).

### F. Not part of search

Credit is a **booking** gate, not a search gate: `server/app.ts:759` and the status set
`draft, awaiting_credit_approval, pending, approved, rejected, cancelled`
(`server/migrations/030_credit_limit_approval.sql:9`). A search never reads `credit_limit_eur`. Do not
"fix" a 0-offer result by raising the credit limit.

---

## 4. DMC menu — which value makes Products / Reservations / Finance appear

### 4.1 Module matrix (`server/permissions.ts`)

A module is on only when **all five** inputs are true (`fromRow()`, `server/permissions.ts:56-63`):

| Input | Source | SQL anchor | Note |
|---|---|---|---|
| `in_contract` | `agencies.contract_services` contains the module | `server/permissions.ts:69`; column default `'{}'` in `server/migrations/073_permission_engine.sql:7` | Nothing sets it except the operator |
| `package_enabled` | `package_modules(package_id, module).enabled` | `:70`; tables `073:20-32` | `agencies.package_id` must be non-null; a null package yields `false` |
| `role_allows` | `department_permissions(role, module)` | `:71`; seed `073:38-46` | `master_agency` seeded with hotel, transfer, flight, tour, finance, reservations, reports — **no `agent`, no `crm`** |
| `user_permission` | `user_permissions.allowed` | `:72`, resolver `:60` | May only narrow; a denial always wins |
| `agency_toggle` | `agency_module_toggles.enabled` | `:73`; table `073:10-16` | Operator per-agency switch |

Resolved fresh on every request (`server/dmc-routes.ts:132-136`, `GET /api/dmc/permissions`), so no logout
is needed after a change.

### 4.2 Menu rendering (`web/app.js`)

`dmcDepartments` (`web/app.js:141-150`) lists eight departments. A department with a route list is shown
when **at least one** of its routes has an enabled module; a department without a route list falls back to
`enabled(departmentId)` (`web/app.js:593-601`).

| Department | Routes | Module needed | Shown when nothing is enabled |
|---|---|---|---|
| Dashboard | — | no entry in `dmcRouteModules` (`:142`) | yes |
| My Products | hotels, contract-import | `hotel` (`:152-153`) | no |
| Reservations | bookings, search | `reservations` (`:154-155`) | no |
| Operations | soon-transfer, soon-tour | `transfer`, `tour` (`:156-157`) | no |
| Finance | finance, dmc-approvals | `finance` (`:158-159`) | no |
| My Sub-agencies | — | no entry (`:146`) | yes |
| Management | account, ai-center | **none** — neither key exists in `dmcRouteModules` (`:147`, `:151-163`) | yes |
| Reports | — | `reports` (`:148` + `:161`) | no |

Two consequences worth stating precisely:

- **Management is never gated.** `account` and `ai-center` have no module mapping, so the item survives an
  empty permission matrix. The separate "AI Center" shortcut (`web/app.js:617`) is added for every DMC as
  well. That is a visibility finding in its own right: a DMC with zero modules can still open both screens.
- **Reports and My Products disappearing is evidence, not noise.** They are the only two gated departments
  whose absence the pilot can observe directly, so "no product / reports menu" already proves
  `modules.hotel` and `modules.reports` are false.

**Derivation for F6:** with `contract_services = '{}'` and `package_id = NULL`, every gated module is false,
so the sidebar reduces to exactly **Dashboard, My Sub-agencies, Management** — the reported shape. `agent`
and `crm` are additionally absent from the `master_agency` seed (`073_permission_engine.sql:38-46`), so a
full package alone would not light up an `agent`-gated item either.

### 4.3 The onboarding trap behind F6

`POST /api/operator/dmcs` (`server/onboarding-routes.ts:60-120`) creates the agency row and the
`dmc_onboarding` row with every gate false and **no** `package_id` / `contract_services` assignment.
`panel_open` can only become true through the approval endpoint, which requires two signatures and four
approved documents (`server/migrations/076_dmc_onboarding.sql:21`, `:28-31`,
`server/onboarding-routes.ts:574-596`).

On the package side the admin API can **read** packages and **set** their module matrix but cannot create a
package: `GET /api/admin/packages` (`server/admin-routes.ts:664`), `PUT /api/admin/packages/:id/modules`
(`:679`), `PUT /api/admin/agencies/:id/modules` (`:697`) — there is no `POST /api/admin/packages` and no
endpoint that writes `agencies.contract_services`. A DMC that was onboarded through the API therefore
needs SQL rows before any module can appear. That is why §6 step 2-4 are SQL steps and not UI steps.

---

## 5. Ranked hypotheses for the reported staging result

The two symptoms are independent. F5 (0 offers) and F6 (no modules) share only one cause: the pilot data
was created through APIs that leave the module matrix and the publication matrix empty.

| # | Hypothesis | Fits "both 2027 dates, both destinations" | One-shot discriminator |
|---|---|---|---|
| H1 | Non-EUR rate plans with missing/stale `fx_rates` (96 h window, CLI-only import) | **Yes** — currency-wide, date-independent | `SELECT currency, valid_at, now()-valid_at FROM fx_rates ORDER BY valid_at;` and compare with `SELECT DISTINCT currency FROM rate_plans WHERE active;` (§7-G) |
| H2 | `hotel_contracts.valid_to` ends before 2027-03 | Yes, if every contract shares the same window | `SELECT status, valid_from, valid_to, count(*) FROM hotel_contracts GROUP BY 1,2,3;` (§7-E) |
| H3 | `inventory_daily` has no rows for 2027-03 / 2027-06 (calendar saved with a short horizon) | Yes | `SELECT min(stay_date), max(stay_date), count(DISTINCT stay_date) FROM inventory_daily;` (§7-F) |
| H4 | Allotment 0 or fully reserved on those nights | Yes | `SELECT stay_date, allotment, reserved FROM inventory_daily WHERE stay_date BETWEEN '2027-03-01' AND '2027-03-31' LIMIT 20;` |
| H5 | Nothing published to the pilot sub-agency (`publishAll` skipped plans without terms) | Yes, but then `/api/agency/hotels` should also be empty | `SELECT count(*) FROM agency_hotel_sales WHERE agency_id = '<sub>';` + `selected.published`/`skippedNoTerms` from the publish call (§7-D) |
| H6 | Nationality rule excludes the searched market (default `TR`) | Yes | `SELECT rule_type, country_code, market_group_id FROM contract_nationality_rules;`; retry with a market that is explicitly included |
| H7 | Occupancy / min-max-stay mismatch (e.g. 2 adults + 1 child, 2 nights, `min_stay = 3`) | Yes | retry with 1 room, 2 adults, 0 children, 7 nights; compare `rooms.max_adults/max_children` and arrival `min`/`rel` |
| H8 | Panel closed (`403 DMC_PANEL_CLOSED`) | — | **Ruled out** by the symptom: the page shows "no results", not the panel-closed screen (`web/app.js:527`) |

H1 is ranked first because it is the only cause that deletes offers **without touching the 15 hotels the
pilot can still list**. The hotel list (`GET /api/agency/hotels`, `server/app.ts:223-235`) joins only
`effective_agency_sales` + active hotel — no contract window, no terms, no inventory, no currency, no FX. So
"15 hotels visible, 0 offers" is exactly the signature of a failure **after** visibility, and H1/H2/H3 are
the three date-and-currency-wide candidates there.

H5 deserves one note: if the "15 hotels" the pilot sees come from the DMC admin list instead of
`/api/agency/hotels`, then H5 is back in play. §7 asks for both endpoints so the two counts can be
compared.

---

## 6. Operator checklist (TR) — one hotel, one sub-agency, offers on screen

Run in order; each step names the check that proves it. No credentials in this file: use the pilot accounts
listed in `PILOT_DATA_V1.md` §5.7.

1. **Panel açık mı?** Pilot DMC için `dmc_onboarding` satırında `contract_signed_bed4book`,
   `contract_signed_dmc`, `documents_approved >= 4`, `admin_approved`, `panel_open` hepsi `true` olmalı.
   Değilse iki imza + dört doküman + operatör onayı tamamlanır (`POST /api/operator/dmcs/:id/approve`).
   *Kanıt:* DMC girişinde 403 `DMC_PANEL_CLOSED` almamak.
2. **Paket var mı?** `packages` içinde pilot paketi, `package_modules` içinde `hotel`, `reservations`,
   `finance` = `true`, ve `agencies.package_id` bu paketi gösteriyor. *Kanıt:*
   `GET /api/dmc/permissions` yanıtında `modules.hotel = true`.
3. **Sözleşme kapsamı dolu mu?** `agencies.contract_services` en az `{hotel,reservations,finance}`
   içermeli. *Kanıt:* aynı yanıtta `modules` nesnesi.
4. **Rol şablonu yetiyor mu?** `department_permissions` içinde `master_agency` için ilgili modüller var mı
   (seed'de `agent` ve `crm` yok). Gerekiyorsa satır eklenir. *Kanıt:* `modules.agent` yalnızca bu satır
   varsa `true` olur.
5. **Otel sözleşmesi yürürlükte mi?** `hotel_contracts.status = 'active'` ve `valid_from <= giriş`,
   `valid_to >= çıkış - 1` (2027-03 ve 2027-06 için pencereyi kapsamalı). *Kanıt:* §7-E sorgusu.
6. **Rate plan ve oda açık mı?** `rate_plans.active = true` (stop-sale kapalı), `rooms.active = true`,
   `rate_plans.currency` aktif bir para birimi. *Kanıt:* aday SQL'i (§8) satır döndürüyor mu.
7. **Şartlar dolu mu?** `rate_plans.cancellation_policy` ve `payment_terms` dolu olmalı; boşsa yayın
   reddedilir (`409 RATE_PLAN_TERMS_REQUIRED`, `server/admin-routes.ts:538-543`) ve `publishAll` o planı
   `skippedNoTerms` olarak atlar (`server/dmc-routes.ts:118-121`).
8. **Takvim her gece için dolu mu?** Seçilen tarih aralığında her gece için `inventory_daily` satırı ve
   `allotment - reserved >= oda sayısı`. Tek boş gece teklifi komple düşürür. *Kanıt:* §7-F sorgusu
   `count(DISTINCT stay_date)` = gece sayısı.
9. **Yayın yapıldı mı?** DMC panelinde "Acenteye yayınla" ya da
   `PUT /api/dmc/subagencies/:id/markup {"publishAll":true,"markupPercent":<n>}`. Yanıtta `published > 0`
   ve `skippedNoTerms = 0` olmalı. Alternatif: `POST /api/admin/publications` ile tek tek rate plan.
   *Kanıt:* `SELECT count(*) FROM agency_hotel_sales WHERE agency_id='<sub>';` > 0.
10. **Döviz taze mi?** EUR dışı plan varsa `npm run fx:import-ecb` çalıştırılır (ECB + `POST
    /api/admin/fx-rates` ile ek para birimleri) ve `fx_rates.valid_at` son 96 saat içinde olmalı.
    *Kanıt:* alt acente girişinde `POST /api/agency/searches` → `results` uzunluğu > 0.

Sıra önemli: 1-4 menüyü, 5-10 teklifi açar. 10. adım yeşile dönmeden 9. adımı tekrar etmek zaman kaybıdır;
önce `GET /api/agency/hotels` ile görünürlüğü doğrula, sonra aramayı.

---

## 7. What Claude-PC must check on staging (one line each)

Each line is one API call or one read-only SQL statement. Together they separate H1-H7 without a server
change.

- **A.** DMC login → `GET /api/dmc/permissions`: record `modules` and `effective`. An empty
  `effective` proves F6 and points at §4.1 row 1 or 2.
- **B.** `SELECT contract_signed_bed4book, contract_signed_dmc, documents_approved, admin_approved,
  panel_open FROM dmc_onboarding WHERE agency_id = '<dmc>';`
- **C.** `SELECT contract_services, package_id FROM agencies WHERE id = '<dmc>';` and
  `SELECT module, enabled FROM package_modules WHERE package_id = '<pkg>';`
- **D.** `SELECT count(*) FROM agency_hotel_sales WHERE agency_id = '<sub>';` — 0 means nothing was
  published (H5).
- **E.** `SELECT status, valid_from, valid_to, count(*) FROM hotel_contracts GROUP BY 1,2,3;` — a
  `valid_to` before 2027 means H2.
- **F.** `SELECT min(stay_date), max(stay_date), count(DISTINCT stay_date) FROM inventory_daily;`
  and `SELECT count(DISTINCT stay_date) FROM inventory_daily WHERE stay_date >= '2027-03-01' AND
  stay_date < '2027-04-01';` — 0 means H3.
- **G.** `SELECT currency, valid_at, now() - valid_at AS age FROM fx_rates ORDER BY valid_at;` next to
  `SELECT currency, count(*) FROM rate_plans WHERE active GROUP BY 1;` — a non-EUR plan with no fresh row
  means H1.
- **H.** `DATABASE_URL=... npx tsx infra/scripts/explain-candidates.ts <sub-uuid> 2027-03-10 2027-03-13 1`
  — `EXPLAIN ANALYZE` of the exact candidate SQL; each node's `actual rows` shows where rows die
  (`inventory_daily`, `hotel_contracts`, `effective_agency_sales`).
- **I.** Sub-agency login → `POST /api/agency/searches` with a **2026** date and the same hotel set. 2026
  gives offers → H2/H3 (date-bounded). 2026 also gives 0 → H1/H5 (date-independent).
- **J.** Sub-agency login → `GET /api/agency/hotels`: count the items. 15 here plus 0 offers confirms the
  fault is after visibility (§5).

---

## 8. Read-only probes

Candidate count for one agency and stay, with the exact product SQL (`server/app.ts:289-293`):

```sql
-- params: agency uuid, check-in, check-out, rooms, nights
-- paste LOAD_CANDIDATES_SQL from server/app.ts:257 and run it read-only
```

Cheaper: the shipped diagnostic, which runs the same text with `EXPLAIN (ANALYZE, BUFFERS)`:

```bash
DATABASE_URL=... npx tsx infra/scripts/explain-candidates.ts <agency-uuid> 2027-03-10 2027-03-13 1
```

Per-gate probes, in the order the pipeline eliminates:

```sql
-- visibility
SELECT source, count(*) FROM effective_agency_sales('<agency>') WHERE active GROUP BY 1;
-- calendar coverage for the stay
SELECT count(*) AS nights_present, min(allotment - reserved) AS min_free
  FROM inventory_daily d JOIN rooms r ON r.id = (SELECT room_id FROM rate_plans WHERE id = d.rate_plan_id)
 WHERE d.stay_date >= '2027-03-10' AND d.stay_date < '2027-03-13' AND d.allotment - d.reserved >= 1;
-- currency of the visible plans
SELECT rp.currency, count(*) FROM rate_plans rp
  JOIN agency_hotel_sales s ON s.rate_plan_id = rp.id AND s.agency_id = '<agency>' AND s.active
 GROUP BY 1;
-- fx freshness
SELECT currency, valid_at FROM fx_rates ORDER BY valid_at;
```

Interpretation rule: the first probe that returns 0 (or a stale date) is the failing gate. Do not fix two
gates at once — the report then cannot say which one mattered.

---

## 9. Evidence table

| Claim | Anchor |
|---|---|
| Search is one POST that returns no diagnostics | `server/app.ts:411-500`, `:570` |
| Empty result renders as "Bu koşullarda sonuç bulunamadı." | `web/app.js:2235` |
| Panel-closed is a distinct screen | `server/http.ts:131-140`, `web/app.js:527` |
| Hotel list needs visibility only | `server/app.ts:223-235` |
| Visibility = publication ∪ distribution rule | `server/migrations/010_distribution_rules.sql:79-100` |
| Own hotels need an explicit publication | `010_distribution_rules.sql:89` (`h.owner_agency_id <> bp.id`) |
| Twelve candidate joins, all silent | `server/app.ts:269-285` |
| Every night required | `server/app.ts:280-281`, `:285` |
| Occupancy / nationality / stay filters | `server/app.ts:312-327`, `:478-493` |
| Non-EUR without a fresh rate is dropped | `server/pricing.ts:114-116`, `:127`, `server/fx.ts:10-13` |
| FX is CLI-imported | `server/cli/import-ecb-rates.ts:2` |
| Module = 5-way intersection | `server/permissions.ts:56-75`, `073_permission_engine.sql:7-46` |
| Menu filtered per module | `web/app.js:141-163`, `:594-603` |
| Onboarding leaves modules empty | `server/onboarding-routes.ts:60-120`, `073:7` |
| No package create endpoint | `server/admin-routes.ts:664`, `:679`, `:697` |
| Publication requires terms | `server/admin-routes.ts:538-543`, `server/dmc-routes.ts:118-121` |
| Credit is booking-only | `server/app.ts:759`, `030_credit_limit_approval.sql:9` |
| Diagnostic script exists | `infra/scripts/explain-candidates.ts:1-30` |

Existing tests that encode parts of this pipeline:
`tests/server/marketplace-price-chain.integration.test.ts` (`openMarketplace()`, `:73`),
`tests/server/query-log.test.ts` (`publishOneRoom()`, `:78`),
`tests/server/occupancy-booking.integration.test.ts` (S1-213 max stay),
`tests/e2e/packages-search.e2e.mjs` (S1-160a-d, searchable world),
`tests/server/dmc-gates.integration.test.ts` (panel gate),
`tests/server/f2-package-matrix.integration.test.ts` (module matrix).

---

## 10. Limits of this document

- No staging login was used, so every hypothesis in §5 is stated with a discriminator, not as a finding.
  The report says "check this", never "this is broken".
- The 15 hotels and the four search combinations come from #811, not from a measured staging run.
- `fx_rates` freshness is 96 h by default (`FX_MAX_AGE_HOURS`) and the import is a CLI step, so a staging
  environment that was seeded once and left running will fail H1 **by design** after four days. If that is
  what §7-G shows, the product gap is "no scheduled import", not a data-entry mistake, and it belongs in
  `PILOT_DATA_V1.md` §5 rather than in a server patch.
- F6 has a code-level cause as well as a data-level one: the module matrix cannot be completed through the
  API alone (no `POST /api/admin/packages`, no writer for `agencies.contract_services`). That is an
  operator-tool gap; it is recorded here and not fixed, because this lane is docs-only.
