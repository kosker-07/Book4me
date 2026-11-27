# ONB-UI-KEYS — PR #908 (UI-ONB-1) strings against the ONB-OWN-I18N table (PR #924)

**Task:** #1104 (SERHAT lane, docs only). **Branch:** `docs/onb-ui-keys`.
**Measuring:** PR **#908** `ui/claude-pc-onb-1` @ `b6b76af9`, diffed against **its own base**
`ui/claude-pc-r4-ai-center` @ `409bfe51` (the PR is stacked, so the repo base would count other
PRs' keys). Table side: PR **#924** `docs/analysis/ONB-OWN-I18N.md` @ `96c4dcad`.
**Spec:** S1.5 DMC onboarding and contract lifecycle — `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:92`,
acceptance `:102`, test IDs `S1-040..S1-048` at `:103`. S1.8 owner rules `:120`.

No `web/` edits. This document is the audit; the fixes belong to the Claude-PC task #896.

---

## 1. Numbers

| measure | value |
| --- | --- |
| keys per language, base `409bfe51` | 698 |
| keys per language, head `b6b76af9` | **800** |
| added / removed | **+102 / 0** |
| en / tr / ar / ru after the PR | 800 / 800 / 800 / 800 (identical sets) |
| added keys that #924's table also proposes | **0 of 102** |
| added keys that duplicate a key already on the PR's own base | **15** (10 identical in EN, 8 in all four languages) |
| added keys with no caller | **1** (`nav.dmcs`) |

Families added: `dmc.*` 54, `dmcm.*` 27, `dmcAcct.*` 19, `nav.*` 2.
Table families proposed by #924: `onb.*` 64, `own.*` 38.

The four-language part is genuinely clean: no parity hole, no Latin text inside the Arabic or
Russian values except brand tokens (`BED4BOOK`, `DMC`), and every `{n}` placeholder survives in all
four languages. The defect is not translation quality, it is **vocabulary**: two namespaces now
describe the same screens.

## 2. Namespace drift (the main finding)

#924 wrote the table for exactly these screens (DMC management list, approval queue, closed-panel
completion) and proposed `onb.*` + `own.*`. #908 shipped `dmc.*` + `dmcm.*` + `dmcAcct.*`.
An exact-name intersection of the two sets is empty.

Cheapest exit is one decision, not 102 renames: either the table is amended to the shipped
`dmc*` names (docs commit, no code risk), or the shipped keys are renamed to `onb.*`/`own.*`
(Claude-PC). Keep one list authoritative, as with `filters.*` in #784.

## 3. Duplicate vocabulary that already existed on the base

15 of the 102 added keys re-create a key that the branch's own base already has. `web/dmc-contract-sign.js:11`
calls `t("dmcContract." + key)` and `web/dmc-panel.js:47-59` calls `t("dmc.approvals.*")`, so both old
families are live production strings. After #908 the product carries two vocabularies for the same
seven contract labels and two for Approve / Reject, so the next screen picking either one keeps the
drift alive.

| added key | existing key on base | EN values |
| --- | --- | --- |
| `dmc.contract.version` | `dmcContract.version` | same (`Version`) |
| `dmc.contract.startsOn` | `dmcContract.starts` | same (`Start date`) |
| `dmc.contract.endsOn` | `dmcContract.ends` | same (`End date`) |
| `dmc.contract.services` | `dmcContract.services` | same (`Services`) |
| `dmc.contract.currencies` | `dmcContract.currencies` | same (`Currencies`) |
| `dmc.contract.paymentTerms` | `dmcContract.payment` | same (`Payment terms`) |
| `dmc.contract.extraTerms` | `dmcContract.extra` | same (`Additional terms`) |
| `dmc.contract.empty` | `dmcContract.empty` | differs: "No contract versions yet." vs "No contract is available." |
| `dmc.loadError` | `dmcContract.loadError` | differs: onboarding vs contract wording |
| `dmc.document.pending` | `dmcContract.pending` | differs: "Pending review" vs "Not signed" |
| `dmcm.retry` | `dmcContract.retry` | same (`Try again`) |
| `dmc.document.approve` | `dmc.approvals.approve` | same (`Approve`) |
| `dmc.document.reject` | `dmc.approvals.reject` | same (`Reject`) |
| `dmc.document.approved` | `dmc.approvals.approved` | differs: "Approved" vs "approved." |
| `dmc.document.rejected` | `dmc.approvals.rejected` | differs: "Rejected" vs "rejected." |

