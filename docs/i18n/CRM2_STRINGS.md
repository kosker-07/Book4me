# CRM2-I18N — customer 360, booking cases and Reservations → Support strings (#951)

Scope: docs only. Branch `docs/crm2-strings`, base `claude/clever-thompson-awnwcc` @ `93b06085`.
Spec §S1.21, lines 255–283; test IDs **S1-180** (customer 360) and **S1-185** (case tied to a booking,
SLA escalation, check-in-soon badge) at line 283. UI task: **#944** UI-CRM-2 (Claude-PC, not built).
Earlier string set for the #859 screens: `docs/analysis/CRM-I18N.md` (PR #869, unmerged) — same table style.

## How to read this table

- **47 keys, all new.** `grep -c '"crm\.' web/i18n.js` = 0 and `grep -c '"support\.' web/i18n.js` = 0 at
  `93b06085`, so there is nothing to reuse under these prefixes. Reused keys are listed in §4.
- Column order: `key | TR | EN | AR | RU | note`. AR is real Arabic, RU is real Russian, both written for a
  product UI, not machine-literal. Where a cell carries a placeholder, the placeholder name is kept in every
  language and replaced by the caller (`web/i18n.js` `t()` is a flat lookup with **no interpolation helper**).
- The eight `crm.*` numbers, `SLA` and case ids such as `CS-1042` stay Latin/numeric in AR (see §3).

## 1. Customer 360 block on the account record (S1-180)

| key | TR | EN | AR | RU | note |
|---|---|---|---|---|---|
| `crm.360.turnover` | Ciro | Turnover | حجم الأعمال | Оборот | 12-month figure, EUR |
| `crm.360.profit` | Kâr | Profit | الربح | Прибыль | operator-only; DMC sees its own |
| `crm.360.bookings` | Rezervasyon sayısı | Bookings | عدد الحجوزات | Количество бронирований | RU plural, §3.3 |
| `crm.360.cancelRate` | İptal oranı | Cancellation rate | معدل الإلغاء | Доля отмен | percent, one decimal |
| `crm.360.lookToBook` | Arama/rezervasyon oranı | Look-to-book | نسبة البحث إلى الحجز | Соотношение поиска и брони | source: query log S4.6 |
| `crm.360.openBalance` | Açık bakiye | Open balance | الرصيد المستحق | Открытый баланс | ledger, not credit |
| `crm.360.creditUse` | Kredi kullanımı | Credit use | استخدام الائتمان | Использование кредита | `{used} / {limit}` |
| `crm.360.openCases` | Açık vakalar | Open cases | الحالات المفتوحة | Открытые обращения | count + link |
| `crm.360.satisfaction` | Memnuniyet | Satisfaction | الرضا | Удовлетворённость | survey mean, 1–5 |
| `crm.360.lastContact` | Son iletişim | Last contact | آخر تواصل | Последний контакт | date, no time |
| `crm.360.opportunities` | Açık fırsatlar | Open opportunities | الفرص المفتوحة | Открытые сделки | S1-182 stages |
| `crm.360.timeline` | Zaman çizelgesi | Timeline | الجدول الزمني | Хронология | read-only list |
| `crm.360.openInCrm` | CRM'de aç | Open in CRM | فتح في CRM | Открыть в CRM | cross-link, keeps CRM Latin |
| `crm.360.noData` | Henüz veri yok | No data yet | لا توجد بيانات بعد | Данных пока нет | empty state |
| `crm.360.notAvailable` | Bu blok yakında | Coming soon | قريبًا | Скоро | section not built yet |
| `crm.360.scopeNote` | Yalnız kendi alt acentelerinizi görürsünüz | You only see your own sub-agencies | ترى وكالاتك الفرعية فقط | Вы видите только свои субагентства | S1-180 scope rule (other DMC record = 404) |

## 2. Cases block on the booking detail and Reservations → Support (S1-185)

