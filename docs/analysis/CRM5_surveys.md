# CRM5 — Satisfaction surveys, scores, alerts, timeline and relationship health (S1-188)

Analysis only. No product code. Task issue **#519**, lane `analysis/crm5-surveys`, base
`claude/clever-thompson-awnwcc` @ `aad816e`. Build task: **#381** (Serhat-2). Reserved
migration: **136_crm_surveys.sql**, as shipped by PR **#671** (this doc reserved 113 when base
head was 112; #460/#493 later took 113 for `113_dmc_ai_settings.sql`, so the number moved to 136).

Spec source: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` § **S1.21 CRM**
(L226-256). Survey sentences are in §5 (L243); the test line is L253; the privacy and
tenant-mail invariants are in the `Değişmez kurallar` block (L229-232). Test IDs in play:
**S1-187** (supplier/DMC score visible only to the operator) and **S1-188** (automatic
post-stay survey, scores per hotel/supplier/DMC/agency, low-score alert).

## 1. Spec sentences that drive this design

| Spec text (translated) | Consequence |
| --- | --- |
| "When the stay ends, a short satisfaction survey goes to the **agency** automatically." | The default recipient is the buying agency's users, not the guest. No consent gate: business users under contract. |
| "A survey to the **guest** is sent only with the selling side's permission and through the selling side's own channel." | Guest mail is opt-in, per selling agency, and leaves with that DMC's mail settings (S1-061). Platform mail may never be used for a DMC's guest. |
| "Scores are collected per **hotel, supplier, DMC and agency**." | One response fans out to up to four score subjects. The four subjects have different owners and different visibility. |
| "A warning is produced **to the operator** for a hotel/supplier with **persistently** low scores." | The alert is operator-facing for hotel/supplier. DMC/agency scores are tenant data and must alert the owning tenant, not only the operator. |
| "Using the score in **search ranking is a separate owner decision**." | S1-188 must not touch search ordering. Score reads stay in CRM/report surfaces. |
| "Supplier/DMC scores are visible **only to the operator**." (S1-187) | Route-level role gate, not a UI hide. A DMC must get 404/403 for another DMC's score and for any supplier score. |
| "Every transaction is written to **audit**; guest personal data is stored and masked per S1.12." | Response rows carry no name, no raw IP, no user agent; free-text comments are purged and their reads audited. |

Terminology used below: **seller** is the agency that owns the sold product
(`hotels.owner_agency_id`, or the operator for a supplier product); **buyer** is
`bookings.agency_id`; **rater** is the user or guest who answers.

## 2. What exists today, and what is reused

| Concern | Existing code / schema | Reuse decision |
| --- | --- | --- |
| Reminder planning + sending + worker | `server/crm/reminders.ts` (`planReminders`, `sendDueReminders`, `startCrmReminderWorker`, 15 min tick) | Copy the three-step shape: plan rows → claim with `UPDATE ... WHERE state='scheduled'` → enqueue mail. Do not reuse the table. |
| DMC mail tenant rule | `server/mail/outbox.ts` (`tenantOf`, `enqueueMail`), `tenant_mail_settings` | Mandatory. `tenantId = tenantOf(sellerDmcId)`; no tenant means **no send** for a DMC (`MAIL_NOT_CONFIGURED`), never platform fallback. |
| Idempotent mail | `email_outbox.idempotency_key` + `ON CONFLICT DO NOTHING` | `survey:<invitationId>:<userId>` and `survey:<invitationId>:guest`. Two planner runs cannot double-send. |
| Public link + token | `server/booking-reminders.ts` (`read_token`, `publicBaseUrl`) and `app.get("/r/:token")` in `server/app.ts:91` | Same shape for `/s/:token`, but the survey route needs GET (form) and POST (submit). |
| Booking lifecycle | `bookings` (`check_in`, `check_out`, `status`, `guest_email`), `booking_status_history` | Trigger reads only `status='approved'` rows. No new booking state. |
| Supplier link | `supplier_bookings (booking_id, supplier_code, supplier_ref)` | Decides whether a supplier subject exists for a response. Supplier identity is never shown to a DMC. |
| Hotel ownership | `hotels.owner_agency_id` (NOT NULL: every hotel belongs to an agency) | Decides the seller and therefore who may read a hotel score. A supplier product is sold by the operator, so it has no DMC seller. |
| CRM scope + ownership | `server/crm-routes.ts` (`access`, `scopeOf`), `server/crm/pipeline.ts` (`isPlatformWide`, `agency_id` check) | Same gate for score and timeline reads. A DMC only reads rows with its own `seller_agency_id`. |
| Audit | `audit(...)` in `server/http.ts` | Every alert acknowledgement and every comment view/export is audited. |
| Operator notifications | `owner_notifications` (`event_key` UNIQUE), `server/ai/owner-notify.ts`, `notify_rules` | **Operator-only** (no tenant column). Used for platform hotel/supplier alerts. DMC alerts need a tenant-scoped table. |
| Timeline sources | `crm_opportunities`, `crm_stall_escalations`, `crm_reminders`, `bookings`, `booking_status_history`, `ledger_entries`/`ledger_lines`, `refund_requests`, `dmc_contracts`, `email_outbox`/`email_inbox`, `supplier_exceptions`, `audit_logs` | Read-only aggregation. No copy table, per "mevcut veriler kullanılır, kopyalanmaz" (L227). |
| Cases / SLA | No `crm_cases` table at this base (S1.21 §4 is not built) | Timeline and health must tolerate its absence; the case input becomes active when that slice lands. |
| Platform settings | `platform_settings` | Low-score thresholds live there, so the owner can tune them without a deploy. |

## 3. Spec → test-ID map for S1-188

Test IDs below are the proposal for #381. They are stable names for
`tests/server/crm-surveys.integration.test.ts` and
`tests/server/crm-score-visibility.integration.test.ts`; the owner may renumber them.

| Test ID | Assertion | Evidence surface |
| --- | --- | --- |
| S1-188-01 | One invitation is planned per approved booking whose `check_out` is yesterday; a second planner run creates nothing. | `survey_invitations` count, unique key |
| S1-188-02 | The invitation is sent on `check_out + 1` day (default offset 1), and not before, and not for cancelled/rejected bookings. | `send_on`, `state`, `skip_reason` |
| S1-188-03 | The B2B mail is queued once per active buyer user, with `idempotency_key`; a retry sends nothing twice. | `email_outbox` rows |
| S1-188-04 | A DMC seller without verified mail settings gets no mail and the invitation is `failed`/`NO_DMC_MAIL_SETTINGS`; platform mail is never used. | `email_outbox.status`, invitation state |
| S1-188-05 | The guest mail is enqueued only when the seller enabled guest surveys **and** the booking carries guest consent; otherwise the `audience='guest'` invitation is skipped with a reason. | guest invitation `state`/`skip_reason` |
| S1-188-06 | Submitting `/s/:token` stores one response; a second submit returns 409 and does not change the row. | response UNIQUE(invitation_id) |
| S1-188-07 | A response creates one score event per existing subject: hotel always (text key); supplier only when `supplier_bookings` has a row; DMC when the hotel is DMC-owned; agency for the buyer. | `crm_score_events` rows |
| S1-188-08 | Score aggregates return the same average as a hand-computed mean over the 90-day window, per subject. | `GET /api/crm/scores` |
| S1-188-09 | A score at or below the threshold raises exactly one alert per subject per UTC day; a repeat response on the same day adds none. | alert table `UNIQUE(event_key)` |
| S1-188-10 | "Persistently low" needs the configured rule (default: period average ≤ 6 with ≥ 3 responses in two consecutive months); one bad response alone does not alert the operator. | alert rows for hotel/supplier |
| S1-188-11 | A DMC (and a sub-agency) gets 404/403 for supplier scores, for another DMC's scores, and for the operator's aggregate list; the operator gets 200. | `crm-score-visibility` test |
| S1-188-12 | The timeline for one agency returns the merged, newest-first events from bookings, ledger, contracts, reminders, surveys and alerts, with no cross-tenant row. | `GET /api/crm/timeline/:agencyId` |
| S1-188-13 | The health indicator is `insufficient_data` below the minimum evidence and otherwise returns a 0-100 value with its input breakdown. | `GET /api/crm/health/:agencyId` |
| (S1-187-a) | A case (when built) linking buyer and seller hides both identities; provider scores have no DMC-readable route at all. | route allow-list |

## 4. Data model (migration 113)

Five tables. Raw personal data is separated from aggregates so the KVKK deletion job can
remove responses without breaking history.

```sql
-- Immutable question sets. A new wording is a new version, never an edit.
CREATE TABLE survey_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL,                       -- 'post_stay_b2b' | 'post_stay_guest'
  version integer NOT NULL CHECK (version >= 1),
  audience text NOT NULL CHECK (audience IN ('buyer','guest')),
  questions jsonb NOT NULL,                -- [{id,type:'nps'|'text',required}]
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, version)
);
```

```sql
-- One row per (booking, audience). Holds the send decision, the window and the token.
CREATE TABLE survey_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  template_id uuid NOT NULL REFERENCES survey_templates(id),
  audience text NOT NULL CHECK (audience IN ('buyer','guest')),
  seller_agency_id uuid REFERENCES agencies(id),   -- NULL = sold by the operator (supplier product)
  buyer_agency_id uuid NOT NULL REFERENCES agencies(id),
  send_on date NOT NULL,
  expires_on date NOT NULL,
  state text NOT NULL DEFAULT 'scheduled'
    CHECK (state IN ('scheduled','sent','answered','expired','skipped','failed')),
  skip_reason text,                        -- NO_SELLER_MAIL_SETTINGS | NO_GUEST_CONSENT | NO_RECIPIENTS | ...
  token text NOT NULL UNIQUE,              -- randomBytes(24).base64url
  sent_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, audience),           -- the trigger can never duplicate
  CHECK (expires_on > send_on)
);
CREATE INDEX survey_invitations_due_idx ON survey_invitations(send_on) WHERE state = 'scheduled';
```

```sql
-- The answers. No guest name, no raw IP, no user agent.
CREATE TABLE survey_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_id uuid NOT NULL UNIQUE REFERENCES survey_invitations(id) ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 10),   -- NPS scale
  comment text CHECK (comment IS NULL OR char_length(comment) <= 2000),
  comment_consent boolean NOT NULL DEFAULT false,            -- may the seller read the text?
  respondent_user_id uuid REFERENCES users(id),              -- NULL for a guest
  lang char(2) NOT NULL DEFAULT 'tr',
  submitted_at timestamptz NOT NULL DEFAULT now(),
  purge_after date NOT NULL DEFAULT (current_date + interval '6 months')::date
);
CREATE INDEX survey_responses_purge_idx ON survey_responses(purge_after);
```

```sql
-- One row per (response, subject). Fan-out, so a supplier score exists only when a
-- supplier booking exists for the same booking.
CREATE TABLE crm_score_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id uuid NOT NULL REFERENCES survey_responses(id) ON DELETE CASCADE,
  subject_kind text NOT NULL CHECK (subject_kind IN ('hotel','supplier','dmc','agency')),
  subject_id text NOT NULL,                -- hotels.id | agencies.id | supplier_code
  seller_agency_id uuid REFERENCES agencies(id),   -- NULL = sold by the operator (supplier product)
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 10),
  occurred_at timestamptz NOT NULL,
  UNIQUE (response_id, subject_kind, subject_id)
);
CREATE INDEX crm_score_events_subject_idx ON crm_score_events(subject_kind, subject_id, occurred_at DESC);
CREATE INDEX crm_score_events_seller_idx ON crm_score_events(seller_agency_id, occurred_at DESC);
```

`subject_id` is text on purpose: `hotels.id` and `agencies.id` are uuid, while a supplier is
identified by its `supplier_code`. A partial unique index per kind is not needed because
`(response_id, subject_kind, subject_id)` is already unique.

```sql
-- Tenant-scoped alerts. owner_notifications is operator-only and cannot carry a DMC alert.
CREATE TABLE crm_score_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,          -- score_alert:<kind>:<subject_id>:<yyyy-mm-dd>
  subject_kind text NOT NULL CHECK (subject_kind IN ('hotel','supplier','dmc','agency')),
  subject_id text NOT NULL,
  owner_agency_id uuid REFERENCES agencies(id),   -- NULL = operator's own subject
  rule text NOT NULL CHECK (rule IN ('single_low','persistent_low')),
  score numeric(4,2) NOT NULL,
  responses integer NOT NULL,
  window_start date NOT NULL,
  window_end date NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','ack','closed')),
  acknowledged_by uuid REFERENCES users(id),
  acknowledged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Aggregates are a view plus a monthly snapshot:

