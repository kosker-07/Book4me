# DEPT-LANDING - TR / EN / AR / RU strings for the department landing pages and monitor tiles

**Task:** #988 (SERHAT lane, docs only). **Branch:** `docs/dept-landing-i18n`.
**Base:** `claude/clever-thompson-awnwcc` @ `93b06085`.
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` - S1.2 department table (lines 21-29), rule 13 (line 315) and the test IDs S1-198 / S1-199 (line 318). The task brief says "l.316 rule 13"; at this base the rule sits on line 315.
**Consumers:** the V1 landing pages (#756) and the department monitors (#986 / #987).

No `web/` file, no spec file and no `server/` file is touched here. This document is a string-handle table; Claude-PC applies the keys with the screens.

## 1. Scope

Rule 13 makes every S1.2 department a menu area with its own landing page: what the department does, **every** sub-module from the S1.2 table, and the department's monitor. This document supplies the four-language text for:

| Block | Rows |
|---|---|
| department name | 9 (already proposed by #858, adopted unchanged, not re-proposed) |
| department one-sentence description | 9 |
| sub-module name, exactly as written in S1.2 | 63 |
| "soon" label for an unbuilt module | 1 |
| monitor tile label | 9 |

Out of scope on purpose:

- **Reports** and **Management** are independent top-level menus, not S1.2 departments (spec line 31). Rule 13 does not give them a department landing page, so they get no `dept.*` block here.
- The DMC panel has its own department set (S1.3). Its menu ids are in #858 section 9 (`department.dmcSubagencies`, `department.myProducts`); this document does not reuse them.
- No code, no key is added to `web/i18n.js` in this PR.

Two rules drive the row list:

1. **Every module appears**, built or not. An unbuilt module renders dimmed and not clickable, with the "soon" label (S1-198). Removing a module from the menu or the landing page is forbidden (S1-190).
2. **S1.2 wording wins over screen wording.** Where the table lists modules that today share one nav entry (Voucher and Proforma, Contracts under two departments), each module gets its own row, because the landing page must list sub-modules individually.

## 2. Reused keys - do not re-add

### 2.1 Existing dictionary keys (values verbatim from `web/i18n.js` @ `93b06085`)

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `nav.hotels` | Hotels | Oteller | الفنادق | Отели |
| `nav.bookings` | Bookings | Rezervasyonlar | الحجوزات | Бронирования |
| `nav.query-log` | Query log | Sorgu kayıtları | سجل الاستعلامات | Журнал запросов |
| `booking.status.pending` | Pending | Beklemede | قيد الانتظار | На рассмотрении |
| `booking.status.awaiting_credit_approval` | Awaiting credit approval | Kredi onayı bekliyor | بانتظار الموافقة الائتمانية | Ожидает одобрения кредита |

Notes:

- `nav.hotels` is the Product & Contracts "Hotels" module. `nav.bookings` is the Reservations "Bookings" module.
- `nav.query-log` carries the singular "Query log"; S1.2 says "sorgu kayıtları" (query records). Reuse the key, not a new one.
- `booking.status.pending` and `booking.status.awaiting_credit_approval` are booking status values that already match the Reservations monitor tiles exactly.
- `nav.currencies` ("Currencies and rates") exists, but S1.2 names the Finance module "para birimleri ve FX". The landing page row is `dept.finance.module.currenciesFx` below; keep `nav.currencies` for the existing currencies screen.

### 2.2 Keys already proposed by #858 (PR #862, not yet in the dictionary)

`dept.*` tables below cite these keys. They live in #858's table, so this document does not propose them a second time.

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `department.productContracts` | Product & Contracts | Ürün ve Sözleşmeler | المنتجات والعقود | Продукты и контракты |
| `department.distributionPricing` | Distribution & Pricing | Dağıtım ve Fiyatlama | التوزيع والتسعير | Дистрибуция и цены |
| `department.reservations` | Reservations | Rezervasyonlar | الحجوزات | Бронирования |
| `department.operations` | Operations | Operasyon | العمليات | Операции |
| `department.flight` | Flight | Uçuş | الطيران | Авиабилеты |
| `department.finance` | Finance | Finans | المالية | Финансы |
| `department.commercial` | Commercial | Ticari | التجاري | Коммерция |
| `department.hr` | HR | İnsan Kaynakları | الموارد البشرية | Кадры |
| `department.integrations` | Integrations | Entegrasyonlar | التكاملات | Интеграции |
| `nav.admin.distribution` | Marketplace distribution | Pazar yeri dağıtımı | توزيع السوق | Дистрибуция на маркетплейсе |
| `nav.admin.creditApprovals` | Credit approvals | Kredi onayları | موافقات الائتمان | Кредитные одобрения |

`department.*` names are reused as the landing-page title. #858 also proposes `department.dashboard`, `department.management`, `department.reports`, `department.myProducts` and `department.dmcSubagencies` for the other menu ids; they are outside the nine S1.2 departments and are not repeated here.

## 3. Department descriptions - 9 new keys

One sentence per department, derived from the S1.2 table row. Keys: `dept.<id>.desc`.

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `dept.productContracts.desc` | Own hotel products, rooms, rate plans and contracts, and keep each upload's exceptions under control. | Otel ürünlerini, odaları, fiyat planlarını ve sözleşmeleri yönetin; her yüklemenin istisnalarını kontrol altında tutun. | أدر منتجات الفنادق والغرف وخطط الأسعار والعقود، وأبقِ استثناءات كل عملية تحميل تحت السيطرة. | Управляйте гостиничными продуктами, номерами, тарифными планами и контрактами и держите исключения каждой загрузки под контролем. |
| `dept.distributionPricing.desc` | Decide where products are published, how visible they are, and at what margin and currency price they sell. | Ürünlerin nerede yayınlanacağını, ne kadar görünür olacağını, hangi marj ve para birimi fiyatıyla satılacağını belirleyin. | حدّد أين تُنشر المنتجات ومدى ظهورها وبأي هامش وسعر عملة تُباع. | Определяйте, где публикуются продукты, насколько они видны и по какой наценке и валютной цене продаются. |
| `dept.reservations.desc` | Carry a booking from search to voucher and proforma, and handle support cases and Rebooking / RateRelay when they are switched on. | Rezervasyonu aramadan voucher ve proformaya kadar yürütün; destek vakalarını ve açıksa Rebooking / RateRelay'i yönetin. | أدر الحجز من البحث حتى القسيمة والبروفورما، وتعامل مع حالات الدعم وRebooking / RateRelay عند تفعيلهما. | Ведите бронирование от поиска до ваучера и проформы и обрабатывайте обращения поддержки и Rebooking / RateRelay, когда они включены. |
| `dept.operations.desc` | Run transfers with flight times, tours, guiding and guest lists, and keep supplier e-mails and reminders on time. | Uçuş saatleriyle transferleri, turları, rehberliği ve misafir listelerini yürütün; tedarikçi e-postalarını ve hatırlatmaları zamanında tutun. | شغّل التحويلات بأوقات الرحلات والجولات والإرشاد وقوائم الضيوف، وأبقِ رسائل الموردين والتذكيرات في وقتها. | Ведите трансферы с учётом рейсов, туры, работу гидов и списки гостей и отправляйте письма поставщикам и напоминания вовремя. |
| `dept.flight.desc` | Load flight contracts and net fares, sell seats with PNR and passenger lists, and track flights, load factor and competitors. | Uçuş sözleşmelerini ve net fareleri yükleyin, PNR ve yolcu listeleriyle koltuk satın; uçuşları, doluluğu ve rakipleri izleyin. | حمّل عقود الرحلات وأسعار الصافي، وبِع المقاعد مع PNR وقوائم المسافرين، وتابع الرحلات ونسبة الإشغال والمنافسين. | Загружайте авиаконтракты и нетто-тарифы, продавайте места с PNR и списками пассажиров, отслеживайте рейсы, загрузку и конкурентов. |
| `dept.finance.desc` | Keep the ledger, balances, credit approvals, invoices and FX in one place, and approve refunds and compensation. | Ledger, bakiyeler, kredi onayları, faturalar ve FX tek yerde; iade ve tazminat onaylarını verin. | اجمع دفتر الأستاذ والأرصدة وموافقات الائتمان والفواتير وأسعار الصرف في مكان واحد، واعتمد المبالغ المستردة والتعويضات. | Держите в одном месте реестр, балансы, кредитные одобрения, счета и курсы валют и утверждайте возвраты и компенсации. |
| `dept.commercial.desc` | Onboard DMCs, manage packages, contracts and licences, run CRM and marketing agreements, and publish announcements. | DMC'leri açın, paketleri, sözleşmeleri ve lisansları yönetin, CRM ve pazarlama anlaşmalarını yürütün, duyuruları yayınlayın. | أدخل DMC، وأدر الحزم والعقود والتراخيص، وشغّل CRM واتفاقيات التسويق، وانشر الإعلانات. | Подключайте DMC, управляйте пакетами, контрактами и лицензиями, ведите CRM и маркетинговые соглашения, публикуйте объявления. |
| `dept.hr.desc` | Keep the operator's own staff, payroll, social security and bonus records; a DMC sees them only if the operator opens this. | Operatörün kendi personel, maaş, sosyal güvenlik ve prim kayıtlarını tutun; DMC bunları yalnız operatör açarsa görür. | احتفظ بسجلات الموظفين والرواتب والضمان الاجتماعي والمكافآت الخاصة بالمشغّل؛ لا يراها DMC إلا إذا فتحها المشغّل. | Ведите собственные записи оператора о персонале, зарплате, социальном страховании и премиях; DMC видит их, только если оператор откроет доступ. |
| `dept.integrations.desc` | Connect suppliers and API clients, clear the hotel mapping queue, and watch connections, cache and channel status. | Tedarikçileri ve API müşterilerini bağlayın, otel eşleştirme kuyruğunu temizleyin; bağlantıları, önbelleği ve kanal durumunu izleyin. | اربط الموردين وعملاء API، وأنهِ قائمة مطابقة الفنادق، وراقب الاتصالات والذاكرة المؤقتة وحالة القنوات. | Подключайте поставщиков и клиентов API, разбирайте очередь сопоставления отелей и следите за соединениями, кешем и статусом каналов. |

## 4. Sub-module names - 63 rows (58 new, 5 reused)

Keys follow `dept.<id>.module.<slug>`. Rows whose key is `nav.*` or `department.*` are reused from section 2. Wording is the S1.2 table text, not today's screen label.

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `nav.hotels` | Hotels | Oteller | الفنادق | Отели |
| `dept.productContracts.module.rooms` | Rooms | Odalar | الغرف | Номера |
| `dept.productContracts.module.ratePlans` | Rate plans | Fiyat planları | خطط الأسعار | Тарифные планы |
| `dept.productContracts.module.contracts` | Contracts | Kontratlar | العقود | Контракты |
| `dept.productContracts.module.formExcelUpload` | Form + Excel upload | Form + Excel yükleme | التحميل عبر النموذج وExcel | Загрузка формой и Excel |
| `dept.productContracts.module.uploadExceptionQueue` | Upload exception queue | Yükleme istisna kuyruğu | قائمة استثناءات التحميل | Очередь исключений загрузки |
| `dept.productContracts.module.allotment` | Allotment | Kontenjan | الحصة | Квота |
| `dept.productContracts.module.contractManagement` | Contract management | Sözleşme yönetimi | إدارة العقود | Управление контрактами |
| `nav.admin.distribution` | Marketplace distribution | Pazar yeri dağıtımı | توزيع السوق | Дистрибуция на маркетплейсе |
| `dept.distributionPricing.module.visibilityRules` | Visibility rules | Görünürlük kuralları | قواعد الظهور | Правила видимости |
| `dept.distributionPricing.module.margins` | Margins | Marjlar | الهوامش | Наценки |
| `dept.distributionPricing.module.currencyPriceChain` | Currency price chain | Para birimine göre fiyat zinciri | سلسلة الأسعار حسب العملة | Валютная цепочка цен |
| `dept.distributionPricing.module.priceBenchmark` | Price benchmark | Fiyat benchmark | مقارنة الأسعار | Ценовой бенчмарк |
| `nav.bookings` | Bookings | Rezervasyonlar | الحجوزات | Бронирования |
| `dept.reservations.module.support` | Support - cases and SLA | Destek - vakalar ve SLA | الدعم - الحالات واتفاقية مستوى الخدمة | Поддержка - обращения и SLA |
| `dept.reservations.module.voucher` | Voucher | Voucher | القسيمة | Ваучер |
| `dept.reservations.module.proforma` | Proforma | Proforma | البروفورما | Проформа |
| `dept.reservations.module.rebooking` | Rebooking | Rebooking | إعادة الحجز | Перебронирование |
| `dept.reservations.module.rateRelay` | RateRelay | RateRelay | RateRelay | RateRelay |
| `dept.operations.module.transfers` | Transfers with flight times | Uçuş saatleriyle transferler | التحويلات بأوقات الرحلات | Трансферы с учётом рейсов |
| `dept.operations.module.tours` | Tours | Turlar | الجولات | Туры |
| `dept.operations.module.guiding` | Guiding | Rehberlik | الإرشاد | Работа гидов |
| `dept.operations.module.guestLists` | Guest lists | Misafir listeleri | قوائم الضيوف | Списки гостей |
| `dept.operations.module.serviceSuppliers` | Service suppliers | Servis tedarikçileri | موردو الخدمات | Поставщики услуг |
| `dept.operations.module.supplierEmails` | Automatic supplier e-mails | Otomatik tedarikçi e-postaları | رسائل الموردين التلقائية | Автоматические письма поставщикам |
| `dept.operations.module.reminders` | Reminders | Hatırlatmalar | التذكيرات | Напоминания |
| `dept.flight.module.contractsNetFare` | Flight contracts and net fare | Uçuş sözleşmeleri ve net fare | عقود الرحلات والسعر الصافي | Авиаконтракты и нетто-тариф |
| `dept.flight.module.formExcelUpload` | Form + Excel upload | Form + Excel yükleme | التحميل عبر النموذج وExcel | Загрузка формой и Excel |
| `dept.flight.module.uploadAgentQueue` | Upload agent exception queue | Yükleme agent'ı istisna kuyruğu | قائمة استثناءات وكيل التحميل | Очередь исключений агента загрузки |
| `dept.flight.module.releaseCancellationTerms` | Release and cancellation terms | Release ve iptal koşulları | شروط release والإلغاء | Условия release и отмены |
| `dept.flight.module.salesPnrPassengers` | Sales / PNR / passenger list | Satış / PNR / yolcu listesi | البيع / PNR / قائمة المسافرين | Продажи / PNR / список пассажиров |
| `dept.flight.module.flightTracking` | Flight tracking | Uçuş takibi | تتبع الرحلات | Отслеживание рейсов |
| `dept.flight.module.flightAnalytics` | Flight analytics | Flight analizleri | تحليلات الرحلات | Аналитика рейсов |
| `dept.flight.module.competitorAnalysis` | Competitor flight analysis | Rakip uçuş analizi | تحليل رحلات المنافسين | Анализ рейсов конкурентов |
| `dept.finance.module.ledger` | Ledger | Ledger | دفتر الأستاذ | Реестр |
| `dept.finance.module.balances` | Balances | Bakiyeler | الأرصدة | Балансы |
| `nav.admin.creditApprovals` | Credit approvals | Kredi onayları | موافقات الائتمان | Кредитные одобрения |
| `dept.finance.module.invoices` | Invoices | Faturalar | الفواتير | Счета |
| `dept.finance.module.currenciesFx` | Currencies and FX | Para birimleri ve FX | العملات وأسعار الصرف | Валюты и FX |
| `dept.finance.module.aiCost` | AI cost (inside Expenses) | Giderler içinde AI maliyeti | تكلفة الذكاء الاصطناعي ضمن المصروفات | Стоимость ИИ в расходах |
| `dept.finance.module.refundsCompensation` | Refund / compensation approvals | İade / tazminat onayları | اعتمادات الاسترداد والتعويض | Одобрение возвратов и компенсаций |
| `dept.commercial.module.dmcManagement` | DMC management | DMC Yönetimi | إدارة DMC | Управление DMC |
| `dept.commercial.module.packagesAddons` | Licences / packages and add-ons | Lisanslar / paketler ve eklentiler | التراخيص / الحزم والإضافات | Лицензии / пакеты и дополнения |
| `dept.commercial.module.contracts` | Contracts | Sözleşmeler | العقود | Контракты |
| `dept.commercial.module.legal` | Legal | Legal | Legal | Legal |
| `dept.commercial.module.crm360` | CRM - customer 360 | CRM - müşteri 360 | CRM - رؤية العميل 360 | CRM - карточка клиента 360 |
| `dept.commercial.module.pipeline` | Sales pipeline | Satış hattı | خط المبيعات | Воронка продаж |
| `dept.commercial.module.autoFollowUp` | Automatic follow-up | Otomatik takip | المتابعة التلقائية | Автоматическое сопровождение |
| `dept.commercial.module.timeline` | Interaction timeline | İlişki zaman çizelgesi | الخط الزمني للتفاعلات | Хронология взаимодействий |
| `dept.commercial.module.satisfaction` | Satisfaction | Memnuniyet | الرضا | Удовлетворённость |
| `dept.commercial.module.marketingAgreements` | Marketing / hotel promotion agreements | Pazarlama / otel tanıtım anlaşmaları | اتفاقيات التسويق / الترويج الفندقي | Маркетинг / соглашения о продвижении отелей |
| `dept.commercial.module.announcements` | Announcements | Duyurular | الإعلانات | Объявления |
| `dept.hr.module.staff` | Staff | Personel | الموظفون | Персонал |
| `dept.hr.module.payroll` | Payroll | Maaş | الرواتب | Зарплата |
| `dept.hr.module.socialSecurity` | Social security | Sosyal güvenlik | الضمان الاجتماعي | Социальное страхование |
| `dept.hr.module.bonuses` | Bonuses | Prim | المكافآت | Премии |
| `dept.integrations.module.supplierConnections` | Supplier connections | Tedarikçi bağlantıları | اتصالات الموردين | Подключения поставщиков |
| `dept.integrations.module.apiClients` | API clients | API müşterileri | عملاء API | Клиенты API |
| `dept.integrations.module.hotelMappingQueue` | Hotel mapping queue | Otel eşleştirme kuyruğu | قائمة مطابقة الفنادق | Очередь сопоставления отелей |
| `dept.integrations.module.connectionMonitoring` | Connection monitoring and supplier performance | Bağlantı izleme ve tedarikçi performansı | مراقبة الاتصالات وأداء الموردين | Мониторинг соединений и эффективность поставщиков |
| `dept.integrations.module.cacheRules` | Cache rules | Önbellek kuralları | قواعد التخزين المؤقت | Правила кеша |
| `nav.query-log` | Query log | Sorgu kayıtları | سجل الاستعلامات | Журнал запросов |
| `dept.integrations.module.channelXml` | Channel / XML status | Kanal / XML durumu | حالة القناة / XML | Статус канала / XML |

Terminology: S1.2 writes `allotment`, while the Turkish screen word is `Kontenjan`; the TR cell uses the screen word. `Ledger`, `Release`, `Legal`, `Rebooking` and `RateRelay` are domain or product tokens and stay as written.

Rows that share an English label across two departments (`Contracts`, `Form + Excel upload`) keep separate keys. They are two different cards on two landing pages; a shared key would make a later wording change in one department silently change the other.

## 5. "Soon" label - 1 new key

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `dept.soon` | Soon | Yakında | قريبًا | Скоро |

`ai.comingSoon` ("Coming soon") already exists but is AI-panel scoped. #858 also proposes `nav.soon.transfer`, `nav.soon.tour`, `nav.soon.flight`, `nav.soon.rebooking`, `nav.soon.integrations` and `nav.soon.brand`, and each embeds the label in a menu item ("Transfer - Coming soon"). The landing page needs the bare label next to a module name in its own cell, so `dept.soon` is the only addition.

## 6. Monitor tiles - 9 rows (7 new, 2 reused)

Rule 13 gives a monitor to four departments. Every tile is a number plus this label, and the tile opens the filtered list behind the number (S1-199).

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `dept.reservations.tile.today` | Today's bookings | Bugünkü rezervasyonlar | حجوزات اليوم | Бронирования на сегодня |
| `booking.status.pending` | Pending | Beklemede | قيد الانتظار | На рассмотрении |
| `booking.status.awaiting_credit_approval` | Awaiting credit approval | Kredi onayı bekliyor | بانتظار الموافقة الائتمانية | Ожидает одобрения кредита |
| `dept.finance.tile.openBalanceParties` | Parties with an open balance | Açık bakiyeli taraflar | أطراف لديها رصيد مفتوح | Контрагенты с открытым балансом |
| `dept.finance.tile.overdue` | Overdue | Vadesi geçen | متأخر | Просрочено |
| `dept.operations.tile.arrivalsToday` | Arrivals today | Bugün gelenler | الوصول اليوم | Заезды сегодня |
| `dept.operations.tile.departuresToday` | Departures today | Bugün gidenler | المغادرة اليوم | Выезды сегодня |
| `dept.commercial.tile.dmcOnboardingOpen` | Open DMC onboarding | Açık DMC başvuruları | طلبات DMC المفتوحة | Открытые подключения DMC |
| `dept.commercial.tile.contractsExpiring30d` | Contracts expiring in 30 days | 30 günde bitecek sözleşmeler | عقود تنتهي خلال 30 يومًا | Контракты с истечением в течение 30 дней |

The tile labels are noun phrases, not count sentences: the number is formatted by the server or the UI and placed next to the label, so no plural key pair (`_one` / `_other`) is needed.

### 6.1 Optional tiles when the monitor row uses the spec wording

Rule 13 names two further measures: "tahsilat" for Finance and "günün iş listesi" for Operations. They are not in the task's tile list. Add these two rows only if the monitor row follows the spec wording instead of arrivals / departures.

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `dept.finance.tile.collections` | Collections | Tahsilat | التحصيل | Поступления |
| `dept.operations.tile.todayTasks` | Today's work list | Günün iş listesi | قائمة عمل اليوم | Список задач на день |

## 7. Totals and what they imply

| Item | Count |
|---|---|
| `web/i18n.js` keys per language at base `93b06085` | 285 (en / tr / ar / ru, identical sets) |
| Keys adopted from #858 (section 2.2) | 11 (already inside #858's 322 new keys) |
| Existing dictionary keys reused (section 2.1) | 5 |
| New keys proposed here | **75** (9 descriptions + 58 sub-modules + 1 soon label + 7 tiles) |
| Optional keys (section 6.1) | 2 |
| Dictionary after this document, with #858 applied | 285 + 322 + 75 = **682** per language |

Only 5 of the 63 module rows reuse an existing or already-proposed key, and only 2 of the 9 tile rows reuse a booking status. The rest is new text.

## 8. What the screens must do with these keys (not part of this PR)

- Render the description, then **every** module row from section 4, then the monitor tiles. An unbuilt module shows `dept.soon` and is not clickable (S1-198). No module may be removed or hidden for any reason other than permission or a closed switch (S1-190).
- A tile number opens the list behind it with the same filters (S1-199). Monitor filters are saved per user (S1.11).
- `t()` is a flat map read with no interpolation and no plural helper (`web/i18n.js`). The labels here need neither.
- Arabic needs `dir="rtl"` on the landing-page container. Flip literal arrows, and drop uppercase / letter-spacing for the AR block. Keep DMC, API, XML, PNR, FX, CRM, Excel, RateRelay, Rebooking and Legal Latin; they are product or domain tokens, not translatable words.
- `tests/e2e/department-menu.e2e.mjs:20-24` asserts the current operator menu **order** (S1-010). A landing-page change must not reorder `operatorDepartments` (`web/app.js:127-140`) without updating that array in the same commit, and that edit needs Claude's approval.

## 9. Spec and test evidence

| Claim | Evidence |
|---|---|
| Every S1.2 department has a landing page with description, all sub-modules and a monitor | spec line 315 (rule 13) |
| Landing page must list every sub-module | spec line 318, S1-198 |
| Monitor numbers open a filtered list | spec line 318, S1-199 |
| No spec module may be hidden | spec line 315, with S1-190 at line 317 |
| Department list and sub-module wording | spec lines 21-29 |
| Existing key values reused verbatim | `web/i18n.js` @ `93b06085`, imported with node: 285 keys per language |
| `department.*` and `nav.admin.distribution` / `nav.admin.creditApprovals` proposals | #858 `docs/analysis/WEB-I18N-STRINGS.md`, sections 3 and 9 (PR #862) |
| No test covers S1-198 or S1-199 at base | `git grep "S1-198\|S1-199" origin/claude/clever-thompson-awnwcc -- tests/` returns 0 hits |
| Menu order is pinned by a test | `tests/e2e/department-menu.e2e.mjs:20-24` (S1-010) |

## 10. Known gaps this document does not close

- S1-198 and S1-199 have no test at base. Landing pages and monitors are #756 / #986 / #987 work; this table only supplies the text they need.
- The "soon" state depends on a per-module flag that does not exist as a landing-page property yet; today `web/app.js` writes "soon" into the menu id (`soon-flight`, `soon-hr`, `soon-transfer`, `soon-tour`). Claude-PC decides how the landing page derives "unbuilt" (id prefix, missing route, or an explicit map).
- The DMC panel's department landing pages are out of scope (S1.3; the DMC set has 8 ids, six of them shared with the operator set).
