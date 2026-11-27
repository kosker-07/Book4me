# WEEK METRICS - 2026-11-27

Base: `74a76a39` (`claude/clever-thompson-awnwcc`). Measured 2026-11-26T23:50Z - 2026-11-27T00:30Z.
Docs-only. No product code changed. This is a measurement sheet, not a gate.

Method (so the numbers can be re-run):

- LOCK/DONE pairs come from the task issues themselves: the first `LOCK ...` comment and the first
  comment whose first 120 characters contain `DONE`, both on the same issue. Pairs are kept when
  DONE > LOCK and the gap is under 14 h (a longer gap is a stale lease, not a work interval).
- A pair is classed **code** when the PR named in its DONE line touches
  `server/ web/ tests/ infra/ tools/ src/ scripts/ corporate-site/`, and **docs** when the PR touches
  none of those. A pair whose DONE line names no PR, or whose PR files were not read, is **unknown**
  and is excluded from the class means. This is the coverage limit of the table below.
- Week A = 2026-11-23 .. 2026-11-27 (locks up to 00:30Z on 27 Nov). Week B = 2026-11-16 .. 2026-11-22.
- REJECTED counts are a channel proxy (see section 2), not a PR-by-PR verdict census.

## 1. LOCK -> DONE, hours

| scope | n | mean | median | min | max |
|---|---|---|---|---|---|
| Week A 23-27 Nov, product-code tasks | 38 | 1.66 | 0.77 | 0.01 | 6.58 |
| Week A 23-27 Nov, docs tasks | 36 | 0.22 | 0.08 | 0.02 | 2.47 |
| Week B 16-22 Nov, product-code tasks | 20 | 1.42 | 0.24 | 0.03 | 13.46 |
| Week B 16-22 Nov, docs tasks | 3 | 1.18 | 0.06 | 0.05 | 3.44 |

Paired tasks per week are equal (109 and 109), but classification coverage is not: week A has 35
pairs with no PR named in the DONE line, week B has 86. So the week-B docs row (n=3) is not a
measurement of docs work, and the week-B code mean rests on 20 of 109 pairs.

Read this way:

- **Product-code LOCK -> DONE went from 1.42 h (week B) to 1.66 h (week A) on the measurable
  subset.** The medians move the other way, 0.24 h -> 0.77 h. The mean is dragged by a few long
  runs (one 13.46 h pair in week B, three pairs over 6 h in week A), so the honest statement is
  "no improvement; the tail got shorter but the middle got slower".
- **Docs tasks are 7-8x faster than code tasks** (0.22 h mean vs 1.66 h). That is expected: this
  lane's docs tasks are one file plus a PR, and their LOCK -> DONE interval is mostly tool time.

## 2. Queue-policy split: 25 Nov 16:40Z

The owner split the lanes on 2026-11-25T16:40Z (docs-only lane vs code lanes). Comparing work
locked before and after that timestamp, week A only:

| scope | n | mean | median |
|---|---|---|---|
| Product-code, locked before the split | 9 | 2.47 | 2.04 |
| Product-code, locked after the split | 29 | 1.41 | 0.60 |
| Docs, locked before the split | 2 | 0.27 | 0.27 |
| Docs, locked after the split | 34 | 0.21 | 0.08 |

Product-code median LOCK -> DONE fell from 2.04 h to 0.60 h and the mean from 2.47 h to 1.41 h
after the split. The docs count before the split is 2, so nothing can be said about docs work
across the split. Confounder worth naming: after 16:40Z far more docs tasks ran (34 vs 2), so the
code lanes had fewer competing rounds - part of the gain may be queue shape, not lane discipline.

## 3. REJECTED verdicts (channel proxy)

Counted as: distinct `#NNN` numbers that appear in a comment whose first 200 characters contain
`REJECT` on the two coordination feeds (issue #60 and issue #753), excluding the channel ids
themselves. Mentions inside summaries are included, so this over-counts repeated references and
under-counts verdicts posted only on the PR thread.

| week | distinct numbers with a REJECT token | most frequently repeated |
|---|---|---|
| Week A 23-27 Nov | 57 | #756 (6), #880 (6), #772 (4), #792 (4), #902 (4), #913 (4) |
| Week B 16-22 Nov | 28 | #48 (3), #126 (3), #136 (3), #174 (3), #204 (3) |

Week A therefore had roughly twice the channel-visible rejection traffic of week B, and the
week-B list is dominated by old numbers quoted in status notes rather than fresh verdicts. A
verdict census would need one comments read per open PR (335 open PRs) and was not run in this
round; do not quote these as verdict counts.

## 4. Open queue now (for the Friday calendar)

Measured from the pull list at 00:26Z:

| metric | count |
|---|---|
| Open PRs, all states | 335 |
| Open PRs, not draft | 310 |
| Open PRs, not draft, V1 scope (title/branch has no parked keyword) | 224 |
| Open PRs, not draft, parked scope (mapping, flight, transfer, tour, package, CRM, outbound, real supplier, cache-lock, 4guard/4ledger/4care/4link/4scout) | 86 |
| Open PRs, not draft, this lane's docs branches (`docs/`, `analysis/`) | 140 |
| Open P0 issues | 7 |

Open P0 issues: #14, #16, #17, #18, #59, #191, #196. Six of them are evidence-complete on base and
open only pending a close decision; #59 is the Phase-1 umbrella and cannot close before
`docs/PRODUCTION_READINESS.md` section 6 gates are green. #753 is the coordination channel and is no
longer counted here.

Calendar read:

- **The docs lane is the backlog, not the queue.** 140 of 310 non-draft PRs are this lane's docs
  branches. Merging them changes the count more than new work does.
- **V1 code work is 224 non-draft PRs** on the keyword proxy. A parked-keyword filter is a proxy:
  a transfer doc titled without the word "transfer" lands in the V1 bucket, so treat 224 as an
  upper bound.
- **P0 has no code left.** All 7 are either closeable or blocked on an owner/CI decision.

## 5. What this sheet does not say

- It does not measure PR quality, review cost per PR, or merge rate.
- It does not compare lanes: the LOCK -> DONE interval depends on round length (50 min wrapper),
  so a lane with many one-file tasks looks faster by construction.
- The REJECTED rows are mentions, not verdicts, and the class means rest on partial PR-based
  classification (38/109 week A code pairs, 20/109 week B).
