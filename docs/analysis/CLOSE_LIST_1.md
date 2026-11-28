# CLOSE LIST 1 - one close list for the owner (opened <= 26 Nov 2026)

Task: #1519 (CLOSE-LIST-1, #1196 section 0b item 6). Lane: SERHAT, docs only.
Built from `OLD_PR_LIST_1` (PR #1505, 201 rows, measured 19:24 UTC) and `OLD_PR_LIST_2`
(PR #1513, the 132 unclear rows), plus a re-read of the two source lists for titles and state.
Verified against the live API at 2026-11-28 20:20 UTC, base `1e7b75b4`.

**Nothing is closed by this task.** No PR was touched, no branch deleted. The owner approves
the list; a merger closes the PRs. `branch kept` is `yes` on every row: the branch stays, only
the PR closes, so the content can still be picked up from the branch later.

## Ozet (TR)

1. Bu liste 26 Kasim 2026 ve oncesinde acilan PR'lardan, V1 disinda kalan veya baska bir PR
   tarafindan karsilanan 43 PR'i tek yerde toplar; hicbiri bu gorevde kapatilmaz.
2. V2 kapsamina giren 32 PR var: 18'i OLD_PR_LIST_1'den, 14'u OLD_PR_LIST_2'den; iki liste
   cakismiyor.
3. V2 satiri her satirda adiyla yazili: RateRelay/Rebooking, mapping/outbound/gercek tedarikci,
   S2 A5-A9 ajan otonomisi, ucuz paket/ucus takibi.
4. Baska bir PR tarafindan karsilanan (superseded) 11 PR var; 4'unun tasiyici PR'i su an `dirty`,
   yani eski PR'i kapatmak isi temiz bir PR'a tasimaz.
5. Ayni dosya setini tasiyan (duplicate) PR yok: kaynak listelerde 0 satir.
6. Siniflandirilamayan 3 satir ayri bolumde; kapatma karari verilmemeli.
7. 28 Kasim'da acilan iki cift (1468/1479 ve 1483/1497) kaynak listelerin disinda; ayri bolumde
   oneri olarak duruyor.
8. Kapatma gerekcesi her satirda tek satir kanitla yazili: dosya sayisi, V2 satiri veya tasiyici
   PR'in durumu.
9. Dal adlari korunuyor; kapali PR'in dali silinmiyor, icerik kaybolmuyor.
10. Onay sizde: hangi satirlar kapatilacaksa bu listede isaretleyin, kapatmayi birlesitrici yapar.

| class | rows |
|---|---|
| superseded by a named open PR | 11 |
| outside V1, V2 row named | 32 |
| duplicate | 0 |
| not classified (keep open) | 3 |
| **total** | **46** |
| extra: pairs outside the source lists | 2 |

## 1. Superseded by a named open PR (11)

| PR | title | opened | class | proof | branch kept |
|---|---|---|---|---|---|
| #233 | C2b — operator sets DMC credit limit, currency, due days (S1-030 | 2026-11-20 | superseded by #710 | all 7 files also in #710 (carrier state: clean) | yes |
| #339 | feat(s4-7): supplier call log + performance report + late-call a | 2026-11-20 | superseded by #624 | all 8 files also in #624 (carrier state: dirty) | yes |
| #404 | Add DMC onboarding UI for platform operators | 2026-11-21 | superseded by #908 | all 4 files also in #908 (carrier state: clean) | yes |
| #477 | RR1: pure RateRelay bid rules (USD 10 advantage, equal bids reje | 2026-11-22 | superseded by #615 | all 2 files also in #615 (carrier state: clean) | yes |
| #490 | AI1: assistant acts only within the user's permission and scope | 2026-11-22 | superseded by #560 | all 4 files also in #560 (carrier state: dirty) | yes |
| #500 | feat(map1): supplier hotel mapping engine with sale gate and dai | 2026-11-22 | superseded by #503 | all 14 files also in #503 (carrier state: dirty) | yes |
| #504 | OUT2: idempotent outbound API booking with credit-approval chain | 2026-11-22 | superseded by #506 | all 11 files also in #506 (carrier state: dirty) | yes |
| #596 | UI-8: Tablet sidebar rail/drawer (1024px breakpoint) | 2026-11-23 | superseded by #591 | all 2 files also in #591 (carrier state: clean) | yes |
| #597 | UI-10: Design tokens (spacing, radius, type scale, colours as CS | 2026-11-23 | superseded by #591 | all 2 files also in #591 (carrier state: clean) | yes |
| #797 | docs(spec): S1.12 guest data retention default 48 months (owner | 2026-11-25 | superseded by #1120 | all 1 files also in #1120 (carrier state: clean) | yes |
| #877 | STAGING-FIX-1 (#830): Finance 390px, ATLAS safe markdown, operat | 2026-11-25 | superseded by #894 | all 15 files also in #894 (carrier state: clean); **#894 itself sits on closed #778 base** -> no merge path | yes |

Reading: closing the older PR is correct content-wise. On the four dirty carriers (#624,
#560, #503, #506) the surviving branch needs a base merge before the pair can land, so the
owner may prefer to close those older PRs only after the carrier is rebuilt.

## 2. Outside V1, V2 row named (32)

| PR | title | opened | class | proof | branch kept |
|---|---|---|---|---|---|
| #1011 | feat(trf-ops): job lookup by booking, region list, missing-fligh | 2026-11-26 | V2: flight package, live flight tracking, driver app / QR | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 (state at read: clean) | yes |
| #740 | docs(spec-ai-auto): A5-A9 department agent autonomy addendum + S | 2026-11-25 | V2: S2 A5-A9 DMC agent autonomy | section 2: "S2 A3 goes with A5-A9 after V1" (state at read: clean) | yes |
| #707 | test(S1-161..163): server pax-room placement rule for flight+hot | 2026-11-25 | V2: flight package, live flight tracking, driver app / QR | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 (state at read: clean) | yes |
| #700 | test(map-cov): S4-003 / S4-013 coverage map and S4-003 id tags ( | 2026-11-25 | V2: mapping / outbound API / real supplier connection | section 2 has no supplier mapping item (only "contract + rate loading") (state at read: clean) | yes |
| #669 | test: pin S1-093 net-fare Flight and S1-103 commercial-rate ledg | 2026-11-25 | V2: flight package, live flight tracking, driver app / QR | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 (state at read: clean) | yes |
| #657 | test(s1-090/s1-095): transfer+flight times and per-country HR pa | 2026-11-24 | V2: flight package, live flight tracking, driver app / QR | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 (state at read: clean) | yes |
| #641 | feat(hb-cert): schedule the Hotelbeds content sync weekly (G-05, | 2026-11-24 | V2: mapping / outbound API / real supplier connection | section 2 has no real supplier integration item (state at read: clean) | yes |
| #631 | feat(rr8): buyer continuity guard for rebooking (S1-134 / RR-S1- | 2026-11-24 | V2: Rebooking / RateRelay | section 2 has no rebooking / RateRelay item (state at read: dirty) | yes |
| #617 | fix(hotelbeds): allowlist the sandbox hosts, refuse every other | 2026-11-24 | V2: mapping / outbound API / real supplier connection | section 2 has no real supplier integration item (state at read: unstable) | yes |
| #611 | feat(rr4): RR-S1-08 benchmark gate pure core + M154 | 2026-11-24 | not in the section-1 V2 row (owner call) | section 2 has no HR / benchmark item (the HR menu row is a shell) (state at read: dirty) | yes |
| #605 | feat(rr3): S1-133 rebooking revenue share pure core (operator 10 | 2026-11-24 | V2: Rebooking / RateRelay | section 2 has no rebooking / RateRelay item (state at read: clean) | yes |
| #595 | docs(hb-cert): Hotelbeds certification checklist (#499 step 1) | 2026-11-23 | V2: mapping / outbound API / real supplier connection | section 2 has no real supplier integration item (state at read: clean) | yes |
| #551 | FL1a flight contracts: schema 128, admin form route, owner and p | 2026-11-23 | V2: flight package, live flight tracking, driver app / QR | section 2 lists transfer (S1.27) and tours (S1.29); flight sales are not in V1 (state at read: dirty) | yes |
| #539 | HB-GRANT: operator opens Hotelbeds to chosen DMCs and sub-agenci | 2026-11-23 | V2: mapping / outbound API / real supplier connection | section 2 has no real supplier integration item (state at read: dirty) | yes |
| #510 | docs(qa): #321 operator sidebar + Hotelbeds test visibility evid | 2026-11-22 | V2: mapping / outbound API / real supplier connection | section 2 has no real supplier integration item (state at read: clean) | yes |
| #506 | test(map3): red specs for customer-side mapping check (S4-016) | 2026-11-22 | V2: mapping / outbound API / real supplier connection | section 2 has no supplier mapping item (only "contract + rate loading") (state at read: dirty) | yes |
| #503 | feat(map2): suspicious-match alerts and freeze crisis flow (S4-0 | 2026-11-22 | V2: mapping / outbound API / real supplier connection | section 2 has no supplier mapping item (only "contract + rate loading") (state at read: dirty) | yes |
| #497 | feat(out1a): outbound API v1 — API keys, per-key rate limit, pro | 2026-11-22 | V2: mapping / outbound API / real supplier connection | section 2 has no public/outbound API item (state at read: dirty) | yes |
| #648 | test(rr9): RR-S1-10 decision register consistency (docs parity, M163) | 2026-11-24 | V2: Rebooking / RateRelay | OLD_PR_LIST_2 row: `X RateRelay`; state at read: dirty | yes |
| #634 | test(out1b): S4-006/S4-007 clauses missed by out1a — disabled customer 401, per- | 2026-11-24 | V2: mapping / outbound API / real supplier connection | OLD_PR_LIST_2 row: `X mapping/outbound`; state at read: unstable | yes |
| #621 | feat(rr6): S1-137 same-hotel reservations grouped in the buyer list | 2026-11-24 | V2: Rebooking / RateRelay | OLD_PR_LIST_2 row: `X RateRelay`; state at read: dirty | yes |
| #616 | test(server): S1-138 e-mail-only reminder invariant (RR7) | 2026-11-24 | V2: Rebooking / RateRelay | OLD_PR_LIST_2 row: `X RateRelay`; state at read: dirty | yes |
| #615 | RR2: immutable bid records, bidder anonymity, buyer lock (#488) | 2026-11-24 | V2: Rebooking / RateRelay | OLD_PR_LIST_2 row: `X RateRelay`; state at read: clean | yes |
| #614 | feat(rr5): S1-136 price freshness contract (3600 s, STALE_SNAPSHOT) | 2026-11-24 | V2: Rebooking / RateRelay | OLD_PR_LIST_2 row: `X RateRelay`; state at read: dirty | yes |
| #608 | feat(suppliers): S4-001 generic supplier adapter contract + TEST mock supplier | 2026-11-24 | V2: mapping / outbound API / real supplier connection | OLD_PR_LIST_2 row: `X real supplier`; state at read: dirty | yes |
| #590 | AG8 4CARE slice C: AI Center card, run route and daily brief (#568) | 2026-11-23 | V2: S2 A5-A9 DMC agent autonomy | OLD_PR_LIST_2 row: `X agent autonomy`; state at read: dirty | yes |
| #586 | S4-004: supplier TEST sale goes through the exact margin chain (IN3) | 2026-11-23 | V2: mapping / outbound API / real supplier connection | OLD_PR_LIST_2 row: `X real supplier`; state at read: unstable | yes |
| #565 | AG8 4CARE slice B: approval-gated CRM follow-up drafts | 2026-11-23 | V2: S2 A5-A9 DMC agent autonomy | OLD_PR_LIST_2 row: `X agent autonomy`; state at read: clean | yes |
| #564 | feat(ag8): 4CARE read-only CRM brief with approval-gated proposals | 2026-11-23 | V2: S2 A5-A9 DMC agent autonomy | OLD_PR_LIST_2 row: `X agent autonomy`; state at read: unstable | yes |
| #544 | AG3 4DESK: daily problem-booking list + panel alert (#533) | 2026-11-23 | V2: S2 A5-A9 DMC agent autonomy | OLD_PR_LIST_2 row: `X agent autonomy`; state at read: unstable | yes |
| #509 | feat(map2b): feed the supplier quote into supplier_hotels (S4-014b) | 2026-11-22 | V2: mapping / outbound API / real supplier connection | OLD_PR_LIST_2 row: `X mapping/outbound`; state at read: dirty | yes |
| #350 | AG2: 4GUARD allotment and credit guard agent | 2026-11-21 | V2: S2 A5-A9 DMC agent autonomy | OLD_PR_LIST_2 row: `X agent autonomy`; state at read: dirty | yes |

## 3. Not classified - keep open (3)

These are the residual `unclear` rows of OLD_PR_LIST_2 section 6. No close reason exists; they
are listed so the owner sees the whole set.

| PR | title | class | why |
|---|---|---|---|
| #1169 | see OLD_PR_LIST_2 section 6 | unclear | triage doc, task #1167 in no V1 section |
| #972 | see OLD_PR_LIST_2 section 6 | unclear | V1 trace doc, task #966 in no V1 section |
| #624 | see OLD_PR_LIST_2 section 6 | unclear | cache PR; also the carrier of #339 - see section 1 |

## 4. Candidates outside the two source lists (28 Nov, 2 pairs)

Not part of the 43 rows above: both pairs were created on 28 November, after the source lists
were measured. Proof is blob equality, not a plan row.

| PR | vs | class | proof |
|---|---|---|---|
| #1468 | #1479 | duplicate path | both add `docs/analysis/VERIFY_QUEUE_1.md`; #1479 also carries `VERIFY_PACK_1.md` (+271 lines), so keep #1479 |
| #1483 | #1497 | superseded by #1497 | `docs/pilot/PILOT_TOUR_OPS.md` blob `925fbb2b` identical on both; `TOUR_MINPAX_CASES.md` 266 vs 383 lines |

## 5. Method

- Classes come from the two source lists unchanged: no row was re-classed here.
- `opened` is the PR `created_at`; `state` is `mergeable_state` re-read at 2026-11-28 20:20 UTC.
- Six rows are carriers here and also appear elsewhere in the list: #503/#506 are carriers in
  section 1 and outside V1 in section 2; #624 carries #339 in section 1 and is unclassified in
  section 3.
- The `dirty`/`clean` carrier state was re-read; it is the only field that changed since #1505.
