# S1-090 / S1-095 coverage map

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.9
(lines 111 Operations, 115 Finance/HR, 120–121 acceptance + Test IDs)

Task: issue #655. Branch `test/s1-090-095-times-hr-params`.
Lane: offline demo (`src/`) + tests. `server/` and `web/` are read only.

Branch search used: `git log --all -S"S1-090" -- tests/` and
`git log --all -S"S1-095" -- tests/` — both empty, so no open PR branch
adds tests for these IDs.

## Clause split

S1-090: "Transfer ve güzergâhlarda uçuş varış/kalkış saatleri"
(flights' arrival/departure times on transfers and routes)

- 090-a Transfer records hold flight arrival and departure times.
- 090-b Route ("güzergâh") records hold the same two times.
- 090-c Operations can enter/edit both times.
- 090-d Planned transfers display the times.

S1-095: "Ülkeye göre hesap planı ve vergi/sosyal güvenlik oranları
parametreyle tanımlanır; Türkiye varsayılandır. HR giderler, maaş,
sosyal güvenlik ve primleri kapsar; varsayılan kapalı, operatör DMC
bazında açar, DMC yalnız kendi şirketini görür."

- 095-a HR covers expenses, salary, social security and premiums.
- 095-b HR is off by default and the operator opens it per DMC.
- 095-c A DMC sees only its own company.
- 095-d Chart of accounts is per country and is a parameter.
- 095-e Tax and social-security rates are per country and are parameters.
- 095-f Türkiye is the default country.

## Clause → code → test

| Clause | Implementation | Test |
|---|---|---|
| 090-a | IMPLEMENTED. `PD.addTf` stores `dep`/`arr` (`SS:DD`) on every transfer row, `src/domain/product.js`; seeded rows carry times in `src/domain/seed.js`. | `tests/s1-090-095.js` 090-a |
| 090-b | IMPLEMENTED. `allIl` route rows go through the same `PD.addTf(..., tm)` path. | `tests/s1-090-095.js` 090-b |
| 090-c | IMPLEMENTED. `PD.setTfTimes(id, dep, arr)` validates `SS:DD` and rejects a bad pair without writing; ops form has dep/arr inputs (`src/ui/v-ops.js`). | `tests/s1-090-095.js` 090-c |
| 090-d | IMPLEMENTED. `PD.tfTimeText(x)` renders `dep–arr` and the transfer table shows it. | `tests/s1-090-095.js` 090-d |
| 095-a | IMPLEMENTED. Expense groups `src/updates/u002d-finance.js:15-17`; salaries and employer cost `:30-35`; SGK screen `src/updates/u016-hr-ui.js:15-33`. | `tests/s1-090-095.js` 095-a, `tests/u002-yama1.js:43-46` |
| 095-b | IMPLEMENTED. Module key `hr`, gate `msl/mbn/xsg/xprs` — `u010b:52-55`, `u016:66-70`; default only DMC 1 open. | `tests/s1-090-095.js` 095-b |
| 095-c | IMPLEMENTED. Tenant guard `FN.mine` (`u002d-finance.js:9`), `FN.staff(tid)` `:78`; HR screen gate uses `B4M.ctx.dmc`. | `tests/s1-090-095.js` 095-c |
| 095-d | IMPLEMENTED. `Y1.countryPlan(cc)` supplies per-country account codes; `FN.codeFor(tid, cat)` reads the company's country. | `tests/s1-090-095.js` 095-d |
| 095-e | IMPLEMENTED. `Y1.countryRate(cc, key)` merges base ← TR ← country; `FN.erRate(tid)` drives employer cost. TR still falls back to the global `Y1.setPrm` values. | `tests/s1-090-095.js` 095-e, `tests/u002-yama1.js:43-46` |
| 095-f | IMPLEMENTED. `Y1.country(tid)` defaults to `TR`; `Y1.setCountry(cc, o)` validates a 2-letter code and plan codes. | `tests/s1-090-095.js` 095-f |

## Status

All ten clauses are implemented and pinned by `tests/s1-090-095.js`
(11 assertions, 5 S1-090 + 6 S1-095, 0 remaining).

Red baseline on `8d86084`: 3 geçti / 8 kaldı. The five S1-090 cases and three
S1-095 country cases failed for the right reason (missing time fields, missing
country plan, global-only rates).

## Mutation (step 4)

Six defects were injected one at a time into `src/` and the suite was re-run.
Every one of them turned the expected test red (local, 2026-11-25):

| Geçici hata | Dosya | Kırmızı test |
|---|---|---|
| `addTf` transfer satırına dep/arr yazmaz | `src/domain/product.js` | 090-a, 090-b |
| `PD.tfOK` her değeri kabul eder | `src/domain/product.js` | 090-c |
| `PD.tfTimeText` her zaman "—" | `src/domain/product.js` | 090-d |
| `Y1.countryPlan` ülke planını yok sayar | `src/updates/u002b-core.js` | 095-d |
| `Y1.countryRate` ülke oranını yok sayar | `src/updates/u002b-core.js` | 095-e |
| `Y1.country` varsayılanı TR değil | `src/updates/u002b-core.js` | 095-f |

No M-ID is registered for these six defects (decision, issue #655, 2026-11-24T22:27Z).
The CI-3 harness (`infra/scripts/mutation-check.mjs`) loads `infra/mutations/M<nn>.mjs`
and always runs `npm run test:server`. Demo-lane files under `src/` are only covered
by `tests/*.js` (`node tests/s1-090-095.js`), which no workflow runs, so registering
them would report KAÇTI and turn the nightly sweep red. The harness is not extended
in this task either (T4: no further relaxation without the owner). `M164`–`M169`
stay unused; a separate follow-up is needed for a demo-lane mutation job if the
owner wants one.