```sql
CREATE VIEW crm_score_current AS
SELECT subject_kind, subject_id, seller_agency_id,
       count(*) AS responses,
       round(avg(score), 2) AS avg_score,
       min(score) AS min_score,
       count(*) FILTER (WHERE score <= 6) AS low_count
  FROM crm_score_events
 WHERE occurred_at >= now() - interval '90 days'
 GROUP BY 1,2,3;

-- Permanent trend rows; survives the 6-month purge of raw responses.
CREATE TABLE crm_score_periods (
  subject_kind text NOT NULL,
  subject_id text NOT NULL,
  seller_agency_id uuid,
  period date NOT NULL,                    -- first day of month (UTC)
  responses integer NOT NULL,
  avg_score numeric(4,2) NOT NULL,
  low_count integer NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_kind, subject_id, period)
);
```

### Subject resolution

| Subject | `subject_id` | Seller (`seller_agency_id`) | Rated by |
| --- | --- | --- | --- |
| Hotel | `hotels.id`, or `supplier_code:supplier_hotel_code` for a supplier hotel | `hotels.owner_agency_id` (operator-sold for a supplier hotel) | buyer user, guest |
| Supplier | `supplier_bookings.supplier_code` | `NULL` (operator-sold product) | buyer user, guest |
| DMC | selling DMC `agencies.id` (`type='master'`) | the same DMC | sub-agency user (buyer inside the DMC) |
| Agency | buying sub-agency `agencies.id` | parent DMC | derived, not a question (see below) |

