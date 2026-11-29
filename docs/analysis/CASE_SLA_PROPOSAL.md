# CASE_SLA_PROPOSAL — case SLA defaults and the operator setting (S1.21 §4, S1-185)

Task #1094, docs only. Base `claude/clever-thompson-awnwcc` @ `a39becf4`; code read from PR **#465** (`feature/crm4a-booking-cases` @ `92af3751`), not on base.
Spec S1.21 item 4 line 271: "Öncelik ve süre hedefi (SLA) vardır; süre aşımında otomatik yükseltme yapılır (önce yetkili, sonra owner)"; test S1-185 line 283.
Proposed spec lines go as a comment on #1094 for owner approval, never into a spec file.

**Why a default is needed.** `crm_case_sla` (`100_crm_cases.sql:12`) is read at creation (`server/crm/cases.ts:156-159`): agency
override, then platform default, else `400 SLA_NOT_CONFIGURED NO_SLA_FOR_PRIORITY`. No route writes it
(only the test inserts, `crm4a-cases.test.ts:102`), so a fresh database fails on the first case of any
priority; this setting seeds the defaults.

## 1. Proposed platform defaults

| Priority | First target | Owner escalation | Rationale |
|---|---|---|---|
| `high` | 4 h | +4 h (8 h) | check-in-day damage: overbooking, wrong room, transfer no-show; the guest is at the desk now |
| `normal` | 24 h | +24 h (48 h) | money or service risk inside the stay, not at the desk |
| `low` | 72 h | +72 h (144 h) | documentation, post-stay complaint, cosmetic; absorbs one weekend |

Escalation uses the hours stored on the case; the second level waits one more period (`cases.ts:249`) and the worker ticks every 30 min (`cases.ts:266`), so targets land 0-30 min late: say "4 h", not "3 h 45 m".

## 2. How the two levels behave (as built)

- L1 `authorised` goes to the assignee's `manager_id`; no assignee or no manager goes straight to `owner`
  (`cases.ts:232-234`).
- L2 `owner` goes to the buyer DMC's active `master_agency` user with `manager_id IS NULL`, oldest first
  (`cases.ts:216-219`); no such user means no second escalation, silently.
- One row per level per case (`UNIQUE (case_id, level)`, `100_crm_cases.sql:63-71`), so re-runs cannot
  duplicate; each step writes `crm_case_events` plus audit and **no mail is sent** (grep `mail` in
  `server/crm/cases.ts` = 0), so the timeline text is the only notification.

## 3. Wall clock, 1-720, and the limits of these numbers

- `due_at = now() + hours` (`cases.ts:166`) is wall clock: no business calendar, no weekend skip. 4 h on
  Friday 18:00 is due 22:00 Friday and the owner level fires Saturday 02:00; a calendar is a code change.
- `hours BETWEEN 1 AND 720` is the DB guard (`100_crm_cases.sql:16`) and the UI must mirror it; 72 h is the
  longest value that pages an owner inside four days, 720 the hard ceiling.

## 4. DMC override

Spec S1.21 item 3 (line 269) sets rules and durations by the DMC itself, item 9 (line 281) limits scope
to its own data, so a DMC may keep its own `crm_case_sla` rows (`agency_id` set, one per priority). The
lookup prefers `agency_id = buyerAgency`, so the override covers only cases where that DMC or its
sub-agencies are the buyer, and the owner level then targets that DMC's top-level `master_agency` user.
Proposal: platform defaults are operator-only; per-DMC rows are written by the DMC inside 1-720, via
`PUT /api/admin/crm/case-sla` (operator, platform rows) and `PUT /api/dmc/crm/case-sla` (DMC, own rows,
`master_agency` + `requireAgency`). The same migration seeds the three platform rows, so the 400 stays a guard.

## 5. References (B2B service-desk practice)

1. Zendesk, "Defining SLA policies" — per-priority targets plus a separate next-reply target: https://support.zendesk.com/hc/en-us/articles/4408829459866-Defining-SLA-policies
2. Atlassian, "What are SLAs" (Jira Service Management) — calendar vs 24x7 clocks, breach escalation: https://support.atlassian.com/jira-service-management-cloud/docs/what-are-slas/
3. Salesforce, "Entitlements and milestones" — milestones per severity with an escalation action: https://help.salesforce.com/s/articleView?id=sf.entitlements_milestones.htm&type=5
4. Axelos, ITIL 4 — incident priority from impact x urgency, hence a short priority scale: https://www.axelos.com/certifications/itil-service-management/itil-4-foundation

