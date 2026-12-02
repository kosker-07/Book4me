# CRM5-I18N — survey, score and low-score alert strings (#1087)

Docs only. No product code, no spec file. Branch `docs/crm5-i18n`, base
`claude/clever-thompson-awnwcc` @ `a39becf4`.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21, test-ID line **283**
(**S1-188** post-stay survey, scores per hotel/supplier/DMC/agency, low-score alert;
**S1-187** supplier/DMC score operator-only, buyer and seller identities hidden in a cross
case). CRM5 backend: PR **#671** (`feature/crm5-surveys`), migration
`136_crm_surveys.sql`, modules `server/crm/surveys.ts` and `server/crm/scores.ts`.
CRM5 UI: task #859 / #944; there is **no** CRM5 screen in `web/` at this base.

Predecessors in the same table style: `docs/i18n/CRM2_STRINGS.md` (PR #953) and
`docs/analysis/CRM-I18N.md` (PR #869). This doc keeps their `crm.*` prefix and their
`crm.error.*` error family so the three tables can be merged into one dictionary later.

## 1. Who may see which string (S1-187)

The gate is server-side (`server/crm/scores.ts:137-143`, `assertCanRead`), so the UI string is
a *second* line of defence, not the rule. The UI hides a block only where the server answers
403/404 anyway.

| Surface | Operator (`system_admin`, `back_office`) | DMC (`master_agency`) | Agency (`sub_agency`) | Public (guest / buyer link) |
|---|---|---|---|---|
| Survey answer form `/s/:token` | - | - | - | **yes** (token is the only credential) |
| Survey invitation mail | - | sees its own invitations | - | receives the mail |
| Score of a **hotel** | yes | no at #671 (see §10.3) | no | no |
| Score of a **supplier** | yes | **never** (403 `OPERATOR_ONLY`) | never | no |
| Score of a **DMC** | yes | **own DMC only** (another DMC = 404) | no | no |
| Score of an **agency** | yes | no (404) | no | no |
| Alert list / ack | yes | own DMC alerts only | no | no |

Two consequences for the strings below:

- A DMC screen must never render the words for supplier scores or another DMC. The strings exist,
  but `crm.score.operatorOnly` / `crm.alert.supplierHidden` are the operator-side labels and must
  not be shipped to a DMC page.
- The agency (`sub_agency`) never gets a CRM5 screen, so its column is empty by design, not by gap.

## 2. Survey invitation mail (S1-188, first half)

The mail is data, not code: one active row per audience in `survey_templates`
(`136_crm_surveys.sql:15-23`), rendered by `render()` in `server/crm/surveys.ts:20-26` with the
`{{link}}` token replaced by `/s/<token>`.

| key | TR | EN | AR | RU | where shown / visible to |
|---|---|---|---|---|---|
| `crm.survey.mail.buyerSubject` | Konaklamanız nasıldı? | How was your stay? | كيف كانت إقامتكم؟ | Как прошло проживание? | mail subject, buyer agency user |
| `crm.survey.mail.buyerBody` | Bizden rezervasyon yaptığınız için teşekkürler. Deneyiminizi bizimle paylaşın: {link} | Thank you for booking with us. Tell us how it went: {link} | شكرًا لحجزكم معنا. أخبرونا عن تجربتكم: {link} | Спасибо, что забронировали у нас. Расскажите, как всё прошло: {link} | mail body, buyer agency user |
| `crm.survey.mail.guestSubject` | Konaklamanız nasıldı? | How was your stay? | كيف كانت إقامتكم؟ | Как прошло проживание? | mail subject, guest (consent only) |
| `crm.survey.mail.guestBody` | Bizde konakladığınız için teşekkürler. Deneyiminizi paylaşın: {link} | Thank you for staying with us. Tell us how it went: {link} | شكرًا لإقامتكم معنا. شاركونا تجربتكم: {link} | Спасибо, что остановились у нас. Расскажите о вашем опыте: {link} | mail body, guest (consent only) |

**Blocking detail on purpose:** `survey_templates` has `UNIQUE (audience)` and no `lang` column,
so today exactly **one** language can be active per audience. These four keys are the proposal
for a `lang` column (or four rows per audience). Until that lands, the mail is single-language
for every recipient, and `docs/analysis/MAIL-I18N.md` (PR #843) records the same limit for the
other templates.

## 3. Answer form, public link `/s/:token`

| key | TR | EN | AR | RU | where shown / visible to |
|---|---|---|---|---|---|
| `crm.survey.title` | Konaklama anketi | Stay survey | استبيان الإقامة | Опрос о проживании | form heading |
| `crm.survey.intro` | Bir dakikanızı alır. Yanıtınız satıcı ve operatör ekibiyle puan olarak paylaşılır. | It takes a minute. Your answer is shared as a score with the seller and the operator team. | لن يستغرق سوى دقيقة. تُشارك إجابتكم كتقييم مع البائع وفريق المشغّل. | Это займёт минуту. Ваш ответ передаётся как оценка продавцу и команде оператора. | form intro |
| `crm.survey.scoreLabel` | Puanınız | Your score | تقييمكم | Ваша оценка | label above the 1-5 control |
| `crm.survey.score.1` | Çok kötü | Very bad | سيئ جدًا | Очень плохо | scale 1 |
| `crm.survey.score.2` | Kötü | Bad | سيئ | Плохо | scale 2 |
| `crm.survey.score.3` | Orta | Fair | مقبول | Удовлетворительно | scale 3 |
| `crm.survey.score.4` | İyi | Good | جيد | Хорошо | scale 4 |
| `crm.survey.score.5` | Çok iyi | Very good | ممتاز | Отлично | scale 5 |
| `crm.survey.commentLabel` | Yorumunuz (isteğe bağlı) | Your comment (optional) | تعليقكم (اختياري) | Ваш комментарий (необязательно) | free-text label |
| `crm.survey.commentPlaceholder` | Kısaca anlatın | Tell us briefly | اكتبوا باختصار | Расскажите коротко | free-text placeholder |
| `crm.survey.commentConsent` | Yorumumun adım olmadan paylaşılmasına izin veriyorum | I allow my comment to be shared without my name | أوافق على مشاركة تعليقي دون اسمي | Разрешаю публиковать мой комментарий без имени | checkbox, `comment_consent` |
| `crm.survey.consentNote` | Misafir anketi yalnız onay verildiğinde gönderilir | The guest survey is sent only with consent | يُرسل استبيان الضيف فقط عند الموافقة | Опрос гостя отправляется только с согласия | buyer-side explainer |
| `crm.survey.submit` | Gönder | Submit | إرسال | Отправить | button |
| `crm.survey.thanks` | Teşekkürler, yanıtınız kaydedildi. | Thank you, your answer is saved. | شكرًا، تم حفظ إجابتكم. | Спасибо, ваш ответ сохранён. | 201 result screen |
| `crm.survey.alreadyAnswered` | Bu anket zaten yanıtlandı. | This survey has already been answered. | تمت الإجابة على هذا الاستبيان بالفعل. | На этот опрос уже ответили. | 409 `SURVEY_ALREADY_ANSWERED` |
| `crm.survey.invalidLink` | Bağlantı geçersiz veya süresi dolmuş. | This link is invalid or has expired. | هذا الرابط غير صالح أو منتهي الصلاحية. | Ссылка недействительна или устарела. | 400/404 token |

The scale is **1-5**, not the 0-10 NPS in `docs/analysis/CRM5_surveys.md`. Issue #381 decided
1-5 and the code follows it (`score BETWEEN 1 AND 5`, `136_crm_surveys.sql:48`, route check
`scores.ts:157-158`). Any UI that renders a 0-10 control is wrong against this head.

## 4. Scores screen (operator; DMC sees its own DMC row only)

| key | TR | EN | AR | RU | where shown / visible to |
|---|---|---|---|---|---|
| `crm.score.title` | Memnuniyet puanları | Satisfaction scores | تقييمات الرضا | Оценки удовлетворённости | page/section title |
| `crm.score.responses` | Yanıt sayısı | Responses | عدد الإجابات | Ответов | count column |
| `crm.score.average` | Ortalama | Average | المتوسط | Средний балл | mean, 2 decimals |
| `crm.score.lowResponses` | Düşük puan | Low scores | التقييمات المنخفضة | Низких оценок | count at or below threshold |
| `crm.score.window` | Son {n} gün | Last {n} days | آخر {n} يومًا | Последние {n} дн. | rolling window, default 90 |
| `crm.score.subject.hotel` | Otel | Hotel | الفندق | Отель | subject filter, operator |
| `crm.score.subject.supplier` | Tedarikçi | Supplier | المورّد | Поставщик | subject filter, **operator only** |
| `crm.score.subject.dmc` | DMC | DMC | DMC | DMC | subject filter, operator + owning DMC |
| `crm.score.subject.agency` | Acente | Agency | الوكالة | Агентство | subject filter, operator |
| `crm.score.empty` | Bu dönem için puan yok | No score for this period | لا يوجد تقييم لهذه الفترة | За этот период оценок нет | empty state |
| `crm.score.operatorOnly` | Tedarikçi ve DMC puanları yalnız operatöre görünür | Supplier and DMC scores are visible only to the operator | تقييمات المورّد وDMC مرئية للمشغّل فقط | Оценки поставщика и DMC видит только оператор | operator-side note (S1-187) |
| `crm.score.scopeNote` | Yalnız kendi DMC puanınızı görürsünüz | You only see your own DMC score | ترون تقييم DMC الخاص بكم فقط | Вы видите только оценку своей DMC | DMC-side note |

## 5. Low-score alerts

The alert table is real (`crm_score_alerts`, `136_crm_surveys.sql:79-95`; two rules, three states)
but the read/ack routes proposed in `docs/analysis/CRM5_surveys.md` §6/§8
(`GET /api/crm/alerts`, `POST /api/crm/alerts/:id/ack`) are **not** in PR #671. So these strings
are for the future alert screen; until the route exists the screen shows `crm.alert.notBuilt`.

| key | TR | EN | AR | RU | where shown / visible to |
|---|---|---|---|---|---|
| `crm.alert.title` | Puan uyarıları | Score alerts | تنبيهات التقييم | Оповещения об оценках | screen title |
| `crm.alert.rule.single_low` | Tek düşük puan | Single low score | تقييم منخفض واحد | Единичная низкая оценка | rule label, `rule='single_low'` |
| `crm.alert.rule.persistent_low` | Sürekli düşük puan | Persistently low score | تقييم منخفض مستمر | Устойчиво низкая оценка | rule label, `rule='persistent_low'` |
| `crm.alert.state.open` | Açık | Open | مفتوح | Открыто | `state='open'` |
| `crm.alert.state.ack` | Onaylandı | Acknowledged | تم الاطلاع | Принято к сведению | `state='ack'` |
| `crm.alert.state.dismissed` | Yok sayıldı | Dismissed | تم التجاهل | Отклонено | `state='dismissed'` (no writer yet) |
| `crm.alert.ack` | Gördüm, kapat | Acknowledge | تم الاطلاع، إغلاق | Принять | ack button |
| `crm.alert.ackBy` | {name} tarafından {date} tarihinde onaylandı | Acknowledged by {name} on {date} | تم الاطلاع بواسطة {name} في {date} | Принято: {name}, {date} | ack footer, `ack_by`/`ack_at` |
| `crm.alert.empty` | Açık uyarı yok | No open alerts | لا توجد تنبيهات مفتوحة | Открытых оповещений нет | empty state |
| `crm.alert.filter.subject` | Konu | Subject | الموضوع | Объект | subject filter |
| `crm.alert.supplierHidden` | Tedarikçi uyarıları yalnız operatöre gösterilir | Supplier alerts are shown only to the operator | تنبيهات المورّد تُعرض للمشغّل فقط | Оповещения поставщика видит только оператор | DMC-side, replaces the row |
| `crm.alert.notBuilt` | Uyarı listesi henüz bağlı değil | The alert list is not connected yet | قائمة التنبيهات غير متصلة بعد | Список оповещений ещё не подключён | placeholder while the route is absent |

## 6. Invitation state and skip reason (CRM list of sent surveys)

`survey_invitations.state` is `scheduled | sent | failed`, and `skip_reason` carries one of three
values (`surveys.ts:104-120`). The skip reasons are the only place an operator learns why a
survey never left, so they must be translated, not shown as a code.

| key | TR | EN | AR | RU | where shown / visible to |
|---|---|---|---|---|---|
| `crm.survey.state.scheduled` | Planlandı | Scheduled | مجدول | Запланировано | invitation row state |
| `crm.survey.state.sent` | Gönderildi | Sent | تم الإرسال | Отправлено | invitation row state |
| `crm.survey.state.failed` | Gönderilemedi | Not sent | لم يُرسل | Не отправлено | invitation row state |
| `crm.survey.skip.noSellerMail` | Satıcı DMC'nin posta ayarı yok | The seller DMC has no mail settings | لا توجد إعدادات بريد لدى DMC البائع | У DMC-продавца нет настроек почты | `NO_SELLER_MAIL_SETTINGS` |
| `crm.survey.skip.noRecipient` | Alıcı adresi yok | No recipient address | لا يوجد عنوان مستلم | Нет адреса получателя | `NO_RECIPIENT` |
| `crm.survey.skip.mailNotConfigured` | Posta gönderimi yapılandırılmadı | Mail delivery is not configured | لم يتم إعداد إرسال البريد | Отправка почты не настроена | `MAIL_NOT_CONFIGURED` |
| `crm.survey.audience.buyer` | Alıcı acente | Buyer agency | الوكالة المشترية | Агентство-покупатель | `audience='buyer'` |
| `crm.survey.audience.guest` | Misafir | Guest | الضيف | Гость | `audience='guest'` |

## 7. Error codes thrown by the CRM5 code

| key | TR | EN | AR | RU | server code |
|---|---|---|---|---|---|
| `crm.error.invalidToken` | Bağlantı geçersiz | Invalid link | رابط غير صالح | Недействительная ссылка | 400 `INVALID_SURVEY_TOKEN` |
| `crm.error.invalidResponse` | Puan 1 ile 5 arasında olmalı | The score must be between 1 and 5 | يجب أن يكون التقييم بين 1 و5 | Оценка должна быть от 1 до 5 | 400 `INVALID_SURVEY_RESPONSE` |
| `crm.error.notFound` | Anket bulunamadı | Survey not found | لم يتم العثور على الاستبيان | Опрос не найден | 404 `SURVEY_NOT_FOUND` |
| `crm.error.alreadyAnswered` | Bu anket zaten yanıtlandı | This survey has already been answered | تمت الإجابة على هذا الاستبيان بالفعل | На этот опрос уже ответили | 409 `SURVEY_ALREADY_ANSWERED` |
| `crm.error.invalidSubject` | Konu türü veya kimliği geçersiz | Invalid subject kind or id | نوع الموضوع أو معرّفه غير صالح | Неверный тип или идентификатор объекта | 400 `INVALID_SCORE_SUBJECT` |
| `crm.error.scoreNotFound` | Puan kaydı bulunamadı | Score not found | لم يتم العثور على التقييم | Оценка не найдена | 404 `SCORE_NOT_FOUND` |
| `crm.error.operatorOnly` | Bu kayıt yalnız operatöre açıktır | This record is visible to the operator only | هذا السجل متاح للمشغّل فقط | Эта запись доступна только оператору | 403 `OPERATOR_ONLY` |
| `crm.error.crmNotEnabled` | CRM bu acente için açık değil | CRM is not enabled for this agency | CRM غير مفعّل لهذه الوكالة | CRM не включён для этого агентства | 403 `CRM_NOT_ENABLED` (`crm-routes.ts:23`) |

`OPERATOR_ONLY` has two meanings in `scores.ts`: "supplier score, never for a tenant" (line 139)
and "no agency scope on this session" (line 140). One translated string covers both because the
user action is the same (ask an operator), but a UI that wants to be precise can branch on the
HTTP body only if the server ever separates the codes.

## 8. Arabic (RTL) notes

- The answer form is a **public** page. It inherits the buyer DMC's brand, but it must set
  `dir="rtl"` on its own root when the locale is Arabic: the page is not inside `#app`, so the
  `setLanguage()` side effect in `web/i18n.js:1103` does not reach it (`:1095` is a RU
  dictionary value after the two `ai.assistant.*` keys landed).
- Score scale 1-5 reads right-to-left in AR. Render the five options in a row with logical
  properties (`inline-start` / `inline-end`), not `left` / `right`, so 1 sits at the start of the
  reading direction. Do not reverse the array in JS: the value order stays 1 to 5.
- `{name}` and `{date}` in `crm.alert.ackBy` move: AR puts the person first and the date second.
  Keep the placeholders named, never positional, because `t()` has no formatter (see §9).
- `DMC` stays Latin inside Arabic sentences (brand token), as in `CRM2_STRINGS.md` §5. The same
  holds for the `S1-` ids and for scores like `4.50`.
- Do not let `text-transform: uppercase` or wide `letter-spacing` apply inside the AR block; both
  break the cursive joins.

## 9. Russian plural and length notes

- `crm.score.responses` (Ответов) and `crm.alert.title` counts need the three forms:
  `1 ответ / 2-4 ответа / 5+ ответов`. Russian needs the same for `crm.score.lowResponses`
  (`низкая оценка / низкие оценки / низких оценок`).
- `t()` in `web/i18n.js` is a flat lookup, no plural helper and no interpolation: `{n}` reaches
  the DOM literally unless the caller replaces it. The same limit was recorded in
  `I18N_R1_strings.md` (PR #742) and `TRF-I18N.md` (PR #923). A plural-aware `fmt()` is a
  pre-condition for the score/alert screens, not a nice-to-have.
- `Последние {n} дн.` is abbreviated on purpose (a full `дней` overflows the table cell at
  390 px). If the UI wants the full word it needs the plural rule above.

## 10. Counts, reuse and the three gaps this table exposes

### 10.1 Counts

**60 keys, all new.** `grep -c` at base `a39becf4` for `"crm.`, `"crm.survey`, `"crm.score`,
`"crm.alert`, `"survey.` and `"score.` returns **0** in `web/i18n.js` (285 keys per language,
identical sets in en/tr/ar/ru). Section split: mail 4, form 16, scores 12, alerts 12,
invitation state 8, errors 8. Dictionary after this table: 285 -> **345** per language.

Nothing is reused from `booking.status.*`, `hs.*` or `nav.*`: those are booking, supplier-search
and navigation labels, and the values would read wrong on a survey screen. The three sibling
tables (`CRM2_STRINGS.md` #953, `CRM-I18N.md` #869, this one) share the `crm.` prefix and the
`crm.error.*` family; they must be merged into one set before any `web/` work, the same
reconciliation #784 did for `filters.*`.

### 10.2 What the mail cannot do yet

`survey_templates` allows one active row per audience, so the four mail keys above need a `lang`
column (or per-language rows) before a Turkish guest and an Arabic buyer can both be served.
This is the same shape as `docs/analysis/MAIL-I18N.md` (PR #843) §“one template, English only”.

### 10.3 Score visibility is narrower than the analysis doc

`assertCanRead` (`server/crm/scores.ts:137-143`): a non-platform caller passes only when
`kind === 'dmc'` **and** `subjectId` equals its own tenant. Therefore, at PR #671's head:

- a DMC **cannot** read its own hotel score (404 `SCORE_NOT_FOUND`), although
  `docs/analysis/CRM5_surveys.md` §2 assigns a hotel score to its owner;
- a DMC **can** read its own DMC score, while S1-187 says DMC scores are "operator only";
- an agency cannot read its own agency score.

All three are rule questions for the spec owner, not translation questions. The strings above
stay valid under either answer; only the `visible to` column would change. Recorded here so the
UI task (#859 / #944) does not build a hotel-score block that answers 404 to its own owner.

### 10.4 Alert screen has no route

`crm_score_alerts` rows exist and `state` allows `open | ack | dismissed`, but PR #671 ships no
`GET /api/crm/alerts` and no `POST /api/crm/alerts/:id/ack`, and `dismissed` has no writer.
`crm.alert.notBuilt` is the honest label until one of the alert PRs lands.

## 11. Evidence map

| Claim | Source at PR #671 head |
|---|---|
| mail templates are data, one active per audience | `server/migrations/136_crm_surveys.sql:15-23` (`UNIQUE (audience)`) |
| `{{link}}` substitution and default English bodies | `server/crm/surveys.ts:17-26` |
| invitation planned on `check_out + 1`, guest only with consent | `surveys.ts:40-64` |
| three skip reasons | `surveys.ts:104-120` |
| scale is 1-5 | `136_crm_surveys.sql:48`, `server/crm/scores.ts:157-158` |
| alert rules `single_low` / `persistent_low` | `scores.ts:54-91`, `136_crm_surveys.sql:83` |
| alert states `open/ack/dismissed` | `136_crm_surveys.sql:87` |
| operator-only supplier score, own-DMC-only DMC score | `scores.ts:137-143` |
| eight error codes | `scores.ts:139-189`, `crm-routes.ts:23` |
| S1-187 / S1-188 wording | spec line 283 |
| no CRM5 UI at base | `git ls-tree` on `web/` finds no survey/score/alert module |
| dictionary 285 keys per language, 0 `crm.*` | `web/i18n.js` at `a39becf4` |
