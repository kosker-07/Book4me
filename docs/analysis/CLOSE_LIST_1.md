# CLOSE LIST 1 - one close list for the owner (opened <= 26 Nov 2026)

Task: #1519 (CLOSE-LIST-1, #1196 section 0b item 6). Lane: SERHAT, docs only.
Built from `OLD_PR_LIST_1` (PR #1505) and `OLD_PR_LIST_2` (PR #1513). **Revision 2**
answers the 2026-11-28 20:30Z REJECTED review on PR #1522, item by item:

1. **#1011 is V1 and is gone from this list** - #1196 section 1 names it in the M3b row
   (line 26) and section 2 line 40 puts transfer sale + operations in V1.
2. **#233 / #710 pair moved to "not classified - tech lead decides"**: #233 is the
   ACCEPTED product PR (C2b, S1-030, ACCEPTED @877111e0 on 28 Nov 20:03Z); #710 is the
   test PR built on it (ACCEPTED @755fc3f3). Equal file sets are not a close reason.
3. **Every row now carries the newest `[CLAUDE]` verdict with its sha**, and section 1
   splits by close timing: `now` only where the carrier is clean AND ACCEPTED.
4. **V2 rows re-checked by item number, not title keyword.** #1196 section 2 (line 32)
   defines five V2 items - V2-1 S1.28 WhatsApp, V2-2 S2 A5-A9 agent autonomy, V2-3 flight
   package / live tracking / driver app / QR, V2-4 Rebooking / RateRelay, V2-5 mapping /
   outbound API / real supplier connection. A row stays below only if its subject maps to
   one of those five AND no V1 bullet (section 2, lines 35-44) covers it. Rows where both
   apply moved to section 3.

Verified against the live API at 2026-11-28 2026-11-28T20:43Z, base `1e7b75b4`. **Nothing is closed by
this task.** No PR was touched, no branch deleted; `branch kept` is `yes` everywhere.

## Ozet (TR)

1. Tek liste: 26 Kasim 2026 ve oncesinde acilan, V1 disinda kalan veya baska bir PR
   tarafindan karsilanan 45 PR. Bu gorevde hicbiri kapatilmaz.
2. Kapatma zamani artik ayri kolon: tasiyici PR temiz ve ACCEPTED degilse satir
   "tasiyici temizlendikten sonra" olarak isaretli.
3. Her satirda en yeni [CLAUDE] karari ve sha'si yazili; boylece sahibi hangi PR'in
   incelemesinin silinecegini gorur.
4. V2 satirlari baslik kelimesiyle degil, #1196 section 2 satir 32'deki madde numarasiyla
   (V2-1..V2-5) eslesti; hicbir V1 maddesi kapsamiyorsa V2 kaldi.
5. V1/V2 karisik dort satir ve #233/#710 cifti section 3'te: tech lead karar verir.
6. Ayni dosya setini tasiyan (duplicate) PR yok: 0 satir.
7. Dal adlari korunuyor; kapatma karari ve islemi sahibinde ve birlestiricide.

| class | rows |
|---|---|
| superseded by a named open PR | 10 |
| outside V1, V2 item named | 28 |
| duplicate | 0 |
| not classified - tech lead decides | 7 |
| **total** | **45** |
| extra: pairs outside the source lists (28 Nov) | 2 |

## 1. Superseded by a named open PR (10)

`close` = `close now` only when the carrier is clean and carries a [CLAUDE] ACCEPTED at its head;
otherwise the older PR closes after the carrier is rebuilt. Carrier states re-read
2026-11-28 2026-11-28T20:43Z.

| PR | title | opened | class | carrier state | ACCEPTED @sha | close |
|---|---|---|---|---|---|---|
| #339 | feat(s4-7): supplier call log + performance report + late-call a | 2026-11-20 | superseded by #624 | dirty; head 5537841f; no verdict | REJECTED only | close only after the carrier is clean |
| #404 | Add DMC onboarding UI for platform operators | 2026-11-21 | superseded by #908 | clean; head b631935f; REJECTED (2026-11-28T20:03) | ACCEPTED (sha not in comment) | close only after the carrier is clean |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal bids reje | 2026-11-22 | superseded by #615 | clean; head a9f20a64; ACCEPTED c67c02f (2026-11-25T04:30) | REJECTED only | close now |
| #490 | AI1: assistant acts only within the user's permission and scope | 2026-11-22 | superseded by #560 | dirty; head d5d26d03; REJECTED (2026-11-28T19:01) | ACCEPTED (sha not in comment) | close only after the carrier is clean |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and dai | 2026-11-22 | superseded by #503 | dirty; head 7a866fae; ACCEPTED e7c3aef (2026-11-23T02:28) | a407964 | close only after the carrier is clean |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain | 2026-11-22 | superseded by #506 | dirty; head 224b566e; no verdict | e1bb0b9 | close only after the carrier is clean |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | 2026-11-23 | superseded by #591 | clean; head ad8e6edc; REJECTED (2026-11-23T18:27) | REJECTED only | close only after the carrier is clean |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colours as CS | 2026-11-23 | superseded by #591 | clean; head ad8e6edc; REJECTED (2026-11-23T18:27) | REJECTED only | close only after the carrier is clean |
| #797 | docs(spec): S1.12 guest data retention default 48 months (owner | 2026-11-25 | superseded by #1120 | clean; head 708b8202; no verdict | - | close only after the carrier is clean |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdown, operat | 2026-11-25 | superseded by #894 | clean; head 50dd9a8f; no verdict | ACCEPTED (sha not in comment) | close only after the carrier is clean |

Reading: only #477 can close today (carrier #615 clean + ACCEPTED @c67c02f). The other nine
wait for their carrier. #404's carrier #908 was ACCEPTED earlier and is REJECTED at
2026-11-28 20:03Z, so the pair needs a re-review, not a close. #877's carrier #894 is clean
but sits on the closed #778 base, so that pair has no merge path at all.

## 2. Outside V1, V2 item named (28)

Every row maps to one of the five V2 items in #1196 section 2 line 32 by item number, and no
V1 bullet at lines 35-44 covers its subject. A PR whose [CLAUDE] ACCEPTED is on record keeps
it in the last column: closing that row would discard reviewed work.

| PR | title | opened | V2 item | state | ACCEPTED @sha |
|---|---|---|---|---|---|
| #740 | docs(spec-ai-auto): A5-A9 department agent autonomy addendum + S | 2026-11-25 | V2-2 | clean | ACCEPTED (sha not in comment) |
| #707 | test(S1-161..163): server pax-room placement rule for flight+hot | 2026-11-25 | V2-3 | clean | b1997d9f |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 id tags ( | 2026-11-25 | V2-5 | clean | 0ecacf6 |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-rate ledg | 2026-11-25 | V2-3 | clean | c761dc0 |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync weekly (G-05, | 2026-11-24 | V2-5 | clean | 2dcc1a0 |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1- | 2026-11-24 | V2-4 | dirty | 445d41a |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse every other | 2026-11-24 | V2-5 | unstable | 3ac2b52 |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operator 10 | 2026-11-24 | V2-4 | clean | 690d15fd |
| #595 | docs(hb-cert): Hotelbeds certification checklist (#499 step 1) | 2026-11-23 | V2-5 | clean | - |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and p | 2026-11-23 | V2-3 | dirty | 1d5ae52 |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agenci | 2026-11-23 | V2-5 | dirty | 7b04c46 |
| #506 | test(map3): red specs for customer-side mapping check (S4-016) | 2026-11-22 | V2-5 | dirty | - |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-0 | 2026-11-22 | V2-5 | dirty | e7c3aef |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, pro | 2026-11-22 | V2-5 | dirty | 26bd241 |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity, M163) | 2026-11-24 | V2-4 | dirty | - |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disabled customer 401, per- | 2026-11-24 | V2-5 | unstable | - |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the buyer list | 2026-11-24 | V2-4 | dirty | 0810915 |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | 2026-11-24 | V2-4 | dirty | 787c3ca |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock (#488) | 2026-11-24 | V2-4 | clean | c67c02f |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE_SNAPSHOT) | 2026-11-24 | V2-4 | dirty | d729b17 |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | 2026-11-24 | V2-5 | dirty | 0db3e525 |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#568) | 2026-11-23 | V2-2 | dirty | 8c7cb80a |
| #586 | S4-004: supplier TEST sale goes through the exact margin chain (IN3) | 2026-11-23 | V2-5 | unstable | 0bec138 |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | 2026-11-23 | V2-2 | clean | 2cfb8b3 |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated proposals | 2026-11-23 | V2-2 | unstable | ACCEPTED (sha not in comment) |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | 2026-11-23 | V2-2 | unstable | - |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | 2026-11-22 | V2-5 | dirty | - |
| #350 | AG2: 4GUARD allotment and credit guard agent | 2026-11-21 | V2-2 | dirty | 5b69ade |

Note on the item numbers: 22 of the 28 rows carry a [CLAUDE] ACCEPTED on record (V2-2 5 of 6,
V2-3 3 of 3, V2-4 6 of 7, V2-5 8 of 12). Closing a row discards reviewed work; V2 means
"after launch", not "throw away".

## 3. Not classified - tech lead decides (7)

| PR | title | why | ACCEPTED @sha |
|---|---|---|---|
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030 | product PR, ACCEPTED @877111e0 28 Nov 20:03Z; #710 (ACCEPTED @755fc3f3) is the test PR built on it - equal file sets do not make #233 the one to close | 877111e0 |
| #657 | test(s1-090/s1-095): transfer+flight times and per-country HR pa | mixes transfer times (V1, #1196:40) with flight (V2-3) and per-country HR; split before closing | 68cec22 |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibility evid | QA evidence for the #321 operator sidebar (V1 UI) plus Hotelbeds visibility (V2-5) | - |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | HR / benchmark gate: no V2 item and no V1 bullet in #1196 covers it - owner call | b6cfba91 |
| #1169 | see OLD_PR_LIST_2 section 6 | triage doc, task #1167 in no V1 section | - |
| #972 | see OLD_PR_LIST_2 section 6 | V1 trace doc, task #966 in no V1 section | - |
| #624 | see OLD_PR_LIST_2 section 6 | cache PR; also the dirty carrier of #339 | - |

## 4. Candidates outside the two source lists (28 Nov, 2 pairs)

Not part of the 45 rows above: both pairs were created on 28 November. Proof is blob
equality, not a plan row.

| PR | vs | class | ACCEPTED @sha | proof |
|---|---|---|---|---|
| #1468 | #1479 | duplicate path | ACCEPTED (sha not in comment) | both add `docs/analysis/VERIFY_QUEUE_1.md`; #1479 also carries `VERIFY_PACK_1.md` (+271 lines), so keep #1479 |
| #1483 | #1497 | superseded by #1497 | 17c7d3e0 / 790ed6f8 | `docs/pilot/PILOT_TOUR_OPS.md` blob `925fbb2b` identical on both; `TOUR_MINPAX_CASES.md` 266 vs 383 lines |

## 5. Method

- Verdicts: newest comment on the PR whose text carries `[CLAUDE]` plus `ACCEPTED` or
  `REJECTED`; the sha is taken from the `@sha` token in that comment. A comment without a
  sha is shown as `sha not in comment`.
- States: `mergeable_state` re-read per PR at 2026-11-28 2026-11-28T20:43Z (clean / dirty / unstable).
- V2 mapping: item numbers from #1196 section 2 line 32, V1 bullets from lines 35-44. Title
  keywords were not used; four rows where keyword and item number disagreed are in section 3.
- Removed in this revision: #1011 (V1, M3b), #233 (section 3), #657 / #510 / #611 (section 3).