**Supplier hotels have no `hotels` row at this base.** `server/suppliers/hotelbeds/content-sync.ts`
stores them supplier-only ("no mapping to our hotels"), so the hotel subject key for a
supplier stay is `supplier_code:supplier_hotel_code`, and its seller is the operator. Using a
shadow `hotels.id` instead would need a migration when S4-9 maps them; the text key avoids
that rewrite. The key is opaque to the API caller: a DMC never receives it.

**Agency score is derived.** No question asks a buyer to rate itself. The agency score is
the mean hotel score of the bookings that agency made, which is exactly what "acente
bazında toplanır" means operationally: the agency's customers' satisfaction. This keeps the
survey to three questions. Confirm with the owner (Q2 in §13).

**One score, not four questions.** The survey is one 0-10 question plus an optional
comment, matching "kısa memnuniyet anketi". The single score fans out to every subject the
booking actually has. A booking with no `supplier_bookings` row produces no supplier score;
that is correct, not a missing value.

## 5. Trigger: automatic post-stay mail

**Planner** (`survey_invitations`, daily, same claim pattern as `server/crm/reminders.ts`):

1. Select approved bookings with `check_out = today - 1` that have no invitation for that
   audience. `INSERT ... ON CONFLICT (booking_id, audience) DO NOTHING` makes it idempotent.
