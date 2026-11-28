# PILOT-CRM5 — survey, score and low-score alert pilot scenarios (S181-S188)

Docs only. Task #1088. Branch `docs/pilot-crm5`, base `claude/clever-thompson-awnwcc` @ `a39becf4`.
This PR creates `docs/pilot/` (the directory does not exist at base; the other pilot sets live on
open PRs).

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21, test-ID line 283 —
**S1-188** (post-stay survey, scores per subject, low-score alert) and **S1-187** (supplier/DMC
score operator-only, identities hidden). Code: PR **#671** (`feature/crm5-surveys`):
`server/crm/surveys.ts`, `server/crm/scores.ts`, `server/crm-routes.ts`,
`server/migrations/136_crm_surveys.sql`.

**Nothing of CRM5 is on base.** Until #671 merges, these eight scenarios can only run on an
environment built from that branch. UI: task #859 / #944, no CRM5 screen in `web/` yet, so six of
the eight are API-level or DB-level checks by design.

## How to run

1. Environment from `feature/crm5-surveys`, migrated (`npm run db:migrate` applies `136`), server up.
2. Seed: one DMC (`master_agency`) with `tenant_mail_settings` plus SMTP so `MAIL_NOT_CONFIGURED`
   does not mask the scenario; one sub-agency; one hotel owned by the DMC; one **approved** booking
   per case.
3. Score settings are data, not constants: `crm_score_settings.thresholds` ships
   `singleLow=3, windowDays=90, minResponsesPerPeriod=3`. Set them deliberately before S187/S188
   and restore after.
4. Sweep: `runSurveySweep(db)` plans and mails in one pass (`surveys.ts:66-70`). There is no HTTP
   route to trigger it, so a pilot operator runs it with `tsx`, not with curl.
5. The public link needs no session: `/s/<token>` is the only credential.

## Scenarios

| ID | amac | on kosul | adimlar | beklenen | spec | durum |
|---|---|---|---|---|---|---|
| S181 | Anket, cikistan bir gun sonra planlanir | Onayli booking, `check_out = dun`, satici DMC'nin posta ayari var | `runSurveySweep` calistir; `survey_invitations` satirini oku | `state='scheduled'`, plan tarihi `check_out + 1`; alici acente daveti olusur | S1-188, §:283 | PASS-READY (API) |
| S182 | Misafir anketi yalniz onay varsa gonderilir | Iki booking: biri `guest_survey_consent=true`, digeri `false` | Sweep; iki booking'in davetlerini karsilastir | Onayli olanda `audience='guest'` davet var, onaysizda yok; alici daveti ikisinde de var | S1-188, §:283 | PASS-READY (API) |
| S183 | Gonderilemeyen davet nedeni gorunur | Satici DMC posta ayari yok; ikinci turda alici e-postasi bos; ucuncude global SMTP yok | Her turda sweep; `state` ve `skip_reason` oku | `failed` + sirasiyla `NO_SELLER_MAIL_SETTINGS`, `NO_RECIPIENT`, `MAIL_NOT_CONFIGURED` | S1-188, §:283 | PASS-READY (API) |
| S184 | Baglantisiz yanit calisir | Gonderilmis davet tokeni | Oturum acmadan `POST /api/crm/scores/s/:token/responses` `{score:5, comment:"harika", commentConsent:true}` | 201; `survey_responses` bir satir; tesekkur ekrani | S1-188, §:283 | PASS-READY (API) |
| S185 | Tek kullanim ve 1-5 dogrulamasi | Ayni token, sonra bozuk token | Ikinci POST; `score:0`; `score:6`; gecersiz UUID token | Sirasiyla 409 `SURVEY_ALREADY_ANSWERED`, 400 `INVALID_SURVEY_RESPONSE` (iki kez), 400 `INVALID_SURVEY_TOKEN`; ekran `crm.survey.invalidLink` | S1-188, §:283 | PASS-READY (API) |
| S186 | Tek yanit, konu basina bir puan uretir | Booking'de `hotel_id`, `agency_id`, otelin `owner_agency_id` ve `supplier_bookings` satiri var; ikinci booking dogrudan (tedarikci satiri yok) | Iki booking'i yanitla; `crm_score_events` oku | Ilkinde 4 satir (hotel, agency, dmc, supplier), ikincisinde 3 satir (supplier yok) | S1-188, §:283 | PASS-READY (API) |
| S187 | Dusuk puan uyarisi bir kez acilir | `singleLow=3` | `score:2` ile yanitla; ayni gun ikinci bir daveti yanitla; `crm_score_alerts` oku | Her konu icin bir `single_low` satiri; ayni gun ikinci uyari yok (`event_key` UNIQUE) | S1-188, §:283 | PASS-READY (API) |
| S188 | Gorunurluk (S1-187) ve kalici dusuk puan | Dort oturum: operator, DMC, baska DMC, sub-agency; ayni ay icinde 3 dusuk yanit | Sirasiyla `GET /api/crm/scores?subjectKind=hotel&subjectId=<DMC'nin oteli>`, ayni cagri baska DMC'nin oteliyle, `?subjectKind=dmc&subjectId=<kendi>`, `?subjectKind=supplier&subjectId=<...>`, sonra liste cagrisi (`subjectKind` ve `subjectId` bos); sonra `persistent_low` satirini oku | Kendi otel 200 `{responses, average, lowResponses}`; baska DMC'nin oteli 404 `SCORE_NOT_FOUND`; `dmc`/`supplier`/`agency` turleri 403 `OPERATOR_ONLY`; parametresiz liste yalniz operator 200, DMC 403; 3 yanit + ortalama <= `singleLow` sonrasi ayda bir `persistent_low` | S1-187 + S1-188, §:283 | PASS-READY (API) |

