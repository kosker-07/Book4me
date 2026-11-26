# V1 spec traceability: spec ID to base test, open PR, or nothing

Issue #966 (V1-TRACE), SERHAT lane, docs only.

- Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26)
- Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`, 394 lines
- Scope: the V1 sections named in the issue - S1.2, S1.2b, S1.3 to S1.12, S1.21, S1.25 to S1.27 -
  which hold **110 distinct spec IDs**
- `docs/BED4BOOK_Proje_Sartnamesi.md` carries no `S1-` ID of its own (0 matches), so the ek file is
  the whole input. PR counts here are the sweep snapshot and drift by the hour: 241 open when the
  sweep ran, 244 on 2026-11-26T11:52Z, of which 79 carry a `docs/` or `analysis/` head
  (`gh pr list --state open --json headRefName`). Docs-only PRs are not counted as "an open PR".

## 1. Result

| status | IDs | meaning |
|---|---|---|
| covered | 35 | a test file on base names the ID outside a comment |
| PR | 36 | an open code PR names the ID in its title |
| PR (range) | 17 | an open PR claims the ID inside a range such as `S1-262..S1-269` |
| PR (body) | 8 | only the PR body names the ID |
| comment | 4 | the ID appears in a test file only inside a comment |
| none | 10 | no test, no open PR, no range |
| **total** | **110** | |

**35 of 110 V1 IDs have a check on base today. 61 are claimed by an open PR. 4 are comment-only.
10 have nothing.** A further 5 IDs (S1-263 to S1-267) have no per-ID trace but sit inside the range
`S1-262..S1-269` that PR #943 puts in its title, so a reader who counts only literal tokens would
over-report the gap. Section 3 sorts that out; section 4 lists the range claims.

Per area:

| area | name | ids | covered | comment | PR | range | body | none |
|---|---|---|---|---|---|---|---|---|
| S1.2 | Operator departments / menu | 4 | 3 | 0 | 0 | 0 | 0 | 1 |
| S1.2b | Operator staff and dept permissions | 5 | 0 | 0 | 1 | 0 | 0 | 4 |
| S1.3 | DMC panel | 5 | 4 | 0 | 1 | 0 | 0 | 0 |
| S1.4 | Credit chain and booking approval | 6 | 2 | 0 | 2 | 2 | 0 | 0 |
| S1.5 | DMC onboarding and contract | 9 | 7 | 0 | 2 | 0 | 0 | 0 |
| S1.6 | Package x module matrix | 4 | 1 | 3 | 0 | 0 | 0 | 0 |
| S1.7 | Demo fixes and support mode | 5 | 3 | 0 | 0 | 0 | 2 | 0 |
| S1.8 | Product owner rules and language | 4 | 1 | 1 | 2 | 0 | 0 | 0 |
| S1.9 | Operations, flight, finance details | 16 | 1 | 0 | 7 | 0 | 6 | 2 |
| S1.10 | Commercial terms and payment | 4 | 3 | 0 | 1 | 0 | 0 | 0 |
| S1.11 | Shared workspace and intervention | 9 | 5 | 0 | 1 | 3 | 0 | 0 |
| S1.12 | Security, privacy, production | 9 | 2 | 0 | 7 | 0 | 0 | 0 |
| S1.21 | CRM (post-V1 by order, listed as briefed) | 9 | 3 | 0 | 6 | 0 | 0 | 0 |
| S1.25 | Corporate site | 3 | 0 | 0 | 0 | 0 | 0 | 3 |
| S1.26 | Product ownership and open-for-sale | 8 | 0 | 0 | 2 | 6 | 0 | 0 |
| S1.27 | Transfer sale and operations (V1) | 10 | 0 | 0 | 4 | 6 | 0 | 0 |

Two areas need attention before the rest:

- **S1.2b (operator staff and department permissions) is 4 of 5 uncovered.** The section is one day
  old (added 26 Nov) and has no test and no code PR. Every operator screen depends on it.
- **S1.25 (corporate site) is 3 of 3 uncovered.** It is the only V1 section with no test on base and
  no PR at all, range or literal.

## 2. How to read a status

- `covered`: at least one file under `tests/` names the ID on a **non-comment** line (test title,
  describe name, assertion message). Lettered refinements count: a test titled `S1-042c` covers
  `S1-042`, so the count is not fooled by the suffix style the DMC tests use.
- `comment`: the ID appears under `tests/` only inside a `//` or `*` comment. No assertion names it.
- `PR`: an open **code** PR names the ID in its title.
- `PR (range)`: an open PR declares a span (`S1-262..S1-269`) that contains the ID. The PR does not
  name that ID on its own.
