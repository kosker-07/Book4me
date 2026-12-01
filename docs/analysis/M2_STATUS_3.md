# M2 STATUS 3 — every M2 item at base 1d24a985

Analysis only. Base `claude/clever-thompson-awnwcc` @ `1d24a985`, read 2026-11-28 00:05-00:13 UTC.
Inputs: #1196 §1 (M2 item list), the seven PRs named there, `docs/analysis/SEARCH-GAP.md` (top 10
of #726) and the merge list in the Claude hourly note of 2026-11-28T00:01Z. Clause IDs in the table
are the `S1-`/`S4-` tokens grepped from each PR's own test files; no clause number is asserted here
that the tests do not carry.

Method: PR metadata and file lists over REST, `check-runs` at each exact head, verdict comment per
PR, and the spec IDs grepped from the PR's own test files. No file bodies beyond that.

Nothing of these seven items is on base: `git cat-file -e <base>:server/…` is absent for
`search-filters.ts`, `dashboard-routes.ts`, `resale.ts`, `markup.ts`, `otp-email.ts`,
`trusted-devices.ts`, and base `server/migrations` stops at `161_atlas_autonomy.sql`.

## 1. Items

| # | Item | PR | Head | Verdict (head named in comment) | Exact-head CI | Merge-list | Spec IDs in the PR tests | Gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | #729 SEARCH-F1 — offers carry every filter field | #747 `feature/search-f1-filter-data` | `21bfa197` (clean, 9 files) | **READY TO MERGE** 2026-11-27T17:31Z | server success, web success, Graphify success | not in the list | `S1-250..253`, `S1-182`, `S1-184c`, `S1-204`, `S1-110a-c`, `S1-112a`, `S1-113a`, `S1-126`, `S1-100..102a` (2 test files) | server half of SEARCH-GAP item 3 only; the filter panel UI is still unbuilt |
| 2 | #731 DASH-1 — role-scoped `GET /api/dashboard/summary` | #774 `feature/dash-1-summary` | `a21c8f3c` (**dirty**, 5 files) | **ACCEPTED** 15:02Z, "carries @90ec20bc to a21c8f3c" | server success, web success (the perf step that was red in M2_STATUS is green here) | not in the list | `S1-111`, `S1-114` (1 test file) | merge-blocked by the base conflict, not by CI; the issue is already CLOSED |
| 3 | #726 SEARCH-GAP ranked top 10 | `docs/analysis/SEARCH-GAP.md` (on base) | — | analysis only, #726 CLOSED | n/a | n/a | no tests of its own | 2 of 10 have a PR (#747 = item 3 server half, #349 = item 2 autocomplete, open/clean @ `2bf93f43`); items 4, 6, 7, 9, 10 have no PR; #670 (item 5) is closed; #599 (item 8) is open/dirty |
| 4 | #1186 resale + Special Offer seal | #1220 `feature/resale-seal-1` | `1331afe9` (clean, **unstable**, 10 files) | **ACCEPTED** 07:30Z @ `74f5a1a5` — 3 commits behind head | server **pending**, web success | not in the list | `S1-258`, `S1-258a/b`, `S1-259`, `S1-259a..h` | acceptance is at an older head, so a carry check is owed; migration `166_booking_special_offer_seal.sql` |
| 5 | #1187 module pricing | #1217 `feature/module-price-1` | `af398d09` (**dirty**, 7 files) | **ACCEPTED** 17:30Z @ `af398d09` | server success, web success | not in the list | `S1-054`, `S1-054a-d`, `S1-055`, `S1-055a-d`, `S1-056`, `S1-056a-h` | base conflict only; migration `163_module_pricing.sql` |
| 6 | #1143 MARKUP-1 customer markup | #1203 `feature/markup-1-customer-markup` | `6d790f8b` (clean, 5 files) | **ACCEPTED** 12:58Z "carries @76e670a1" | server success, web success | not in the list | `S1-270/271/273/273b/274/274b/275/276/276b` | clean and green; only the merge order is missing |
| 7 | #928 e-mail OTP | #928 `feature/otp-1-email` | `25a4fdab` (**dirty**, 11 files) | **ACCEPTED** 18:01Z @ `25a4fdab` | server success, web success, Graphify success | not in the list | `S1-127`, `S1-128` (3 test files) | base conflict; migration `148_email_otp.sql` |
| 8 | #928 continuation — trusted device | #932 `feature/2fa-all-trusted-device` | `2938f05d` (clean, 12 files, base `feature/otp-1-email`) | **ACCEPTED** 21:30Z @ `2938f05d` | server success, web success, Graphify success | not in the list | `S1-128a-c`, `S1-128`, `S1-129a..n` | stacked on #928, so #928 must merge first; migration `147_trusted_devices.sql` |

## 2. What the table says

- All seven items are **ACCEPTED or READY**, and five of the seven heads are green on both jobs.
  The blocking factor is not review and not tests: **none of the seven is in the merge list**, which
  at 00:01Z read `#1333 -> #1334 -> #1265 -> #1373 -> #913`, one code merge per base run.
- Two items are **base-conflict red** (#774, #1217, plus #928), and #1220 is `unstable` with
  `server` still pending. A dirty PR needs a base merge in its own branch before it can enter a
  batch; that is branch work for the owning lanes (Jarvis-D, Jarvis-G), not for this lane.
- Two items share a stack: #932 sits on #928. Merging #932 first would break the OTP pair, so the
  order in the merge list must be #928 then #932.

## 3. Items that cannot make 14 Dec, and why (facts only)

1. **#1187 module pricing** — `mergeable=false / dirty` at `af398d09` and not in the merge list.
   It moves only after a base merge.
2. **#928 + #932 e-mail OTP and trusted device** — #928 is `dirty`; #932 is stacked on it. Both can
   only land after #928 lands, i.e. two base runs minimum for one M2 item pair.
3. **#731 DASH-1** — `dirty` and its own issue is CLOSED, so nothing in the item's own thread asks
   for the base merge. Without that step it stays out of every batch.
4. **#726 SEARCH-GAP, 5 of the 10 rows** (items 4 sorting, 6 map view, 7 empty states, 9 partial
   results, 10 flexible dates) have no open PR at this base, and item 1 (four product tabs) only
   starts when the flight PR stack lands. Item 3's UI half (the filter panel) also has no PR.

Everything else in the table can make the date **if** the merge list takes it: each one is green and
ACCEPTED, and the only cost is its turn in the queue.

## 4. Evidence commands

- PR state and head: `gh api repos/kosker-07/Book4me/pulls/<n> --jq '.mergeable,.mergeable_state,.head.sha'`
- Exact-head CI: `gh api repos/kosker-07/Book4me/commits/<sha>/check-runs --jq '[.check_runs[]|.name+"="+(.conclusion//"pending")]|join(" ")'`
- Verdict: `gh api --paginate ".../issues/<n>/comments?per_page=100" --jq '[.[]|select(.body|test("ACCEPTED|REJECTED|READY TO MERGE"))]|last'`
- Spec IDs: the PR's `tests/` files at its head, regex `S[14]-[0-9]{3}[a-z]?`
- Absence on base: `git cat-file -e origin/claude/clever-thompson-awnwcc:<path>`
