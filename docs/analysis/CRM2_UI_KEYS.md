# CRM2-UI-KEYS — PR #959 (UI-CRM-2) strings vs the CRM2-I18N table (PR #953)

Scope: docs only. Compares the text that UI-CRM-2 ships with the string set proposed in
`docs/i18n/CRM2_STRINGS.md` (issue #951, PR #953). Spec §S1.21, line 255; test IDs
**S1-180** (customer 360) and **S1-185** (case tied to a booking, SLA escalation, check-in-soon
badge) at line 283 of `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`.

| Item | Value |
|---|---|
| UI PR | #959 `ui/claude-pc-crm-2` |
| UI head measured | `f046d9fb7273f36bee904108842d0fc49f5343ff` |
| UI base measured | `fbcaefc49d30923bfea37a80be53265c231897f1` (`ui/claude-pc-lang-1`) — **not** repo base |
| String table | PR #953 `docs/crm2-strings` @ `c68b39ab` (47 keys proposed) |
| Repo base | `claude/clever-thompson-awnwcc` @ `a39becf4` |

#959 is stacked: its own base already carries ~1000 keys per language (CRM-1 / UI-LANG-1 work),
so the dictionary must be diffed against `fbcaefc4`, not against repo base. Against repo base the
same file shows 285 keys and every number below would be wrong.

## 1. Result in numbers

| Measure | Value |
|---|---|
| Keys added by #959 (`web/i18n.js` +116 lines, 29 keys × 4 languages) | **29** |
| Language key-set differences inside the added 29 | **0** (en/tr/ar/ru each get the same 29) |
| Added keys whose name appears in the #951 table | **0 of 29** |
| #951 table keys with an exact-name match in #959 | **0 of 47** |
| #951 table keys re-shipped by #959 under a different name | **8** |
| #951 table keys already covered by a CRM-1 key on #959's stacked base | **12** |
| #951 table keys covered only partially by #959 | **4** |
| #951 table keys with **no** UI string at all | **23** |
| Hard-coded UI strings added by #959 | **1** (`"Destek"` in `adminNav()`) |
| S1-185 acceptance strings missing from the UI | **3** (`slaBreached`, `checkinSoon`, `escalated`) |

The headline: the dictionary side is clean (29 keys, four real languages, no raw keys), but #959
renamed the whole namespace (`crm2.*`, `cases.*`) instead of using the names in #951 (`crm.360.*`,
`crm.case.*`, `support.*`). A future PR that implements #951 literally would add a second,
near-duplicate CRM string set. One decision is needed before either lands: keep the shipped names
and rewrite the #951 table, or rename the UI keys to the table. The shipped names are already in a
merged-stack branch and are cheaper to promote; recommendation in §7.

Re-checked against the head dictionary: **0 of the 47 table names exist at `f046d9fb`**. At head
`support.*` is exactly the 11 keys shipped here and `cases.*` exactly the 8 shipped here, so the
mismatch cannot be explained by an earlier key of the same name.

## 2. The 29 keys #959 ships

`used in #959` = file:line at head. `4/4` = the key exists with a non-empty value in en, tr, ar, ru.
`in table` = exact name in #951, or the nearest table key.