- `PR (body)`: only the PR body names it, as a literal token.
- `none`: nothing on base, nothing open.

Docs-only PRs never count as "an open PR", so a documentation task cannot make an ID look
implemented - including this one.

## 3. The 15 IDs with no per-ID trace

Ten are unowned. Five are inside #943's declared range and should not be handed to a new task before
that PR is checked. Order is pilot impact, not spec order.

| # | ID | spec line | clause (short) | claim | why it matters for the pilot |
|---|---|---|---|---|---|
| 1 | S1-014 | 55 | Department membership enforced in menu and API | none | Gates every operator screen; S1.2b cannot ship without it |
| 2 | S1-016 | 55 | Department template plus per-user grant/revoke, revoke wins | none | Effective permission is computed, not read; nothing checks the arithmetic |
| 3 | S1-017 | 55 | Permission changes written to audit and shown in Audit log | none | There is no audit screen in `web/` at base |
| 4 | S1-018 | 55 | Unauthorised department call refused, foreign record 404 | none | Cross-tenant access rule with no test |
| 5 | S1-012 | 43 | Guide assignment and the voucher sales gate | none | Voucher sales gate is one of the S1.2 acceptance criteria |
| 6 | S1-108 | 137 | Statement movements and running balance match the ledger | none | Money visibility for agency and DMC |
| 7 | S1-109 | 137 | Statement scope (own / child / foreign 404) and PDF/CSV output | none | Tenant scope on a downloadable file |
| 8 | S1-263 | 394 | Daily transfer screen: arrivals/departures columns, grouping, filters | #943 range | First screen the transfer desk opens |
| 9 | S1-264 | 394 | Vehicle/driver assignment, one flight split across vehicles, capacity refusal | #943 range | Capacity oversell lives here |
| 10 | S1-265 | 394 | Pickup-time suggestion from the airport-region value, manual override kept | #943 range | A wrong pickup time is a missed guest |
| 11 | S1-266 | 394 | Status transitions and no-show | #943 range | No-show has a price effect through S1.23 |
| 12 | S1-267 | 394 | Driver list, hotel pickup list, welcome sign, daily report, e-mail | #943 range | The only paper the operation hands out |
| 13 | S1-240 | 347 | Corporate site uses the same design tokens and header as the app | none | Public face; no user session, so it can ship last |
| 14 | S1-241 | 347 | SEO tags, hreflang, canonical, sitemap, robots | none | Marketing reach only |
| 15 | S1-242 | 347 | Only audited claims, four languages plus RTL, Lighthouse thresholds | none | Claims audit and RTL; measurable at the end |

Groups: rows 1-5 are access, 6-7 money visibility, 8-12 the transfer operations panel, 13-15 the
public site. If Claude wants the smallest set that unblocks the pilot, rows 1-7 are it: those seven
are the only pilot-blocking IDs with no claim at all.

Three near misses that look uncovered but are not: **S1-104, S1-105** are claimed by #913 and
**S1-116, S1-117** by #920. Do not open a second task on those.

## 4. IDs an open PR claims without naming them individually

**4a. Range claims (17 IDs).** The PR declares a span in its title or body.

| ID(s) | spec line | PR | span as written |
|---|---|---|---|
| S1-031, S1-032 | 90 | #676 | `S1-030..S1-035` |
| S1-115, S1-116, S1-117 | 160 | #920 | `S1-115..117` |
| S1-251 to S1-256 | 361 | #961 | `S1-250..S1-257` |
| S1-261 | 394 | #933 | `S1-260..262` |
| S1-263 to S1-267 | 394 | #943 | `S1-262..S1-269` |

A range is a promise, not a measurement: the branch may implement only part of the span. Since the
code map forbids reading diffs, this table cannot tell which half landed. When any of these PRs
merges, re-run the recipe in section 9 and the statuses settle on their own.

**4b. Body-only literal claims (8 IDs).**

