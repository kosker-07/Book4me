# DOCS-SUPERSEDED-MAP — open docs PRs vs the four consolidation families (#979–#982)

Base: `claude/clever-thompson-awnwcc` at `7ce9c9d7` (2026-11-27 17:53Z).
Method: REST only. `gh pr list --limit 400 --state open --json number,headRefName,title,files,isDraft`
(one call, 355 open PRs, 136 of them on `docs/*` or `analysis/*` branches, 5 drafts), then
`git rev-parse <branch>:<path>` against `git ls-tree -r origin/<base>` for blob equality.
No PR was merged, closed or edited to produce this map.

Why it matters: F7a batch 2 merged #724 #727 #728 #741 #742 #755 #757 #764 #770 #771, i.e. PRs whose
bodies carried "Superseded by #979/#981 — do not merge". The family branches were cut before those
merges, so they now overlap base: part of their content is already on base (no-op) and part still adds.
Two of the four families also report `CONFLICTING` at this base. Both facts are measured below.

## 1. Family state at `7ce9c9d7`

| PR | Branch | docs files | already byte-identical on base (no-op) | still adds content | mergeable |
|---|---|---|---|---|---|
| #979 | `docs/lane-pilot` | 22 | 3 | 19 | CONFLICTING |
| #980 | `docs/lane-i18n` | 19 | 7 | 12 | CONFLICTING |
| #981 | `docs/lane-analysis` | 36 | 24 | 12 | MERGEABLE |
| #982 | `docs/lane-qa` | 26 | 23 | 3 | MERGEABLE |

Added-file sets stay disjoint across the four families (no path appears in two families), so
#981 and #982 can merge in any order and do not need a rebase.

### 1.1 Conflicting files and the resolution

`git merge-tree --write-tree --name-only origin/<base> origin/<family>` (needs a deepened fetch first,
otherwise "refusing to merge unrelated histories") names exactly three paths:

| Family | Path | base lines | family lines | Resolution |
|---|---|---|---|---|
| #979 | `docs/analysis/PILOT-GUIDE-AGENCY.md` | 579 | 876 | take **family**: it is the parent + RU/AR sections (#810), base only has the parent (#795) |
| #979 | `docs/analysis/PILOT-GUIDE-DMC.md` | 1035 | 1329 | take **family**: same shape (#817 over #794) |
| #980 | `docs/analysis/DOC_I18N_review.md` | 199 | 200 | take **family**: base has pre-#1000 `onboarding-routes.ts` lines, family carries the re-anchored version |

All three are add/add conflicts on content the family holds in a superset or newer form, so neither
family loses data by resolving toward its own branch. #979 also still carries a stale
`docs/CODEMAP.md` blob; that file must be resolved toward base (generated file, the codemap workflow
owns it) exactly as in the 27 Nov 00:24Z sweep — and no conflict on it appears at this base.

### 1.2 Still-adding content per family

- #979 (19): `ATLAS-QA-SET`, `PILOT-CRM-SCENARIOS`, `PILOT-GUIDE-AGENCY`, `PILOT-GUIDE-DMC`,
  `PILOT-SUPPORT`, `PILOT-ZERO-OFFERS`, `guides/DMC-OWN-DOMAIN`, `guides/ONIZLEME-KONTROL-TR`,
  `guides/PILOT-GUIDE-OPERATOR`, `guides/PILOT-STAGING-SETUP-TR`, `pilot/PILOT_2FA_SCENARIOS`,
  `pilot/PILOT_BOOK_SCENARIOS`, `pilot/PILOT_CONTRACT_SCENARIOS`, `pilot/PILOT_CRM2_SCENARIOS`,
  `pilot/PILOT_FIN_SCENARIOS`, `pilot/PILOT_ONB_SCENARIOS`, `pilot/PILOT_OWN_SCENARIOS`,
  `pilot/PILOT_PERM_SCENARIOS`, `pilot/PILOT_TRF_SCENARIOS` (all under `docs/`).
- #980 (12): `CRM-I18N`, `DOC_I18N_review`, `MAIL-I18N`, `NAMES-NO4`, `ONB-OWN-I18N`, `OPS-I18N`,
  `OTP-I18N`, `TRF-I18N`, `VOUCHER-I18N`, `WEB-I18N-PARITY`, `WEB-I18N-STRINGS` (under
  `docs/analysis/`) and `docs/i18n/CRM2_STRINGS.md`.
- #981 (12): `AGENTS_gap`, `CRM-API-GAP`, `CRM-OPENAPI` (+ `.yaml`), `CRM-TIMELINE-PROPOSAL`,
  `CRM5_surveys`, `EXPORT-MATRIX`, `FL_GAP`, `HOTEL_INV_CHECK`, `PERM-MATRIX`, `SPEC-AI-AUTO`,
  `V1_TRACE` (under `docs/analysis/`).
