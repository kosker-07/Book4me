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
| 090-a | **MISSING.** `transfers` rows are `from,to,veh,price,cur,cxd,toIl,allIl,country` — `src/domain/product.js:124` (`PD.saveTf`), `src/domain/seed.js:66` (`T(...)`). No time field. | none |
| 090-b | **MISSING.** Same record serves routes; no route entity and no time field. | none |
| 090-c | **MISSING.** The transfer form has from/to/vehicle/currency/cancellation only — `src/ui/v-ops.js:7`. | none |
| 090-d | **PLACEHOLDER ONLY.** `xtr` scaffold "Transferler ve uçuş takibi" describes flight-time planning — `src/updates/u010b-showcase-v2-ui.js:67` — but has no data behind it. | none |
| 095-a | IMPLEMENTED. Expense groups `src/updates/u002d-finance.js:15-17`; salaries and employer cost `:30-35`; SGK screen `src/updates/u016-hr-ui.js:15-33`. | partial: `tests/u002-yama1.js:43-46` (employer cost follows the parameter) |
| 095-b | IMPLEMENTED. Module key `hr`, gate `msl/mbn/xsg/xprs` — `u010b:52-55`, `u016:66-70`; default only DMC 1 open. | none |
| 095-c | IMPLEMENTED. Tenant guard `FN.mine` (`u002d-finance.js:9`), `FN.staff(tid)` `:78`; HR screen gate uses `B4M.ctx.dmc`. | none |
| 095-d | **MISSING.** Fixed Turkish Tekdüzen groups `622/760/770/780` for every company — `u002d-finance.js:15-17`. No country dimension. | none |
| 095-e | **PARTIAL / GLOBAL.** One global rate set `sgkEr=21.75`, `unempEr=2` — `src/updates/u002b-core.js:26-27`. Applies to all countries. No per-country set. | `tests/u002-yama1.js:43-46` pins the global parameter only |
| 095-f | **IMPLICIT ONLY.** No country field on parameters; Turkish rates are the only set. No default-country code or test. | none |

## Gap summary

- S1-090 has no implementation and no test. Only a scaffold card mentions it.
- S1-095 HR part is implemented; only employer-cost-from-parameter is tested.
  The HR gate, the default-off rule and the own-company rule have no test.
- S1-095 country part (per-country chart of accounts, per-country tax/social
  rates, TR default) has no implementation and no test.

Next step (step 2): red tests for every uncovered clause, test IDs S1-090 and
S1-095, run on the base branch and shown failing for the right reason.