| ID | spec line | open PR(s) | block it belongs to |
|---|---|---|---|
| S1-061 | 118 | #649 | demo fixes |
| S1-062 | 118 | #649 | demo fixes |
| S1-090 | 145 | #657 | transfer/flight times |
| S1-095 | 145 | #657 | HR and country parameters |
| S1-104 | 134 | #913 | sub-agency collection |
| S1-105 | 134 | #913 | operator collection and DMC payment |
| S1-106 | 134 | #913 | record is immutable, reverse entry |
| S1-107 | 134 | #913 | scope refusal and owner approval above threshold |

Three PRs carry these blocks. If any one of them is dropped, its IDs become `none` immediately: none
of the eight has a test on base.

- #913 carries the whole collection/payment ledger block (S1-104 to S1-107).
- #920 carries the download scope and masking pair (S1-116, S1-117) plus S1-115.
- #961 carries six of the eight product-ownership IDs (S1-251 to S1-256).

## 5. The 4 IDs whose only trace is a comment

| ID | spec line | file that names it |
|---|---|---|
| S1-050 | 109 | `f2-package-matrix.integration.test.ts` |
| S1-051 | 109 | `f2-package-matrix.integration.test.ts` |
| S1-052 | 109 | `f1-permissions.test.ts` |
| S1-071 | 124 | `j24-proforma-issuer.integration.test.ts` |

The behaviour may well be tested in those files - the package matrix does exist - but no test title or
non-comment line names these four IDs, so a trace search by ID finds nothing. #902 (module gate) is the
PR that would make S1-050 and S1-051 traceable.

## 6. Trace table (110 IDs)

`spec line` is the first line in the spec that names the ID; in most sections all IDs of the section
sit on one line (the Test ID line). `base test file(s)` lists at most two, then `+N`.