| key | used in #959 | in table | TR/EN/AR/RU | mismatch | fix proposal |
|---|---|---|---|---|---|
| `crm2.panelTitle` | app.js:679 (card title on DMC detail) | no | 4/4 | EN/TR/RU are the Latin token `CRM`; AR translates it (`إدارة العلاقات (CRM)`). #951 §5 item 3 keeps `CRM` Latin in AR. | Set AR to `CRM` (or `مبيعات (CRM)` per owner), one value change; keep the key. |
| `crm2.openInCrm` | customer360.js:13 | `crm.360.openInCrm` | 4/4 | Same meaning, new name; values identical to the table in all four languages. | Adopt `crm.360.openInCrm` from #951 or mark the table row as renamed. |
| `crm2.opps` | customer360.js:20 | `crm.360.opportunities` | 4/4 | Values identical to the table (TR `Açık fırsatlar`, RU `Открытые сделки`). | Rename to `crm.360.opportunities` or record the rename in #951. |
| `crm2.noOpps` | customer360.js:29 | `crm.360.noData` (partial) | 4/4 | Table has one generic empty state; UI has two (`noOpps`, `noAccounts`). | Keep both UI keys; replace the table's `noData` row with these two. |
| `crm2.oppsError` | customer360.js:33 | `crm.error.loadFailed` (partial) | 4/4 | Error text exists only for the opportunities call; there is no generic error surface. | Keep, and add the table's `crm.error.retry` once a retry control exists. |
| `crm2.timeline` | customer360.js:23 | `crm.360.timeline` | 4/4 | Key renamed; EN differs in wording (`Relationship history` vs `Timeline`). Spec §6 says "single timeline per company", so the longer EN is defensible. | Record the rename; keep `Relationship history`. |
| `crm2.timelineSoon` | customer360.js:23 | `crm.360.notAvailable` (partial) | 4/4 | UI gives the reason (no server API) instead of a generic "coming soon". | Keep; the table's `notAvailable` becomes redundant. |
| `crm2.pickAccount` | customer360.js:49 | no | 4/4 | New label (the account picker). The table has no picker string. | Add a `crm.360.pickAccount` row to #951. |
| `crm2.noAccounts` | customer360.js:48 | no | 4/4 | New empty state for "no account in scope". | Add a row to #951. |
| `cases.title` | support.js:23 (booking Cases card) | no (`support.cases` is the Support page) | 4/4 | The table has no title key for the booking case block. | Add `crm.case.title` to #951 or accept `cases.title`. |
| `cases.soon` | support.js:23 | `crm.casesNotConnected` (partial) | 4/4 | UI text explains what will appear (status, priority, time target); the table text is shorter. | Keep UI wording; mark the table row as superseded. |
| `cases.open` | support.js:28 | `crm.case.open` | 4/4 | Renamed only; values identical. | Rename or record. |
| `cases.openWhy` | support.js:11, :28, :29 | `crm.casesNotConnected` (partial) | 4/4 | Same string used as the `title` of the disabled **download** button (support.js:11), where it reads "the cases service is not available" for a download action. | Give the download its own reason text (`support.downloadWhy`) or point the title at `support.notConnected`. |
| `cases.satisfaction` | support.js:29 | no (`crm.360.satisfaction` is the field label) | 4/4 | New note text for the satisfaction placeholder. | Add a row to #951 (§2). |
| `cases.colStatus` | support.js:25 | no (table keys status **values**, not the header) | 4/4 | Column header only; the status values (`open`, `inProgress`, `waiting`, `resolved`) are still missing. | Add the four `crm.case.status.*` rows as the next slice. |
| `cases.colPriority` | support.js:25 | no | 4/4 | Header only; the table says priority values are not keyed. | Keep header; add low/normal/high values when the picker is built. |
| `cases.colSla` | support.js:25 | `crm.case.slaDue` (partial) | 4/4 | EN `Time target` drops the `SLA` token the spec uses ("süre hedefi (SLA)"). No `{time}` placeholder is shipped, so no interpolation risk yet. | Keep the header; add `crm.case.slaDue` with `{time}` for the cell and `slaBreached` for the badge. |
| `support.lead` | support.js:8 | `support.notConnected` (partial) | 4/4 | Page intro, not a status. Support page has **no heading** because `support.title` is not shipped. | Ship `support.title` and render it as the page `<h1>`. |
| `support.colBooking` | support.js:14 | no | 4/4 | New column. Table proposes `support.col.updated` instead. | Decide the column set (see §4) and rewrite the table's §2 column rows. |
| `support.colAccount` | support.js:14 | no | 4/4 | New column. | Same as above. |
| `support.colType` | support.js:14 | no | 4/4 | New column. | Same as above. |
| `support.colStatus` | support.js:14 | no | 4/4 | New column. | Same as above. |
| `support.colRemaining` | support.js:14 | `crm.case.slaDue` (partial) | 4/4 | "Time left" implies the SLA countdown but no SLA string exists. | Keep, and add `slaBreached` so the column has a red state. |
| `support.colCheckIn` | support.js:14 | no | 4/4 | New column; S1-185's check-in-soon badge is still missing. | Add `crm.case.checkinSoon` for the badge. |
| `support.download` | support.js:11 | no (S1-115 download, outside this table) | 4/4 | Button disabled with the cases "not connected" title (see `cases.openWhy`). | Add `support.downloadWhy`. |
| `support.filterStatus` | support.js:10 | `support.filter.status` | 4/4 | Renamed (dot removed). | Record the rename or rename the key. |
| `support.filterType` | support.js:10 | no (table proposes `support.filter.owner`) | 4/4 | Filter set diverges: UI filters by status + **type**, table by status + **owner**. | Pick one. The cases list has `assignee` in PR #465, so owner is implementable; type is what the demo renders. |
| `support.none` | support.js:17 | `support.empty` | 4/4 | Renamed; one empty state instead of the table's two (`empty`, `emptyFirst`). | Rename or record; decide whether first-run and filtered-empty need different text. |
| `nav.support` | app.js:149/:163 (item id) → `navLabel()` app.js:711 | no — #951 §4 says `nav.support` does not exist | 4/4 | The table explicitly rejected this key and wanted the section title instead. The menu needs it, so the table's §4 note is now wrong. | Keep `nav.support` as the menu label, add `support.title` for the page heading, and fix #951 §4. |