| key | TR | EN | AR | RU | note |
|---|---|---|---|---|---|
| `crm.case.open` | Vaka aç | Open a case | فتح حالة | Открыть обращение | primary button |
| `crm.case.subject` | Konu | Subject | الموضوع | Тема | required |
| `crm.case.category` | Kategori | Category | الفئة | Категория | list from server |
| `crm.case.priority` | Öncelik | Priority | الأولوية | Приоритет | low/normal/high, not keyed here |
| `crm.case.description` | Açıklama | Description | الوصف | Описание | required |
| `crm.case.booking` | Rezervasyon | Booking | الحجز | Бронирование | prefilled, read-only |
| `crm.case.status.open` | Açık | Open | مفتوحة | Открыто | booking status keys are **not** reused |
| `crm.case.status.inProgress` | İşlemde | In progress | قيد المعالجة | В работе | |
| `crm.case.status.waiting` | Yanıt bekliyor | Waiting | بانتظار الرد | Ожидает ответа | |
| `crm.case.status.resolved` | Çözüldü | Resolved | تم الحل | Решено | |
| `crm.case.slaDue` | SLA: {time} | SLA: {time} | اتفاقية الخدمة: {time} | SLA: {time} | keep `SLA` Latin in AR |
| `crm.case.slaBreached` | SLA aşıldı | SLA breached | تم تجاوز اتفاقية الخدمة | SLA нарушено | red badge |
| `crm.case.checkinSoon` | Giriş yaklaşıyor | Check-in soon | تسجيل الوصول قريب | Скоро заезд | S1-185, 72 h window |
| `crm.case.escalated` | Yükseltildi | Escalated | تم التصعيد | Эскалировано | automatic |
| `crm.case.mine` | Bana atananlar | Assigned to me | المسندة إليّ | Назначенные мне | filter chip |
| `support.title` | Destek | Support | الدعم | Поддержка | section title |
| `support.cases` | Vakalar | Cases | الحالات | Обращения | |
| `support.all` | Tümü | All | الكل | Все | filter default |
| `support.filter.status` | Durum | Status | الحالة | Статус | |
| `support.filter.owner` | Sorumlu | Owner | المسؤول | Ответственный | |
| `support.col.updated` | Güncellendi | Updated | آخر تحديث | Обновлено | column header |
| `support.empty` | Bu filtrede vaka yok | No cases match this filter | لا توجد حالات بهذا الفلتر | Нет обращений по этому фильтру | filtered empty |
| `support.emptyFirst` | Henüz vaka yok | No cases yet | لا توجد حالات بعد | Обращений пока нет | first-run empty |
| `support.slaBreachOnly` | Yalnız SLA aşanlar | SLA breached only | المتأخرة فقط | Только нарушенные SLA | quick filter |

## 3. Error and "not connected yet" texts

| key | TR | EN | AR | RU | note |
|---|---|---|---|---|---|
| `crm.notConnected` | CRM sunucusu bu ekran için henüz bağlı değil | The CRM server is not connected for this screen yet | خادم CRM غير متصل بهذه الشاشة بعد | Сервер CRM пока не подключён к этому экрану | muted block, S1.21 "yakında" rule |
| `crm.casesNotConnected` | Vaka sunucusu henüz bağlı değil | The case server is not connected yet | خادم الحالات غير متصل بعد | Сервер обращений пока не подключён | cases block only |
| `support.notConnected` | Destek listesi henüz bağlı değil | The support list is not connected yet | قائمة الدعم غير متصلة بعد | Список поддержки пока не подключён | list only |
| `crm.error.forbidden` | Bu müşteri kaydını görmeye yetkiniz yok | You do not have access to this customer record | ليس لديك صلاحية لعرض سجل هذا العميل | У вас нет доступа к этой записи клиента | 403 / other DMC's record |
| `crm.error.notFound` | Müşteri kaydı bulunamadı | Customer record not found | لم يتم العثور على سجل العميل | Запись клиента не найдена | 404 per S1-180 |
| `crm.error.loadFailed` | Veri yüklenemedi | Could not load the data | تعذر تحميل البيانات | Не удалось загрузить данные | network |
| `crm.error.retry` | Yeniden dene | Try again | إعادة المحاولة | Повторить | button |

