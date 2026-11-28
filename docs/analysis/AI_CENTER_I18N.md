# AI CENTER I18N — AI Center, package and provider strings against S2 A1/A2/A4

Status: read-only audit. No `web/` or `server/` change. This is the string-side review of UI-AI-PKG
(#1200) and of the two server PRs it calls: the AI package and usage routes (#1198/#1230) and the
provider router (#1199/#1234).

Measured heads

- UI: `ui/claude-pc-aipkg` @ `7583d156` (UI-AI-PKG, PR #1223). Carries `web/ai-package.js` (145 lines),
  the `aip.*` family in `web/i18n.js`, and the tab mount plus the DMC quota box in `web/ai-center.js`.
- Server A1/A2: `feature/ai-pkg-meter-1` @ `a768c51b` (PR #1230).
- Server A4: `feature/ai-router-1` @ `9a9004df` (PR #1234).
- Base: `claude/clever-thompson-awnwcc` @ `ea40bd9c`.
- Spec: `docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md`, A1 at line 18, A2 at line 35, A4 at line 67.

In scope: every string the AI Center shows in en/tr/ar/ru, plus the error codes and alert text the two
server PRs add. Out of scope: chat answer text (model output) and the `ai_runs.error` column, which is
an English operator log by design.

## 1. Numbers

| item | value |
| --- | --- |
| dictionary keys per locale at the UI head | 1644 (base `ea40bd9c` has 506; the UI stack adds the rest) |
| key sets equal across en / tr / ar / ru | yes: 1644 / 1644 / 1644 / 1644 |
| `aip.*` keys added by UI-AI-PKG | 48, present in all four languages, 0 unused |
| `ai.*` keys the two panels read | 41 |
| used keys with no row in any locale | 0 |
| spec coverage | A1 yes, A2 yes (except quota-stop text, F3), A4 yes |

## 2. Findings

| # | severity | finding | evidence | action |
| --- | --- | --- | --- | --- |
| F1 | high | The run status is an enum, but the keys were written for a different enum. `RunStatus` is `done`, `failed`, `budget_exceeded`, `step_limit`, `platform_budget_exceeded`, `quota_exceeded`; the dictionary has `ai.run.completed`, `ai.run.failed`, `ai.run.running`, `ai.run.steps`. A successful run prints the raw word `done`, and four failure states print raw snake_case. `t()` falls back to the key, so `tr("ai.run.", "quota_exceeded")` shows `quota_exceeded` on every language. | `server/ai/runtime.ts:19` (status type), `web/ai-center.js:266` and `:317` (both call `tr('ai.run.', value)`), keys in `web/i18n.js` | rename `ai.run.completed` to `ai.run.done`, add `ai.run.budget_exceeded`, `ai.run.step_limit`, `ai.run.platform_budget_exceeded`, `ai.run.quota_exceeded`, and drop or repurpose `ai.run.running` / `ai.run.steps`. Ask lead for the wording of the four stop reasons. |
| F2 | high | `aip.notConnected` puts internal PR numbers in user-visible copy, in all four languages: "This is not connected yet (it arrives with #1198 / #1199)." Same defect class as UI-OWN-1 `inv.stop.notConnected`. After #1230 and #1234 merge the routes exist, so the only way to see this text is a genuine 404, which the server also returns for an unknown `agencyId`; the operator then reads "not connected yet" for a data error. | `web/ai-package.js:33`, `:81`, `:108-109`; server 404 at `server/ai/package-routes.ts:20`, `:24`, `:35` | reword without issue numbers and split the two 404 meanings ("no such DMC" vs "panel not available on this build"). |
| F3 | medium | A quota stop has no user text. When the package quota is reached the run ends with `error = "AI_QUOTA_EXCEEDED"` and the chat falls through to the generic `ai.assistant.failed`. Nothing tells the DMC that its monthly AI quota is used, which is the A2 rule. | `server/ai/runtime.ts:35-36`, `:58`; chat mapping `web/owner-assistant.js:103-105` (maps `AI_NOT_CONFIGURED` and `AI_PROVIDER_*` only) | add `ai.assistant.quotaExceeded` and map `AI_QUOTA_EXCEEDED`, or show the DMC quota box state (the box already exists, `web/ai-package.js:132`). |
| F4 | medium | `aip.error.*` has two rows only (`INVALID_AI_SETTING`, `generic`). Every other code the panels can receive renders the generic sentence, which reads as a validation problem even for a permission or missing-record error. | codes in section 5; map at `web/ai-package.js:14` | add rows for `FORBIDDEN`, `NOT_FOUND`, `INVALID_INPUT`, `INVALID_STATE`, `NOT_OWNER`. Five short strings x 4 languages. |
| F5 | medium | The agent tabs of the AI Center report errors through the injected `errText`, which is the hardcoded Turkish catalogue in `web/service.js` with no `t()` call. Approvals, notify rules and agent toggles therefore answer in Turkish on an English, Arabic or Russian screen. The `aip` panels do it correctly with `aip.error.*`. | `web/ai-center.js:99` (`message(errText(e))`), `:285`, `:305`, `:326`, `:345`, `:356`, `:369`; `web/app.js:962` passes `errText`; catalogue `web/service.js:48` | route AI Center errors through `aip.error.*` like the panels do. Code task, not this doc. |
| F6 | low | The DMC quota panel is mounted for every role, so an operator browser also calls `GET /api/agency/ai/usage`. A 404 is swallowed and a 403 would paint an error line under the tabs. | mount `web/ai-center.js:401`, handler `web/ai-package.js:132` | guard the call with the existing `isDmc` flag (`web/ai-center.js:93`). |
| F7 | none | No translation defect in the brand rows: `aip.dmc` and `aip.col.dmc` read `DMC` in all four languages, and `aip.threshold` is `{n} %` in en/ar/ru and `%{n}` in tr, which is correct Turkish order for the `.replace("{n}", value)` call at `web/ai-package.js:88`. | `web/i18n.js` rows | none. Recorded so a later sweep does not "fix" them. |

## 3. Keys the two panels read (`ai.*`, 41 rows)

Source column is the first call site in the UI head. `dynamic` rows are built by a prefix call, named
in parentheses.
| key | EN | TR | AR | RU | source |
| --- | --- | --- | --- | --- | --- |
| `ai.amount` | Amount | Tutar | المبلغ | Сумма | web/ai-center.js:301 |
| `ai.close` | Close | Kapat | إغلاق | Закрыть | web/ai-center.js:75 |
| `ai.cost` | Cost today | Bugünkü maliyet | تكلفة اليوم | Стоимость за сегодня | web/ai-center.js:170 |
| `ai.lastActivity` | Last activity | Son etkinlik | آخر نشاط | Последняя активность | web/ai-center.js:164 |
| `ai.noApprovals` | No pending approvals | Bekleyen onay yok | لا توجد موافقات معلّقة | Нет ожидающих согласований | web/ai-center.js:294 |
| `ai.noRules` | No notification rules yet | Henüz bildirim kuralı yok | لا توجد قواعد إشعارات بعد | Правил уведомлений пока нет | web/ai-center.js:336 |
| `ai.noRuns` | No runs yet | Henüz çalışma yok | لا توجد عمليات تشغيل بعد | Запусков пока нет | web/ai-center.js:314 |
| `ai.pending` | Pending approvals | Bekleyen onaylar | الموافقات المعلّقة | Ожидают согласования | web/ai-center.js:165 |
| `ai.role.ATLAS` | Management assistant — daily brief, loss alerts and owner approval | Yönetim asistanı — günlük özet, zarar uyarıları ve işletme sahibi onayı | مساعد الإدارة — موجز يومي وتنبيهات الخسائر وموافقة المالك | Помощник руководителя — ежедневная сводка, предупреждения об убытках и согласование с владельцем | web/ai-center.js:144 |
| `ai.role.CARE` | CRM — customer follow-up and satisfaction | CRM — müşteri takibi ve memnuniyeti | إدارة علاقات العملاء — المتابعة وقياس الرضا | CRM — сопровождение клиентов и оценка удовлетворённости | web/ai-center.js:144 |
| `ai.role.DESK` | Reservation follow-up and problem bookings | Rezervasyon takibi ve sorunlu rezervasyonlar | متابعة الحجوزات ومعالجة مشكلاتها | Сопровождение бронирований и решение проблем | web/ai-center.js:144 |
| `ai.role.GUARD` | Allotment and credit guard | Kontenjan ve kredi denetimi | مراقبة الحصص والائتمان | Контроль квот и кредита | web/ai-center.js:144 |
| `ai.role.LEDGER` | Finance, reconciliation and collection reminders | Finans, mutabakat ve tahsilat hatırlatmaları | المالية والتسويات وتذكيرات التحصيل | Финансы, сверка и напоминания об оплате | web/ai-center.js:144 |
| `ai.role.LINK` | Supplier monitoring — Hotelbeds errors and timeouts | Tedarikçi izleme — Hotelbeds hataları ve zaman aşımları | مراقبة الموردين — أخطاء Hotelbeds وانتهاء المهلة | Мониторинг поставщиков — ошибки и тайм-ауты Hotelbeds | web/ai-center.js:144 |
| `ai.role.SCOUT` | Search analytics — lost demand and top searches | Arama analizi — kayıp talep ve en çok yapılan aramalar | تحليل البحث — الطلب المفقود وعمليات البحث الأكثر شيوعًا | Аналитика поиска — упущенный спрос и популярные запросы | web/ai-center.js:144 |
| `ai.role.YIELD` | Price and margin suggestions | Fiyat ve kâr marjı önerileri | اقتراحات الأسعار وهوامش الربح | Рекомендации по ценам и марже | web/ai-center.js:144 |
| `ai.rule.add` | Add rule | Kural ekle | إضافة قاعدة | Добавить правило | web/ai-center.js:362 |
| `ai.rule.cancel` | Cancel | Vazgeç | إلغاء | Отмена | web/ai-center.js:248 |
| `ai.rule.channel` | Channel | Kanal | القناة | Канал | web/ai-center.js:366 |
| `ai.rule.delete` | Delete | Sil | حذف | Удалить | web/ai-center.js:355 |
| `ai.rule.deleteConfirm` | Delete this notification rule? | Bu bildirim kuralı silinsin mi? | هل تريد حذف قاعدة الإشعار هذه؟ | Удалить это правило уведомлений? | web/ai-center.js:355 |
| `ai.rule.edit` | Edit | Düzenle | تعديل | Изменить | web/ai-center.js:346 |
| `ai.rule.matchKind` | Match on | Eşleşme türü | نوع المطابقة | Условие | web/ai-center.js:364 |
| `ai.rule.matchValue` | Match value | Eşleşme değeri | قيمة المطابقة | Значение | web/ai-center.js:348 |
| `ai.rule.position` | Order | Sıra | الترتيب | Порядок | web/ai-center.js:367 |
| `ai.rule.save` | Save | Kaydet | حفظ | Сохранить | web/ai-center.js:350 |
| `ai.set.budget` | Daily token budget | Günlük token bütçesi | ميزانية الرموز اليومية | Дневной бюджет токенов | web/ai-center.js:270 |
| `ai.set.enabled` | Enabled | Etkin | مفعّل | Включён | web/ai-center.js:268 |
| `ai.set.lastRun` | Last run | Son çalışma | آخر تشغيل | Последний запуск | web/ai-center.js:266 |
| `ai.set.model` | Model | Model | النموذج | Модель | web/ai-center.js:269 |
| `ai.set.none` | — | — | — | — | web/ai-center.js:266 |
| `ai.set.save` | Save | Kaydet | حفظ | Сохранить | web/ai-center.js:276 |
| `ai.set.saved` | Saved | Kaydedildi | تم الحفظ | Сохранено | web/ai-center.js:284 |
| `ai.set.today` | Tokens today | Bugünkü token | رموز اليوم | Токены за сегодня | web/ai-center.js:266 |
| `ai.settings` | Agent settings | Asistan ayarları | إعدادات المساعدين | Настройки агентов | web/ai-center.js:374 |
| `ai.state.locked` | Locked (not in package) | Kilitli (pakete dahil değil) | مقفل (غير متاح في الباقة) | Заблокирован (вне пакета) | web/ai-center.js:205,214 |
| `ai.state.off` | Off | Kapalı | متوقف | Выключен | web/ai-center.js:214 |
| `ai.state.on` | On | Açık | مفعّل | Включён | web/ai-center.js:214 |
| `ai.tokens` | Tokens today | Bugünkü token kullanımı | رموز اليوم | Токены за сегодня | web/ai-center.js:168 |
| `ai.unconfigured` | AI not configured | Yapay zekâ yapılandırılmamış | لم يُعدّ الذكاء الاصطناعي | ИИ не настроен | web/ai-center.js:109 |
| `ai.upgrade` | Upgrade package | Paketi yükselt | ترقية الباقة | Улучшить пакет | web/ai-center.js:221 |

## 4. Keys added by UI-AI-PKG (`aip.*`, 48 rows)

All 48 keys exist in en, tr, ar and ru. Section 1 counts them as used because the three tab keys are
passed as literals to `t()` at `web/ai-center.js:380`.

| key | EN | TR | AR | RU | source |
| --- | --- | --- | --- | --- | --- |
| `aip.alerts` | Alerts | Uyarılar | التنبيهات | Оповещения | web/ai-package.js:87 |
| `aip.allDmcs` | All DMCs | Tüm DMC'ler | كل DMC | Все DMC | web/ai-package.js:72 |
| `aip.allowedAgents` | Allowed agents (comma separated) | İzinli ajanlar (virgülle) | الوكلاء المسموحون (مفصولون بفواصل) | Разрешённые агенты (через запятую) | web/ai-package.js:48 |
| `aip.apply` | Show | Göster | عرض | Показать | web/ai-package.js:74 |
| `aip.auditLink` | Open the audit log | Denetim kaydını aç | فتح سجل التدقيق | Открыть журнал аудита | web/ai-package.js:37 |
| `aip.billable` | Billable usage | Faturalanan kullanım | الاستخدام القابل للفوترة | Использование к оплате | web/ai-package.js:135 |
| `aip.col.agent` | Agent | Ajan | الوكيل | Агент | web/ai-package.js:97 |
| `aip.col.billable` | Billable | Faturalanan | القابل للفوترة | К оплате | web/ai-package.js:97 |
| `aip.col.cost` | Real cost | Gerçek maliyet | التكلفة الفعلية | Реальная стоимость | web/ai-package.js:97 |
| `aip.col.dmc` | DMC | DMC | DMC | DMC | web/ai-package.js:97 |
| `aip.col.runs` | Runs | Çalıştırma | التشغيلات | Запуски | web/ai-package.js:97 |
| `aip.col.tokensIn` | Tokens in | Giriş token | رموز الإدخال | Токены вход | web/ai-package.js:97 |
| `aip.col.tokensOut` | Tokens out | Çıkış token | رموز الإخراج | Токены выход | web/ai-package.js:97 |
| `aip.costRank` | cost rank {n} | maliyet sırası {n} | ترتيب التكلفة {n} | ранг стоимости {n} | web/ai-package.js:118 |
| `aip.dmc` | DMC | DMC | DMC | DMC | web/ai-package.js:75 |
| `aip.dmcsIntro` | AI on or off, package, allowed agents, monthly quota and highest tier per DMC. The price comes from the module price matrix and is shown here read-only. | Her DMC için AI açık/kapalı, paket, izinli ajanlar, aylık kota ve en yüksek seviye. Fiyat modül fiyat matrisinden gelir, burada salt okunur gösterilir. | تشغيل الذكاء الاصطناعي أو إيقافه والباقة والوكلاء المسموحون والحصة الشهرية وأعلى مستوى لكل DMC. يأتي السعر من مصفوفة أسعار الوحدات ويُعرض هنا للقراءة فقط. | ИИ вкл./выкл., пакет, разрешённые агенты, месячная квота и макс. уровень по каждому DMC. Цена берётся из матрицы цен модулей и здесь только для чтения. | web/ai-package.js:36 |
| `aip.enabled` | AI enabled | AI açık | الذكاء الاصطناعي مفعّل | ИИ включён | web/ai-package.js:46 |
| `aip.error.INVALID_AI_SETTING` | These AI settings are not valid (quota must be a whole number from 0). | Bu AI ayarları geçersiz (kota 0 veya üzeri tam sayı olmalı). | إعدادات الذكاء الاصطناعي غير صالحة (يجب أن تكون الحصة عددًا صحيحًا من 0). | Недопустимые настройки ИИ (квота — целое число от 0). | web/ai-package.js:58 |
| `aip.error.generic` | The action failed. Check the values and try again. | İşlem başarısız. Değerleri kontrol edip tekrar deneyin. | فشلت العملية. تحقق من القيم وحاول مرة أخرى. | Не удалось выполнить действие. Проверьте значения и повторите. | web/ai-package.js:14 |
| `aip.from` | From | Başlangıç | من | С | web/ai-package.js:75 |
| `aip.loading` | Loading… | Yükleniyor… | جارٍ التحميل… | Загрузка… | web/ai-package.js:30 |
| `aip.maxTier` | Highest tier | En yüksek seviye | أعلى مستوى | Макс. уровень | web/ai-package.js:50 |
| `aip.monthlyQuota` | Monthly quota | Aylık kota | الحصة الشهرية | Месячная квота | web/ai-package.js:49 |
| `aip.moveDown` | Move down | Aşağı al | نقل لأسفل | Ниже | web/ai-package.js:120 |
| `aip.moveUp` | Move up | Yukarı al | نقل لأعلى | Выше | web/ai-package.js:119 |
| `aip.noAlerts` | No quota alert. | Kota uyarısı yok. | لا توجد تنبيهات. | Оповещений нет. | web/ai-package.js:88 |
| `aip.noData` | no data | veri yok | لا بيانات | нет данных | web/ai-package.js:16 |
| `aip.noDmc` | There is no DMC yet. | Henüz DMC yok. | لا يوجد DMC بعد. | DMC пока нет. | web/ai-package.js:38 |
| `aip.noRows` | No usage in this period. | Bu dönemde kullanım yok. | لا استخدام في هذه الفترة. | Расхода за период нет. | web/ai-package.js:95 |
| `aip.notConnected` | This is not connected yet (it arrives with #1198 / #1199). | Bu henüz bağlı değil (#1198 / #1199 ile gelecek). | هذا غير متصل بعد (يصل مع #1198 / #1199). | Это ещё не подключено (появится с #1198 / #1199). | web/ai-package.js:33 |
| `aip.ownTitle` | Your AI quota | AI kotanız | حصة الذكاء الاصطناعي لديك | Ваша квота ИИ | web/ai-package.js:133 |
| `aip.package` | Package | Paket | الباقة | Пакет | web/ai-package.js:47 |
| `aip.perDmc` | Usage per DMC and agent | DMC ve ajan bazlı kullanım | الاستخدام لكل DMC ووكيل | Расход по DMC и агентам | web/ai-package.js:90 |
| `aip.platform` | Platform ATLAS usage (separate) | Platform ATLAS kullanımı (ayrı) | استخدام ATLAS للمنصة (منفصل) | Расход ATLAS платформы (отдельно) | web/ai-package.js:91 |
| `aip.price` | Price | Fiyat | السعر | Цена | web/ai-package.js:52 |
| `aip.priceLink` | Open module prices | Modül fiyatlarını aç | فتح أسعار الوحدات | Открыть цены модулей | web/ai-package.js:53 |
| `aip.priceNote` | The price is read-only here; change it in Module prices. | Fiyat burada salt okunur; Modül fiyatları'ndan değiştirin. | السعر للقراءة فقط هنا؛ غيّره من أسعار الوحدات. | Цена здесь только для чтения; меняйте её в «Ценах модулей». | web/ai-package.js:54 |
| `aip.providersIntro` | Providers: switch on or off and set the order. The cost rank is shown. No keys here: they stay in Railway. | Sağlayıcılar: aç/kapat ve sırayı belirleyin. Maliyet sırası gösterilir. Burada anahtar yok: Railway'de kalır. | المزوّدون: شغّل أو أوقف وحدد الترتيب. يُعرض ترتيب التكلفة. لا مفاتيح هنا: تبقى في Railway. | Провайдеры: включение, порядок, ранг стоимости. Ключей здесь нет: они остаются в Railway. | web/ai-package.js:110 |
| `aip.quotaBars` | Quota per DMC | DMC başına kota | الحصة لكل DMC | Квота по DMC | web/ai-package.js:86 |
| `aip.save` | Save DMC settings | DMC ayarlarını kaydet | حفظ إعدادات DMC | Сохранить настройки DMC | web/ai-package.js:56 |
| `aip.saveProviders` | Save providers | Sağlayıcıları kaydet | حفظ المزوّدين | Сохранить провайдеров | web/ai-package.js:125 |
| `aip.saved` | Saved. | Kaydedildi. | تم الحفظ. | Сохранено. | web/ai-package.js:60 |
| `aip.tab.dmcs` | AI per DMC | DMC bazlı AI | الذكاء الاصطناعي لكل DMC | ИИ по DMC | web/ai-center.js:375 |
| `aip.tab.providers` | Providers | Sağlayıcılar | المزوّدون | Провайдеры | web/ai-center.js:375 |
| `aip.tab.usage` | Usage | Kullanım | الاستخدام | Расход | web/ai-center.js:375 |
| `aip.threshold` | {n} % | %{n} | {n}% | {n} % | web/ai-package.js:88 |
| `aip.to` | To | Bitiş | إلى | По | web/ai-package.js:75 |
| `aip.usedQuota` | Quota used | Kullanılan kota | الحصة المستخدمة | Использовано квоты | web/ai-package.js:44 |

## 5. Server error and alert text (#1230 / #1234)

"Key" is what the UI can show today. "none" means the surface falls back to `aip.error.generic`
(panels) or `ai.assistant.failed` (chat).

| code or text | where | route/file:line | key today |
| --- | --- | --- | --- |
| `INVALID_AI_SETTING` | 400 on a bad package body | `server/ai/package-routes.ts:31` | `aip.error.INVALID_AI_SETTING` |
| `INVALID_INPUT` | 400 on a bad `agencyId` or date | `server/ai/package-routes.ts:46`, `:49` | none |
| `NOT_FOUND` | 404 for a non-operator caller, a bad UUID, or an unknown agency | `server/ai/package-routes.ts:20`, `:24`, `:35` | `aip.notConnected` on load (F2); none on save |
| `AI_QUOTA_EXCEEDED` | run error when the package quota is spent | `server/ai/runtime.ts:35-36`, `:58` | none (F3) |
| quota alert at 80 / 100 | usage-tab alert row | `server/ai/package.ts:10` (`QUOTA_THRESHOLDS`) | `aip.threshold` |
| owner notification "AI package quota at N% for agency <uuid>" | in-app notification, English | `server/ai/package.ts:146` | none, by design (operator log) |
| `FORBIDDEN` | 403, not `system_admin` | `server/ai/center-routes.ts:17`, `:21`, `:151` | none |
| `NOT_OWNER` | 403 on the approval decide path | `server/ai/center-routes.ts:85` | none |
| `NOT_FOUND` | 404 for an unknown run or approval | `server/ai/center-routes.ts:12`, `:26` | none |
| `INVALID_INPUT` | 400 on agent id, body, or settings payload | `server/ai/center-routes.ts:46`, `:53`, `:75`, `:173` | none |
| `INVALID_STATE` | 400 when a toggle is not allowed in the current state | `server/ai/center-routes.ts:64` | none |
| `AI_NO_PROVIDER` | run error, no eligible provider | `server/ai/router.ts:54`, `:105` | none |
| `AI_ALL_PROVIDERS_FAILED` | run error, every provider failed | `server/ai/router.ts:59`, `:108`, `:128` | chat maps only the `AI_PROVIDER_` prefix, so this reads `ai.assistant.failed` |
| `AI_TIMEOUT` | run error, provider timeout | `server/ai/router.ts:115` | none |
| `AI_LOW_CONFIDENCE` | run error, acceptance check failed | `server/ai/router.ts:116` | none |
| `AI_NOT_CONFIGURED` | run error, no key for the provider | `server/ai/model.ts:35` | `ai.assistant.notConfigured` (chat only) |
| `AI_PROVIDER_<status>` | run error, upstream HTTP status | `server/ai/model.ts:46` | `ai.assistant.providerError` (chat only) |

The chat mapping is `web/owner-assistant.js:103-105`. The AI Center drawer reuses the same widget
(`web/ai-center.js:79`), so both chat surfaces behave the same. The gap is the panel side, F4.

## 6. Spec mapping

| clause | spec line | strings that carry it | state |
| --- | --- | --- | --- |
| A1 package per DMC: tier, price, quota, allowed agents | 18 | `aip.tab.dmcs`, `aip.dmcsIntro`, `aip.dmc`, `aip.package`, `aip.maxTier`, `aip.monthlyQuota`, `aip.price`, `aip.priceLink`, `aip.priceNote`, `aip.allowedAgents`, `aip.save`, `aip.saved` | covered |
| A1 operator sees all DMCs | 18 | `aip.allDmcs`, `aip.perDmc`, `aip.noDmc` | covered |
| A2 metering: runs, tokens in/out, cost, billable | 35 | `aip.tab.usage`, `aip.from`, `aip.to`, `aip.col.*` | covered |
| A2 quota warning and stop | 35 | `aip.quotaBars`, `aip.threshold`, `aip.alerts`, `aip.noAlerts` | warning yes, stop text missing (F3) |
| A2 DMC sees only its own quota | 35 | `aip.ownTitle`, `aip.usedQuota`, `aip.billable` | covered, never leaks platform cost |
| A4 provider router order and enable | 67 | `aip.tab.providers`, `aip.providersIntro`, `aip.enabled`, `aip.costRank`, `aip.moveUp`, `aip.moveDown`, `aip.saveProviders` | covered |
| A4 audit trail | 67 | `aip.auditLink` | covered |

## 7. Method and limits

- Key counts come from importing `web/i18n.js` with node and reading `dictionaries`, not from a grep.
  A grep double-counts and misses the shared rows.
- Used keys come from a scan of the two panel files for quoted literals plus four dynamic prefixes:
  `ai.role.*` (`agentLabel`), `ai.state.*` (card badge), `ai.run.*` (status and runs list), and
  `aip.col.*` (column headers). The scan first reported the three tab keys as unused; they are passed
  as literals into an array and resolved by `t()` one line later, so they are counted as used.
- The 1644-key total is a stack total, not a base total. Base `ea40bd9c` has 506 keys per locale and no
  `aip.*` family at all, so this audit is only meaningful against the UI-AI-PKG head named above.
- This is a string audit, not a rendering test. It does not prove that the AR screen mirrors correctly
  or that a long RU string fits a chip. Those belong to the staging pass.
- Two server-side observations belong to the code PRs, not to this table: the 404 overloading in F2,
  and the raw UUID inside the owner notification at `server/ai/package.ts:146`.