## Verdict summary

| Verdict | Count | Scenarios |
|---|---|---|
| PASS-READY (API-level, no UI needed) | 8 | S181-S188 |
| PARTIAL | 0 | — |
| BLOCKED-NOT-BUILT | 0 | — |

S188 moved from PARTIAL to PASS-READY on #671 head `d691750f` (checked 2026-11-26). The earlier
version of this set was written against `26508617`, where `assertCanRead` let a non-platform caller
read only `kind='dmc'` and a DMC asking for **its own hotel score** got 404. Current rule, verbatim
from the doc comment above `assertCanRead` in `server/crm/scores.ts`: supplier, DMC and agency scores are
operator-only (403) and a DMC reads the hotel score of a hotel it owns, with 404 for anyone else's
hotel. The "3 dusuk yanit" leg is data setup (three accepted answers in one UTC month), not a click
path: seed the three invitations in the same month.

## What a pilot tester cannot see yet

- **No score screen and no alert screen.** `web/` has no CRM5 module. Scores are readable through
  `GET /api/crm/scores` and alerts only through SQL (`crm_score_alerts`), because no
  `GET /api/crm/alerts` and no ack route ship in #671. `dismissed` has no writer at all.
- **No survey list in the CRM UI.** `survey_invitations` (state + `skip_reason`) is the operator's
  only view of what was sent, and it is DB-only today.
- **The survey mail is single-language.** `survey_templates` is `UNIQUE (audience)` with no `lang`
  column, so one active body per audience serves every recipient. String proposal and the full
  finding set: `docs/analysis/CRM5_I18N.md` (PR #1090).
- **Scale is 1-5.** Issue #381 overrides the 0-10 NPS text still present in
  `docs/analysis/CRM5_surveys.md`; `136_crm_surveys.sql:48` and the route enforce 1-5.

## Evidence map

| Claim | Source at PR #671 head |
|---|---|
| planning at `check_out + 1`, buyer always, guest only with consent | `server/crm/surveys.ts:40-64` |
| sweep = plan + mail in one pass | `server/crm/surveys.ts:66-70` |
| three skip reasons | `surveys.ts:104-120` |
| one active template per audience, `{{link}}` token | `136_crm_surveys.sql:15-23`, `surveys.ts:17-26` |
| public answer route, no session | `server/crm/scores.ts:153-165` |
| 1-5 check and 409 on second answer | `scores.ts:157-158`, `scores.ts:98-116` |
| subject fan-out (hotel, agency, DMC, supplier) | `scores.ts:36-50` |
| thresholds are data (`singleLow` 3, window 90, min 3) | `scores.ts:24-29`, `136_crm_surveys.sql:70-75` |
| `single_low` per subject per UTC day | `scores.ts:54-67` |
| `persistent_low` per subject per UTC month | `scores.ts:69-96` |
| visibility rule (supplier 403, own DMC only, else 404) | `scores.ts:137-143` |