2. `send_on = check_out + SURVEY_SEND_OFFSET_DAYS` (default 1, read once at boot),
   `expires_on = send_on + 30`.
3. Buyer invitation: always planned; the marketing consent of a business user is not
   required for a transactional follow-up, and the spec says "otomatik gider".
4. Guest invitation: planned only if the seller's survey settings allow guest mail and the
   booking records guest consent. Consent is a new booking column in 113:
   `bookings.guest_survey_consent boolean NOT NULL DEFAULT false`, set by the buyer at
   booking time. Without it the row is `skipped` / `NO_GUEST_CONSENT`, never sent.
   The guest address is used for the mail only; `survey_responses` stores no address.

**Sender** (`sendDueReminders`-style, every 15 min):

1. Claim: `UPDATE survey_invitations SET state='sent', sent_at=$now WHERE id=$1 AND state='scheduled'`.
2. `tenant = seller_agency_id ? tenantOf(seller_agency_id) : null`.
   - DMC seller without `tenant_mail_settings` (`active` and `verified_domain`): set
     `state='failed'`, `skip_reason='NO_SELLER_MAIL_SETTINGS'`, send nothing. The operator
     sees the failure; the DMC sees a configuration hint in its CRM.
   - Operator seller: platform mail is correct (the operator is BED4BOOK).
3. Buyer audience: recipients are the buyer agency's active users; mail per user with
   `idempotencyKey = survey:<invitationId>:<userId>`.