| ID | spec line | V1 area | base test file(s) | open code PR | status |
|---|---|---|---|---|---|
| S1-010 | 43 | Operator departments / menu | `department-menu.e2e.mjs` | #756 (body) | covered |
| S1-011 | 43 | Operator departments / menu | `s1-011-013-module-gate.integration.test.ts` | - | covered |
| S1-012 | 43 | Operator departments / menu | - | - | none |
| S1-013 | 43 | Operator departments / menu | `f2-package-matrix.integration.test.ts`, `s1-011-013-module-gate.integration.test.ts` | #902 (body) | covered |
| S1-014 | 55 | Operator staff and dept permissions | - | - | none |
| S1-016 | 55 | Operator staff and dept permissions | - | - | none |
| S1-017 | 55 | Operator staff and dept permissions | - | - | none |
| S1-018 | 55 | Operator staff and dept permissions | - | - | none |
| S1-019 | 58 | Operator staff and dept permissions | - | #901 | PR |
| S1-020 | 79 | DMC panel | `department-menu.e2e.mjs` | #756 (body) | covered |
| S1-021 | 79 | DMC panel | `special-offers.integration.test.ts` | #292 | covered |
| S1-022 | 79 | DMC panel | `department-menu.e2e.mjs`, `special-offers.integration.test.ts` | - | covered |
| S1-023 | 79 | DMC panel | - | #625 | PR |
| S1-024 | 79 | DMC panel | `s1-024-flight-gate.integration.test.ts` | - | covered |
| S1-030 | 90 | Credit chain and booking approval | - | #233, #676 | PR |
| S1-031 | 90 | Credit chain and booking approval | - | #676 (range) | PR (range) |
| S1-032 | 90 | Credit chain and booking approval | - | #676 (range) | PR (range) |
| S1-033 | 90 | Credit chain and booking approval | `dmc-credit.integration.test.ts` | #676 (range) | covered |
| S1-034 | 90 | Credit chain and booking approval | `dmc-credit.integration.test.ts` | #676 (range) | covered |
| S1-035 | 90 | Credit chain and booking approval | - | #676 | PR |
| S1-040 | 103 | DMC onboarding and contract | `ci3-loader.test.mjs`, `dmc-onboarding.integration.test.ts` | - | covered |
| S1-041 | 103 | DMC onboarding and contract | `dmc-contract.integration.test.ts` | - | covered |
| S1-042 | 103 | DMC onboarding and contract | `dmc-contract-sign.e2e.mjs`, `dmc-signatures.integration.test.ts` | #937 (body) | covered |
| S1-043 | 103 | DMC onboarding and contract | `dmc-documents.integration.test.ts` | #908 (body) | covered |
| S1-044 | 103 | DMC onboarding and contract | `dmc-admin-gate.integration.test.ts`, `dmc-gates.integration.test.ts` | #908 (body) | covered |
| S1-045 | 103 | DMC onboarding and contract | - | #675 | PR |
| S1-046 | 103 | DMC onboarding and contract | `dmc-admin-gate.integration.test.ts`, `dmc-gates.integration.test.ts` | #438 | covered |
| S1-047 | 103 | DMC onboarding and contract | `subagency-onboarding.integration.test.ts` | #908 (body) | covered |
| S1-048 | 103 | DMC onboarding and contract | - | #937 | PR |
| S1-050 | 109 | Package x module matrix | `f2-package-matrix.integration.test.ts` | #902 (body) | comment |
| S1-051 | 109 | Package x module matrix | `f2-package-matrix.integration.test.ts` | - | comment |
| S1-052 | 109 | Package x module matrix | `f1-permissions.test.ts` | - | comment |
| S1-053 | 109 | Package x module matrix | `f1-session-revocation.integration.test.ts`, `s1-011-013-module-gate.integration.test.ts` | #902 (body) | covered |
| S1-060 | 118 | Demo fixes and support mode | `dmc-brand-domain.integration.test.ts` | - | covered |
| S1-061 | 118 | Demo fixes and support mode | - | #649 (body) | PR (body) |
| S1-062 | 118 | Demo fixes and support mode | - | #649 (body) | PR (body) |
| S1-063 | 118 | Demo fixes and support mode | `f7-support-mode.integration.test.ts` | - | covered |
| S1-064 | 118 | Demo fixes and support mode | `dmc-brand-domain.integration.test.ts` | #438 | covered |
| S1-070 | 124 | Product owner rules and language | - | #713 | PR |
| S1-071 | 124 | Product owner rules and language | `j24-proforma-issuer.integration.test.ts` | - | comment |
| S1-072 | 124 | Product owner rules and language | `user-language.integration.test.ts` | #917 | covered |
| S1-073 | 124 | Product owner rules and language | - | #713 | PR |
| S1-189 | 133 | Operations, flight, finance details | `crm-approval.integration.test.ts` | #936 | covered |
| S1-104 | 134 | Operations, flight, finance details | - | #913 (body) | PR (body) |
| S1-105 | 134 | Operations, flight, finance details | - | #913 (body) | PR (body) |
| S1-106 | 134 | Operations, flight, finance details | - | #913 (body) | PR (body) |
| S1-107 | 134 | Operations, flight, finance details | - | #913 (body) | PR (body) |
| S1-108 | 137 | Operations, flight, finance details | - | - | none |
| S1-109 | 137 | Operations, flight, finance details | - | - | none |
| S1-096 | 142 | Operations, flight, finance details | - | #638, #854 | PR |
| S1-097 | 142 | Operations, flight, finance details | - | #478, #678, #854 | PR |
| S1-098 | 142 | Operations, flight, finance details | - | #478, #678 | PR |
| S1-090 | 145 | Operations, flight, finance details | - | #657 (body) | PR (body) |
| S1-091 | 145 | Operations, flight, finance details | - | #658 | PR |
| S1-092 | 145 | Operations, flight, finance details | - | #658 | PR |
| S1-093 | 145 | Operations, flight, finance details | - | #669 | PR |
| S1-094 | 145 | Operations, flight, finance details | - | #651, #854 | PR |
| S1-095 | 145 | Operations, flight, finance details | - | #657 (body) | PR (body) |
| S1-100 | 151 | Commercial terms and payment | `commercial-terms.integration.test.ts` | - | covered |
| S1-101 | 151 | Commercial terms and payment | `commercial-terms.integration.test.ts` | - | covered |
| S1-102 | 151 | Commercial terms and payment | `payment-schedule.test.ts` | #772 | covered |
| S1-103 | 151 | Commercial terms and payment | - | #669 | PR |
| S1-110 | 157 | Shared workspace and intervention | `deep-link.e2e.mjs`, `global-search.integration.test.ts` | - | covered |
| S1-111 | 157 | Shared workspace and intervention | `deep-link.e2e.mjs` | #774 | covered |
| S1-112 | 157 | Shared workspace and intervention | `booking-history-payments.e2e.mjs`, `booking-history.integration.test.ts` +2 | - | covered |
| S1-113 | 157 | Shared workspace and intervention | `booking-intervention.integration.test.ts`, `tenant-404-booking.integration.test.ts` | - | covered |
| S1-114 | 157 | Shared workspace and intervention | `dashboard-csv.e2e.mjs`, `reports.integration.test.ts` | #774 | covered |
| S1-121 | 159 | Shared workspace and intervention | - | #469 | PR |
| S1-115 | 160 | Shared workspace and intervention | - | #920 (range) | PR (range) |
| S1-116 | 160 | Shared workspace and intervention | - | #920 (range) | PR (range) |
| S1-117 | 160 | Shared workspace and intervention | - | #920 (range) | PR (range) |
| S1-120 | 168 | Security, privacy, production | - | #678 | PR |
| S1-122 | 168 | Security, privacy, production | - | #678 | PR |
| S1-123 | 168 | Security, privacy, production | `f5b-dmc-user-list.integration.test.ts` | #394 | covered |
| S1-124 | 168 | Security, privacy, production | - | #394 | PR |
| S1-125 | 168 | Security, privacy, production | - | #675 | PR |
| S1-126 | 168 | Security, privacy, production | `session-cookie.integration.test.ts`, `session-idle.test.ts` | - | covered |
| S1-127 | 168 | Security, privacy, production | - | #928 | PR |
| S1-128 | 168 | Security, privacy, production | - | #928, #932 | PR |
| S1-129 | 168 | Security, privacy, production | - | #932 | PR |
| S1-180 | 283 | CRM (post-V1 by order, listed as briefed) | - | #424, #926 | PR |
| S1-181 | 283 | CRM (post-V1 by order, listed as briefed) | - | #424 | PR |
| S1-182 | 283 | CRM (post-V1 by order, listed as briefed) | `crm2-pipeline.test.ts` | #922 | covered |
| S1-183 | 283 | CRM (post-V1 by order, listed as briefed) | `crm2-pipeline.test.ts` | #910 | covered |
| S1-184 | 283 | CRM (post-V1 by order, listed as briefed) | `crm3-reminders.test.ts` | #910 | covered |
| S1-185 | 283 | CRM (post-V1 by order, listed as briefed) | - | #465, #698 | PR |
| S1-186 | 283 | CRM (post-V1 by order, listed as briefed) | - | #492 | PR |
| S1-187 | 283 | CRM (post-V1 by order, listed as briefed) | - | #465, #698 | PR |
| S1-188 | 283 | CRM (post-V1 by order, listed as briefed) | - | #671 | PR |
| S1-240 | 347 | Corporate site | - | - | none |
| S1-241 | 347 | Corporate site | - | - | none |
| S1-242 | 347 | Corporate site | - | - | none |
| S1-250 | 361 | Product ownership and open-for-sale | - | #961 | PR |
| S1-251 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-252 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-253 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-254 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-255 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-256 | 361 | Product ownership and open-for-sale | - | #961 (range) | PR (range) |
| S1-257 | 361 | Product ownership and open-for-sale | - | #961 | PR |
| S1-260 | 394 | Transfer sale and operations (V1) | - | #933 | PR |
| S1-261 | 394 | Transfer sale and operations (V1) | - | #933 (range) | PR (range) |
| S1-262 | 394 | Transfer sale and operations (V1) | - | #943 | PR |
| S1-263 | 394 | Transfer sale and operations (V1) | - | #943 (range) | PR (range) |
| S1-264 | 394 | Transfer sale and operations (V1) | - | #943 (range) | PR (range) |
| S1-265 | 394 | Transfer sale and operations (V1) | - | #943 (range) | PR (range) |
| S1-266 | 394 | Transfer sale and operations (V1) | - | #943 (range) | PR (range) |
| S1-267 | 394 | Transfer sale and operations (V1) | - | #943 (range) | PR (range) |
| S1-268 | 394 | Transfer sale and operations (V1) | - | #933 | PR |
| S1-269 | 394 | Transfer sale and operations (V1) | - | #943 | PR |