All four answered HTTP 200 on 2026-11-26. Pattern taken: short priority scale, hours per priority, an
escalation one period away, a distinct owner level. None publishes travel-specific hours: 4/24/72 is ours.

## 6. Strings (TR/EN/AR/RU)

Reuse `crm.case.priority`, `crm.case.slaDue`, `crm.case.slaBreached`, `crm.case.escalated` from
`docs/i18n/CRM2_STRINGS.md` (PR #953). The 13 new keys take the dictionary from 285 to 298 per language.

| key | TR | EN | AR | RU | note |
|---|---|---|---|---|---|
| `crm.sla.title` | Vaka SLA süreleri | Case SLA targets | أهداف اتفاقية مستوى الخدمة | Сроки SLA обращений | screen title |
| `crm.case.priority.low` | Düşük | Low | منخفضة | Низкий | |
| `crm.case.priority.normal` | Normal | Normal | عادية | Обычный | |
| `crm.case.priority.high` | Yüksek | High | عالية | Высокий | |
| `crm.sla.hours` | Süre (saat) | Target (hours) | المدة (ساعات) | Срок (часов) | column header |
| `crm.sla.hoursHint` | 1-720 saat | 1-720 hours | من 1 إلى 720 ساعة | от 1 до 720 часов | field hint |
| `crm.sla.inherit` | Platform varsayılanı | Platform default | الافتراضي العام | Значение платформы | DMC read-only row |
| `crm.sla.override` | Bu DMC için geçersiz kıl | Override for this DMC | تجاوز لهذه الوكالة | Переопределить для DMC | operator action |
| `crm.sla.saved` | SLA süreleri kaydedildi | SLA targets saved | تم حفظ أهداف اتفاقية الخدمة | Сроки SLA сохранены | toast |
| `crm.sla.invalidRange` | Süre 1 ile 720 saat arasında olmalı | Target must be between 1 and 720 hours | يجب أن تكون المدة بين 1 و720 ساعة | Срок должен быть от 1 до 720 часов | validation |
| `crm.case.escalated.authorised` | SLA aşıldı → yetkili | SLA breach → authorised | تجاوز اتفاقية الخدمة → المسؤول المفوّض | Нарушение SLA → уполномоченный | timeline event |
| `crm.case.escalated.owner` | SLA aşıldı → owner | SLA breach → owner | تجاوز اتفاقية الخدمة → المالك | Нарушение SLA → владелец | timeline event |
| `crm.case.slaNotConfigured` | Bu öncelik için SLA süresi tanımlı değil | No SLA target for this priority | لا توجد مدة محددة لهذه الأولوية | Для этого приоритета срок не задан | 400 copy |

`SLA`, `DMC` and `owner` stay Latin in AR/RU (role/brand tokens, as in CRM2); the arrow is literal text, so the event cell needs `dir="auto"` or an RTL cell mirrors it; no plural.

## Head update 2026-11-26 (PR #465 moved `92af3751` -> `eea210ad`)

The line numbers above are correct at the stamped sha `92af3751`. PR #465 has since refactored the
escalation job into `withTransaction` and added the operator SLA routes, so at the new head
`eea210ad` the same behaviour sits at:

| Evidence | At `92af3751` (this doc) | At `eea210ad` (PR head) |
|---|---|---|
| SLA lookup + `SLA_NOT_CONFIGURED` | `cases.ts:156-159` | unchanged `:156-159`, guard `:159` |
| `due_at = now() + hours` | `cases.ts:166` | unchanged `:166` |
| L2 owner target subquery | `cases.ts:216-219` | `:292-295`, target picked `:310-313` |
| L1 no-manager branch | `cases.ts:232-234` | `:311-315` |
| second level one period later | `cases.ts:249` | `:329-330` |
| worker 30 min | `cases.ts:266` | `:353` |
| `crm_case_sla` table / 1-720 / one row per level | `100_crm_cases.sql:12`, `:16`, `:63-71` | unchanged |

**Two §4 proposals are now partly built.** At `eea210ad` the operator route exists, but not at the
path this doc proposed. It is `GET /api/crm/case-sla` (`cases.ts:236`) and `PUT /api/crm/case-sla`
(`:243`), both `system_admin` only (`slaOperator`, `:213`), and the PUT accepts `agencyId` in the
body, so an operator can already write a per-DMC row. Read "PUT /api/admin/crm/case-sla" in §4 as
"PUT /api/crm/case-sla". Still missing: the DMC self-service route (`/api/dmc/crm/case-sla` has no
caller), and the migration still seeds nothing (`grep -c INSERT server/migrations/100_crm_cases.sql`
= 0), so the first case of a priority still answers `400 SLA_NOT_CONFIGURED` on a fresh database.