Measured equality: **8 pairs are identical in all four languages**, 10 are identical in EN
(`dmc.contract.extraTerms` and `dmcm.retry` keep a different AR/RU wording), and 5 carry
intentionally different wording because the subject differs.

So the net-new vocabulary is **92 keys** if the 10 EN-identical pairs collapse onto the existing
names, or **87** if all 15 collapse to one wording each. Either number is ~10-15% smaller than the
102 the PR body claims.

## 4. Full key inventory

`used` = called from `web/app.js`, `web/departments.js`, `web/dmc-management.js`,
`web/dmc-account.js` or `web/dmc-onboarding.js`, statically or through a literal that feeds a
dynamic `t(prefix + key)` call site. `in table` = the key appears verbatim in #924's table.

| key | used | in table | 4 languages | mismatch | fix |
| --- | --- | --- | --- | --- | --- |
| `dmc.document.title` | yes | no | yes | - | keep |
| `dmc.document.signed_contract` | yes | no | yes | - | keep |
| `dmc.document.company_info` | yes | no | yes | - | keep |
| `dmc.document.tax_certificate` | yes | no | yes | - | keep |
| `dmc.document.bank_info` | yes | no | yes | - | keep |
| `dmc.document.missing` | yes | no | yes | - | keep |
| `dmc.document.pending` | yes | no | yes | - | drop; reuse `dmcContract.pending` |
| `dmc.document.approved` | yes | no | yes | - | drop; reuse `dmc.approvals.approved` |
| `dmc.document.rejected` | yes | no | yes | - | drop; reuse `dmc.approvals.rejected` |
| `dmc.document.fileRef` | yes | no | yes | - | keep |
| `dmc.document.saveReference` | yes | no | yes | - | keep |
| `dmc.document.reason` | yes | no | yes | - | keep |
| `dmc.document.approve` | yes | no | yes | - | drop; reuse `dmc.approvals.approve` |
| `dmc.document.reject` | yes | no | yes | - | drop; reuse `dmc.approvals.reject` |
| `dmc.document.activate` | yes | no | yes | - | keep |
| `dmc.document.saveError` | yes | no | yes | - | keep |
| `dmc.contract.versions` | yes | no | yes | - | keep |
| `dmc.contract.version` | yes | no | yes | - | drop; reuse `dmcContract.version` |
| `dmc.contract.startsOn` | yes | no | yes | - | drop; reuse `dmcContract.starts` |
| `dmc.contract.endsOn` | yes | no | yes | - | drop; reuse `dmcContract.ends` |
| `dmc.contract.services` | yes | no | yes | - | drop; reuse `dmcContract.services` |
| `dmc.contract.currencies` | yes | no | yes | - | drop; reuse `dmcContract.currencies` |
| `dmc.contract.paymentTerms` | yes | no | yes | - | drop; reuse `dmcContract.payment` |
| `dmc.contract.extraTerms` | yes | no | yes | - | drop; reuse `dmcContract.extra` |
| `dmc.contract.Hotel` | yes | no | yes | - | keep |
| `dmc.contract.Transfer` | yes | no | yes | - | keep |
| `dmc.contract.Flight` | yes | no | yes | - | keep |
| `dmc.contract.Tour` | yes | no | yes | - | keep |
| `dmc.contract.create` | yes | no | yes | - | keep |
| `dmc.contract.empty` | yes | no | yes | - | drop; reuse `dmcContract.empty` |
| `dmc.contract.operatorSign` | yes | no | yes | - | keep |
| `dmc.contract.signatures` | yes | no | yes | - | keep |
| `dmc.contract.unsigned` | yes | no | yes | - | keep |
| `dmc.contract.saveError` | yes | no | yes | - | keep |
| `dmc.contract.bed4book` | yes | no | yes | - | keep |
| `dmc.contract.dmc` | yes | no | yes | - | keep |
| `nav.dmcs` | **no** | no | yes | - | drop (0 callers) |
| `dmc.open` | yes | no | yes | - | keep |
| `dmc.company` | yes | no | yes | - | keep |
| `dmc.adminEmail` | yes | no | yes | - | keep |
| `dmc.package` | yes | no | yes | - | keep |
| `dmc.packageSelect` | yes | no | yes | - | keep |
| `dmc.noPackages` | yes | no | yes | - | keep |
| `dmc.subdomain` | yes | no | yes | - | keep |
| `dmc.status` | yes | no | yes | - | keep |
| `dmc.created` | yes | no | yes | - | keep |
| `dmc.contract` | yes | no | yes | - | keep |
| `dmc.signatures` | yes | no | yes | - | keep |
| `dmc.documents` | yes | no | yes | - | keep |
| `dmc.approval` | yes | no | yes | - | keep |
| `dmc.active` | yes | no | yes | - | keep |
| `dmc.done` | yes | no | yes | - | keep |
| `dmc.pending` | yes | no | yes | - | keep |
| `dmc.loadError` | yes | no | yes | - | drop; reuse `dmcContract.loadError` |
| `dmc.createError` | yes | no | yes | - | keep |
| `nav.dmc-management` | yes | no | yes | - | wire `adminNav()` to it (literal today) |
| `dmcm.lead` | yes | no | yes | - | keep |
| `dmcm.waitingTitle` | yes | no | yes | - | keep |
| `dmcm.openTitle` | yes | no | yes | - | keep |
| `dmcm.noneWaiting` | yes | no | yes | - | keep |
| `dmcm.noneOpen` | yes | no | yes | - | keep |
| `dmcm.noRecord` | yes | no | yes | - | keep |
| `dmcm.colName` | yes | no | yes | - | keep |
| `dmcm.colAddress` | yes | no | yes | - | keep |
| `dmcm.colContract` | yes | no | yes | - | keep |
| `dmcm.colDocuments` | yes | no | yes | - | keep |
| `dmcm.colApproval` | yes | no | yes | - | keep |
| `dmcm.colState` | yes | no | yes | - | keep |
| `dmcm.colAction` | yes | no | yes | - | keep |
| `dmcm.contract.both` | yes | no | yes | - | keep |
| `dmcm.contract.bed4book` | yes | no | yes | - | keep |
| `dmcm.contract.dmc` | yes | no | yes | - | keep |
| `dmcm.contract.none` | yes | no | yes | - | keep |
| `dmcm.docs` | yes | no | yes | - | keep |
| `dmcm.approved` | yes | no | yes | - | keep |
| `dmcm.waiting` | yes | no | yes | - | keep |
| `dmcm.stateOpen` | yes | no | yes | - | keep |
| `dmcm.stateClosed` | yes | no | yes | - | keep |
| `dmcm.review` | yes | no | yes | - | keep |
| `dmcm.view` | yes | no | yes | - | keep |
| `dmcm.loading` | yes | no | yes | - | keep |
| `dmcm.error` | yes | no | yes | - | keep |
| `dmcm.retry` | yes | no | yes | - | drop; reuse `dmcContract.retry` |
| `dmcAcct.title` | yes | no | yes | - | keep |
| `dmcAcct.docsTitle` | yes | no | yes | - | keep |
| `dmcAcct.docsIntro` | yes | no | yes | - | keep |
| `dmcAcct.fileRef` | yes | no | yes | - | keep |
| `dmcAcct.required` | yes | no | yes | - | keep |
| `dmcAcct.send` | yes | no | yes | - | keep |
| `dmcAcct.sendAgain` | yes | no | yes | - | keep |
| `dmcAcct.sent` | yes | no | yes | - | keep |
| `dmcAcct.sendError` | yes | no | yes | - | keep |
| `dmcAcct.rejectedNote` | yes | no | yes | - | keep |
| `dmcAcct.contractDone` | yes | no | yes | - | keep |
| `dmcAcct.contractWaiting` | yes | no | yes | - | keep |
| `dmcAcct.docsApproved` | yes | no | yes | - | keep |
| `dmcAcct.approvalDone` | yes | no | yes | - | keep |
| `dmcAcct.approvalWaiting` | yes | no | yes | - | keep |
| `dmcAcct.opensNote` | yes | no | yes | - | keep |
| `dmcAcct.loading` | yes | no | yes | - | keep |
| `dmcAcct.loadError` | yes | no | yes | - | keep |
| `dmcAcct.retry` | yes | no | yes | - | keep |