4. Guest audience: one mail to `bookings.guest_email` with
   `idempotencyKey = survey:<invitationId>:guest`.
5. Mail language: template `tr` by default; `lang` on the invitation comes from the buyer
   agency's UI language when available. Mail-template i18n itself is out of scope for
   S1-188 (tracked in the docs lane, #520).

**Public route** `GET /s/:token` renders the form; `POST /s/:token` accepts
`{ score, comment?, commentConsent? }`. Rules: token single use, `expires_on` enforced,
response time constant, no email in the URL, 5 attempts per token then 429, 1 MB body cap.
The route is outside `/api` because it is unauthenticated, exactly like `/r/:token`.

## 6. Scores and aggregation

- Window for "current" score: 90 days (`crm_score_current`). Longer history lives in
  `crm_score_periods`.
- Monthly job: aggregate the previous month into `crm_score_periods`, then purge responses
  whose `purge_after` has passed. Purge order matters: aggregate first, delete second, so
  no month is lost.
- `crm_score_periods` has no personal data, so it is never purged. That resolves the
  conflict between the S1.12 six-month rule and the "memnuniyet trendi" report in §7.
- Trend for the UI: last 12 periods, with the number of responses so a 1-response month is
  visibly thin rather than falsely dramatic.
- The purge job deletes `survey_responses` rows; `ON DELETE CASCADE` removes
  `crm_score_events`. Alerts keep only the aggregate numbers, no comment.

## 7. Low-score alert rule

Defaults, stored in `platform_settings` under `crm_survey_alert`:

```json
{"lowScore": 6, "persistentMonths": 2, "minResponsesPerPeriod": 3, "maxPerSubjectPerDay": 1}
```

- **`single_low`**: one response ≤ `lowScore`. Alert to the subject's owner (DMC hotel →
  that DMC; platform hotel/supplier → operator). Never to another tenant.
- **`persistent_low`**: two consecutive months with `responses >= minResponsesPerPeriod`
  and `avg_score <= lowScore`. Alert to the operator for hotel and supplier (spec wording),
  and to the owning DMC for its own hotel and its own service score. This is the
  "sürekli düşük" condition; one bad response alone cannot raise it.
- **Dedupe**: `event_key = score_alert:<kind>:<subject_id>:<yyyy-mm-dd>`; the UNIQUE index
  makes a repeated evaluation a no-op. `maxPerSubjectPerDay` is enforced by the key shape.
- **Channel**: platform subjects → `recordOwnerNotification` (kind `alert`) so the existing
  instant/digest rules apply. DMC subjects → `crm_score_alerts` plus one
  `enqueueMail` to the DMC's own settings, `idempotencyKey = score_alert:<alertId>`;
  without mail settings the alert still exists in-app and the mail row is `failed`.
- **Content**: hotel/supplier name, period, average, response count. No guest name, no
  comment text. The comment is only readable in the survey detail by the seller and the
  operator, and that read is audited.
- **Acknowledgement**: `POST /api/crm/alerts/:id/ack` sets `ack` and writes audit. The
  alert stays in the timeline as an event.

## 8. Who sees which score (S1-187)

| Reader | Platform hotel | DMC-owned hotel | Supplier | DMC score | Agency score |
| --- | --- | --- | --- | --- | --- |
| Operator (`system_admin`, `back_office`) | all | all | **yes** | **yes** | all |
| DMC (`master_agency`) | only hotels it sells (read-only, no supplier detail) | own hotels only | **no** | own DMC only | own sub-agencies only |
| Sub-agency (`sub_agency`) | own hotel score for its own bookings | same | **no** | **no** | own score only |

Rules that the implementation must enforce server-side:

1. No route accepts `subject_kind='supplier'` from a non-operator; return 403
   `FORBIDDEN`, not an empty list, so the absence is explicit.
2. A DMC read adds `seller_agency_id = auth.agencyId` (or the parent DMC's id for a
   sub-agency); a mismatch is 404 `NOT_FOUND`, matching the CRM rule "başka DMC kaydı 404".
3. The operator aggregate endpoint is separate (`/api/operator/scores/...`), so a DMC token
   cannot reach it by query parameter.