## 7. Appendix: S1.22 and S1.24 (16 IDs outside the issued V1 list)

The issue names S1.2 to S1.12, S1.21 and S1.25 to S1.27. The 26 Nov V1 order also covers the menu /
AI-panel section (S1.22) and the search-rules section (S1.24), so both are listed here for Claude to
pick from. They are not part of the 110 above and not part of any count in section 1.

| ID | spec line | V1 area | base test file(s) | open code PR | status |
|---|---|---|---|---|---|
| S1-190 | 315 | Menu update and AI panel | - | #652 | PR |
| S1-191 | 317 | Menu update and AI panel | - | #686 | PR |
| S1-192 | 317 | Menu update and AI panel | - | #686 (range) | PR (range) |
| S1-193 | 317 | Menu update and AI panel | - | #686 | PR |
| S1-194 | 317 | Menu update and AI panel | - | #660 | PR |
| S1-195 | 317 | Menu update and AI panel | - | #660 | PR |
| S1-196 | 317 | Menu update and AI panel | - | #660 (body) | PR (body) |
| S1-197 | 317 | Menu update and AI panel | - | #660 (body) | PR (body) |
| S1-198 | 318 | Menu update and AI panel | - | - | none |
| S1-199 | 318 | Menu update and AI panel | - | - | none |
| S1-210 | 339 | Search rules | - | #447 | PR |
| S1-211 | 339 | Search rules | `booking.integration.test.ts` | - | covered |
| S1-212 | 339 | Search rules | - | #444 | PR |
| S1-213 | 339 | Search rules | `occupancy-booking.integration.test.ts` | #831 | covered |
| S1-214 | 339 | Search rules | `child-age-bands.integration.test.ts`, `occupancy-pricing.test.ts` | - | covered |
| S1-215 | 339 | Search rules | - | #470 | PR |