## 5. Dead key and hard-coded label

**`nav.dmcs` (1 key, 0 callers).** The DMC list route is `dmc-management`; `nav.dmcs` has no
`t()` call and no dynamic `nav.` prefix site that could reach it (`navLabel()` builds `nav.` +
route id, `web/app.js:703-707`).

**`nav.dmc-management` (1 key, wrong consumer).** The key ships, but the system-admin menu entry
does not use it. `adminNav()` (`web/app.js:629-652`) pushes a literal at `:635`:

```js
["dmc-management", "DMC yönetimi"],
```

So in EN / AR / RU the operator menu shows Turkish `DMC yönetimi` on the very screen this PR
introduces. This is the same class as #1064 (`nav.transfer-contracts` and `mod.transferload` shipped
unused while `web/app.js:134` hard-codes the label). The remaining `adminNav()` literals
(`Şirket bilgileri`, `Sorgu kayıtları`, `Pazar yeri dağıtımı`, `Alt acentelerim`,
`Kredi onayları`, `AI Center`, the CRM trio) are pre-existing and belong to #858 WEB-I18N-STRINGS;
only the `dmc-management` entry is new in #908.

Fix: `["dmc-management", t("nav.dmc-management")]`, and delete `nav.dmcs`.

## 6. Interpolation: `{n}` works, but through a local helper copied three times

