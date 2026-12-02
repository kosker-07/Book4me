# M1 triage 8 - open V1 pull requests at base `1e7b75b4`

Measured 2026-11-28T18:45Z. Docs-only; no code, test or spec file is touched by this PR.

**Scope.** Every open **non-draft** pull request whose base is `claude/clever-thompson-awnwcc` - **259** PRs. Draft PRs and PRs that target a stack branch are out of scope (a stack branch PR is listed on its own parent's row).

**Sources (all read-only, no repo exploration).**

- PR state, head, verdicts: one GraphQL sweep of `pullRequests(states: OPEN)` with `comments(last: 6)`, then `GET /repos/kosker-07/Book4me/pulls/{n}` for every row to settle `mergeable_state` (GraphQL answered `UNKNOWN` for 60 rows on the first pass).
- Exact-head CI: `GET /commits/{head}/check-runs`, taking the `server` and `web` job conclusions at the row's own head sha. `-` means the workflow does not select that PR's paths (a docs-only PR runs no server/web job at all).
- Dirty file class: `git merge-tree --write-tree --name-only origin/1e7b75b4 origin/<branch>` per dirty row, after `git fetch --filter=blob:none` of that branch. Only the conflicted paths are reported, never the whole diff.
- Row order: the order the PRs appear in #1196 section 3, then the rest by number.

**Verdict rule.** The newest comment whose first 400 characters carry `ACCEPTED`, `REJECTED` or `HOLD`. The sha is the commit a comment names; `same head?` is `yes` only when that sha is the row's head. A verdict with no sha is `no` by definition - it was decided somewhere else.

## 1. Summary

| counter | value |
|---|---|
| open non-draft PRs on base | 259 |
| mergeable `clean` | 189 |
| mergeable `dirty` | 62 |
| mergeable `unstable` (green state pending, no conflict) | 8 |
| accepted at the exact head + clean + server/web green | 53 |
| verdict older than the head (or no sha in the verdict) | 96 |
| no verdict in the last 6 comments | 58 |
| rejected at any head | 18 |
| dirty: ci3-baseline only | 11 |
| dirty: CODEMAP only | 6 |
| dirty: product or workflow file | 45 |

## 2. Table

`ms` = `mergeable_state` from `GET /pulls/{n}`. CI columns are the job conclusions at this row's head. `VERIFY` is the newest `[CHATGPT][VERIFY]` comment state.

| PR | head | ms | server / web at head | last verdict | same head? | VERIFY | dirty class |
|---|---|---|---|---|---|---|---|
| #1413 | `d463a7fe` | clean | no run (docs-only paths) | ACCEPTED @d463a7fe | yes | none | clean |
| #1414 | `ed7d437b` | dirty | server:success / web:success | ACCEPTED @ed7d437b | yes | none | product: M6.mjs, app.ts, ci3-baseline.json |
| #1203 | `103b2432` | clean | server:success / web:success | ACCEPTED @103b2432 | yes | OK | clean |
| #485 | `e3b69e71` | clean | server:success / web:success | ACCEPTED @e3b69e71 | yes | none | clean |
| #465 | `fb10d578` | clean | server:success / web:success | ACCEPTED @fb10d578 | yes | none | clean |
| #836 | `726ee90f` | clean | server:success / web:- | ACCEPTED @726ee90f | yes | OK | clean |
| #815 | `33ed70b7` | clean | server:success / web:- | ACCEPTED @33ed70b7 | yes | OK | clean |
| #793 | `fc7807f9` | clean | server:success / web:- | ACCEPTED @fc7807f9 | yes | OK | clean |
| #492 | `b0f36275` | dirty | server:success / web:success | no verdict | - | none | ci3 only |
| #1233 | `7388c85a` | clean | server:success / web:success | ACCEPTED @7388c85a | yes | OK | clean |
| #1274 | `d493b9c2` | clean | server:success / web:success | ACCEPTED @d493b9c2 | yes | OK | clean |
| #1336 | `950554e9` | clean | server:success / web:success | ACCEPTED @950554e9 | yes | OK | clean |
| #1220 | `cf09639e` | clean | server:success / web:success | ACCEPTED @cf09639e | yes | OK | clean |
| #1225 | `8cb045ec` | clean | server:success / web:success | ACCEPTED @9f2fa363 | no | none | clean |
| #1343 | `d4d999bf` | unstable | server:failure / web:success | ACCEPTED @d4d999bf | yes | OK | unstable (no conflict) |
| #913 | `ef570bfb` | clean | server:success / web:success | ACCEPTED @ef570bfb | yes | OK | clean |
| #902 | `1facad03` | clean | server:success / web:success | ACCEPTED @1facad03 | yes | OK | clean |
| #910 | `fb1bf565` | clean | server:success / web:success | ACCEPTED @fb1bf565 | yes | OK | clean |
| #423 | `5f84d263` | clean | server:success / web:- | ACCEPTED @5f84d263 | yes | none | clean |
| #772 | `f07c1202` | dirty | server:success / web:success | ACCEPTED @f07c1202 | yes | OK | ci3 only |
| #1401 | `b87dd29d` | clean | server:success / web:success | ACCEPTED @b87dd29d | yes | OK | clean |
| #1234 | `8cf513f5` | clean | server:success / web:success | ACCEPTED @8cf513f5 | yes | asked | clean |
| #1229 | `2319ea90` | clean | server:success / web:success | ACCEPTED @2319ea90 | yes | OK | clean |
| #928 | `4648ff0d` | clean | server:success / web:success | ACCEPTED @4648ff0d | yes | OK | clean |
| #1329 | `65d21f28` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1335 | `f85678a3` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1337 | `c84dd3f0` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1338 | `9b9552b6` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1344 | `d83271ad` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1345 | `2da2a12a` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1346 | `67b10e33` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1350 | `23e37e45` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1351 | `7a3b1283` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1352 | `27a57e45` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1419 | `3d8d0634` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1420 | `73e1f980` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1421 | `781f7c4c` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1434 | `45518f8b` | clean | no run (docs-only paths) | ACCEPTED @45518f8b | yes | none | clean |
| #1435 | `76dd199f` | clean | no run (docs-only paths) | ACCEPTED @0912671b | no | none | clean |
| #1442 | `8881c8be` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1443 | `3881a714` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1450 | `f7df9728` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1451 | `cb79bee5` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1457 | `2ba497bb` | clean | no run (docs-only paths) | ACCEPTED @2ba497bb | yes | none | clean |
| #1313 | `1a0cb54e` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1314 | `6327915f` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1315 | `e419e6aa` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1321 | `ef00e65d` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1459 | `daad6a7d` | clean | no run (docs-only paths) | ACCEPTED @daad6a7d | yes | none | clean |
| #1460 | `ae0e4104` | clean | no run (docs-only paths) | ACCEPTED @ae0e4104 | yes | none | clean |
| #1461 | `58b8d032` | clean | no run (docs-only paths) | ACCEPTED @58b8d032 | yes | none | clean |
| #1467 | `0a89f253` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1468 | `363bd8bd` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1469 | `bb9aeb19` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1478 | `aabb8846` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1120 | `708b8202` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1444 | `c40c86df` | clean | server:success / web:success | REJECTED @c40c86df | yes | none | clean |
| #926 | `85c537de` | dirty | server:success / web:success | HOLD @a798d67b | no | HOLD | ci3 only |
| #1489 | `cdfb6d8d` | clean | no run (docs-only paths) | ACCEPTED @cdfb6d8d | yes | none | clean |
| #1490 | `d2c97d53` | clean | no run (docs-only paths) | ACCEPTED @d2c97d53 | yes | none | clean |
| #1483 | `17c7d3e0` | clean | no run (docs-only paths) | ACCEPTED @17c7d3e0 | yes | none | clean |
| #985 | `06eb4ba8` | dirty | server:success / web:success | ACCEPTED @06eb4ba8 | yes | OK | CODEMAP only |
| #1217 | `2c2657c9` | dirty | server:success / web:success | ACCEPTED @2c2657c9 | yes | OK | CODEMAP only |
| #690 | `b0ae2eac` | clean | server:success / web:success | ACCEPTED @b0ae2eac | yes | OK | clean |
| #686 | `c1944d9e` | clean | server:success / web:success | ACCEPTED @c1944d9e | yes | OK | clean |
| #660 | `1d721cec` | clean | server:success / web:success | ACCEPTED @1d721cec | yes | OK | clean |
| #349 | `dc516ff4` | clean | server:success / web:success | ACCEPTED @dc516ff4 | yes | OK | clean |
| #1230 | `9b7e81f4` | clean | server:success / web:success | ACCEPTED @9b7e81f4 | yes | OK | clean |
| #774 | `8548788b` | clean | server:success / web:success | ACCEPTED @a21c8f3c | no | none | clean |
| #1221 | `44ece1ac` | clean | server:success / web:success | ACCEPTED @44ece1ac | yes | OK | clean |
| #671 | `77c656af` | dirty | server:success / web:success | ACCEPTED @a51d7758 | no | OK | ci3 only |
| #1261 | `3f8bd108` | clean | server:success / web:success | ACCEPTED @ad5d93cf | no | none | clean |
| #1407 | `dff8dc21` | clean | server:success / web:success | ACCEPTED @dff8dc21 | yes | OK | clean |
| #436 | `6b35725e` | clean | server:success / web:success | ACCEPTED @6b35725e | yes | OK | clean |
| #444 | `d47e9f23` | clean | server:success / web:success | ACCEPTED @- | no | none | clean |
| #447 | `1e387cef` | clean | server:success / web:success | ACCEPTED @84f2c09 | no | none | clean |
| #831 | `58fd3b10` | clean | server:success / web:success | ACCEPTED @- | no | none | clean |
| #846 | `44b9a48e` | dirty | server:success / web:success | ACCEPTED @46109333 | no | none | product: M6.mjs, app.ts, ci3-baseline.json |
| #907 | `87666089` | clean | server:success / web:- | ACCEPTED @45861429 | no | OK | clean |
| #1216 | `1507f68c` | clean | no run (docs-only paths) | ACCEPTED @1507f68c | yes | none | clean |
| #871 | `11685285` | clean | server:- / web:success | ACCEPTED @a561998 | no | none | clean |
| #758 | `59c865d5` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1093 | `abed8b1a` | clean | server:success / web:success | ACCEPTED @12345679 | no | none | clean |
| #1393 | `be502c16` | clean | server:success / web:success | ACCEPTED @306048dd | no | OK | clean |
| #369 | `1b95cfb0` | clean | server:success / web:success | ACCEPTED @de61866b | no | none | clean |
| #217 | `00f2e87d` | dirty | server:success / web:success | HOLD @0dd9881 | no | OK | product: M6.mjs, app.ts, ci3-baseline.json |
| #233 | `877111e0` | clean | server:success / web:success | ACCEPTED @44790916 | no | OK | clean |
| #315 | `44658edb` | dirty | server:success / web:success | no verdict | - | none | product: bed4book-v1-server.yml, CODEMAP.md |
| #339 | `b48c0bd9` | dirty | server:cancelled / web:success | REJECTED @b48c0bd | yes | none | ci3 only |
| #346 | `f449c5ae` | dirty | server:success / web:success | ACCEPTED @b496504 | no | none | product: app.ts |
| #350 | `5b69ade2` | dirty | server:success / web:success | HOLD @5b69ade | yes | none | product: registry.ts, tools-map.ts, agent-platform.test.ts |
| #389 | `59d85c3c` | dirty | server:- / web:success | no verdict | - | none | product: app.js |
| #404 | `4a022dfc` | dirty | server:- / web:success | ACCEPTED @- | no | HOLD | product: app.js, i18n.js |
| #408 | `50334610` | dirty | server:success / web:success | ACCEPTED @45719861 | no | none | product: app.ts |
| #419 | `b1a223b8` | dirty | server:- / web:success | ACCEPTED @- | no | none | product: app.js, i18n.js, index.html +1 |
| #422 | `e0316a13` | clean | server:success / web:- | no verdict | - | none | clean |
| #431 | `c474ca01` | dirty | server:cancelled / web:success | ACCEPTED @c474ca0 | yes | HOLD | product: CODEMAP.md, runtime.ts, ai-agent-4desk.test.ts |
| #435 | `4e349722` | clean | server:success / web:success | ACCEPTED @4e349722 | yes | none | clean |
| #438 | `2f01b773` | clean | server:success / web:success | ACCEPTED @08ca2b13 | no | OK | clean |
| #459 | `d4c23190` | dirty | server:success / web:success | ACCEPTED @95cd5d3 | no | asked | product: CODEMAP.md, center-routes.ts |
| #460 | `bf665fb7` | dirty | server:success / web:success | REJECTED @bf665fb | yes | none | product: codemap.mjs |
| #469 | `d3d61029` | dirty | server:success / web:success | ACCEPTED @d3d61029 | yes | OK | product: app.ts |
| #470 | `bba10748` | dirty | server:success / web:- | ACCEPTED @bba10748 | yes | OK | CODEMAP only |
| #477 | `b2e90f4e` | clean | server:success / web:success | REJECTED @b2e90f4 | yes | none | clean |
| #478 | `d0c94d2c` | dirty | server:success / web:success | HOLD @45038305 | no | HOLD | product: finance-routes.ts |
| #490 | `c3e68ef4` | clean | server:success / web:success | HOLD @c3e68ef4 | yes | HOLD | clean |
| #491 | `a6b5da11` | clean | server:success / web:- | ACCEPTED @0b0c19e | no | HOLD | clean |
| #493 | `a001b0c5` | clean | server:success / web:success | no verdict | - | none | clean |
| #497 | `26bd241f` | dirty | server:cancelled / web:success | ACCEPTED @26bd241 | yes | none | product: CODEMAP.md, app.ts |
| #500 | `c2207fb7` | dirty | server:success / web:success | ACCEPTED @a407964 | no | none | product: CODEMAP.md, ci3-baseline.json, codemap.mjs |
| #503 | `7a866fae` | dirty | server:success / web:success | ACCEPTED @e7c3aef | no | none | product: CODEMAP.md, ci3-baseline.json, codemap.mjs |
| #504 | `e1bb0b9d` | dirty | server:success / web:success | ACCEPTED @e1bb0b9 | yes | none | product: approvals.ts, app.ts, ci3-baseline.json |
| #506 | `224b566e` | dirty | server:success / web:success | no verdict | - | none | product: approvals.ts, app.ts, ci3-baseline.json |
| #509 | `a00e16ad` | dirty | server:success / web:success | no verdict | - | none | ci3 only |
| #510 | `d03f8414` | clean | no run (docs-only paths) | HOLD @- | no | none | clean |
| #517 | `2312f1b2` | clean | server:success / web:success | ACCEPTED @86b8de1 | no | none | clean |
| #522 | `8ad9454f` | dirty | server:success / web:success | no verdict | - | none | ci3 only |
| #525 | `7119cb82` | dirty | server:- / web:failure | HOLD @7119cb82 | yes | OK | product: app.js, i18n.js, index.html |
| #528 | `97963266` | clean | server:success / web:success | no verdict | - | none | clean |
| #537 | `0e00f477` | dirty | server:success / web:success | ACCEPTED @cf23fed | no | none | CODEMAP only |
| #539 | `9c54809f` | dirty | server:success / web:success | ACCEPTED @7b04c46 | no | none | product: AGENTS.md |
| #543 | `e03329cf` | dirty | server:- / web:success | REJECTED @e03329c | yes | none | product: compact-five-tabs.e2e.mjs, app.js, i18n.js +1 |
| #544 | `eadf9736` | unstable | server:cancelled / web:success | no verdict | - | none | unstable (no conflict) |
| #547 | `79969133` | dirty | server:- / web:success | ACCEPTED @7996913 | yes | none | product: operator-i18n.e2e.mjs, app.js, i18n.js +1 |
| #551 | `1d5ae522` | dirty | server:success / web:success | ACCEPTED @1d5ae52 | yes | none | product: app.ts |
| #560 | `d5d26d03` | dirty | server:success / web:success | REJECTED @5ade346 | no | OK | product: .gitignore, registry.ts, ci3-baseline.json +1 |
| #564 | `39b15dbc` | unstable | server:failure / web:success | ACCEPTED @ebc94e8 | no | none | unstable (no conflict) |
| #586 | `0bec1383` | unstable | server:cancelled / web:failure | ACCEPTED @0bec138 | yes | asked | unstable (no conflict) |
| #591 | `ad8e6edc` | clean | server:- / web:success | REJECTED @ad8e6edc | yes | none | clean |
| #594 | `b7846dd7` | dirty | server:- / web:success | HOLD @b7846dd7 | yes | none | product: atlas-header.e2e.mjs, owner-assistant.js |
| #595 | `be52f89f` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #596 | `b8c72923` | clean | server:- / web:success | REJECTED @b8c7292 | yes | none | clean |
| #597 | `f025dd7d` | unstable | server:- / web:failure | REJECTED @f025dd7 | yes | none | unstable (no conflict) |
| #599 | `39a7ff9f` | dirty | server:- / web:success | HOLD @39a7ff9f | yes | none | product: app.js |
| #602 | `4315982b` | clean | server:success / web:success | HOLD @45287923 | no | HOLD | clean |
| #604 | `3b251f2b` | dirty | server:- / web:success | ACCEPTED @3b251f2 | yes | HOLD | product: app.js, header.js, index.html +1 |
| #605 | `4afd31e0` | clean | server:success / web:success | HOLD @45547005 | no | HOLD | clean |
| #608 | `13b75eb6` | dirty | server:success / web:success | HOLD @45315445 | no | HOLD | product: CODEMAP.md, ci3-baseline.json |
| #611 | `a0def960` | dirty | server:success / web:success | HOLD @45325548 | no | HOLD | product: CODEMAP.md, ci3-baseline.json |
| #614 | `554a3270` | dirty | server:success / web:success | HOLD @45547034 | no | HOLD | ci3 only |
| #615 | `a9f20a64` | clean | server:success / web:success | HOLD @45542573 | no | HOLD | clean |
| #616 | `cfc56140` | dirty | server:failure / web:- | ACCEPTED @13d5d19 | no | HOLD | product: CODEMAP.md, ci3-baseline.json |
| #617 | `3ac2b527` | unstable | server:cancelled / web:success | ACCEPTED @3ac2b52 | yes | asked | unstable (no conflict) |
| #620 | `3760a61e` | clean | server:- / web:success | HOLD @3760a61e | yes | HOLD | clean |
| #621 | `25323142` | dirty | server:success / web:success | ACCEPTED @45346618 | no | asked | ci3 only |
| #624 | `5537841f` | dirty | server:success / web:success | no verdict | - | none | ci3 only |
| #625 | `d4a4127a` | clean | server:success / web:- | HOLD @45381283 | no | none | clean |
| #631 | `bf58a6ef` | dirty | server:success / web:failure | HOLD @45392169 | no | HOLD | CODEMAP only |
| #638 | `fd917036` | clean | server:success / web:success | ACCEPTED @c7589c4 | no | OK | clean |
| #641 | `2dcc1a09` | clean | server:success / web:success | ACCEPTED @2dcc1a0 | yes | OK | clean |
| #642 | `b23d6bdd` | clean | server:success / web:- | ACCEPTED @78839c0 | no | none | clean |
| #648 | `4eb36b0d` | dirty | server:success / web:- | no verdict | - | none | product: CODEMAP.md, ci3-baseline.json |
| #650 | `0907e8a2` | dirty | server:- / web:success | ACCEPTED @0907e8a | yes | OK | product: app.js |
| #651 | `ecf09ace` | dirty | server:success / web:success | no verdict | - | none | product: finance-routes.ts |
| #657 | `a4b2df0e` | clean | no run (docs-only paths) | ACCEPTED @68cec22 | no | none | clean |
| #658 | `4e887098` | dirty | server:success / web:- | ACCEPTED @5247c1f | no | none | product: AGENTS.md |
| #667 | `381839b3` | clean | server:success / web:success | ACCEPTED @381839b | yes | OK | clean |
| #669 | `c761dc08` | clean | server:success / web:- | HOLD @c761dc0 | yes | HOLD | clean |
| #675 | `2b0e86e5` | clean | server:success / web:success | REJECTED @2b0e86e5 | yes | asked | clean |
| #676 | `3213f7a1` | clean | server:success / web:success | ACCEPTED @9095690 | no | OK | clean |
| #678 | `aa5fc91c` | clean | server:success / web:- | HOLD @45546007 | no | HOLD | clean |
| #700 | `0ecacf6b` | clean | server:success / web:- | HOLD @0ecacf6b | yes | none | clean |
| #707 | `b1997d9f` | clean | server:success / web:success | ACCEPTED @0bd8c9d | no | OK | clean |
| #710 | `755fc3f3` | clean | server:success / web:success | ACCEPTED @45876160 | no | OK | clean |
| #713 | `f3840b13` | clean | server:success / web:- | ACCEPTED @45714423 | no | none | clean |
| #733 | `0edb44da` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #740 | `90d322e4` | clean | no run (docs-only paths) | HOLD @764d5f1 | no | none | clean |
| #743 | `73a795ea` | clean | no run (docs-only paths) | REJECTED @6e27f12 | no | none | clean |
| #748 | `5febcee2` | clean | server:success / web:- | HOLD @45679470 | no | OK | clean |
| #780 | `cc8ac042` | dirty | server:success / web:- | ACCEPTED @9e7b8ad4 | no | none | ci3 only |
| #792 | `380f6d85` | dirty | server:success / web:success | ACCEPTED @dfffdac | no | none | product: finance-routes.ts |
| #797 | `944e1589` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #818 | `6dcfae11` | clean | server:success / web:- | ACCEPTED @45867627 | no | OK | clean |
| #824 | `8e6ca042` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #832 | `cbd53b0e` | dirty | no run (docs-only paths) | no verdict | - | none | product: PILOT-ZERO-OFFERS.md |
| #845 | `ba826417` | dirty | no run (docs-only paths) | HOLD @ba826417 | yes | none | product: PILOT-GUIDE-OPERATOR.md |
| #851 | `d605e39e` | clean | no run (docs-only paths) | ACCEPTED @dc38327 | no | none | clean |
| #861 | `d5ce0019` | clean | no run (docs-only paths) | ACCEPTED @294bb7e | no | none | clean |
| #862 | `ec98bddc` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #870 | `279106b1` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #878 | `192687e4` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #879 | `bec044e3` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #895 | `9e016d31` | clean | no run (docs-only paths) | REJECTED @c04154d4 | no | none | clean |
| #901 | `a080aeb0` | clean | server:success / web:success | ACCEPTED @74471203 | no | none | clean |
| #911 | `de8d1065` | unstable | no run (docs-only paths) | REJECTED @- | no | none | unstable (no conflict) |
| #914 | `f34ce900` | clean | no run (docs-only paths) | ACCEPTED @5480c48 | no | none | clean |
| #917 | `d9b7b27e` | clean | server:success / web:success | REJECTED @56b1c6a5 | no | none | clean |
| #921 | `fd2d2bbb` | dirty | server:success / web:- | ACCEPTED @1959aac4 | no | none | CODEMAP only |
| #922 | `21cc2ee8` | dirty | server:failure / web:success | REJECTED @a5291ed9 | no | none | product: CODEMAP.md, ci3-baseline.json |
| #923 | `24258a3e` | clean | no run (docs-only paths) | ACCEPTED @7c85b2bb | no | none | clean |
| #924 | `d880209f` | clean | no run (docs-only paths) | ACCEPTED @4e92aaa0 | no | none | clean |
| #936 | `a466d28e` | dirty | server:success / web:success | REJECTED @45778040 | no | none | product: CODEMAP.md, ci3-baseline.json |
| #937 | `0ecdf693` | dirty | server:success / web:success | REJECTED @3757a6e6 | no | none | product: CODEMAP.md, ci3-baseline.json, codemap.mjs |
| #939 | `b6f9bf1d` | clean | no run (docs-only paths) | ACCEPTED @22ff8707 | no | none | clean |
| #941 | `84c90742` | dirty | server:failure / web:success | ACCEPTED @19947064 | no | none | product: bed4book-web-ui.yml, CODEMAP.md |
| #945 | `bdfe300b` | clean | no run (docs-only paths) | ACCEPTED @2e58dca6 | no | none | clean |
| #947 | `bbdbae80` | clean | no run (docs-only paths) | ACCEPTED @b9b42742 | no | none | clean |
| #949 | `f7f466d4` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #953 | `7c4b9a72` | clean | no run (docs-only paths) | HOLD @c68b39ab | no | none | clean |
| #954 | `d0d11ea0` | dirty | server:success / web:- | no verdict | - | none | product: bed4book-v1-server.yml, CODEMAP.md |
| #955 | `fec1f235` | clean | no run (docs-only paths) | ACCEPTED @089c9761 | no | none | clean |
| #958 | `ba66ea32` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #962 | `62394239` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #963 | `370dc112` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #964 | `553a8d48` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #970 | `228b436b` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #972 | `b951d74e` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #973 | `724daea7` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #974 | `528ae723` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #999 | `58521365` | clean | server:success / web:success | ACCEPTED @58521365 | yes | OK | clean |
| #1001 | `d15fe5ff` | clean | server:success / web:success | ACCEPTED @d15fe5ff | yes | OK | clean |
| #1138 | `7eec99a2` | clean | no run (docs-only paths) | ACCEPTED @7eec99a2 | yes | none | clean |
| #1139 | `35b7624d` | clean | no run (docs-only paths) | ACCEPTED @35b7624d | yes | none | clean |
| #1141 | `0e3d0316` | clean | no run (docs-only paths) | ACCEPTED @0e3d0316 | yes | none | clean |
| #1149 | `9f012e39` | clean | no run (docs-only paths) | ACCEPTED @9f012e39 | yes | none | clean |
| #1150 | `b860958c` | clean | no run (docs-only paths) | ACCEPTED @b860958c | yes | none | clean |
| #1151 | `1d184b65` | clean | no run (docs-only paths) | ACCEPTED @1d184b65 | yes | none | clean |
| #1158 | `5f1b6018` | dirty | no run (docs-only paths) | ACCEPTED @74a76a39 | no | none | product: app.js, i18n.js, styles.css |
| #1159 | `1dc546b7` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1160 | `9ee0d3f2` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1161 | `43c2020e` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1165 | `a2473245` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1166 | `ad80a1d3` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1169 | `0a512243` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1170 | `35800685` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1171 | `0d6f77c7` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1179 | `dac3b1bc` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1208 | `1bd7b2fc` | unstable | server:failure / web:- | ACCEPTED @1bd7b2fc | yes | OK | unstable (no conflict) |
| #1224 | `7dd6dbda` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1226 | `df3a13ac` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1252 | `47f860ee` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1253 | `4e5e2bda` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1254 | `bcffb71f` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1255 | `43cd0a1b` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1256 | `8e8d9ff1` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1262 | `9298e76a` | clean | no run (docs-only paths) | ACCEPTED @9298e76a | yes | none | clean |
| #1263 | `e573d0f0` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1264 | `9b20a7ae` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1271 | `01342e25` | clean | no run (docs-only paths) | REJECTED @01342e25 | yes | none | clean |
| #1323 | `d7e8d2f3` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1357 | `ccd3d640` | clean | no run (docs-only paths) | ACCEPTED @ccd3d640 | yes | none | clean |
| #1358 | `bb6c0be8` | clean | no run (docs-only paths) | ACCEPTED @bb6c0be8 | yes | none | clean |
| #1360 | `f77c7ca2` | clean | no run (docs-only paths) | ACCEPTED @f77c7ca2 | yes | none | clean |
| #1366 | `a65b7ae3` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1367 | `4b852369` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1368 | `cf20fffe` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1374 | `c87aa0d1` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1375 | `e3c7181b` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1376 | `15a6971a` | clean | no run (docs-only paths) | ACCEPTED @- | no | none | clean |
| #1379 | `5eb99490` | clean | no run (docs-only paths) | ACCEPTED @5eb99490 | yes | none | clean |
| #1380 | `352a89d7` | clean | no run (docs-only paths) | ACCEPTED @352a89d7 | yes | none | clean |
| #1385 | `a3da49c7` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1386 | `cfa4d878` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1397 | `1b75ba12` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1415 | `568cd9be` | clean | no run (docs-only paths) | ACCEPTED @2a4ec582 | no | none | clean |
| #1422 | `187cd0bd` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1429 | `6d779004` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1479 | `bf39859c` | clean | no run (docs-only paths) | no verdict | - | none | clean |
| #1497 | `790ed6f8` | clean | no run (docs-only paths) | no verdict | - | none | clean |

## 3. READY candidates (53)

Accepted at the exact head, `clean`, and no failing server/web job at that head. Docs-only rows list `no run` - the two workflows do not select `docs/**`, so a missing run is not a gap.

| PR | head | server / web | verdict |
|---|---|---|---|
| #1413 | `d463a7fe` | no run (docs-only paths) | ACCEPTED @d463a7fe |
| #1203 | `103b2432` | server:success / web:success | ACCEPTED @103b2432 |
| #485 | `e3b69e71` | server:success / web:success | ACCEPTED @e3b69e71 |
| #465 | `fb10d578` | server:success / web:success | ACCEPTED @fb10d578 |
| #836 | `726ee90f` | server:success / web:- | ACCEPTED @726ee90f |
| #815 | `33ed70b7` | server:success / web:- | ACCEPTED @33ed70b7 |
| #793 | `fc7807f9` | server:success / web:- | ACCEPTED @fc7807f9 |
| #1233 | `7388c85a` | server:success / web:success | ACCEPTED @7388c85a |
| #1274 | `d493b9c2` | server:success / web:success | ACCEPTED @d493b9c2 |
| #1336 | `950554e9` | server:success / web:success | ACCEPTED @950554e9 |
| #1220 | `cf09639e` | server:success / web:success | ACCEPTED @cf09639e |
| #913 | `ef570bfb` | server:success / web:success | ACCEPTED @ef570bfb |
| #902 | `1facad03` | server:success / web:success | ACCEPTED @1facad03 |
| #910 | `fb1bf565` | server:success / web:success | ACCEPTED @fb1bf565 |
| #423 | `5f84d263` | server:success / web:- | ACCEPTED @5f84d263 |
| #1401 | `b87dd29d` | server:success / web:success | ACCEPTED @b87dd29d |
| #1234 | `8cf513f5` | server:success / web:success | ACCEPTED @8cf513f5 |
| #1229 | `2319ea90` | server:success / web:success | ACCEPTED @2319ea90 |
| #928 | `4648ff0d` | server:success / web:success | ACCEPTED @4648ff0d |
| #1434 | `45518f8b` | no run (docs-only paths) | ACCEPTED @45518f8b |
| #1457 | `2ba497bb` | no run (docs-only paths) | ACCEPTED @2ba497bb |
| #1459 | `daad6a7d` | no run (docs-only paths) | ACCEPTED @daad6a7d |
| #1460 | `ae0e4104` | no run (docs-only paths) | ACCEPTED @ae0e4104 |
| #1461 | `58b8d032` | no run (docs-only paths) | ACCEPTED @58b8d032 |
| #1489 | `cdfb6d8d` | no run (docs-only paths) | ACCEPTED @cdfb6d8d |
| #1490 | `d2c97d53` | no run (docs-only paths) | ACCEPTED @d2c97d53 |
| #1483 | `17c7d3e0` | no run (docs-only paths) | ACCEPTED @17c7d3e0 |
| #690 | `b0ae2eac` | server:success / web:success | ACCEPTED @b0ae2eac |
| #686 | `c1944d9e` | server:success / web:success | ACCEPTED @c1944d9e |
| #660 | `1d721cec` | server:success / web:success | ACCEPTED @1d721cec |
| #349 | `dc516ff4` | server:success / web:success | ACCEPTED @dc516ff4 |
| #1230 | `9b7e81f4` | server:success / web:success | ACCEPTED @9b7e81f4 |
| #1221 | `44ece1ac` | server:success / web:success | ACCEPTED @44ece1ac |
| #1407 | `dff8dc21` | server:success / web:success | ACCEPTED @dff8dc21 |
| #436 | `6b35725e` | server:success / web:success | ACCEPTED @6b35725e |
| #1216 | `1507f68c` | no run (docs-only paths) | ACCEPTED @1507f68c |
| #435 | `4e349722` | server:success / web:success | ACCEPTED @4e349722 |
| #641 | `2dcc1a09` | server:success / web:success | ACCEPTED @2dcc1a0 |
| #667 | `381839b3` | server:success / web:success | ACCEPTED @381839b |
| #999 | `58521365` | server:success / web:success | ACCEPTED @58521365 |
| #1001 | `d15fe5ff` | server:success / web:success | ACCEPTED @d15fe5ff |
| #1138 | `7eec99a2` | no run (docs-only paths) | ACCEPTED @7eec99a2 |
| #1139 | `35b7624d` | no run (docs-only paths) | ACCEPTED @35b7624d |
| #1141 | `0e3d0316` | no run (docs-only paths) | ACCEPTED @0e3d0316 |
| #1149 | `9f012e39` | no run (docs-only paths) | ACCEPTED @9f012e39 |
| #1150 | `b860958c` | no run (docs-only paths) | ACCEPTED @b860958c |
| #1151 | `1d184b65` | no run (docs-only paths) | ACCEPTED @1d184b65 |
| #1262 | `9298e76a` | no run (docs-only paths) | ACCEPTED @9298e76a |
| #1357 | `ccd3d640` | no run (docs-only paths) | ACCEPTED @ccd3d640 |
| #1358 | `bb6c0be8` | no run (docs-only paths) | ACCEPTED @bb6c0be8 |
| #1360 | `f77c7ca2` | no run (docs-only paths) | ACCEPTED @f77c7ca2 |
| #1379 | `5eb99490` | no run (docs-only paths) | ACCEPTED @5eb99490 |
| #1380 | `352a89d7` | no run (docs-only paths) | ACCEPTED @352a89d7 |

## 4. Dirty, and who owns the resolution (62)

| class | count | who resolves |
|---|---|---|
| ci3-baseline only | 11 | the author: union the mutation baseline, or the merger's `#1491`-style task |
| CODEMAP only | 6 | take base's `docs/CODEMAP.md`; the codemap workflow regenerates it |
| product / workflow file | 45 | the author's base merge; no worker may resolve a product conflict |

Rows with a `ci3 only` or `CODEMAP only` class are the cheap unlocks: the conflict is a generated or shared file, not the PR's own logic. Product-file rows need the author.

## 5. Verdict older than the head (96)

The verdict exists but names a commit other than the head, so it does not cover the current code. Split: 88 ACCEPTED, 8 REJECTED.

| PR | head | verdict at | ms |
|---|---|---|---|
| #1225 | `8cb045ec` | ACCEPTED @9f2fa363 | clean |
| #1329 | `65d21f28` | ACCEPTED @- | clean |
| #1335 | `f85678a3` | ACCEPTED @- | clean |
| #1337 | `c84dd3f0` | ACCEPTED @- | clean |
| #1338 | `9b9552b6` | ACCEPTED @- | clean |
| #1344 | `d83271ad` | ACCEPTED @- | clean |
| #1345 | `2da2a12a` | ACCEPTED @- | clean |
| #1346 | `67b10e33` | ACCEPTED @- | clean |
| #1350 | `23e37e45` | ACCEPTED @- | clean |
| #1351 | `7a3b1283` | ACCEPTED @- | clean |
| #1352 | `27a57e45` | ACCEPTED @- | clean |
| #1419 | `3d8d0634` | ACCEPTED @- | clean |
| #1420 | `73e1f980` | ACCEPTED @- | clean |
| #1421 | `781f7c4c` | ACCEPTED @- | clean |
| #1435 | `76dd199f` | ACCEPTED @0912671b | clean |
| #1442 | `8881c8be` | ACCEPTED @- | clean |
| #1443 | `3881a714` | ACCEPTED @- | clean |
| #1450 | `f7df9728` | ACCEPTED @- | clean |
| #1451 | `cb79bee5` | ACCEPTED @- | clean |
| #1313 | `1a0cb54e` | ACCEPTED @- | clean |
| #1314 | `6327915f` | ACCEPTED @- | clean |
| #1315 | `e419e6aa` | ACCEPTED @- | clean |
| #1321 | `ef00e65d` | ACCEPTED @- | clean |
| #1467 | `0a89f253` | ACCEPTED @- | clean |
| #1468 | `363bd8bd` | ACCEPTED @- | clean |
| #1469 | `bb9aeb19` | ACCEPTED @- | clean |
| #1478 | `aabb8846` | ACCEPTED @- | clean |
| #774 | `8548788b` | ACCEPTED @a21c8f3c | clean |
| #671 | `77c656af` | ACCEPTED @a51d7758 | dirty |
| #1261 | `3f8bd108` | ACCEPTED @ad5d93cf | clean |
| #444 | `d47e9f23` | ACCEPTED @- | clean |
| #447 | `1e387cef` | ACCEPTED @84f2c09 | clean |
| #831 | `58fd3b10` | ACCEPTED @- | clean |
| #846 | `44b9a48e` | ACCEPTED @46109333 | dirty |
| #907 | `87666089` | ACCEPTED @45861429 | clean |
| #871 | `11685285` | ACCEPTED @a561998 | clean |
| #1093 | `abed8b1a` | ACCEPTED @12345679 | clean |
| #1393 | `be502c16` | ACCEPTED @306048dd | clean |
| #369 | `1b95cfb0` | ACCEPTED @de61866b | clean |
| #233 | `877111e0` | ACCEPTED @44790916 | clean |
| #346 | `f449c5ae` | ACCEPTED @b496504 | dirty |
| #404 | `4a022dfc` | ACCEPTED @- | dirty |
| #408 | `50334610` | ACCEPTED @45719861 | dirty |
| #419 | `b1a223b8` | ACCEPTED @- | dirty |
| #438 | `2f01b773` | ACCEPTED @08ca2b13 | clean |
| #459 | `d4c23190` | ACCEPTED @95cd5d3 | dirty |
| #491 | `a6b5da11` | ACCEPTED @0b0c19e | clean |
| #500 | `c2207fb7` | ACCEPTED @a407964 | dirty |
| #503 | `7a866fae` | ACCEPTED @e7c3aef | dirty |
| #517 | `2312f1b2` | ACCEPTED @86b8de1 | clean |
| #537 | `0e00f477` | ACCEPTED @cf23fed | dirty |
| #539 | `9c54809f` | ACCEPTED @7b04c46 | dirty |
| #560 | `d5d26d03` | REJECTED @5ade346 | dirty |
| #564 | `39b15dbc` | ACCEPTED @ebc94e8 | unstable |
| #616 | `cfc56140` | ACCEPTED @13d5d19 | dirty |
| #621 | `25323142` | ACCEPTED @45346618 | dirty |
| #638 | `fd917036` | ACCEPTED @c7589c4 | clean |
| #642 | `b23d6bdd` | ACCEPTED @78839c0 | clean |
| #657 | `a4b2df0e` | ACCEPTED @68cec22 | clean |
| #658 | `4e887098` | ACCEPTED @5247c1f | dirty |
| #676 | `3213f7a1` | ACCEPTED @9095690 | clean |
| #707 | `b1997d9f` | ACCEPTED @0bd8c9d | clean |
| #710 | `755fc3f3` | ACCEPTED @45876160 | clean |
| #713 | `f3840b13` | ACCEPTED @45714423 | clean |
| #743 | `73a795ea` | REJECTED @6e27f12 | clean |
| #780 | `cc8ac042` | ACCEPTED @9e7b8ad4 | dirty |
| #792 | `380f6d85` | ACCEPTED @dfffdac | dirty |
| #818 | `6dcfae11` | ACCEPTED @45867627 | clean |
| #851 | `d605e39e` | ACCEPTED @dc38327 | clean |
| #861 | `d5ce0019` | ACCEPTED @294bb7e | clean |
| #870 | `279106b1` | ACCEPTED @- | clean |
| #895 | `9e016d31` | REJECTED @c04154d4 | clean |
| #901 | `a080aeb0` | ACCEPTED @74471203 | clean |
| #911 | `de8d1065` | REJECTED @- | unstable |
| #914 | `f34ce900` | ACCEPTED @5480c48 | clean |
| #917 | `d9b7b27e` | REJECTED @56b1c6a5 | clean |
| #921 | `fd2d2bbb` | ACCEPTED @1959aac4 | dirty |
| #922 | `21cc2ee8` | REJECTED @a5291ed9 | dirty |
| #923 | `24258a3e` | ACCEPTED @7c85b2bb | clean |
| #924 | `d880209f` | ACCEPTED @4e92aaa0 | clean |
| #936 | `a466d28e` | REJECTED @45778040 | dirty |
| #937 | `0ecdf693` | REJECTED @3757a6e6 | dirty |
| #939 | `b6f9bf1d` | ACCEPTED @22ff8707 | clean |
| #941 | `84c90742` | ACCEPTED @19947064 | dirty |
| #945 | `bdfe300b` | ACCEPTED @2e58dca6 | clean |
| #947 | `bbdbae80` | ACCEPTED @b9b42742 | clean |
| #955 | `fec1f235` | ACCEPTED @089c9761 | clean |
| #1158 | `5f1b6018` | ACCEPTED @74a76a39 | dirty |
| #1252 | `47f860ee` | ACCEPTED @- | clean |
| #1366 | `a65b7ae3` | ACCEPTED @- | clean |
| #1367 | `4b852369` | ACCEPTED @- | clean |
| #1368 | `cf20fffe` | ACCEPTED @- | clean |
| #1374 | `c87aa0d1` | ACCEPTED @- | clean |
| #1375 | `e3c7181b` | ACCEPTED @- | clean |
| #1376 | `15a6971a` | ACCEPTED @- | clean |
| #1415 | `568cd9be` | ACCEPTED @2a4ec582 | clean |

## 6. What this table does not say

- The `VERIFY` column only reads comments on the pull request. A ChatGPT VERIFY posted on the task issue is not visible here.
- A `clean` row with no verdict is not ready: the merge needs an ACCEPTED that names the head.
- `unstable` means `mergeable: true` with a pending or failing non-server/web job (Graphify, mutation, perf). It is not a conflict, and no dirty class applies.
- CI conclusions are the check-run conclusions at the head at read time. A job that was re-run after a failure shows the newest conclusion, not the history.