**"Not connected yet" is not an error.** §S1.21 (owner, 25 Nov) says sections without a server endpoint show
"soon" until the endpoints exist. The three `notConnected` keys carry that state; they must not be styled as
`crm.error.*`.

## 4. Reuse check

Under `crm.*` and `support.*` there is **nothing to reuse** (`grep` = 0 for both prefixes at `93b06085`).
Keys that exist and stay as they are, because they mean something else:

| Existing key | Why it is not reused |
|---|---|
| `booking.status.*` (draft, pending, approved, rejected, cancelled) | booking states, not case states — different lifecycle |
| `nav.*` menu labels | navigation only; `nav.support` does not exist yet, the section title uses `support.title` |
| `hs.*` Hotelbeds block | supplier search UI, unrelated |
| `department.*` | **does not exist at all** (see `WEB-I18N-STRINGS.md`, PR #862): the sidebar gap is separate work |

## 5. Arabic (RTL) notes that affect order

1. `crm.case.slaDue` starts with the Latin token `SLA` followed by `:`. In an RTL paragraph the colon is
   mirrored by the bidi algorithm; write the AR cell as it appears above and let `dir="rtl"` handle it — do not
   insert a literal RLM character into the dictionary value.
2. Numeric cells (`{used} / {limit}`, percentages, `CS-1042` case ids) must be wrapped by the caller in an
   element with `dir="ltr"` or `unicode-bidi: isolate`, otherwise `12 / 50` renders as `50 / 12`.
3. `crm.360.openInCrm` keeps `CRM` in Latin inside the Arabic sentence; the same applies to `SLA`.
4. Do not use `text-transform: uppercase` or `letter-spacing` on the AR block: Arabic has no case and
   letter-spacing breaks the joins.
5. The arrow in "open in CRM" (if a visual arrow is added) must flip under RTL; use a logical icon, not `←`.

## 6. Russian notes

1. **Plurals.** `crm.360.bookings` is a label and needs no plural form. Any count string added later
   ("3 обращения") follows 1 / 2–4 / 5+ : `обращение`, `обращения`, `обращений`.
2. `Открытые сделки` is the CRM term for opportunities; do not use `возможности` (literal but wrong in sales UI).
3. `Скоро заезд` (short badge) vs `Заезд скоро` — the badge uses the first, keep it short; the sentence form is
   for body text only.
4. No genitive after a label: `Использование кредита`, not `Использование кредитом`.

## 7. Counts and dictionary effect

| Item | Value |
|---|---|
| Keys proposed | 47 |
| Reused keys | 0 |
| New keys | 47 |
| Dictionary size at base `93b06085` | **285 keys per language** (en/tr/ar/ru identical sets, imported from `web/i18n.js`) |
| After this set lands | **332 keys per language** |

## 8. Verification commands used

```bash
grep -c '"crm\.' web/i18n.js          # 0
grep -c '"support\.' web/i18n.js      # 0
export PATH=/home/kosker/r2/externals/node24/bin:$PATH
node --input-type=module -e 'const m=await import("./web/i18n.js");
  console.log(Object.entries(m.dictionaries).map(([k,v])=>k+"="+Object.keys(v).length).join(" "))'
```

## 9. What #944 still needs that is not a string

- The customer-360 block has **no server endpoint** at base: `server/crm/` has opportunities and reminders only,
  and the customer-360 numbers live in PR #424 (unmerged). So the block renders `crm.360.notAvailable` until then.
- Cases are PR #465 (unmerged): no table, no route. `crm.case.*` and `support.*` therefore ship as text plus the
  "not connected" states first, exactly as §S1.21 allows.
- `t()` has no interpolation and no plural helper (`web/i18n.js`, flat map). Any `{…}` cell needs the caller to
  replace it, and any count string needs a `fmt(key, vars)` helper added later — that is `web/` work, not this doc.

Spec: §S1.21 lines 255–283, test IDs S1-180 and S1-185 at line 283. UI task #944.