Five added keys carry `{n}`: `dmcm.waitingTitle`, `dmcm.openTitle`, `dmcm.noRecord`, `dmcm.docs`,
`dmcAcct.docsApproved`. The dictionary has no formatter (`t()` is a flat map lookup), so each screen
does its own substitution with a file-local copy of the same one-liner:

- `web/dmc-management.js:12`
- `web/dmc-account.js:14`
- `web/departments.js:179` (pre-existing)

Behaviour is correct today — every call site wraps `t(...)` in `fill(...)` — but the logic is
triplicated and the next screen will copy it a fourth time. Recommendation: one exported `fmt(key, vars)`
in `web/i18n.js` and drop the three local helpers. Not a blocker.

## 7. Arabic / RTL

- New CSS block (`.dmcm*`, `.dmca*`, `.dmc-landing`, `.dmcd*`) uses logical properties only:
  `max-inline-size`, `margin-inline`, `inline-size`, `min-inline-size`, `padding-inline`,
  `margin-block-start`. Zero physical `left`/`right`/`text-align: left` in the added 36 lines, so the
  DMC management, account and detail screens mirror correctly under `dir="rtl"`.
- No new directional arrow glyph in the new screens. The two `→` occurrences in `web/app.js`
  (`:1278` booking status chain, `:1858` airport label) predate this PR.
- AR values are real Arabic (no Latin leakage); the only brand tokens are `BED4BOOK` and `DMC`, which
  are correctly unlocalised.

## 8. Dynamic key safety

The screens resolve most keys through prefixes, so a rename is riskier than it looks. Checked:

- `t("dmc." + key)` — steps array `created, contract, signatures, documents, approval, active`
  (`web/dmc-onboarding.js:74-81`), all six keys exist.
