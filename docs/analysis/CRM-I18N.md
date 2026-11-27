# CRM screen strings — TR / EN / AR / RU (#865, for #859 CRM-UI-1)

Base `b1ff413d` (`claude/clever-thompson-awnwcc`), 2026-11-25. Docs only: no `web/`, `server/` or spec change.
One key family: `crm.*`, camelCase leaf, one `{ key | TR | EN | AR | RU | source }` table per screen group.
Everything below is a proposal for the `web/i18n.js` PR that #859 opens; this document does not edit the dictionary.

## 1. What exists today

| Check | Result at `b1ff413d` |
|---|---|
| `crm.*` keys in `web/i18n.js` | **0** |
| Literal "crm" in the dictionary | 3 lines only: `ai.role.CARE` in EN (`:154`), TR (`:414`), RU (`:961`); the AR value is `إدارة علاقات العملاء` (`:674`) and carries no Latin token |
| `department.*` keys | **0** — the menu groups have no keys at all (`WEB-I18N-PARITY.md` §1, PR #853) |
| `nav.crm` | does not exist |
| `t()` (`web/i18n.js:1140`) | flat lookup `dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key`; **no interpolation, no plural rule** |
| Keys per language | 285 (`WEB-I18N-STRINGS.md` §1, PR #862). The 95 keys below take it to **380** |

Consequences for #859:

1. A CRM screen that ships without these keys shows the raw key (`crm.stage.offer`) or Turkish, never English — `t()` has no fallback label, only the EN dictionary.
2. Any string with a number inside ("3 gün gecikmiş") cannot be one key. Ship a label plus a separate number cell (`crm.badge.overdue` + the raw count), or add `fmt(key, vars)` to `i18n.js` in the same PR. Do not put `{n}` in a value: nothing replaces it (0 `replace("{"` hits in `web/`).
3. Stage, priority and trigger values arrive from the API as English ids (`lead`, `supplier_informed`, `payment_due`). Map id → key, and when the id is unknown print the raw id, not `t("crm.stage." + id)` — that would print the key itself.

## 2. Where each screen lives (spec §S1.2 line 27, §S1.21 line 226-227)

| Screen | Menu position | Spec anchor | Server today |
|---|---|---|---|
| CRM group | Commercial → **CRM** | line 27 | — |
| Customer 360 | CRM → Müşteri 360 | S1.21, S1-180 | no endpoint (PR #424, CONFLICTING) |
| Pipeline | CRM → satış hattı | S1.21, S1-182 | `server/crm/pipeline.ts`, `110_crm_pipeline.sql` |
| Follow-up rules | CRM → otomatik takip | S1.21, S1-184 | `server/crm-routes.ts:32-93`, `server/crm/reminders.ts` |
| Timeline | CRM → ilişki zaman çizelgesi | S1.21, S1-183 | no endpoint (PR #424) |
| Satisfaction | CRM → memnuniyet | S1.21, S1-188 | PR #671 (`server/crm/scores.ts`), MERGEABLE |
| **Cases** | **Reservations → Support**, not CRM | line 227, S1-185/S1-187 | PR #465, CONFLICTING (PR #492 too) |

Spec line 227 is explicit: "vakalar Reservations → Support altında". The task body asks for case strings under the CRM menu; keep the keys in the `crm.*` family (one family, per the task) but place the menu entry under Reservations → Support. Feeding a case screen into the CRM menu would contradict the spec.

## 3. Menu and screen titles

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `nav.crm` | CRM | CRM | CRM | CRM | spec line 27 (brand token, Latin in all four) |
| `crm.menu.customer360` | Müşteri 360 | Customer 360 | ملف العميل 360 | Карточка клиента 360 | spec line 27 |
| `crm.menu.pipeline` | Satış hattı | Pipeline | مسار البيع | Воронка продаж | spec line 27 (`satış hattı`) |
| `crm.menu.followUp` | Otomatik takip | Follow-up rules | قواعد المتابعة | Правила напоминаний | spec line 27 |
| `crm.menu.timeline` | İlişki zaman çizelgesi | Timeline | الجدول الزمني | Хронология | spec line 27 |
| `crm.menu.satisfaction` | Memnuniyet | Satisfaction | رضا العملاء | Удовлетворённость | spec line 27 |
| `crm.menu.cases` | Vakalar | Cases | الحالات | Обращения | line 227 (Reservations → Support) |
| `crm.title.settings` | CRM ayarları | CRM settings | إعدادات CRM | Настройки CRM | operator view of SLA + thresholds |

`nav.crm` is the menu label only if #716 keeps the `navLabel()` shape. Today `navLabel()` (`web/app.js:664`) prefixes `nav.` to an id that already carries `department.` (`:695`, `:741`), so every group prints English; the same code path would print `nav.crm` for this entry. Fix is in `web/` and belongs to #716 — do not work around it with a `department.crm` key.

## 4. Pipeline (S1-182, `server/crm/pipeline.ts:26-34`, `110_crm_pipeline.sql`)

Stages, in API order:

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.stage.lead` | Aday | Lead | عميل محتمل | Лид | `pipeline.ts:26` |
| `crm.stage.meeting` | Görüşme | Meeting | اجتماع | Встреча | `pipeline.ts:26` |
| `crm.stage.offer` | Teklif | Offer | عرض | Предложение | `pipeline.ts:26` |
| `crm.stage.agreement` | Anlaşma | Agreement | اتفاق | Соглашение | `pipeline.ts:26` |
| `crm.stage.active_customer` | Aktif müşteri | Active customer | عميل نشط | Активный клиент | `pipeline.ts:26` |
| `crm.stage.lost` | Kaybedildi | Lost | مفقود | Потерян | `pipeline.ts:26` |

Loss reasons (`LOST_REASONS`):

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.lost.price` | Fiyat | Price | السعر | Цена | `pipeline.ts:28` |
| `crm.lost.product` | Uygun ürün yok | No suitable product | لا يوجد منتج مناسب | Нет подходящего продукта | `pipeline.ts:28` |
| `crm.lost.competitor` | Rakip | Competitor | منافس | Конкурент | `pipeline.ts:28` |
| `crm.lost.noAnswer` | Yanıt yok | No answer | لا رد | Нет ответа | `pipeline.ts:28` |
| `crm.lost.other` | Diğer | Other | أخرى | Другое | `pipeline.ts:28` |

Fields, actions, badges:

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.field.customer` | Müşteri | Customer | العميل | Клиент | `110_crm_pipeline.sql` |
| `crm.field.value` | Tutar | Value | القيمة | Сумма | no column yet — see §5 |
| `crm.field.owner` | Sorumlu | Owner | المسؤول | Ответственный | `110_crm_pipeline.sql` |
| `crm.field.nextStep` | Sonraki adım | Next step | الخطوة التالية | Следующий шаг | `110_crm_pipeline.sql` |
| `crm.field.due` | Bitiş | Due | الاستحقاق | Срок | `110_crm_pipeline.sql` |
| `crm.field.stageAge` | Bu aşamada (gün) | Days in stage | الأيام في المرحلة | Дней на этапе | `pipeline.ts` stalled rule |
| `crm.field.lostReason` | Kayıp nedeni | Lost reason | سبب الخسارة | Причина потери | `pipeline.ts:28` |
| `crm.field.lostNote` | Not | Note | ملاحظة | Примечание | `pipeline.ts` |
| `crm.action.newOpportunity` | Yeni fırsat | New opportunity | فرصة جديدة | Новая сделка | #859 |
| `crm.action.moveStage` | Aşamayı ilerlet | Move stage | نقل المرحلة | Перевести этап | #859 |
| `crm.badge.overdue` | Gecikmiş | Overdue | متأخر | Просрочено | due date passed |
| `crm.badge.stalled` | Hareketsiz | Stalled | متوقف | Без движения | stage age rule |
| `crm.escalation.manager` | Yöneticiye iletildi | Escalated to the manager | تم التصعيد إلى المدير | Эскалировано руководителю | `reminders.ts` / SLA job |
| `crm.escalation.owner` | Sorumluya iletildi | Escalated to the owner | تم التصعيد إلى المسؤول | Эскалировано ответственному | same |
| `crm.empty.pipeline` | Henüz fırsat yok | No opportunities yet | لا توجد فرص بعد | Сделок пока нет | empty state |

## 5. Follow-up rules (S1-184, `server/crm-routes.ts:32-93`, `server/crm/reminders.ts`)

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.trigger.contractEnding` | Sözleşme bitişi | Contract ending | انتهاء العقد | Окончание договора | `reminders.ts:15` |
| `crm.trigger.paymentDue` | Ödeme tarihi | Payment due | موعد الدفع | Срок оплаты | `reminders.ts:15` |
| `crm.field.trigger` | Tetikleyici | Trigger | المُشغِّل | Триггер | `crm-routes.ts:68` |
| `crm.field.daysBefore` | Kaç gün önce | Days before | قبل (أيام) | За сколько дней | `reminders.ts:19-20` (1-365) |
| `crm.field.active` | Etkin | Active | مفعّل | Активно | `crm-routes.ts:32` |
| `crm.action.newRule` | Yeni kural | New rule | قاعدة جديدة | Новое правило | #859 |
| `crm.hint.dmcMail` | DMC kuralı, DMC'nin kendi e-posta ayarlarıyla gönderilir. | A DMC rule is sent with that DMC's own mail settings. | تُرسل قاعدة الوكيل عبر إعدادات البريد الخاصة به. | Правило DMC отправляется через его собственные настройки почты. | `reminders.ts:4-7` |
| `crm.empty.reminders` | Henüz kural yok | No rules yet | لا توجد قواعد بعد | Правил пока нет | empty state |
| `crm.error.invalidRule` | Kural geçersiz: tetikleyici ve gün sayısı gerekli. | Invalid rule: trigger and day count are required. | قاعدة غير صالحة: المُشغِّل وعدد الأيام مطلوبان. | Неверное правило: нужны триггер и число дней. | `crm-routes.ts:44` `INVALID_REMINDER_RULE` |
| `crm.error.ruleExists` | Bu tetikleyici için kural zaten var. | A rule for this trigger already exists. | توجد قاعدة لهذا المُشغِّل بالفعل. | Правило для этого триггера уже есть. | `crm-routes.ts:52` `RULE_EXISTS` |

Only two triggers exist on base (`reminders.ts:15`). Do not add menu text for contract-renewal or win-back triggers; the server has no such value and the API rejects it with `INVALID_REMINDER_RULE`.

**The mail itself is not translated.** `paymentReminder` and `contractExpiry` (`server/mail/templates.ts:34-46`) are English strings for every recipient, and the rule has no language field. So `crm.hint.dmcMail` explains delivery, not language. Per-recipient mail language is a server task (same finding as `MAIL-I18N.md`, PR #843 §3); #859 must not claim the reminder mail arrives in the user's language.

## 6. Cases (S1-185/S1-187, PR #465, `server/migrations/100_crm_cases.sql`)

Line numbers below are against PR #465 head `ce9b48f` (`feature/crm4a-booking-cases`).

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.case.stage.opened` | Açıldı | Opened | مفتوحة | Открыто | `100_crm_cases.sql:33` |
| `crm.case.stage.investigating` | İnceleniyor | Investigating | قيد المراجعة | На рассмотрении | same |
| `crm.case.stage.supplier_informed` | Tedarikçiye iletildi | Supplier informed | تم إبلاغ المورد | Поставщик уведомлён | same |
| `crm.case.stage.resolved` | Çözüldü | Resolved | تم الحل | Решено | same |
| `crm.case.stage.closed` | Kapatıldı | Closed | مغلقة | Закрыто | same |
| `crm.case.priority.low` | Düşük | Low | منخفضة | Низкий | `100_crm_cases.sql:31` |
| `crm.case.priority.normal` | Normal | Normal | عادية | Обычный | same |
| `crm.case.priority.high` | Yüksek | High | عالية | Высокий | same |
| `crm.case.escalation.authorised` | Yetkiliye iletildi | Escalated to the authorised manager | تم التصعيد إلى المسؤول المصرّح | Эскалировано уполномоченному | `100_crm_cases.sql:37` |
| `crm.case.escalation.owner` | DMC sahibine iletildi | Escalated to the DMC owner | تم التصعيد إلى مالك الوكالة | Эскалировано владельцу DMC | same |
| `crm.case.field.subject` | Konu | Subject | الموضوع | Тема | `:29` |
| `crm.case.field.priority` | Öncelik | Priority | الأولوية | Приоритет | `:31` |
| `crm.case.field.slaDue` | SLA sonu | SLA due | نهاية SLA | Срок SLA | `:34-35` |
| `crm.case.field.assignee` | Atanan | Assignee | المكلّف | Исполнитель | `:36` |
| `crm.case.field.booking` | Rezervasyon | Booking | الحجز | Бронирование | `:28` |
| `crm.case.action.open` | Vaka aç | Open case | فتح حالة | Открыть обращение | #859 |
| `crm.case.action.advance` | İlerlet | Advance | تقديم | Продвинуть | stage order `:32-33` |
| `crm.case.action.resolve` | Çöz | Resolve | حل | Решить | same |
| `crm.case.action.close` | Kapat | Close | إغلاق | Закрыть | same |
| `crm.case.badge.slaBreach` | SLA aşıldı | SLA breached | تم تجاوز SLA | SLA нарушен | `due_at` + escalation job |

Stages move forward only (`100_crm_cases.sql:4-5`), so the UI needs no "go back" label. `escalation_level` also has a `none` value; there is nothing to show for it, so no key.

## 7. Satisfaction (S1-188, PR #671, `server/crm/scores.ts`)

Line numbers below are against PR #671 head `79264b8` (`feature/crm5-surveys`).

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.subject.hotel` | Otel | Hotel | الفندق | Отель | `scores.ts:18` |
| `crm.subject.supplier` | Tedarikçi | Supplier | المورد | Поставщик | same |
| `crm.subject.dmc` | DMC | DMC | DMC | DMC | same (brand) |
| `crm.subject.agency` | Acente | Agency | الوكالة | Агентство | same |
| `crm.score.average` | Ortalama puan | Average score | متوسط الدرجة | Средняя оценка | 1-5 scale, `136_crm_surveys.sql:6` |
| `crm.score.responses` | Yanıt sayısı | Responses | عدد الردود | Ответов | `scoreSummary()` |
| `crm.score.period` | Dönem | Period | الفترة | Период | `windowDays` setting |
| `crm.score.lowAlert` | Düşük puan uyarısı | Low-score alert | تنبيه انخفاض التقييم | Оповещение о низкой оценке | `persistent_low` alert |
| `crm.audience.buyer` | Alıcı | Buyer | المشتري | Покупатель | `136_crm_surveys.sql:17` |
| `crm.audience.guest` | Misafir | Guest | الضيف | Гость | same |

The scale is **1-5**, not 0-10 (`136_crm_surveys.sql:6`, issue #381). The guest answer form has no page on the PR head — only `POST /s/:token/responses` (`scores.ts:153`) and the invitation mail body is template data, not a key. So the guest-facing labels (question, 1-5 radio, comment box, thank-you) are future work: keep them out of this pass, and let #859 build only the operator-facing satisfaction screen.

## 8. Customer 360 metrics (S1-180, panel exists only in PR #424)

The twelve figures come from spec line 250-253 (`cironun, kârın, rezervasyon sayısının, iptal oranının, arama sayısının, look-to-book oranının, kaybedilen talebin, açık bakiyenin, kredi kullanımının, açık vakaların, memnuniyetin, son etkileşimlerin`). #859 shows this screen as "soon", so the labels are needed for the placeholder card, not for data:

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.metric.revenue` | Ciro | Revenue | الإيرادات | Выручка | spec line 250 |
| `crm.metric.profit` | Kâr | Profit | الربح | Прибыль | same |
| `crm.metric.bookings` | Rezervasyon sayısı | Bookings | عدد الحجوزات | Бронирований | same |
| `crm.metric.cancellationRate` | İptal oranı | Cancellation rate | نسبة الإلغاء | Доля отмен | same |
| `crm.metric.searches` | Arama sayısı | Searches | عدد عمليات البحث | Поисков | same |
| `crm.metric.lookToBook` | Arama/rezervasyon oranı | Look-to-book | نسبة البحث إلى الحجز | Search-to-book | same |
| `crm.metric.lostDemand` | Kaybedilen talep | Lost demand | الطلب المفقود | Упущенный спрос | same |
| `crm.metric.openBalance` | Açık bakiye | Open balance | الرصيد المستحق | Открытый баланс | same |
| `crm.metric.creditUsage` | Kredi kullanımı | Credit usage | استخدام الائتمان | Использование кредита | same |
| `crm.metric.openCases` | Açık vakalar | Open cases | الحالات المفتوحة | Открытые обращения | same |
| `crm.metric.satisfaction` | Memnuniyet | Satisfaction | رضا العملاء | Удовлетворённость | same |
| `crm.metric.lastInteraction` | Son görüşme | Last interaction | آخر تفاعل | Последнее взаимодействие | same |

## 9. States, errors and shared actions

| key | TR | EN | AR | RU | source |
|---|---|---|---|---|---|
| `crm.error.moduleDisabled` | CRM modülü bu hesapta kapalı. | The CRM module is off for this account. | وحدة CRM مغلقة لهذا الحساب. | Модуль CRM отключён для этого аккаунта. | `crm-routes.ts:23` `CRM_NOT_ENABLED` |
| `crm.error.noAccess` | Bu hesabın CRM erişimi yok. | This account has no CRM access. | لا يملك هذا الحساب وصولاً إلى CRM. | У этого аккаунта нет доступа к CRM. | permission engine, `server/crm/pipeline.ts:45` |
| `crm.error.notFound` | Kayıt bulunamadı. | Record not found. | السجل غير موجود. | Запись не найдена. | `NOT_FOUND` (`:75`) |
| `crm.value.soon` | Tutar (yakında) | Value (soon) | القيمة (قريبًا) | Сумма (скоро) | no value column — see below |
| `crm.common.save` | Kaydet | Save | حفظ | Сохранить | shared |
| `crm.common.cancel` | Vazgeç | Cancel | إلغاء | Отмена | shared |
| `crm.common.edit` | Düzenle | Edit | تعديل | Изменить | shared |
| `crm.common.delete` | Sil | Delete | حذف | Удалить | shared |
| `crm.common.loading` | Yükleniyor… | Loading… | جارٍ التحميل… | Загрузка… | shared |
| `crm.common.error` | Bir şeyler ters gitti. | Something went wrong. | حدث خطأ ما. | Что-то пошло не так. | shared |
| `crm.common.retry` | Yeniden dene | Retry | إعادة المحاولة | Повторить | shared |

`crm.value.soon` exists because `110_crm_pipeline.sql:11-31` has no money column: the card shows customer, owner, stage, next step and due date. Asking an operator for an amount would collect data the server drops. It is the same "do not fake it" rule as the unsatisfied #864 gap table.

## 10. Arabic and RTL notes

1. Set `dir="rtl"` on the CRM container once, and use logical CSS (`inset-inline-start`, `margin-inline-end`) — `web/styles.css` has 0 `inset-inline-*` declarations today, so a physical `left` will put the drawer on the wrong side in AR.
2. The back arrow is a literal `←` in the router; flip it for AR instead of translating it.
3. Do not put `text-transform: uppercase` or `letter-spacing` on AR stage badges — Arabic is not an uppercase script and the tracking breaks the joins.
4. Keep `CRM`, `DMC`, `SLA` as Latin tokens. `crm.subject.dmc` and `nav.crm` are brand tokens, identical in all four languages on purpose.
5. Numbers stay Western digits in all four languages; a score reads `4.2 / 5` in AR too.
6. `crm.field.stageAge` and `crm.field.daysBefore` are labels for a number, not sentences, so no word-order problem arises. If a sentence form is ever needed ("3 gün gecikmiş"), it needs `fmt()` first (§1 item 2).
7. Arabic punctuation: use `،` inside values (already done above), and keep the sentence-final period inside the RTL run.

## 11. Count and coverage

| Group | Keys |
|---|---|
| menu + titles | 8 |
| pipeline (stages 6, loss 5, fields 8, actions 2, badges 2, escalation 2, empty 1) | 26 |
| follow-up rules | 10 |
| cases | 20 |
| satisfaction | 10 |
| customer 360 metrics | 12 |
| states / shared | 11 |
| **total** | **97** |

Dictionary after the merge: 285 → **382** keys per language. `equalKeys()` (`web/i18n.js:1141`) fails the AI-center e2e (`tests/e2e/ai-center-grid.e2e.mjs:53`) when a language misses one of these, so add all four columns in one commit.

## 12. What this pass does not translate

| Text | Why |
|---|---|
| Reminder and contract-expiry mail subject/body | English server-side (`server/mail/templates.ts:34-46`), no language field on the rule |
| Survey invitation mail | Template body is row data in `survey_templates`, not a key |
| Survey answer page | No page exists on PR #671's head (`POST /s/:token/responses` only) |
| Customer 360 data, case bodies, note text | Free text from users, never a key |
| API stage/priority/trigger ids | Wire values, mapped by the UI (§1 item 3) |

## Sources

- Spec `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`: §S1.2 line 27 (Commercial → CRM), §S1.21 line 226 (scope; cases under Reservations → Support at line 227), line 250-253 (360 figures, S1-180..189).
- Base code: `server/crm-routes.ts`, `server/crm/pipeline.ts`, `server/crm/reminders.ts`, `server/mail/templates.ts`, `web/i18n.js:1140-1141`.
- Open PRs: #465 (cases, `100_crm_cases.sql`), #671 (satisfaction, `136_crm_surveys.sql`), #424 (customer 360), #862 (`WEB-I18N-STRINGS.md` key style), #853 (`WEB-I18N-PARITY.md` menu keys).