4. A supplier hotel code appears in no DMC payload. The DMC's booking detail keeps only the
   `source: "supplier"` label it already gets from `supplierOfferJson`.

## 9. Relationship timeline

One endpoint, `GET /api/crm/timeline/:agencyId?cursor=&limit=50`, read-only over sources:

| Event kind | Source | Time column | Scope |
| --- | --- | --- | --- |
| `booking_created` / `booking_status` | `bookings`, `booking_status_history` | `created_at`, `created_at` | seller + buyer |
| `payment` / `refund` | `ledger_entries` + `ledger_lines` | `posted_at` | book owner |
| `refund_request` | `refund_requests` | `created_at` | book owner |
| `contract` | `dmc_contracts` | `starts_on` (event at `created_at`) | the DMC |
| `opportunity_stage` | `crm_opportunities.stage_since` + `updated_at` | `updated_at` | owning DMC |
| `stall_escalation` | `crm_stall_escalations` | `created_at` | owning DMC |
| `reminder` | `crm_reminders` | `sent_at` | owning DMC / operator |
| `survey_sent` / `survey_answered` | `survey_invitations`, `survey_responses` | `sent_at`, `submitted_at` | seller (score only for DMC) |
| `score_alert` | `crm_score_alerts` | `created_at` | alert owner |
| `mail` | `email_outbox`, `email_inbox` | `created_at`/`received_at` | tenant |
| `supplier_exception` | `supplier_exceptions` | `created_at` | operator only |
| `audit` | `audit_logs` (curated action list) | `created_at` | scope of the entity |

Pagination is keyset on `(occurred_at, source, id)`; a UNION ALL of per-source subqueries
with a LIMIT per source is enough for 50 rows and avoids sorting the whole audit table.
The endpoint never returns a source row the caller could not read directly; that rule is
one helper function, tested by S1-188-12.

## 10. Health indicator (relationship health)

Inputs and weights, from §6 "satış trendi, açık vakalar, gecikmiş ödemeler ve memnuniyet":

| Input | Source | Weight |
| --- | --- | --- |
| Satisfaction | `crm_score_current` for the agency subject, 90 days | 35 |
| Overdue balance | `ledger_lines` balance age over 30/60/90 days | 25 |
| Booking trend | bookings last 90 days vs previous 90 | 25 |
| Open cases / SLA | `crm_cases` when built; until then omitted and weights renormalize | 15 |

Score: each input maps to 0-100 (satisfaction = `avg_score * 10`; overdue = 100 minus a
step penalty of 15/35/60 per 30/60/90-day bucket; trend = 50 + 50×clamped growth; cases =
100 − 25×open cases, floor 0). Total = weighted mean of present inputs. Bands: **70-100
healthy**, **40-69 watch**, **0-39 at risk**. Early warning fires on a 10-point drop versus
the previous period with at least two present inputs.

Minimum evidence: 3 responses **or** 90 days of history and at least one payment or booking
row. Below that the API returns `{"health": null, "reason": "insufficient_data"}` plus the
inputs it does have. A fabricated number is worse than an honest gap, and S1-188-13 tests it.
The score is computed on read (no table); a nightly cache is an optimisation, not part of
the model.

## 11. Migration 136 and API surface

`server/migrations/136_crm_surveys.sql` contains, in order: `survey_templates`,
`survey_invitations`, `survey_responses`, `crm_score_events`, `crm_score_alerts`,
`crm_score_periods`, `crm_score_current`, the `bookings.guest_survey_consent` column
(`ADD COLUMN IF NOT EXISTS ... NOT NULL DEFAULT false`), and the settings row for
`crm_survey_alert`. No backfill, no data migration: existing bookings get no retroactive
survey, because the consent column defaults to false and a historical mail would be a
privacy surprise.

As shipped in #671 the 94-line file has `crm_score_settings` in place of the two
`crm_score_periods`/`crm_score_current` tables (scores aggregate from `crm_score_events`);
`bookings.guest_survey_consent` is there at `:12`.

Draft endpoints (nothing built in this task):