- `t("dmc.contract." + key)` — `contractKeys` and the `services` array
  `["Hotel", "Transfer", "Flight", "Tour"]` (`:123-125`), all ten keys exist.
- `t("dmc.document." + key)` — `documentTypes = ["signed_contract", "company_info", "tax_certificate", "bank_info"]`
  (`:173`, `web/dmc-account.js:7`), all four exist.
- `t("dmcm." + key)` — `colName, colAddress, colContract, colDocuments, colApproval, colState, colAction`
  (`web/dmc-management.js:52`), all seven exist, plus `dmcm.contract.<state>` for `both / bed4book / dmc / none`.
- `t("mod." + module.id)` — 78 module ids in `web/departments.js`, **0** missing `mod.*` keys.
- `nav.dmc-detail` is absent and is not needed: detail routes are not rendered through `navLabel()`.

## 9. Fix list for #896 (Claude-PC)

| # | fix | size |
| --- | --- | --- |
| F1 | delete `nav.dmcs` (0 callers) | 4 lines x 4 languages |
| F2 | `adminNav()` uses `t("nav.dmc-management")` instead of the Turkish literal | 1 line |
| F3 | collapse the 10 EN-identical pairs onto `dmcContract.*` / `dmc.approvals.*` | 10 key deletions in 4 languages, call sites in `web/dmc-onboarding.js` and `web/dmc-account.js` |
| F4 | one decision: adopt `dmc*` names in `ONB-OWN-I18N.md`, or rename to `onb.*`/`own.*` | docs only, or 102 renames |
| F5 | export `fmt()` from `web/i18n.js`, drop the three local `fill()` copies | optional |
| F6 | extend `tests/e2e/dmc-i18n.e2e.mjs` to `dmc-management.js`, `dmc-account.js`, `dmc-onboarding.js` | 3 entries in its `modules` array |

F1 and F2 are the only rows that make a user-visible difference today (dead key, Turkish label on an
EN/AR/RU screen). F3 and F4 are vocabulary hygiene and should be decided before the branch merges,
because renaming keys after merge costs a second i18n round.

## 10. Verification method

```bash
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
# 1. key sets per language, base vs head
node --input-type=module -e 'const m=await import("./web/i18n.js");console.log(Object.entries(m.dictionaries).map(([k,v])=>k+"="+Object.keys(v).length))'
# 2. added/removed keys: import i18n.js at 409bfe51 and at b6b76af9, diff Object.keys()
# 3. call sites: grep each key, then grep the literal fragments behind t(prefix + key)
# 4. table overlap: parse the markdown table in docs/analysis/ONB-OWN-I18N.md (#924 @ 96c4dcad)
# 5. RTL: diff web/styles.css and grep -c 'left\|right' on the added lines only
```

Evidence rows in this document were produced from the two i18n blobs directly, not from the PR
bodies. PR #908's own body claims 102 keys, which matches; it does not mention the 15 duplicates or
the unused `nav.*` pair.

## 10. Test gap this PR walks into

`tests/e2e/dmc-i18n.e2e.mjs` already exists on base (151 lines, two tests: "DMC panel" at `:49` and
"DMC contract signing" at `:108`, each run per language at 3 widths). It loads three modules
(`i18n.js`, `dmc-panel.js`, `dmc-contract-sign.js`) and fails on any Turkish string left in an EN, AR
or RU render.

#908 adds three new screens (`dmc-management.js`, `dmc-account.js`, `dmc-onboarding.js`) that this
test does not load, and the one new Turkish leak it would need to catch (`app.js:635`) lives in a
module the test never touches. So the guard that exists for the old DMC screens does not extend to
the new ones, which is how F2 reached review.

The test is also not wired into CI: `grep -rn "dmc-i18n" .github/ package.json` returns 0 hits, so it
runs by hand only. Same class as `tests/i18n-leftover.js`.

Fix order: F1 + F2 now (user-visible), F6 in the same PR (cheap), F4 before merge (one decision),
F3 + F5 as follow-ups.