### Value parity inside the 29

- All 29 exist in en/tr/ar/ru; AR is real Arabic script, RU real Cyrillic; no key falls back to EN.
- Only `crm2.panelTitle` has an AR value that changes the meaning of a Latin token (§5 item 3 of #951).
- No added key contains a `{placeholder}`, so the table's §5 item 2 "numbers flip under RTL" risk is not
  exercised by this PR. It becomes real at `support.colRemaining` / `crm.case.slaDue`.

## 3. #951 keys that #959 does not ship

### 3.1 Renamed (8) — values reused, name differs

`crm.360.openInCrm` → `crm2.openInCrm`; `crm.360.opportunities` → `crm2.opps`;
`crm.360.timeline` → `crm2.timeline`; `crm.case.open` → `cases.open`;
`support.filter.status` → `support.filterStatus`; `support.empty` → `support.none`;
`crm.casesNotConnected` → `cases.soon` / `cases.openWhy`; `support.notConnected` → `support.lead`.

### 3.2 Already covered by CRM-1 (12) — the table predates the stack

The stacked base (`fbcaefc4`) already carries `crm.f.*` and `crm.soon.*` from CRM-1 (#871), and the
new component renders them: `crm.f.turnover`, `crm.f.profit`, `crm.f.bookings`,
`crm.f.cancellation`, `crm.f.lookToBook`, `crm.f.openBalance`, `crm.f.creditUse`,
`crm.f.openCases`, `crm.f.satisfaction`, `crm.f.interactions` (all 13 field labels verified
present), plus `crm.soon.note` / `crm.soon.fields` for the muted block.

So the table's §1 rows `crm.360.turnover` … `crm.360.satisfaction`, `crm.360.lastContact`,
`crm.360.notAvailable` and §3 `crm.notConnected` would be **duplicates** if added now. This is the
main reason to rewrite #951 rather than implement it: it was written at repo base `93b06085`,
before CRM-1 existed on the branch.

### 3.3 Partial (4)

`crm.360.noData` (UI splits into `noOpps` + `noAccounts`), `crm.case.priority` (UI has only the
column header), `crm.case.slaDue` (UI has `Time target`, no `{time}` form), `crm.error.loadFailed`
(UI has `crm2.oppsError` only).

### 3.4 No UI string at all (23) — the real backlog

| Table key | Clause | Why it matters |
|---|---|---|
| `crm.360.scopeNote` | S1-180 | The scope rule ("you only see your own sub-agencies") is enforced in code (`customer360Screen` picks `/api/dmc/subagencies` vs `/api/admin/agencies`) but never explained on screen. |
| `crm.case.subject`, `.category`, `.description`, `.booking` | S1-185 | No case form is rendered; "Open a case" is a disabled button. |
| `crm.case.status.open`, `.inProgress`, `.waiting`, `.resolved` | S1-185 | The Support table has a Status column with no value strings. |
| `crm.case.slaBreached` | S1-185 | The red breach badge does not exist. |
| `crm.case.checkinSoon` | S1-185 | The check-in-soon badge does not exist; `support.colCheckIn` is only a header. |
| `crm.case.escalated` | S1-185 | Automatic escalation has no visible state. |
| `crm.case.mine` | S1-185 | No "assigned to me" filter chip. |
| `support.title` | S1.21 | The Support page renders no heading at all (`renderSupport` starts with the lead note). |
| `support.cases`, `support.all` | S1.21 | No list title, no "all" filter default. |
| `support.filter.owner` | S1-185 | UI filters by type instead of owner (see §2 `support.filterType`). |
| `support.col.updated` | S1.21 | UI shows check-in/remaining instead of last update. |
| `support.emptyFirst` | — | First-run and filtered-empty share one string. |
| `support.slaBreachOnly` | S1-185 | No breach-only quick filter. |
| `crm.error.forbidden`, `.notFound`, `.retry` | S1-180 | A 403/404 on another DMC's record falls back to `crm2.oppsError`-style text; no retry control. |

## 4. Hard-coded strings

| Where | String | Assessment | Fix |
|---|---|---|---|
| `web/app.js:646` `adminNav()` | `["support", "Destek"]` | The new Support entry in the admin menu is a Turkish literal. Under AR/RU the admin sidebar shows `Destek`, while the department sidebar (same screen, `navLabel`) shows the translated `nav.support`. | Use `navLabel("support")` in `adminNav()` for this and the other literals on the line (`Denetim kaydı`, `Satış hattı`, `Hatırlatma kuralları`, `Müşteri 360`). Pre-existing class, one more occurrence added here. |
| `web/customer360.js`, `web/support.js` | none | Every visible label goes through `t()`; only `" · "` separators and testid/class names are literal. | none |
| `web/app.js:149/:163` | `"Reservations"` | Department label literal, rendered only as a fallback: `navLabel("department.reservations")` resolves at head, so it does not leak. | none |

Dead code from the same change: `web/crm.js:323` still exports `crmCustomer360`, but app.js dropped
the import (`import { crmPipeline, crmReminders } from "./crm.js"`). The old panel is unreachable.
Not an i18n defect, but the old function also carries its own string handling; leaving it invites a
future caller to render the superseded variant. Remove it in a follow-up `web/` PR.

## 5. Arabic / RTL

Verified, PASS:

1. The added CSS (`web/styles.css`, 8 lines) uses logical properties only —
   `padding-inline-start`, `margin-inline-start` — no `left`/`right`, no `text-transform:
   uppercase`, no `letter-spacing`. Correct for `dir="rtl"`.
2. All 29 AR values are real Arabic. The only Latin inside them is the intentional brand token:
   `CRM` in `crm2.openInCrm` (`فتح في CRM`) and in `crm2.panelTitle` (AR `إدارة العلاقات (CRM)`),
   allowed by #951 §5 item 3. No AR value equals its EN value apart from that token.
3. No arrow glyph is added, so #951 §5 item 5 (flip the arrow) has nothing to flip yet.

Open items:

1. `crm2.panelTitle` AR changes the product token (`إدارة العلاقات (CRM)`); the other three
   languages show `CRM`. One convention, one value.
2. `customer360.js:30` joins account name, `" · "` and the stage label with plain text; with an
   Arabic account name the neutral separator can reorder against the stage word. Low risk; wrap the
   stage in `<span dir="auto">` if it shows up.
3. `support.colRemaining` / `cases.colSla` will hold numbers or durations when the cases API lands.
   At that point they need `dir="ltr"` / `unicode-bidi: isolate`, per #951 §5 item 2. Nothing to do today
   because every cell is empty.

## 6. Test coverage of the strings

`tests/e2e/crm-customer-booking.e2e.mjs` (new) opens `crm-360`, `dmc-detail`, `booking-detail` and
`support`, then loops `tr`/`ar`/`ru` **on the support screen only** and asserts the page contains no
raw key (`not.toContainText(/support\.|cases\.|crm2\./)`). That proves fallback, not translation:
it would pass if all four languages were English. Customer 360 and the booking cases card are only
exercised in English.

`tests/e2e/crm-ui.e2e.mjs` and `department-landing.e2e.mjs` were edited on purpose (field count
selector, Reservations module count 2 → 3). Both edits are commented in the test and are consistent
with the new screen.

Gap to record for the next slice: no assertion that the AR page sets `dir="rtl"`, no assertion on
any translated value, and no test for `support.title` because the heading does not exist.

## 7. Fix proposals, in order

1. **One namespace decision, before either PR merges.** Keep the shipped names (`crm2.*`,
   `cases.*`, `support.*`) because they are live on a stacked branch and covered by e2e, and rewrite
   #951 to match. If the owner prefers the table, rename the 29 keys in #959 in one commit — do not
   ship both.
2. **Add the S1-185 badges next:** `crm.case.slaBreached`, `crm.case.checkinSoon`,
   `crm.case.escalated` (+ `crm.case.slaDue` with `{time}`). These are the acceptance strings the
   clause names and the current UI cannot express.
3. **Ship `support.title`** and render it as the Support page `<h1>`; fix #951 §4, which still says
   `nav.support` must not exist.
4. **Translate the AR panel title** (`CRM`), and drop `crm2.panelTitle`'s AR-only expansion.
5. **Fix the download title** (`support.downloadWhy`) instead of borrowing `cases.openWhy`.
6. **Admin menu:** route `["support", "Destek"]` through `navLabel("support")`; same for the other
   literals on `app.js:646`.
7. **Delete `crmCustomer360`** from `web/crm.js` once no caller remains.
8. Extend the e2e language loop to `crm-360` and `booking-detail`, and assert one translated string
   plus `dir="rtl"` on the AR run.

## 8. Verification commands used

```bash
git fetch -q origin ui/claude-pc-crm-2 docs/crm2-strings
git show fbcaefc4:web/i18n.js  > /tmp/i18n_base.js   # #959's own base, ui/claude-pc-lang-1
git show f046d9fb:web/i18n.js  > /tmp/i18n_head.js
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
node --input-type=module -e 'const b=await import("file:///tmp/i18n_base.js"), h=await import("file:///tmp/i18n_head.js");
  for (const l of Object.keys(h.dictionaries)) console.log(l, Object.keys(h.dictionaries[l]).length);'
# -> en 1000 tr 1000 ar 1000 ru 1000 at head; 29 added keys, 0 removed, key sets identical
```

Cross-checks: every `t("…")` literal and the four dynamic prefixes (`crm.f.`, `crm.stage.`,
`support.`, `cases.`) resolve at head; `crm.stage.*` at head is
`lead, meeting, offer, agreement, active_customer, lost`, which covers the values the panel renders
after filtering `lost` and `active_customer`. Zero missing keys, zero raw keys.

Spec: §S1.21 line 255, IDs S1-180 and S1-185 at line 283.