| Method | Path | Roles |
| --- | --- | --- |
| GET/POST | `/s/:token` | public, token + expiry + rate limit |
| GET | `/api/crm/scores?subjectKind=&subjectId=&period=` | operator, DMC (scoped) |
| GET | `/api/crm/scores/trend/:kind/:id` | operator, owning DMC |
| GET | `/api/crm/alerts` / `POST /api/crm/alerts/:id/ack` | operator, owning DMC |
| GET | `/api/crm/timeline/:agencyId` | operator, owning DMC |
| GET | `/api/crm/health/:agencyId` | operator, owning DMC |
| GET | `/api/operator/scores/suppliers` | `system_admin`, `back_office` only |
| GET | `/api/operator/scores/overview` | `system_admin`, `back_office` only |
| POST | `/api/crm/surveys/settings` | `master_agency` (own tenant), operator (platform) |

Errors keep the existing `{ "error": "CODE" }` shape. No `/v1` surface is implied; see
`docs/analysis/API_OUT_v1.md`.

## 12. Three one-day slices

| Slice | Day | Files | Exit test |
| --- | --- | --- | --- |
| **A. Schema + scoring core** | 1 | `server/migrations/136_crm_surveys.sql`, `server/crm/scores.ts`, `tests/server/crm-surveys.integration.test.ts` | S1-188-06…09 green; migration applies from zero on `bed4book_test_d` |
| **B. Trigger + public survey + mail** | 2 | `server/crm/surveys.ts`, `server/mail/templates.ts` (two templates), `server/app.ts` (`/s/:token`), `web/` form (separate lane) | S1-188-01…05 green; a real outbox row leaves with the DMC tenant, not the platform |
| **C. Alerts + timeline + health + visibility** | 3 | `server/crm/alerts.ts`, `server/crm/timeline.ts`, `server/crm/health.ts`, `server/crm-routes.ts` (role gates), `tests/server/crm-score-visibility.integration.test.ts` | S1-188-10…13 and S1-187-a green; DMC 404/403 matrix asserted |

Each slice is independently shippable and leaves the tree green. Slice C depends on A, not
on B: alerting can be tested with rows inserted directly by the test.

## 13. Open owner questions

1. **Guest consent location.** Is `bookings.guest_survey_consent` the right home, or does the
   buyer set a per-agency default and per-booking override?
2. **Agency score definition.** Derived from the agency's hotel scores (proposed) or a
   separate question the seller answers about the buyer?
3. **Alert recipients for a DMC-owned hotel.** Operator only (S1-187 literal) or the owning
   DMC too? The spec says "sürekli düşük puanlı otel/tedarikçi için operatöre uyarı"; this
   document sends it to both and marks it here.
4. **Retention.** 6 months for raw answers and comments is proposed from S1.12. Does the
   owner want comments kept longer with consent?
5. **Search ranking.** Confirmed out of scope; a separate owner decision. No score column
   is read by the search query in any slice.
6. **Supplier score frequency.** Supplier products are operator-sold; is a guest B2C survey
   allowed for them at all, or only the buyer-agency B2B survey?
7. **Supplier hotel key before S4-9.** `bookings.hotel_id` is NOT NULL, but supplier hotels are
   not mapped into `hotels` yet. Approve the `supplier_code:supplier_hotel_code` key so the
   hotel score survives the later mapping, or accept a one-time key rewrite when S4-9 lands.

## 14. Risks and compatibility notes

- `email_outbox` enforces `INVALID_RECIPIENT`; a booking with no `guest_email` must be
  caught by the planner (`NO_RECIPIENTS`), not by an exception at send time.
- The public route must not disclose whether a token exists; a wrong token returns a plain
  404 page, and the timing is constant.
- `crm_score_current` uses `now()`; a test must freeze time or use a fixed `occurred_at`, or
  the 90-day window will flake at a month boundary.
- The 6-month purge job and the monthly aggregation job must run in that order; a shared
  worker tick with two steps is enough, no new scheduler.
- `supplier_hotels` is supplier-only content (no `hotels` row), so a supplier stay's hotel
  subject is `supplier_code:supplier_hotel_code`. When S4-9 maps supplier hotels into
  `hotels`, add a mapping table from subject key to `hotels.id`; never rewrite the key.
- No table here stores supplier credentials, supplier refs or guest identity beyond the
  optional `respondent_user_id`; the existing `raw_digest` rule for supplier responses
  (migration 089) is respected.
- `owner_notifications.event_key` is global and has no tenant; do not write a DMC alert
  there. That is the one shortcut this design forbids, because it would leak a tenant name
  into the operator's digest.
