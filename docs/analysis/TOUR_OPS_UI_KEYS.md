# TOUR-OPS-UI-KEYS — Operations > Tours screen strings vs the tour tables (4 languages)

Task #1319 (non-code string audit, supports M3c #1191). No server, web or test file is touched here;
every finding is a recommendation for the Claude-PC lane that owns `web/`.

Measured: PR #1317 `ui/claude-pc-tourops` head `519cde58`, its own base `7afd5c57`. Compared with
`web/i18n.js` on `ui/claude-pc-tour-1` (PR #1206, the sale screens) and the tour table in
`docs/analysis/TOUR_I18N.md` on `docs/tour-cases-i18n` (task #1192, PR #1253) plus `TOUR_CASES.md` on
the same branch. Spec S1.29 on `docs/spec-atlas-export` @ `f539f477` (PR #1120): section 430, §4 451,
§5 458, §6 462.

## 1. Inventory

| Set | Prefix | Keys | Where |
| --- | --- | --- | --- |
| Tour ops screen (added by #1317) | `tro.*` | **54** | `web/i18n.js`, `web/tour-ops.js` |
| Tour sale screens (shipped by #1206) | `tour.*` | 39 | loading / list / form / Excel |
| Tour table proposed by #1192 | `tour.*` | 30 | `TOUR_I18N.md` |
| Transfer ops labels re-used by the tour panel | `tops.*` | 9 keys, 11 call sites | `web/tour-ops.js` |

The 54 `tro.*` keys arrive as 216 added lines (54 x 4 languages) with no key added in one language and
missing in another. Dictionary size on that head: 1793 keys per language.

## 2. Finding 1 — one screen family, three prefixes (Medium)

The tour feature now spans three namespaces:

- `tour.*` — sale side (loading, list, form), 39 keys shipped by #1206.
- `tro.*` — operations board, 54 keys shipped by #1317.
- `tops.*` — 9 transfer-operations labels that `web/tour-ops.js` calls directly:
  `tops.all`, `tops.assign`, `tops.date`, `tops.driver`, `tops.refresh`, `tops.region`,
  `tops.supplier`, `tops.unassigned`, `tops.vehicle` (11 call sites).

Consequence: a translator or a later `*-I18N` audit cannot find "all tour strings" by one prefix, and a
change to a transfer label silently changes the tour board. Recommendation: keep `tro.*` (it is
complete and four-language) and give the panel its own copies of the nine labels
(`tro.all`, `tro.assign`, `tro.date`, `tro.driver`, `tro.refresh`, `tro.region`, `tro.supplier`,
`tro.unassigned`, `tro.vehicle`) in the same PR that owns the screen. Do not rename `tro.*` to
`tour.ops.*` at this stage: 54 keys x 4 languages would have to move for no user-visible gain.

The `#1192` table proposes `tour.*` names for the ops screen (`tour.assign.guide`,
`tour.status.completed`, `tour.col.guide`, ...). That naming is now superseded by `tro.*`; the table
should carry a note rather than be re-keyed.

## 3. Finding 2 — 15 of the 54 keys repeat an existing value (Low)

Value-identical to an existing key (EN column), so they add translation debt without adding text:

| New key | Same value as |
| --- | --- |
| `tro.tab.board` | `hs.board` |
| `tro.tab.downloads` | `tops.tab.downloads` |
| `tro.dmc` | `dmc.contract.dmc`, `queryLog.dmc`, `dmcm.colName` |
| `tro.language` | `top.language`, `tour.filter.language` |
| `tro.paxShort` | `tops.pax` |
| `tro.status.planned` | `tops.status.planned` |
| `tro.status.completed` | `tops.status.completed` (also `ai.run.completed`) |
| `tro.status.no_show` | `tops.status.no_show`, `tops.statusTo.no_show` |
| `tro.status.cancelled` | `tops.status.cancelled`, `booking.status.cancelled`, `l10n.cancelled` |
| `tro.statusTo.completed` | `tops.statusTo.completed`, `dmc.done` |
| `tro.statusTo.no_show` | `tops.statusTo.no_show` |
| `tro.col.name` | `dash.colName`, `crm.name`, `integrations.name` |
| `tro.col.phone` | `tops.col.phone`, `trf.booking.phone` |
| `tro.col.languages` | `tour.col.languages` |
| `tro.error.generic` | `dr.error.generic`, `atl.error.generic` |

Six of the fifteen are `tops.*` copies, which is the same defect as Finding 1 seen at value level.
Keeping a local key per screen is defensible (a screen can change its wording without breaking
another screen); the point is to state it as a choice, not to discover it later as drift.

## 4. Coverage against S1.29 §4-§6

| Spec area | Strings present | Note |
| --- | --- | --- |
| §4.1 daily board + 5 filters (region, tour, language, status, unassigned) | yes | `tro.tab.board`, `tro.region` via `tops.region`, `tro.language`, `tro.unassignedLabel` |
| §4.2 guide / vehicle / driver assignment, overlap warning, capacity | yes | `tro.guide`, `tro.warn.GUIDE_OVERLAP`, `tro.warn.DRIVER_OVERLAP`, `tro.warn.VEHICLE_OVERLAP`, `tro.error.CAPACITY_EXCEEDED` |
| §4.2 supplier contact option | yes | `tro.supplierContact` |
| §4.3 status chain, no-show, cancelled | yes | six `tro.status.*` + four `tro.statusTo.*` |
| §4.4 guide voucher / cash (S1.9, post-V1 path) | n/a here | lives on `feature/tour-ops-2` (#1273) |
| §5 guide sheet, hotel list, daily report | yes | `tro.dl.guide`, `tro.dl.hotels`, `tro.dl.daily` |
| §5 pick-up notice mail | yes | `tro.pickupNotice`, `tro.noticeQueued` |
| §3.2 open/close departure sales (S1-306) | **muted text only** | `tro.mutedParts` says opening/closing a departure is not connected |
| §3.3 below-minimum cancel / merge (S1-307) | **muted text only** | same key; no cancel or merge action text exists |

Error keys carried: `tro.error.generic`, `tro.error.CAPACITY_EXCEEDED`, `tro.error.TOUR_NOT_ENABLED`,
`tro.error.INVALID_TRANSITION`, `tro.error.OWNER_AGENCY_REQUIRED`, `tro.error.CONCURRENT_UPDATE`. That
covers the codes the branch returns; `INVALID_STATUS` (unknown target) falls back to
`tro.error.generic`, which is acceptable.

## 5. Language and script check

- 53 of 54 keys have Arabic script in AR and Cyrillic in RU.
- The one exception is `tro.dmc` = "DMC" in all four languages. That is a brand token, not a missing
  translation, and matches existing `dmc.*` behaviour.
- Zero keys fall back to EN by equality, apart from the brand token above.

## 6. Verdict

The tour operations screen is fully translated: 54 keys, four languages, no half-filled rows. The three
defects are structural, not missing text:

1. **Medium** — three prefixes for one feature family (`tour.*`, `tro.*`, `tops.*`); the tour panel
   reads nine transfer labels.
2. **Low** — 15 of 54 keys repeat an existing EN value, six of them `tops.*`.
3. **Low** — the `#1192` table still proposes `tour.*` names that no longer match the shipped `tro.*`
   keys; add a superseded note so a later audit does not "fix" the shipped set.

Nothing in this file changes code. Strings stay in `web/i18n.js`, owned by the Claude-PC lane.

## 7. How the numbers were produced

```bash
git diff 7afd5c57 origin/ui/claude-pc-tourops -- web/i18n.js   # added key lines, 4 blocks
git show origin/ui/claude-pc-tourops:web/tour-ops.js           # t() call sites
git show origin/docs/tour-cases-i18n:docs/analysis/TOUR_I18N.md # the #1192 table
```

Added lines split into four equal blocks (216 / 4 = 54) so each key's four values are read from the
file order EN, TR, AR, RU. Duplicate detection compared each new EN value with the EN value of every
pre-existing key on the same head.