S1.22 has 2 uncovered IDs, 2 that only a PR body names and 1 range claim; S1.24 is covered or in a PR
on every ID.

## 8. What this table does not say

1. **Naming is not passing.** A test file that names an ID may still skip at runtime (several DMC
   tests use a conditional `{ skip }` when the database is absent), or assert the current behaviour
   instead of the clause. Two known cases at this base: `special-offers.integration.test.ts` names
   S1-021 and S1-022 but special offers are stored and never priced, and the S1-010 menu order is
   asserted as it is today, which differs from the spec in three positions.
2. **No diff scan.** Per the code map, only PR titles and bodies were read, never diffs. A PR that
   implements an ID without naming it is invisible here and shows as `none`. That is exactly the
   range-claim case in 4a.
3. **PR text drifts.** Every `PR`, `PR (range)` and `PR (body)` cell is a claim at this base. Re-run
   the recipe after a merge round.
4. **Spec line numbers move.** They come from the 26 Nov file (#881 merged the same day). Older lane
   docs quote pre-#881 numbers on purpose; do not renumber them.

## 9. Refresh recipe

```bash
# 1. spec IDs and their first line
python3 - <<'PY'
import re, collections
s = open("docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md", encoding="utf-8").read().split("\n")
occ = collections.defaultdict(list)
for i, ln in enumerate(s, 1):
    for m in re.finditer(r"S1-\d{3}[a-z0-9]*", ln):
        occ[m.group(0)].append(i)
print(len(occ))
PY

# 2. what the tests name, with the line text so comments can be told apart
grep -rn --include=*.ts --include=*.mjs --include=*.js -E "S1-[0-9]{3}[a-z]?" tests/ > /tmp/tests_lines.txt

# 3. open PR titles and bodies, non-draft only
gh api --paginate "repos/kosker-07/Book4me/pulls?state=open&per_page=100" \
  --jq '.[] | select(.draft | not) | [.number, .title, (.body // "")] | @tsv'
```

Rules that the first pass of this table got wrong and the final one got right:

- Match lettered refinements (`S1-042c` covers `S1-042`). Without this, S1-042 looked comment-only
  although `dmc-signatures.integration.test.ts` has eight tests named after it.
- Split comment lines (`^\s*(//|\*|/\*|#)`) from code lines before calling an ID covered.
- Treat `S1-262..S1-269` as a claim on the whole span, and say so in the cell. Otherwise five
  transfer-ops IDs look unowned while a PR is open for them.
- Exclude docs-only PRs from the PR column, or this very document makes 110 IDs look "in a PR".
- Count per ID first, then per area. A `grep -c` on a file is not a per-ID count.