- #982 (3): `docs/analysis/P0-AUDIT.md`, `docs/analysis/PERF-ICONS.md`,
  `docs/qa/perf-icons/login-slow3g.png`.

The 57 files that are already identical on base are no-ops: the merge writes nothing for them.

## 2. Open docs PRs superseded by a family (39)

Every PR below adds only paths that a family already carries. Merge the family, then close the
original (never close one before the family lands, or the content is lost).

| Original PR | Family | Files |
|---|---|---|
| #974 | #979 | 1 file |
| #973 | #979 | 1 file |
| #972 | #981 | 1 file |
| #970 | #981 | 1 file |
| #964 | #979 | 1 file |
| #963 | #979 | 1 file |
| #962 | #979 | 1 file |
| #958 | #979 | 1 file |
| #955 | #979 | 1 file |
| #953 | #980 | 1 file |
| #949 | #979 | 1 file |
| #947 | #979 | 1 file |
| #945 | #979 | 1 file |
| #939 | #980 | 1 file |
| #924 | #980 | 1 file |
| #923 | #980 | 1 file |
| #914 | #980 | 1 file |
| #895 | #980 | 1 file |
| #879 | #981 | 1 file |
| #878 | #981 | 2 files |
| #870 | #979 | 1 file |
| #869 | #980 | 1 file |
| #868 | #981 | 1 file |
| #862 | #980 | 1 file |
| #861 | #982 | 1 file |
| #860 | #981 | 1 file |
| #853 | #980 | 1 file |
| #852 | #979 | 1 file |
| #851 | #979 | 1 file |
| #845 | #979 | 1 file |
| #844 | #979 | 1 file |
| #843 | #980 | 1 file |
| #835 | #979 | 1 file |
| #834 | #980 | 1 file |
| #832 | #979 | 1 file |
| #825 | #979 | 1 file |
| #824 | #982 | 2 files |
| #817 | #979 | 1 file |
| #810 | #979 | 1 file |

Two of these (#810, #817) are stacked children whose content the family carries as the richer blob
(see 1.1), so the close list is safe for them as well.

Not superseded, do not close:

- **#816** — partial: `docs/analysis/AGENTS_gap.md` and `docs/analysis/NAMES-NO4.md` are in #981,
  `docs/BED4BOOK_IS_PLANI.md` is not in any family.
- **#740** — partial: `docs/analysis/SPEC-AI-AUTO.md` is in #981, but the PR's other file is the
  spec edit `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md`, which no family carries (spec text).
- **#797** — spec edit only (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`), no family file.
- **#758** — `AGENTS.md` rule PR; not a docs deliverable.
- **#553**, **#54**, **#55**, **#222**, **#245** — drafts (5 total), out of the F7a batches.

## 3. Next F7a batches (max 10, superseded PRs excluded)

Candidates = 85 open non-draft lane PRs that are not superseded and not a family PR.
`mergeable` was `UNKNOWN` for 83 of them at snapshot time (GitHub cache right after the last merges),
so re-read `pulls/<n>` per PR until the field is non-null before each batch. A tight loop over
`UNKNOWN` rows merges nothing.

- **Batch 4 (10):** #981, #982 (both MERGEABLE now), then #1301, #1296, #1295, #1293, #1285, #1281,
  #1280, #1272.
- **Batch 5 (10):** #1271, #1264, #1263, #1262, #1256, #1255, #1254, #1253, #1252, #1226.
- **Batch 6 (10):** #1224, #1179, #1171, #1170, #1169, #1166, #1165, #1161, #1160, #1159.
- **Batch 7 (10):** #1151, #1150, #1149, #1141, #1139, #1138, #1132, #1129, #1117, #1114.
- **Batch 8 (10):** #1113, #1107, #1106, #1099, #1098, #1097, #1092, #1091, #1090, #1083.

Remaining after batch 8 (35 PRs, #1082 down to #983 plus #797): schedule two more batches of 10 and a
final one of 15 if the F7a window allows; #797 is a spec edit and needs Claude's acceptance first.

Order rules used here: families first (largest content, unblocks the close list), then newest PRs
first inside each batch so the docs that describe current code land before the deeper history.

After the family merges, the 39 PRs of section 2 become closable, which removes 39 rows from the
`docs/` queue without losing a file: 46 files arrive through the families, 57 were already on base.

## 4. Snapshot numbers for the channel note

- 355 open PRs total, 136 lane docs PRs, 5 drafts, 0 lane PR `CONFLICTING` outside the two families.
- Families: 103 docs paths, 57 already on base, 46 still adding, 3 conflict files, 2 families
  needing a resolution before they can merge.
- Superseded originals: 39; partial/excluded: 6 (#816, #740, #797, #758, 2 of the drafts are families'
  sources but stay open on purpose).
