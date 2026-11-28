# PKG2-READINESS — owner preview package 2 vs PRs and blockers

| field | value |
| --- | --- |
| Task | #1023 PKG2-READINESS |
| Milestone | Package 2 owner preview, due 2026-12-21 (M3) |
| Base | `claude/clever-thompson-awnwcc` @ `a39becf4` (2026-11-26) |
| Method | PR bodies and `gh api pulls/N` / issue verdict comments only. No spec read beyond the section lines cited. |
| Headline | **Zero package-2 PRs are merged.** The only merged item in this package is the spec itself (#881, 26 Nov 02:44Z). Every row below therefore depends on a merge, not on new work. |

## 1. The UI stack is one chain, so the preview order is forced

Every package-2 screen except the statement/announcements pair sits on the same eight-deep UI chain.
A rung cannot preview before its parent merges.

```
claude/clever-thompson-awnwcc
  #714 UI-R1 hotel search        (issue #709)
  #756 UI-R2 app shell           (issue #716)  owner approved follow-up preview
  #778 UI-R3 tables              (issue #721)  STILL REJECTED @23bb4511
  #807 UI-R4 AI Center           (issue #723)
  #908 UI-ONB-1                  (issue #896)
  #909 UI-AUDIT-1                (issue #884)  <- package 2
  #946 language check            (24 screens, 4 languages)
  #959 UI-CRM-2                  (issue #944)  REJECTED @4b2b7c49  <- package 2
  side branches off #756: #812 SEARCH-F2, #871 CRM-UI-1 (ACCEPTED @a561998)
  side branches off #778: #877 STAGING-FIX-1, #894 DASH-R1
```

Two consequences: **UI-AUDIT-1 is six merges away from base and UI-CRM-2 is eight**, and the chain's
third rung (#778) is still rejected. Any package-2 preview that waits for the CRM-2 or audit screen in
the product waits for that chain, not for the package-2 server work.

## 2. Package 2 row by row

`UI PR` names the PR that carries the screen and the branch it is stacked on. `server state` uses the
verdict comment on the PR: ACCEPTED means tech-lead accepted, not merged.

| package item | UI task | UI PR / stacked on | server task / PR | server state | S1 IDs (spec line) | blocker in one line |
| --- | --- | --- | --- | --- | --- | --- |
| Permissions (departments, templates, overrides) | #883 UI-PERM-1 | **no PR** (issue QUEUED) | #882 OPS-DEPT-1 → PR #985 `feature/ops-dept-1-permissions` | review notes 14:00Z @`2dca2b7a`, not accepted | S1.2b (`:45`) | Server contract still in review, so the screen has nothing to call and has not started. |
| Audit log screen | #884 UI-AUDIT-1 | #909 on `ui/claude-pc-onb-1` (rung 6) | read API already on base: `server/audit-read-routes.ts:32-34`; permission-change events come from #985 | base route merged; #985 not accepted | S1.2 (`:16`), S1.2b (`:45`), S1-017 | Screen built but sits behind five unmerged UI rungs, one of them rejected. |
| Account statement + announcements | #887 UI-FIN-ANN | **no PR** (issue QUEUED) | #885 FIN-STMT-1 **has no PR at all**; #886 ANN-1 → PR #901 | statement: none; announcements REJECTED @7bbf8c38 | S1.9 (`:126`), S1-108/S1-109, S1-019, S1.2 (`:16`) | Statement server is not started; announcements are rejected. Two independent blockers on one screen. |
| Exports on every report and list | #889 UI-EXPORT-1 | **no PR** (issue QUEUED) | #888 REP-EXPORT-1 → PR #920 | ACCEPTED @482c1e04, unmerged | S1.11 (`:153`), S1-115..S1-117 | Only the merge is missing. Best-value row in this table. |
| OTP login step + 2FA method | #891 UI-OTP-1 | **no product PR** (#939 i18n strings, #949 pilot scenarios are docs) | #890 OTP-1 → PR #928; on top #932 (2FA all roles + 72 h trusted device) | #928 ACCEPTED @785ddf07 unmerged; #932 no verdict | S1.12 (`:162`), S1-127..S1-129 | Two merges in order (#928 then #932), then a greenfield screen. |
| Ownership / open-for-sale | #898 UI-OWN-1 | **no PR** (issue QUEUED; task says after #896) | #897 OWN-1 → PR #961 | REJECTED @5f9b41ed | S1.26 (`:349`), S1-250..S1-257 | Server rejected, so the UI cannot start; also gated behind UI-ONB-1 in the Claude order. |
| CRM on the customer record and the booking | #944 UI-CRM-2 | #959 on `ui/claude-pc-lang-1` (rung 8) | #926 customer 360 (tenant HOLD), #465 booking cases (open), #671 surveys (open), #1001 CRM module seed | #926 held, #465/#671 open, #1001 ACCEPTED @9f41e16a | S1.21 (`:255`), S1-180..S1-187 | Deepest UI stack + a rejected screen + a held server PR; the seed fix (#1001) is the cheapest real unlock. |

## 3. Server verdict ledger (package 2 and the two items that unblock it)

| PR | what it delivers | verdict | base of the PR |
| --- | --- | --- | --- |
| #920 | export layer `?format=csv\|xlsx\|pdf` for reports and lists (S1-115..117) | ACCEPTED @482c1e04 | base |
| #928 | e-mail OTP second factor (S1-127/128) | ACCEPTED @785ddf07 | base |
| #932 | 2FA for every role + 72 h trusted device (S1-129) | no verdict | `feature/otp-1-email` (#928) |
| #913 | collections and pay-outs post to the ledger (FIN-PAY-1) | ACCEPTED @65cad99d | base |
| #1001 | seeds `crm` in the DMC role template so CRM is reachable (S1-190) | ACCEPTED @9f41e16a | base |
| #985 | operator department membership + per-user overrides (S1.2b) | review notes only, @2dca2b7a | base |
| #901 | B2B announcements, S1-019 | REJECTED @7bbf8c38 | base |
| #961 | product ownership without owner selection (S1-250..257) | REJECTED @5f9b41ed | base |
| #926 | customer 360 turnover / look-to-book / drop alerts (S1-180/181) | tenant HOLD | base |
| #999 / #1012 | department monitors, reservations+finance / operations+commercial (S1-199) | #999 none, #1012 REJECTED | base / `feature/dept-mon-1` |
| — | FIN-STMT-1 statement endpoint (S1-108/109) | **no PR exists** | — |

Why #1001 matters for this package: without the `crm` row in the DMC role template, `fromRow()`
(`server/permissions.ts`) answers `403 CRM_NOT_ENABLED` for every CRM call, so the CRM-2 screen would
preview as an empty shell even once the stack merges. Same finding as `docs/analysis/PERM-MATRIX.md`
on PR #860 (not on base yet): the resolver is right, the seed data was missing.

## 4. Order that makes package 2 previewable soonest (8 lines)

1. Merge #920 (exports) — accepted, base-stacked, no UI dependency. Unblocks the exports row outright.
2. Merge #1001 (CRM seed) — accepted, one small fix; without it both CRM rows stay dark.
3. Merge #928, then #932 (OTP) — accepted parent, then the child; the OTP screen can then start.
4. Merge #913 (FIN-PAY-1) — accepted, and it is the ledger the statement will read.
5. Clear #985's review notes (S1.2b) — it unblocks the permissions screen and the audit events.
6. Fix #961 (REJECTED) and #901 (REJECTED) — the only two rejected server PRs of this package.
7. Re-run #778 (REJECTED) first in the UI chain; then #807 -> #908 -> #909 so the audit screen lands.
8. Only then #946 -> #959 for CRM-2; the CRM-2 screen cannot be earlier than the eighth rung.

## 5. What this means for 21 Dec

- Server side is close: five accepted PRs and two rejected ones, no missing route except the statement.
- UI side is the risk: **five of the seven screens have no PR at all** (permissions,
  statement+announcements, exports, OTP, ownership). The two that exist (audit, CRM-2) sit on an
  eight-deep chain whose third rung is rejected.
- A realistic 21 Dec preview shows: exports, OTP and (after #985) permissions. Statement,
  announcements, ownership and CRM-2 need either a fix round or a merge train that has not started.

## 6. Evidence for the claims

| claim | anchor |
| --- | --- |
| audit read API is on base | `server/audit-read-routes.ts:32` (`/api/admin/audit`), `:33`, `:34` |
| spec section lines | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:16`, `:45`, `:126`, `:153`, `:162`, `:255`, `:349` |
| UI chain edges | `pulls/714`, `/756`, `/778`, `/807`, `/908`, `/909`, `/946`, `/959` `base.ref` |
| verdicts | issue comments on `pulls/<n>` at the timestamps quoted above |
| no statement PR | `search/issues?q=repo:kosker-07/Book4me+is:pr+"account statement"` returns only docs/pilot/spec PRs |

Method note: this brief says nothing about whether a screen is *good*; it maps PR, state and blocker
only, which is what the owner needs to choose a preview date.
