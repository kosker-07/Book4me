# WEB-I18N-STRINGS — four-language values for the hard-coded strings in `web/`

Task: #858 (follow-up to #853 WEB-I18N-PARITY). Audit base: `claude/clever-thompson-awnwcc` @ `b1ff413d`. Line numbers re-anchored at `a924b722` (11-26, after #714; section 13). Docs only; no `web/` file is touched.

## 1. What this document is

`#853` (PR: `docs/web-i18n-parity`) found that the dictionary itself is complete — 285 keys per language, 0 missing — and that the gap is *wiring*: 370 Turkish strings are hard-coded in `web/`, and `department.*` keys do not exist at all, so the menu groups render the English literal in TR/AR/RU.

This document supplies the missing half: for each hard-coded string, the source `file:line`, a proposed dictionary key that follows the existing style, and the EN / AR / RU value next to the Turkish string as found. Claude-PC can then apply the table in the UI lane without translating anything.

At this base the dictionary holds **285 keys per language** (sets identical in EN/TR/AR/RU; two `ai.assistant.*` keys landed with #684) — re-counted for this document, not copied from #853.

### Counting method (repeatable)

1. Parse every string literal of `web/app.js`, `web/service.js`, `web/reports.js`, `web/contract-import.js`, `web/index.html` with line numbers.
2. Keep a literal when it contains a Turkish-specific letter (`çğıöşü`) or a Turkish word.
3. Drop literals that are already a value in `web/i18n.js` (those need wiring, not translation; they are marked `= <key>` below).
4. Drop runtime-assembled fragments; they get one `concat` row for the whole template.

Result: **405 rows** over 5 files, of which **361** need a new key and **44** already have one. The 361 rows cover **322 distinct new keys** (39 rows repeat a string that also appears at another call site). `web/index.html` contributes its 9 shell strings by visible text node.

### Rules that constrain every row

- `t()` is a **flat map read** with no interpolation helper: `dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key` (`web/i18n.js:1132`). Every `{name}` in this table must be replaced by the caller, or `i18n.js` needs a `fmt(key, vars)` helper before the string ships.
- There is **no plural support**. Rows with `plural` in the flags column need a count-aware key pair (`_one` / `_other`) or a wording that reads correctly for any count.
- Keep numbers, `%`, `EUR`, `ISO`, `H2H`, `DMC`, `No-show` and product names as-is in all four languages; only the surrounding words are translated.
- Visible agent names take no `4` prefix: ATLAS, GUARD, YIELD, DESK, LEDGER, LINK, SCOUT, CARE.
- Arabic rows assume `dir="rtl"` on the container. A `·` separator flips visually; prefer a real list there.

## 2. Summary per file

| File | Rows | New keys | Already keyed |
|---|---|---|---|
| `web/app.js` | 290 | 263 | 27 |
| `web/service.js` | 37 | 37 | 0 |
| `web/reports.js` | 23 | 10 | 13 |
| `web/contract-import.js` | 46 | 42 | 4 |
| `web/index.html` | 9 | 9 | 0 |
| **Total** | **405** | **361** | **44** |

Section 13 re-measures these rows at `a924b722`: 363 literals are still present, 20 rows changed state (14 now keyed, 2 replaced, 4 rewritten). The per-file counts above are the `b1ff413d` measurement.

## 3. `web/app.js`

| `file:line` | Proposed key | TR (as found) | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/app.js:81` | `nav.role.systemAdmin` | Sistem yöneticisi | System administrator | مسؤول النظام | Системный администратор | — |
| `web/app.js:83` | `nav.role.masterAgency` | Ana acente | Master agency | الوكالة الرئيسية | Головное агентство | — |
| `web/app.js:84` | `nav.role.subAgency` | Acente | Agency | الوكالة | Агентство | — |
| `web/app.js:116` | `nav.admin.search` | Arama | Search | بحث | Поиск | — |
| `web/app.js:119` | `nav.admin.contractUpload` | Sözleşme yükle | Upload contract | تحميل عقد | Загрузить контракт | — |
| `web/app.js:121` | `nav.admin.agencies` | Acenteler ve kullanıcılar | Agencies and users | الوكالات والمستخدمون | Агентства и пользователи | — |
| `web/app.js:122` | `nav.admin.currencies` | Para birimleri ve kurlar | Currencies and rates | العملات والأسعار | Валюты и курсы | — |
| `web/app.js:123` | `nav.admin.account` | Hesabım | My account | حسابي | Моя учётная запись | — |
| `web/app.js:124` | `nav.soon.transfer` | Transfer · Yakında | Transfer · Coming soon | تحويل · قريبًا | Трансфер · Скоро | — |
| `web/app.js:125` | `nav.soon.tour` | Tur · Yakında | Tour · Coming soon | جولة · قريبًا | Тур · Скоро | — |
| `web/app.js:126` | `nav.soon.flight` | Uçak · Yakında | Flight · Coming soon | طيران · قريبًا | Авиабилеты · Скоро | — |
| `web/app.js:129` | `nav.soon.rebooking` | Rebooking · Yakında | Rebooking · Coming soon | إعادة الحجز · قريبًا | Перебронирование · Скоро | — |
| `web/app.js:130` | `nav.soon.integrations` | Entegrasyonlar / H2H · Yakında | Integrations / H2H · Coming soon | التكاملات / H2H · قريبًا | Интеграции / H2H · Скоро | — |
| `web/app.js:131` | `nav.soon.brand` | Platform markası · Yakında | Platform brand · Coming soon | علامة المنصة · قريبًا | Бренд платформы · Скоро | — |
| `web/app.js:202` | `nav.admin.howItWorks` | Nasıl çalışır? | How it works? | كيف يعمل؟ | Как это работает? | — |
| `web/app.js:206` | `distribution.hint` | Bir kural, satıcı DMC'nin otellerini başka bir DMC'nin alt acentelerine açar ya da kapatır. Kapalı kuralı her zaman açık kuralından üstündür. | A rule opens the selling DMC's hotels to another DMC's sub-agencies or closes them. A closed rule always beats an open rule. | تفتح القاعدة فنادق وكالة DMC البائعة لوكالات فرعية تابعة لـ DMC أخرى أو تغلقها. القاعدة المغلقة تتغلب دائمًا على المفتوحة. | Правило открывает отели продающей DMC для субагентств другой DMC или закрывает их. Закрытое правило всегда важнее открытого. | long |
| `web/app.js:219` | `distribution.seller` | Satıcı DMC | Seller DMC | DMC البائعة | DMC-продавец | — |
| `web/app.js:220` | `distribution.buyer` | Alıcı | Buyer | المشتري | Покупатель | — |
| `web/app.js:221` | `= dmc.approvals.hotel` | Otel | — | — | — | already translated |
| `web/app.js:223` | `distribution.platformMargin` | Platform kârı % | Platform margin % | هامش المنصة % | Маржа платформы, % | keep % |
| `web/app.js:224` | `= dmc.subagencies.status` | Durum | — | — | — | already translated |
| `web/app.js:225` | `= booking.notes.label` | Not | — | — | — | already translated |
| `web/app.js:226` | `= columns.actions` | İşlem | — | — | — | already translated |
| `web/app.js:245` | `distribution.allDmc` | Tüm DMC'ler | All DMCs | كل وكالات DMC | Все DMC | — |
| `web/app.js:246` | `distribution.allHotels` | Tüm oteller | All hotels | كل الفنادق | Все отели | — |
| `web/app.js:247` | `= ai.state.on` | Açık | — | — | — | already translated |
| `web/app.js:247` | `= ai.state.off` | Kapalı | — | — | — | already translated |
| `web/app.js:249` | `common.active` | Aktif | Active | نشط | Активен | — |
| `web/app.js:249` | `common.passive` | Pasif | Passive | غير نشط | Неактивен | — |
| `web/app.js:254` | `common.delete` | Sil | Delete | حذف | Удалить | — |
| `web/app.js:258` | `common.deleteConfirmPress` | Silmek için tekrar basın | Press again to delete | اضغط مرة أخرى للحذف | Нажмите ещё раз для удаления | — |
| `web/app.js:277` | `= hotel.deactivate` | Pasifleştir | — | — | — | already translated |
| `web/app.js:277` | `= hotel.activate` | Etkinleştir | — | — | — | already translated |
| `web/app.js:283` | `distribution.close` | Kapalı yap | Set closed | تعيين مغلق | Закрыть | — |
| `web/app.js:283` | `distribution.open` | Açık yap | Set open | تعيين مفتوح | Открыть | — |
| `web/app.js:299` | `distribution.empty` | Henüz dağıtım kuralı yok. Kural eklenene kadar DMC'lerin otelleri yalnızca kendi alt acentelerine ve elle açılan yayınlara görünür. | No distribution rule yet. Until a rule is added, a DMC's hotels are visible only to its own sub-agencies and to publications opened by hand. | لا توجد قاعدة توزيع بعد. حتى تُضاف قاعدة، تظهر فنادق الـ DMC لوكالاتها الفرعية وللمنشورات المفتوحة يدويًا فقط. | Правил дистрибуции пока нет. Пока правило не добавлено, отели DMC видны только её собственным субагентствам и публикациям, открытым вручную. | long |
| `web/app.js:302` | `distribution.rulesCount` | Dağıtım kuralları ( | Distribution rules ( | قواعد التوزيع ( | Правила дистрибуции ( | fragment |
| `web/app.js:306` | `distribution.newRule` | Yeni kural | New rule | قاعدة جديدة | Новое правило | — |
| `web/app.js:324` | `distribution.openForSale` | Açık (satışa aç) | Open (open for sale) | مفتوح (متاح للبيع) | Открыто (в продаже) | — |
| `web/app.js:325` | `distribution.closedForSale` | Kapalı (satışa kapat) | Closed (closed for sale) | مغلق (غير متاح للبيع) | Закрыто (не в продаже) | — |
| `web/app.js:362` | `distribution.buyerDmc` | Alıcı DMC | Buyer DMC | DMC المشترية | DMC-покупатель | — |
| `web/app.js:365` | `distribution.platformMarginPercent` | Platform kârı (%) | Platform margin (%) | هامش المنصة (%) | Маржа платформы (%) | keep % |
| `web/app.js:366` | `distribution.noteOptional` | Not (isteğe bağlı) | Note (optional) | ملاحظة (اختياري) | Примечание (необязательно) | — |
| `web/app.js:368` | `distribution.saveRule` | Kuralı kaydet | Save rule | حفظ القاعدة | Сохранить правило | — |
| `web/app.js:403` | `distribution.inventoryDays` | envanter günü | inventory days | أيام المخزون | дней инвентаря | — |
| `web/app.js:404` | `distribution.publication` | yayın | publication | منشور | публикация | — |
| `web/app.js:420` | `app.sessionExpired` | Oturum sona erdi. Yeniden giriş yapın. | Session expired. Sign in again. | انتهت الجلسة. سجّل الدخول مرة أخرى. | Сессия истекла. Войдите снова. | — |
| `web/app.js:615` | `nav.admin.companyInfo` | Şirket bilgileri | Company information | معلومات الشركة | Данные компании | — |
| `web/app.js:616` | `= nav.query-log` | Sorgu kayıtları | — | — | — | already translated |
| `web/app.js:621` | `nav.admin.distribution` | Pazar yeri dağıtımı | Marketplace distribution | توزيع السوق | Дистрибуция на маркетплейсе | — |
| `web/app.js:627` | `nav.admin.creditApprovals` | Kredi onayları | Credit approvals | موافقات الائتمان | Кредитные одобрения | — |
| `web/app.js:743` | `nav.admin.voucherProforma` | Voucher ve proforma | Voucher and proforma | القسيمة والبروفورما | Ваучер и проформа | — |
| `web/app.js:806` | `app.loadFailed` | Veri yüklenemedi. | Data could not be loaded. | تعذّر تحميل البيانات. | Не удалось загрузить данные. | — |
| `web/app.js:813` | `account.companyName` | Şirket unvanı | Company name | اسم الشركة | Название компании | — |
| `web/app.js:816` | `account.taxNumber` | Vergi numarası | Tax number | الرقم الضريبي | Налоговый номер | — |
| `web/app.js:817` | `account.phone` | Telefon | Phone | الهاتف | Телефон | — |
| `web/app.js:834` | `= dmc.subagencies.save` | Kaydet | — | — | — | already translated |
| `web/app.js:842` | `account.saved` | Şirket bilgileri kaydedildi. | Company information saved. | تم حفظ معلومات الشركة. | Данные компании сохранены. | — |
| `web/app.js:856` | `nav.moduleUnavailable` | Bu modül için kullanılabilir API veya tamamlanmış arayüz henüz bulunmuyor. | No API or completed interface is available for this module yet. | لا يوجد API أو واجهة مكتملة لهذه الوحدة بعد. | Для этого модуля пока нет API или готового интерфейса. | — |
| `web/app.js:858` | `= ai.comingSoon` | Yakında | — | — | — | already translated |
| `web/app.js:901` | `account.currentPassword` | Mevcut şifre | Current password | كلمة المرور الحالية | Текущий пароль | — |
| `web/app.js:902` | `account.newPassword` | Yeni şifre (en az 12 karakter) | New password (at least 12 characters) | كلمة مرور جديدة (12 حرفًا على الأقل) | Новый пароль (не менее 12 символов) | — |
| `web/app.js:903` | `account.changePassword` | Şifreyi değiştir | Change password | تغيير كلمة المرور | Изменить пароль | — |
| `web/app.js:909` | `account.passwordTooShort` | Yeni şifre en az 12 karakter olmalı. | New password must be at least 12 characters. | يجب أن تكون كلمة المرور الجديدة 12 حرفًا على الأقل. | Новый пароль должен содержать не менее 12 символов. | — |
| `web/app.js:917` | `account.passwordChanged` | Şifre değiştirildi. Yeniden giriş yapın. | Password changed. Sign in again. | تم تغيير كلمة المرور. سجّل الدخول مرة أخرى. | Пароль изменён. Войдите снова. | — |
| `web/app.js:922` | `account.securityTitle` | Hesap güvenliği | Account security | أمان الحساب | Безопасность учётной записи | — |
| `web/app.js:1092` | `booking.detail` | Detay | Detail | التفاصيل | Подробности | — |
| `web/app.js:1100` | `booking.records` | Rezervasyon kayıtları | Booking records | سجلات الحجوزات | Записи бронирований | — |
| `web/app.js:1103` | `booking.empty` | Henüz rezervasyon yok. | No bookings yet. | لا توجد حجوزات بعد. | Бронирований пока нет. | — |
| `web/app.js:1246` | `= hotelbeds.rooms` | Oda | — | — | — | already translated |
| `web/app.js:1264` | `booking.guestLabel` | Misafir: | Guest: | الضيف: | Гость: | fragment |
| `web/app.js:1277` | `booking.contractLabel` | Kontrat: | Contract: | العقد: | Контракт: | fragment |
| `web/app.js:1281` | `booking.paymentLabel` | · Ödeme: | · Payment: | · الدفع: | · Оплата: | fragment |
| `web/app.js:1297` | `booking.submitDraft` | Taslağı gönder | Submit draft | إرسال المسودة | Отправить черновик | — |
| `web/app.js:1305` | `= hotelbeds.cancelBooking` | İptal et | — | — | — | already translated |
| `web/app.js:1318` | `booking.updateStatus` | Durumu güncelle | Update status | تحديث الحالة | Обновить статус | — |
| `web/app.js:1320` | `booking.statusLabel` | Rezervasyon durumu | Booking status | حالة الحجز | Статус бронирования | — |
| `web/app.js:1336` | `booking.proformaReissue` | Proforma yeniden düzenle | Re-issue proforma | إعادة إصدار البروفورما | Перевыпустить проформу | — |
| `web/app.js:1342` | `booking.proformaReissued` | Proforma yeniden düzenlendi. | Proforma re-issued. | تمت إعادة إصدار البروفورما. | Проформа перевыпущена. | — |
| `web/app.js:1351` | `booking.detailTitle` | Rezervasyon detayı | Booking detail | تفاصيل الحجز | Детали бронирования | — |
| `web/app.js:1357` | `booking.backToList` | Listeye dön | Back to list | العودة إلى القائمة | Назад к списку | — |
| `web/app.js:1386` | `booking.cancelConfirm` | Bu rezervasyon iptal edilsin mi? | Cancel this booking? | هل تريد إلغاء هذا الحجز؟ | Отменить это бронирование? | — |
| `web/app.js:1412` | `= queryLog.all` | Tümü | — | — | — | already translated |
| `web/app.js:1412` | `common.select` | Seçin | Select | اختر | Выбрать | — |
| `web/app.js:1420` | `search.contractNote` | Acente tek paket fiyatı görür. Giriş saati 15:00; en fazla 21 gece (otel kontratı aksi belirtmedikçe). Çocuk fiyatı otelin kontrattaki yaş bantlarına göre. | An agency sees a single package price. Check-in 15:00; maximum 21 nights (unless the hotel contract states otherwise). Child price follows the hotel's contract age bands. | ترى الوكالة سعر باقة واحدًا. تسجيل الوصول 15:00؛ بحد أقصى 21 ليلة (ما لم ينص عقد الفندق على غير ذلك). سعر الطفل حسب فئات العمر في العقد. | Агентство видит единую цену пакета. Заезд в 15:00; не более 21 ночи (если контракт отеля не предусматривает иное). Детская цена — по возрастным группам контракта. | long |
| `web/app.js:1432` | `= queryLog.results` | Sonuçlar | — | — | — | already translated |
| `web/app.js:1438` | `search.priceRange` | Fiyat aralığı | Price range | نطاق السعر | Диапазон цен | — |
| `web/app.js:1451` | `search.stars` | Yıldız | Stars | النجوم | Звёзды | — |
| `web/app.js:1452` | `search.cancellation` | İptal koşulu | Cancellation policy | سياسة الإلغاء | Условия отмены | — |
| `web/app.js:1461` | `search.emptyHint` | Sonuçlar arama sonrası burada aşağı doğru açılır | Results open downwards here after a search | تظهر النتائج هنا بعد البحث | Результаты появятся здесь после поиска | — |
| `web/app.js:1465` | `search.sort` | Sırala | Sort | ترتيب | Сортировка | — |
| `web/app.js:1467` | `search.bestPrice` | En iyi fiyat | Best price | أفضل سعر | Лучшая цена | — |
| `web/app.js:1476` | `search.placeholderImage` | [otel görseli] | [hotel image] | [صورة الفندق] | [фото отеля] | — |
| `web/app.js:1479` | `search.placeholderHotel` | [Otel adı] | [Hotel name] | [اسم الفندق] | [название отеля] | — |
| `web/app.js:1480` | `search.placeholderMeta` | [bölge] · [konsept] · [oda tipi] | [region] · [concept] · [room type] | [المنطقة] · [المفهوم] · [نوع الغرفة] | [регион] · [концепция] · [тип номера] | — |
| `web/app.js:1481` | `package.placeholderLine` | Uçuş + otel + transfer · [iptal koşulu] | Flight + hotel + transfer · [cancellation policy] | طيران + فندق + تحويل · [سياسة الإلغاء] | Перелёт + отель + трансфер · [условия отмены] | — |
| `web/app.js:1488` | `common.choose` | Seç | Choose | اختيار | Выбрать | — |
| `web/app.js:1490` | `package.noPackage` | Seçilecek paket yok | No package to choose | لا توجد باقة للاختيار | Нет пакета для выбора | — |
| `web/app.js:1491` | `package.price` | Paket fiyatı | Package price | سعر الباقة | Цена пакета | — |
| `web/app.js:1500` | `search.checkInOutPrompt` | Giriş – Çıkış seçin | Select check-in – check-out | اختر الوصول – المغادرة | Выберите заезд – выезд | — |
| `web/app.js:1507` | `search.dates` | Giriş ve çıkış tarihleri | Check-in and check-out dates | تواريخ الوصول والمغادرة | Даты заезда и выезда | — |
| `web/app.js:1534` | `common.previousMonth` | Önceki ay | Previous month | الشهر السابق | Предыдущий месяц | — |
| `web/app.js:1538` | `common.nextMonth` | Sonraki ay | Next month | الشهر التالي | Следующий месяц | — |
| `web/app.js:1540` | `search.checkOutPrompt` | Çıkış tarihini seçin | Select check-out date | اختر تاريخ المغادرة | Выберите дату выезда | — |
| `web/app.js:1540` | `search.checkInPrompt` | Giriş tarihini seçin | Select check-in date | اختر تاريخ الوصول | Выберите дату заезда | — |
| `web/app.js:1598` | `search.previousSearches` | Önceki aramalar | Previous searches | عمليات البحث السابقة | Прошлые поиски | — |
| `web/app.js:1643` | `search.residenceCountry` | İkamet ülkesi | Country of residence | بلد الإقامة | Страна проживания | — |
| `web/app.js:1649` | `search.isoCode` | İki harfli ISO ülke kodu | Two-letter ISO country code | رمز الدولة ISO بحرفين | Двухбуквенный код страны ISO | — |
| `web/app.js:1657` | `search.guestsRooms` | Misafirler & Oda | Guests & Room | الضيوف والغرف | Гости и номер | — |
| `web/app.js:1663` | `search.addRoom` | Oda ekle | Add room | إضافة غرفة | Добавить номер | — |
| `web/app.js:1693` | `search.adults` | Yetişkin | Adults | البالغون | Взрослые | — |
| `web/app.js:1694` | `search.children` | Çocuk | Children | الأطفال | Дети | — |
| `web/app.js:1705` | `search.selectAge` | Yaş seçin | Select age | اختر العمر | Выберите возраст | — |
| `web/app.js:1715` | `common.remove` | Kaldır | Remove | إزالة | Убрать | — |
| `web/app.js:1732` | `search.roomsSummary` | oda · | {rooms} room(s) · | {rooms} غرفة · | {rooms} номер(ов) · | fragment |
| `web/app.js:1732` | `search.adultsSummary` | yetişkin · | {adults} adult(s) · | {adults} بالغ · | {adults} взр. · | fragment |
| `web/app.js:1753` | `package.selectedFlight` | Seçili uçuş | Selected flight | الرحلة المختارة | Выбранный рейс | — |
| `web/app.js:1763` | `package.changeFlight` | Uçuşu değiştir | Change flight | تغيير الرحلة | Изменить рейс | — |
| `web/app.js:1765` | `package.noFlightSelected` | Seçili uçuş yok. Uçuş listesi uydurulmaz. | No flight selected. The flight list is not invented. | لا توجد رحلة مختارة. لا يتم اختلاق قائمة رحلات. | Рейс не выбран. Список рейсов не выдумывается. | — |
| `web/app.js:1770` | `package.search` | Paket arama | Package search | بحث الباقات | Поиск пакетов | — |
| `web/app.js:1771` | `package.regionHotel` | Bölge / Otel | Region / Hotel | المنطقة / الفندق | Регион / Отель | — |
| `web/app.js:1773` | `package.checkInOut` | Giriş – Çıkış | Check-in – check-out | الوصول – المغادرة | Заезд – выезд | — |
| `web/app.js:1775` | `package.flightDates` | Uçuş tarihlerinden | From flight dates | من تواريخ الرحلات | По датам рейсов | — |
| `web/app.js:1784` | `common.search` | Ara | Search | بحث | Найти | — |
| `web/app.js:1791` | `common.currency` | Para birimi | Currency | العملة | Валюта | — |
| `web/app.js:1801` | `package.searchNotConnected` | Paket arama servisi bağlı değil. Sonuç uydurulmaz. | Package search service is not connected. Results are not invented. | خدمة بحث الباقات غير متصلة. لا يتم اختلاق النتائج. | Сервис поиска пакетов не подключён. Результаты не выдумываются. | — |
| `web/app.js:1824` | `package.flightType` | Uçuş tipi | Flight type | نوع الرحلة | Тип рейса | — |
| `web/app.js:1825` | `package.roundTrip` | Gidiş-dönüş | Round trip | ذهاب وعودة | Туда и обратно | — |
| `web/app.js:1825` | `package.oneWay` | Tek yön | One way | اتجاه واحد | В одну сторону | — |
| `web/app.js:1903` | `package.vehicleType` | Araç tipi | Vehicle type | نوع المركبة | Тип транспорта | — |
| `web/app.js:1903` | `package.minibus` | Minibüs | Minibus | حافلة صغيرة | Минивэн | — |
| `web/app.js:1905` | `package.tourType` | Tur tipi | Tour type | نوع الجولة | Тип тура | — |
| `web/app.js:1905` | `package.private` | Özel | Private | خاص | Индивидуальный | — |
| `web/app.js:1905` | `common.languageTurkish` | Türkçe | Turkish | التركية | Турецкий | — |
| `web/app.js:1906` | `package.nonStop` | Aktarmasız | Non-stop | بدون توقف | Без пересадок | — |
| `web/app.js:1911` | `package.allSuffix` | : Tümü | : All | : الكل | : Все | — |
| `web/app.js:1926` | `package.searchServiceMissing` | araması için bağlı servis bulunmuyor. Sonuç uydurulmaz. | there is no connected service for this search. Results are not invented. | لا توجد خدمة متصلة لهذا البحث. لا يتم اختلاق النتائج. | для этого поиска нет подключённого сервиса. Результаты не выдумываются. | — |
| `web/app.js:1929` | `package.searchNotConnectedShort` | arama servisi henüz bağlı değil. Sonuç uydurulmaz. | search service is not connected yet. Results are not invented. | خدمة البحث غير متصلة بعد. لا يتم اختلاق النتائج. | сервис поиска ещё не подключён. Результаты не выдумываются. | — |
| `web/app.js:1938` | `package.productType` | Ürün türü | Product type | نوع المنتج | Тип продукта | — |
| `web/app.js:1943` | `package.pickupPoint` | Alış noktası | Pick-up point | نقطة الاستلام | Место подачи | — |
| `web/app.js:1943` | `package.dropOffPoint` | Bırakış noktası | Drop-off point | نقطة الإنزال | Место высадки | — |
| `web/app.js:1943` | `= dmc.approvals.dates` | Tarih | — | — | — | already translated |
| `web/app.js:1944` | `package.regionTour` | Bölge / Tur | Region / Tour | المنطقة / الجولة | Регион / Тур | — |
| `web/app.js:1944` | `package.tourDate` | Tur tarihi | Tour date | تاريخ الجولة | Дата тура | — |
| `web/app.js:1944` | `package.participant` | Katılımcı | Participant | مشارك | Участник | — |
| `web/app.js:1945` | `package.flights` | Uçuşlar | Flights | الرحلات الجوية | Рейсы | — |
| `web/app.js:1945` | `package.departure` | Kalkış | Departure | المغادرة | Вылет | — |
| `web/app.js:1945` | `package.arrival` | Varış | Arrival | الوصول | Прилёт | — |
| `web/app.js:1945` | `package.outbound` | Gidiş | Outbound | الذهاب | Туда | — |
| `web/app.js:1945` | `package.inbound` | Dönüş | Return | العودة | Обратно | — |
| `web/app.js:1962` | `package.nextStepOnly` | Bu ürünün arama ekranı sonraki adımda. Kayıtlı veri yok. | The search screen for this product comes in the next step. No stored data. | شاشة البحث لهذا المنتج تأتي في الخطوة التالية. لا توجد بيانات محفوظة. | Экран поиска для этого продукта появится на следующем шаге. Сохранённых данных нет. | — |
| `web/app.js:1982` (stale) | `search.hotelFilterHint` | Lokasyon / otel adı (sonuçlarda filtrelenir) | Location / hotel name (filtered in results) | الموقع / اسم الفندق (يُفلتر في النتائج) | Локация / название отеля (фильтр в результатах) | gone at a924b722 (#714) |
| `web/app.js:2002` (stale) | `search.searchHotels` | Otelleri ara | Search hotels | ابحث عن فنادق | Искать отели | now keyed at a924b722 (#714) |
| `web/app.js:2029` (stale) | `search.stayRange` | Konaklama 1–60 gece olmalı; tarih geçmişte olamaz. | Stay must be 1–60 nights; the date cannot be in the past. | يجب أن تكون الإقامة من 1 إلى 60 ليلة؛ لا يمكن أن يكون التاريخ في الماضي. | Проживание — от 1 до 60 ночей; дата не может быть в прошлом. | now keyed at a924b722 (#714) |
| `web/app.js:2040` (stale) | `search.roomRules` | Her odada en az bir yetişkin olmalı; oda kapasitesi ve çocuk yaşlarını kontrol edin. | Each room needs at least one adult; check room capacity and child ages. | كل غرفة تحتاج إلى بالغ واحد على الأقل؛ تحقق من سعة الغرفة وأعمار الأطفال. | В каждом номере должен быть хотя бы один взрослый; проверьте вместимость номера и возраст детей. | now keyed at a924b722 (#714) |
| `web/app.js:2043` (stale) | `search.singleNationality` | Ailenin tamamı için iki harfli tek milliyet kodu girin. | Enter one two-letter nationality code for the whole family. | أدخل رمز جنسية واحدًا بحرفين للعائلة بأكملها. | Укажите один двухбуквенный код гражданства для всей семьи. | now keyed at a924b722 (#714) |
| `web/app.js:2068` (stale) | `search.availabilityQuerying` | Gerçek müsaitlik sorgulanıyor… | Querying real availability… | جارٍ الاستعلام عن التوفر الفعلي… | Запрос реального наличия… | fragment; line not verifiable at a924b722 (#714 rewrite) |
| `web/app.js:2080` (stale) | `search.failed` | Arama başarısız. | Search failed. | فشل البحث. | Ошибка поиска. | now keyed at a924b722 (#714) |
| `web/app.js:2089` (stale) | `search.hotelSearch` | Otel arama | Hotel search | بحث الفنادق | Поиск отелей | now keyed at a924b722 (#714) |
| `web/app.js:2100` (stale) | `search.familyNationality` | Ailenin milliyeti (ISO ülke kodu) | Family nationality (ISO country code) | جنسية العائلة (رمز الدولة ISO) | Гражданство семьи (код страны ISO) | now keyed at a924b722 (#714) |
| `web/app.js:2137` (stale) | `search.hotelLocation` | Otel / lokasyon | Hotel / location | الفندق / الموقع | Отель / локация | now keyed at a924b722 (#714) |
| `web/app.js:2146` (stale) | `search.sortPriceAsc` | Fiyat artan | Price ascending | السعر تصاعديًا | Цена по возрастанию | now keyed at a924b722 (#714) |
| `web/app.js:2147` (stale) | `search.sortPriceDesc` | Fiyat azalan | Price descending | السعر تنازليًا | Цена по убыванию | now keyed at a924b722 (#714) |
| `web/app.js:2734` | `search.hotelName` | Otel adı | Hotel name | اسم الفندق | Название отеля | — |
| `web/app.js:2151` (stale) | `search.sorting` | Sıralama | Sorting | الترتيب | Сортировка | now keyed at a924b722 (#714) |
| `web/app.js:2179` (stale) | `search.maxTotalPrice` | Azami toplam fiyat (teklif para biriminde) | Maximum total price (in offer currency) | أقصى سعر إجمالي (بعملة العرض) | Максимальная итоговая цена (в валюте предложения) | gone at a924b722 (#714) |
| `web/app.js:2195` (stale) | `common.showMore` | Daha fazla göster | Show more | عرض المزيد | Показать ещё | now keyed at a924b722 (#714) |
| `web/app.js:2235` (stale) | `search.noResults` | Bu koşullarda sonuç bulunamadı. | No results under these conditions. | لا توجد نتائج بهذه الشروط. | По этим условиям ничего не найдено. | now keyed at a924b722 (#714) |
| `web/app.js:2342` | `common.unspecified` | Belirtilmemiş | Unspecified | غير محدد | Не указано | — |
| `web/app.js:2246` (stale) | `offer.roomLabel` | · Oda: | · Room: | · الغرفة: | · Номер: | fragment; line not verifiable at a924b722 (#714 rewrite) |
| `web/app.js:2258` (stale) | `offer.nightsSuffix` | gece · | night(s) · | ليلة · | ноч. · | fragment; line not verifiable at a924b722 (#714 rewrite) |
| `web/app.js:2277` (stale) | `offer.payment` | Ödeme: | Payment: | الدفع: | Оплата: | fragment; line not verifiable at a924b722 (#714 rewrite) |
| `web/app.js:2283` (stale) | `offer.detail` | Teklif detayı | Offer detail | تفاصيل العرض | Детали предложения | now keyed at a924b722 (#714) |
| `web/app.js:2372` | `= dmc.approvals.booking` | Rezervasyon | — | — | — | already translated |
| `web/app.js:2351` | `offer.room` | Oda: | Room: | الغرفة: | Номер: | fragment |
| `web/app.js:2355` | `offer.terms` | İptal ve ödeme koşulları: | Cancellation and payment terms: | شروط الإلغاء والدفع: | Условия отмены и оплаты: | fragment |
| `web/app.js:2367` | `offer.allRooms` | (tüm odalar) | (all rooms) | (كل الغرف) | (все номера) | — |
| `web/app.js:2367` | `offer.perRoom` | (oda başı) | (per room) | (لكل غرفة) | (за номер) | — |
| `web/app.js:2372` | `offer.toBooking` | Rezervasyona geç | Continue to booking | المتابعة إلى الحجز | Перейти к бронированию | — |
| `web/app.js:2373` | `offer.backToSearch` | Aramaya dön | Back to search | العودة إلى البحث | Назад к поиску | — |
| `web/app.js:2375` | `offer.details` | Teklif ayrıntıları | Offer details | تفاصيل العرض | Детали предложения | — |
| `web/app.js:2384` | `= integrations.name` | Ad | — | — | — | already translated |
| `web/app.js:2385` | `booking.lastName` | Soyad | Last name | اسم العائلة | Фамилия | — |
| `web/app.js:2421` | `booking.create` | Rezervasyonu oluştur | Create booking | إنشاء حجز | Создать бронирование | — |
| `web/app.js:2427` | `booking.createDraft` | Taslak oluştur | Create draft | إنشاء مسودة | Создать черновик | — |
| `web/app.js:2438` | `booking.otherGuests` | Diğer misafirler | Other guests | الضيوف الآخرون | Другие гости | — |
| `web/app.js:2469` | `booking.familyNationalityMismatch` | Aile milliyeti aramada seçilen milliyetle aynı olmalı. | Family nationality must match the nationality chosen in the search. | يجب أن تتطابق جنسية العائلة مع الجنسية المختارة في البحث. | Гражданство семьи должно совпадать с выбранным при поиске. | — |
| `web/app.js:2483` | `booking.requestReceived` | Rezervasyon isteği alındı. | Booking request received. | تم استلام طلب الحجز. | Запрос на бронирование получен. | — |
| `web/app.js:2493` | `booking.priceOrAllotmentChanged` | Fiyat veya kontenjan değişti. Lütfen yeniden arama yapın. | Price or allotment changed. Please search again. | تغيّر السعر أو الحصة. يرجى البحث مرة أخرى. | Изменилась цена или квота. Выполните поиск снова. | — |
| `web/app.js:2499` | `booking.info` | Rezervasyon bilgileri | Booking information | معلومات الحجز | Информация о бронировании | — |
| `web/app.js:2503` | `booking.status.waiting` | Bekliyor | Waiting | بالانتظار | Ожидание | — |
| `web/app.js:2504` | `= booking.status.approved` | Onaylandı | — | — | — | already translated |
| `web/app.js:2505` | `= booking.status.rejected` | Reddedildi | — | — | — | already translated |
| `web/app.js:2506` | `= booking.status.cancelled` | İptal edildi | — | — | — | already translated |
| `web/app.js:2607` | `= dmc.approvals.approve` | Onayla | — | — | — | already translated |
| `web/app.js:2618` | `= booking.notes.cancel` | Vazgeç | — | — | — | already translated |
| `web/app.js:2685` | `booking.manage` | Yönet | Manage | إدارة | Управление | — |
| `web/app.js:2691` | `hotel.deleteConfirm` | Otel silinsin mi? Yalnızca boş ve taslak/pasif otel silinebilir. | Delete the hotel? Only an empty draft/passive hotel can be deleted. | حذف الفندق؟ يمكن حذف فندق مسودة/غير نشط وفارغ فقط. | Удалить отель? Удалить можно только пустой черновик или неактивный отель. | — |
| `web/app.js:2728` | `hotel.new` | Yeni otel | New hotel | فندق جديد | Новый отель | — |
| `web/app.js:2730` | `hotel.create` | Yeni otel oluştur | Create new hotel | إنشاء فندق جديد | Создать отель | — |
| `web/app.js:2737` | `hotel.ownerMasterAgency` | Sahip ana acente | Owner master agency | الوكالة الرئيسية المالكة | Головное агентство-владелец | — |
| `web/app.js:2754` | `hotel.backToHotels` | Otellere dön | Back to hotels | العودة إلى الفنادق | Назад к отелям | — |
| `web/app.js:2757` | `hotel.editInfo` | Otel bilgilerini düzenle | Edit hotel information | تعديل معلومات الفندق | Изменить данные отеля | — |
| `web/app.js:2804` | `room.editTitle` | Odayı düzenle | Edit room | تعديل الغرفة | Изменить номер | — |
| `web/app.js:2809` | `room.edit` | Oda düzenle | Edit room | تعديل الغرفة | Изменить номер | — |
| `web/app.js:2813` | `room.name` | Oda adı | Room name | اسم الغرفة | Название номера | — |
| `web/app.js:2814` | `room.adultCapacity` | Yetişkin kapasitesi | Adult capacity | سعة البالغين | Вместимость взрослых | — |
| `web/app.js:2816` | `room.childCapacity` | Çocuk kapasitesi | Child capacity | سعة الأطفال | Вместимость детей | — |
| `web/app.js:2846` | `room.deleteConfirm` | Oda silinsin mi? Yalnızca fiyat planı olmayan oda silinebilir. | Delete the room? Only a room with no rate plan can be deleted. | حذف الغرفة؟ يمكن حذف غرفة بدون خطة أسعار فقط. | Удалить номер? Удалить можно только номер без тарифного плана. | — |
| `web/app.js:2861` | `ratePlan.add` | Fiyat planı ekle | Add rate plan | إضافة خطة أسعار | Добавить тариф | — |
| `web/app.js:2887` | `= columns.publications` | Yayınlar | — | — | — | already translated |
| `web/app.js:2893` | `common.edit` | Düzenle | Edit | تعديل | Изменить | — |
| `web/app.js:2902` | `ratePlan.deleteConfirm` | Fiyat planı silinsin mi? Yalnızca rezervasyonu olmayan plan silinebilir. | Delete the rate plan? Only a plan with no bookings can be deleted. | حذف خطة الأسعار؟ يمكن حذف خطة بدون حجوزات فقط. | Удалить тариф? Удалить можно только тариф без бронирований. | — |
| `web/app.js:2915` | `ratePlan.label` | Fiyat planı · | Rate plan · | خطة الأسعار · | Тариф · | fragment |
| `web/app.js:2917` | `room.label` | Oda · | Room · | الغرفة · | Номер · | fragment |
| `web/app.js:2921` | `room.new` | Yeni oda | New room | غرفة جديدة | Новый номер | — |
| `web/app.js:2926` | `room.description` | Açıklama | Description | الوصف | Описание | — |
| `web/app.js:2944` | `contract.management` | Kontrat yönetimi | Contract management | إدارة العقود | Управление контрактами | — |
| `web/app.js:2952` | `contract.new` | Yeni kontrat | New contract | عقد جديد | Новый контракт | — |
| `web/app.js:2959` | `contract.sellerLegalEntity` | Satıcı tüzel kişi | Seller legal entity | الكيان القانوني البائع | Юридическое лицо продавца | — |
| `web/app.js:2986` | `contract.termsIncomplete` | Koşullar eksik – yayınlanamaz | Terms incomplete – cannot publish | الشروط غير مكتملة – لا يمكن النشر | Условия неполные — публикация невозможна | — |
| `web/app.js:2990` | `contract.freeCancelBefore` | Girişe | Free cancellation until | إلغاء مجاني حتى | Бесплатная отмена до | — |
| `web/app.js:2992` | `contract.freeCancelBody` | gün kalana kadar ücretsiz iptal, sonrasında | days before check-in, afterwards | أيام قبل الوصول، وبعدها | дней до заезда, затем | — |
| `web/app.js:2996` | `contract.paymentFrom` | . Ödeme: girişten | . Payment: from check-in | . الدفع: من الوصول | . Оплата: за | — |
| `web/app.js:2998` | `contract.paymentDaysBefore` | gün önce. | days before. | أيام قبل الوصول. | дней до заезда. | — |
| `web/app.js:3003` | `contract.freeCancelDays` | Ücretsiz iptal günü | Free cancellation day | يوم الإلغاء المجاني | День бесплатной отмены | — |
| `web/app.js:3005` | `contract.penaltyType` | İptal cezası türü | Cancellation penalty type | نوع غرامة الإلغاء | Тип штрафа за отмену | — |
| `web/app.js:3008` | `contract.nights` | Gece | Nights | ليالٍ | Ночей | — |
| `web/app.js:3009` | `contract.percent` | Yüzde | Percent | نسبة مئوية | Процент | — |
| `web/app.js:3013` | `contract.penaltyValue` | İptal cezası değeri | Cancellation penalty value | قيمة غرامة الإلغاء | Размер штрафа за отмену | — |
| `web/app.js:3015` | `contract.noShowType` | No-show cezası türü | No-show penalty type | نوع غرامة عدم الحضور | Тип штрафа за неявку | — |
| `web/app.js:3024` | `contract.noShowValue` | No-show cezası değeri | No-show penalty value | قيمة غرامة عدم الحضور | Размер штрафа за неявку | — |
| `web/app.js:3030` | `contract.paymentDue` | Ödeme vadesi (girişten kaç gün önce) | Payment due (days before check-in) | استحقاق الدفع (أيام قبل الوصول) | Срок оплаты (дней до заезда) | — |
| `web/app.js:3061` | `hotel.backToHotel` | Otele dön | Back to hotel | العودة إلى الفندق | Назад к отелю | — |
| `web/app.js:3066` | `ratePlan.newLabel` | Yeni fiyat planı · | New rate plan · | خطة أسعار جديدة · | Новый тариф · | fragment |
| `web/app.js:3073` | `contract.title` | Kontrat | Contract | العقد | Контракт | — |
| `web/app.js:3089` | `ratePlan.editTitle` | Fiyat planı düzenle | Edit rate plan | تعديل خطة الأسعار | Изменить тариф | — |
| `web/app.js:3097` | `common.yes` | Evet | Yes | نعم | Да | — |
| `web/app.js:3098` | `common.no` | Hayır | No | لا | Нет | — |
| `web/app.js:3124` | `ratePlan.currentPriceAllotment` | Mevcut fiyat ve kontenjan · | Current price and allotment · | السعر والحصة الحاليان · | Текущая цена и квота · | fragment |
| `web/app.js:3130` | `ratePlan.updateDates` | Tarih aralığı güncelle | Update date range | تحديث نطاق التاريخ | Обновить диапазон дат | — |
| `web/app.js:3134` | `= queryLog.from` | Başlangıç | — | — | — | already translated |
| `web/app.js:3135` | `ratePlan.endInclusive` | Bitiş (dahil) | End (inclusive) | النهاية (شاملة) | Окончание (включительно) | — |
| `web/app.js:3136` | `ratePlan.netPricePerNight` | Gecelik net fiyat | Net price per night | السعر الصافي لليلة | Нетто-цена за ночь | — |
| `web/app.js:3160` | `ratePlan.closePublication` | Yayını kapat | Close publication | إغلاق المنشور | Закрыть публикацию | — |
| `web/app.js:3160` | `ratePlan.openPublication` | Yayını aç | Open publication | فتح المنشور | Открыть публикацию | — |
| `web/app.js:3161` | `ratePlan.togglePublicationConfirm` | Yayın durumu değiştirilsin mi? | Change the publication status? | تغيير حالة المنشور؟ | Изменить статус публикации? | — |
| `web/app.js:3172` | `ratePlan.deletePublicationConfirm` | Yayın silinsin mi? | Delete the publication? | حذف المنشور؟ | Удалить публикацию? | — |
| `web/app.js:3194` | `ratePlan.publishToAgency` | Acenteye yayınla | Publish to agency | نشر إلى الوكالة | Опубликовать для агентства | — |
| `web/app.js:3203` | `contract.markupType` | Markup türü | Markup type | نوع هامش الربح | Тип наценки | — |
| `web/app.js:3207` | `contract.markupValue` | Markup değeri | Markup value | قيمة هامش الربح | Размер наценки | — |
| `web/app.js:3226` | `contract.detail` | Kontrat detayı | Contract detail | تفاصيل العقد | Детали контракта | — |
| `web/app.js:3231` | `contract.nationalityRule` | Milliyet kuralı | Nationality rule | قاعدة الجنسية | Правило по гражданству | — |
| `web/app.js:3243` | `contract.deleteRule` | Kuralı sil | Delete rule | حذف القاعدة | Удалить правило | — |
| `web/app.js:3244` | `contract.deleteRuleConfirm` | Milliyet kuralı silinsin mi? | Delete the nationality rule? | حذف قاعدة الجنسية؟ | Удалить правило по гражданству? | — |
| `web/app.js:3256` | `contract.edit` | Kontrat düzenle | Edit contract | تعديل العقد | Изменить контракт | — |
| `web/app.js:3284` | `contract.addNationalityRule` | Milliyet kuralı ekle | Add nationality rule | إضافة قاعدة جنسية | Добавить правило по гражданству | — |
| `web/app.js:3290` | `contract.exclude` | Hariç tut | Exclude | استبعاد | Исключить | — |
| `web/app.js:3292` | `contract.countryCode` | Ülke kodu (ISO 2) | Country code (ISO 2) | رمز الدولة (ISO 2) | Код страны (ISO 2) | — |
| `web/app.js:3300` | `contract.addMarketRule` | Pazar grubu kuralı ekle | Add market group rule | إضافة قاعدة مجموعة سوق | Добавить правило рынка | — |
| `web/app.js:3323` | `contract.editCountries` | · ülkeleri düzenle | · edit countries | · تعديل الدول | · изменить страны | — |
| `web/app.js:3328` | `contract.countryCodesCsv` | Ülke kodları (virgülle) | Country codes (comma separated) | رموز الدول (مفصولة بفواصل) | Коды стран (через запятую) | — |
| `web/app.js:3346` | `contract.newMarketGroup` | Yeni pazar grubu | New market group | مجموعة سوق جديدة | Новая рыночная группа | — |
| `web/app.js:3378` | `currency.confirmStatus` | Para birimi durumu değiştirilsin mi? | Change the currency status? | تغيير حالة العملة؟ | Изменить статус валюты? | — |
| `web/app.js:3391` | `currency.currentRates` | Güncel kurlar | Current rates | الأسعار الحالية | Текущие курсы | — |
| `web/app.js:3398` | `currency.eurPerUnitSuffix` | · EUR/birim | · EUR/unit | · EUR/وحدة | · EUR/ед. | — |
| `web/app.js:3406` | `currency.enterRate` | Kur gir | Enter rate | أدخل السعر | Введите курс | — |
| `web/app.js:3417` | `currency.eurPerUnit` | EUR / birim | EUR / unit | EUR / وحدة | EUR / ед. | — |
| `web/app.js:3452` | `= booking.paymentType` | Tür | — | — | — | already translated |
| `web/app.js:3452` | `agency.parentDmc` | Bağlı olduğu DMC | Parent DMC | DMC الأم | Материнская DMC | — |
| `web/app.js:3460` | `agency.noDmc` | DMC atanmamış | No DMC assigned | لم تُعيّن DMC | DMC не назначена | — |
| `web/app.js:3470` | `agency.edit` | Acente düzenle | Edit agency | تعديل الوكالة | Изменить агентство | — |
| `web/app.js:3488` | `agency.marketplaceMargin` | Pazar yeri DMC kârı (%) | Marketplace DMC margin (%) | هامش DMC السوق (%) | Маржа DMC маркетплейса (%) | keep % |
| `web/app.js:3579` | `user.edit` | Kullanıcı düzenle | Edit user | تعديل المستخدم | Изменить пользователя | — |
| `web/app.js:3616` | `user.listCount` | Kullanıcılar ( | Users ( | المستخدمون ( | Пользователи ( | fragment |
| `web/app.js:3621` | `agency.name` | Acente adı | Agency name | اسم الوكالة | Название агентства | — |
| `web/app.js:3623` | `agency.type` | Acente türü | Agency type | نوع الوكالة | Тип агентства | — |
| `web/app.js:3628` | `= dmc.subagencies.name` | Alt acente | — | — | — | already translated |
| `web/app.js:3644` | `agency.create` | Acente oluştur | Create agency | إنشاء وكالة | Создать агентство | — |
| `web/app.js:3662` | `agency.new` | Yeni acente | New agency | وكالة جديدة | Новое агентство | — |
| `web/app.js:3665` | `user.passwordHint` | Şifre (en az 12 karakter) | Password (at least 12 characters) | كلمة المرور (12 حرفًا على الأقل) | Пароль (не менее 12 символов) | — |
| `web/app.js:3684` | `user.create` | Kullanıcı oluştur | Create user | إنشاء مستخدم | Создать пользователя | — |
| `web/app.js:3691` | `user.selectAgencyForRole` | Bu rol için acente seçin. | Select an agency for this role. | اختر وكالة لهذا الدور. | Выберите агентство для этой роли. | — |
| `web/app.js:3699` | `user.new` | Yeni kullanıcı | New user | مستخدم جديد | Новый пользователь | — |

Runtime-assembled templates in the same file (no single literal to translate):

| `file:line` | Proposed key | TR template | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/app.js:1250` | `booking.guestsSummary` | {adults} yetişkin, {children} çocuk ({ages} yaş) | {adults} adult(s), {children} child(ren) (age {ages}) | {adults} بالغ، {children} طفل (العمر {ages}) | {adults} взр., {children} реб. (возраст {ages}) | concat |
| `web/app.js:1322` | `booking.statusChangeConfirm` | Durum {status} olarak değiştirilsin mi? | Change the status to {status}? | هل تريد تغيير الحالة إلى {status}؟ | Изменить статус на {status}? | concat |
| `web/app.js:1548` | `calendar.weekday.short` | Pt Sa Ça Pe Cu Ct Pz | Mon Tue Wed Thu Fri Sat Sun | إث ثل أر خم جم سب أح | Пн Вт Ср Чт Пт Сб Вс | array-7 |
| `web/app.js:1700` | `search.childAgeLabel` | Çocuk {n} yaşı | Child {n} age | عمر الطفل {n} | Возраст ребёнка {n} | concat |
| `web/app.js:1902` | `room.cardSummary` | {adults} yetişkin / {children} çocuk | {adults} adult(s) / {children} child(ren) | {adults} بالغ / {children} طفل | {adults} взр. / {children} реб. | concat |
| `web/app.js:408` | `hotel.deleteBlocked` | Otel silinemez: durum "{status}". Yalnızca taslak/pasif ve boş otel silinebilir. | Hotel cannot be deleted: status "{status}". Only a draft/passive and empty hotel can be deleted. | لا يمكن حذف الفندق: الحالة "{status}". يمكن حذف فندق مسودة/غير نشط وفارغ فقط. | Отель нельзя удалить: статус "{status}". Удалить можно только черновик или неактивный и пустой отель. | concat |

## 4. `web/service.js`

| `file:line` | Proposed key | TR (as found) | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/service.js:5` | `distribution.duplicateRule` | Bu satıcı, alıcı ve otel için zaten bir kural var. Mevcut kuralı düzenleyin. | A rule already exists for this seller, buyer and hotel. Edit the existing rule. | توجد قاعدة بالفعل لهذا البائع والمشتري والفندق. عدّل القاعدة الحالية. | Правило для этого продавца, покупателя и отеля уже есть. Измените существующее. | — |
| `web/service.js:6` | `distribution.invalidRule` | Kural bilgileri geçersiz. | Rule information is invalid. | معلومات القاعدة غير صالحة. | Данные правила неверны. | — |
| `web/service.js:7` | `distribution.sellerMustBeDmc` | Satıcı bir DMC olmalıdır. | Seller must be a DMC. | يجب أن يكون البائع DMC. | Продавец должен быть DMC. | — |
| `web/service.js:8` | `distribution.buyerMustBeDmc` | Alıcı bir DMC olmalıdır. | Buyer must be a DMC. | يجب أن يكون المشتري DMC. | Покупатель должен быть DMC. | — |
| `web/service.js:9` | `distribution.sameDmc` | Satıcı ve alıcı aynı DMC olamaz. | Seller and buyer cannot be the same DMC. | لا يمكن أن يكون البائع والمشتري نفس الـ DMC. | Продавец и покупатель не могут быть одной DMC. | — |
| `web/service.js:10` | `distribution.hotelNotOwned` | Seçilen otel satıcı DMC'ye ait değil. | The selected hotel does not belong to the seller DMC. | الفندق المختار لا يخص DMC البائعة. | Выбранный отель не принадлежит DMC-продавцу. | — |
| `web/service.js:11` | `login.invalidCredentials` | E-posta veya şifre hatalı. | E-mail or password is incorrect. | البريد الإلكتروني أو كلمة المرور غير صحيحة. | Неверный e-mail или пароль. | — |
| `web/service.js:13` | `login.tooManyAttempts` | Çok fazla giriş denemesi. Daha sonra tekrar deneyin. | Too many sign-in attempts. Try again later. | محاولات دخول كثيرة جدًا. حاول لاحقًا. | Слишком много попыток входа. Повторите позже. | — |
| `web/service.js:15` | `app.invalidRequest` | Gönderilen bilgiler geçersiz. | The submitted information is invalid. | المعلومات المرسلة غير صالحة. | Отправленные данные неверны. | — |
| `web/service.js:16` | `service.priceChanged` | Fiyat değişti. Yeni arama yapın. | Price changed. Search again. | تغيّر السعر. ابحث مرة أخرى. | Цена изменилась. Выполните поиск снова. | — |
| `web/service.js:17` | `service.allotmentUnavailable` | Kontenjan tükendi. Yeni arama yapın. | Allotment sold out. Search again. | نفدت الحصة. ابحث مرة أخرى. | Квота исчерпана. Выполните поиск снова. | — |
| `web/service.js:18` | `service.fxUnavailable` | Güncel döviz kuru bulunamadı. | Current exchange rate could not be found. | تعذّر العثور على سعر الصرف الحالي. | Текущий курс обмена не найден. | — |
| `web/service.js:19` | `service.unsupportedCurrency` | Ödeme para birimi desteklenmiyor. | Payment currency is not supported. | عملة الدفع غير مدعومة. | Валюта платежа не поддерживается. | — |
| `web/service.js:21` | `service.invalidCurrentPassword` | Mevcut şifre hatalı. | Current password is incorrect. | كلمة المرور الحالية غير صحيحة. | Текущий пароль неверен. | — |
| `web/service.js:22` | `service.passwordTooShort` | Şifre en az 12 karakter olmalı. | Password must be at least 12 characters. | يجب أن تكون كلمة المرور 12 حرفًا على الأقل. | Пароль должен содержать не менее 12 символов. | — |
| `web/service.js:23` | `service.quoteExpired` | Teklif süresi doldu. Yeniden arayın. | The offer has expired. Search again. | انتهت صلاحية العرض. ابحث مرة أخرى. | Срок предложения истёк. Выполните поиск снова. | — |
| `web/service.js:24` | `service.guestCountMismatch` | Misafir sayısı arama koşullarıyla eşleşmiyor. | The number of guests does not match the search conditions. | عدد الضيوف لا يطابق شروط البحث. | Число гостей не совпадает с условиями поиска. | — |
| `web/service.js:26` | `service.nationalityMismatch` | Ana misafirin milliyeti aile milliyetiyle eşleşmiyor. | The lead guest's nationality does not match the family nationality. | جنسية الضيف الرئيسي لا تطابق جنسية العائلة. | Гражданство основного гостя не совпадает с гражданством семьи. | — |
| `web/service.js:27` | `service.cancelNotAllowed` | Bu rezervasyon iptal edilemez. | This booking cannot be cancelled. | لا يمكن إلغاء هذا الحجز. | Это бронирование нельзя отменить. | — |
| `web/service.js:28` | `service.statusChangeNotAllowed` | Bu durum değişikliği yapılamaz. | This status change is not allowed. | هذا التغيير في الحالة غير مسموح. | Это изменение статуса не разрешено. | — |
| `web/service.js:30` | `service.voucherApprovedOnly` | Voucher yalnızca onaylı rezervasyonda alınabilir. | A voucher can only be issued for an approved booking. | يمكن إصدار القسيمة لحجز موافق عليه فقط. | Ваучер можно получить только для подтверждённого бронирования. | — |
| `web/service.js:31` | `service.productNotAvailable` | Bu ürün acentenize açık değil. | This product is not open to your agency. | هذا المنتج غير متاح لوكالتك. | Этот продукт недоступен вашему агентству. | — |
| `web/service.js:32` | `service.bookingNotFound` | Rezervasyon bulunamadı. | Booking not found. | الحجز غير موجود. | Бронирование не найдено. | — |
| `web/service.js:33` | `service.idempotencyKeyMissing` | İşlem anahtarı eksik. | Transaction key is missing. | مفتاح العملية مفقود. | Ключ операции отсутствует. | — |
| `web/service.js:34` | `service.invalidQuote` | Teklif geçersiz. | The offer is invalid. | العرض غير صالح. | Предложение недействительно. | — |
| `web/service.js:35` | `service.occupancyExceeded` | Oda kapasitesi aşıldı. | Room capacity exceeded. | تم تجاوز سعة الغرفة. | Превышена вместимость номера. | — |
| `web/service.js:36` | `service.singleNationalityRequired` | Aile için tek milliyet girilmelidir. | One nationality must be entered for the family. | يجب إدخال جنسية واحدة للعائلة. | Для семьи нужно указать одно гражданство. | — |
| `web/service.js:37` | `service.contractExpired` | Kontrat artık geçerli değil. | The contract is no longer valid. | العقد لم يعد صالحًا. | Контракт больше не действителен. | — |
| `web/service.js:38` | `service.familyNationalityNotAllowed` | Aile milliyeti bu kontrata uygun değil. | The family nationality is not allowed by this contract. | جنسية العائلة غير مسموح بها في هذا العقد. | Гражданство семьи не допускается этим контрактом. | — |
| `web/service.js:39` | `service.allotmentBelowReserved` | Kontenjan mevcut rezervasyonlardan düşük olamaz. | Allotment cannot be lower than existing bookings. | لا يمكن أن تكون الحصة أقل من الحجوزات القائمة. | Квота не может быть меньше существующих бронирований. | — |
| `web/service.js:40` | `service.invalidPublication` | Yayın bilgileri geçersiz. | Publication information is invalid. | معلومات المنشور غير صالحة. | Данные публикации неверны. | — |
| `web/service.js:41` | `service.invalidRoom` | Oda bilgileri geçersiz. | Room information is invalid. | معلومات الغرفة غير صالحة. | Данные номера неверны. | — |
| `web/service.js:42` | `service.invalidRatePlan` | Fiyat planı bilgileri geçersiz. | Rate plan information is invalid. | معلومات خطة الأسعار غير صالحة. | Данные тарифа неверны. | — |
| `web/service.js:55` | `service.requestFailed` | İşlem başarısız: | Request failed: | فشل الطلب: | Запрос не выполнен: | fragment |
| `web/service.js:55` | `service.unknownError` | Bilinmeyen hata | Unknown error | خطأ غير معروف | Неизвестная ошибка | — |
| `web/service.js:85` | `service.networkError` | Bağlantı hatası | Connection error | خطأ في الاتصال | Ошибка соединения | — |
| `web/service.js:126` | `service.roleCheckFailed` | Rol doğrulaması başarısız | Role verification failed | فشل التحقق من الدور | Проверка роли не пройдена | — |

## 5. `web/reports.js`

| `file:line` | Proposed key | TR (as found) | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/reports.js:5` | `booking.status.waiting` | Bekliyor | Waiting | بالانتظار | Ожидание | — |
| `web/reports.js:5` | `booking.status.approvedLabel` | Onaylı | Approved | موافق عليه | Подтверждено | — |
| `web/reports.js:5` | `= booking.status.rejected` | Reddedildi | — | — | — | already translated |
| `web/reports.js:5` | `= hotelbeds.cancelled` | İptal | — | — | — | already translated |
| `web/reports.js:5` | `= booking.status.awaiting_credit_approval` | Kredi onayı bekliyor | — | — | — | already translated |
| `web/reports.js:12` | `= queryLog.all` | Tümü | — | — | — | already translated |
| `web/reports.js:13` | `= dashboard.checkInFrom` | Giriş tarihi (başlangıç) | — | — | — | already translated |
| `web/reports.js:13` | `= dashboard.checkInTo` | Giriş tarihi (bitiş) | — | — | — | already translated |
| `web/reports.js:13` | `= dmc.subagencies.status` | Durum | — | — | — | already translated |
| `web/reports.js:16` | `service.invalidFilter` | Filtre geçersiz. | Invalid filter. | عامل تصفية غير صالح. | Неверный фильтр. | — |
| `web/reports.js:18` | `reports.show` | Raporu göster | Show report | عرض التقرير | Показать отчёт | — |
| `web/reports.js:18` | `= dashboard.csv` | CSV indir | — | — | — | already translated |
| `web/reports.js:20` | `reports.sales` | Satış raporu | Sales report | تقرير المبيعات | Отчёт о продажах | — |
| `web/reports.js:26` | `= dmc.approvals.booking` | Rezervasyon | — | — | — | already translated |
| `web/reports.js:26` | `reports.counted` | Sayılan (iptal/ret hariç) | Counted (cancelled/rejected excluded) | محسوب (باستثناء الملغى/المرفوض) | Учтено (без отменённых и отклонённых) | — |
| `web/reports.js:26` | `reports.totalEur` | Toplam (EUR) | Total (EUR) | الإجمالي (EUR) | Итого (EUR) | — |
| `web/reports.js:29` | `reports.emptyFiltered` | Bu filtrelerle rezervasyon yok. | No bookings with these filters. | لا حجوزات بهذه عوامل التصفية. | Нет бронирований с такими фильтрами. | — |
| `web/reports.js:31` | `= queryLog.checkIn` | Giriş | — | — | — | already translated |
| `web/reports.js:31` | `= queryLog.checkOut` | Çıkış | — | — | — | already translated |
| `web/reports.js:31` | `= dmc.approvals.hotel` | Otel | — | — | — | already translated |
| `web/reports.js:31` | `reports.seller` | Satıcı | Seller | البائع | Продавец | — |
| `web/reports.js:31` | `distribution.buyer` | Alıcı | Buyer | المشتري | Покупатель | — |
| `web/reports.js:31` | `= dmc.approvals.amount` | Tutar | — | — | — | already translated |

## 6. `web/contract-import.js`

| `file:line` | Proposed key | TR (as found) | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/contract-import.js:4` | `contractImport.invalidFile` | Dosya okunamadı. Geçerli bir .xlsx sözleşme dosyası seçin. | File could not be read. Choose a valid .xlsx contract file. | تعذّر قراءة الملف. اختر ملف عقد .xlsx صالحًا. | Не удалось прочитать файл. Выберите корректный файл контракта .xlsx. | — |
| `web/contract-import.js:4` | `contractImport.tooLarge` | Dosya 10 MB sınırını aşıyor. | The file exceeds the 10 MB limit. | الملف يتجاوز حد 10 ميغابايت. | Файл превышает лимит 10 МБ. | — |
| `web/contract-import.js:4` | `contractImport.noHotelBlock` | Dosyada otel/oda bloğu bulunamadı. | No hotel/room block found in the file. | لم يتم العثور على كتلة فندق/غرفة في الملف. | В файле не найден блок отеля/номера. | — |
| `web/contract-import.js:5` | `contractImport.alreadyUploaded` | Bu dosya daha önce yüklenmiş. | This file was uploaded before. | تم تحميل هذا الملف من قبل. | Этот файл уже загружался. | — |
| `web/contract-import.js:5` | `contractImport.alreadySaved` | Bu önizleme zaten kaydedildi. | This preview is already saved. | تم حفظ هذه المعاينة بالفعل. | Эта предварительная версия уже сохранена. | — |
| `web/contract-import.js:5` | `contractImport.invalidTerms` | İptal ve ödeme koşulları eksik veya geçersiz. | Cancellation and payment terms are missing or invalid. | شروط الإلغاء والدفع مفقودة أو غير صالحة. | Условия отмены и оплаты отсутствуют или неверны. | — |
| `web/contract-import.js:6` | `contractImport.chooseField` | yi seçin. | select {field}. | اختر {field}. | выберите {field}. | — |
| `web/contract-import.js:6` | `contractImport.tooManyNights` | Dosyada çok fazla gece var; dosyayı bölün. | Too many nights in the file; split the file. | عدد الليالي في الملف كبير جدًا؛ قسّم الملف. | Слишком много ночей в файле; разделите файл. | — |
| `web/contract-import.js:6` | `contractImport.chooseFile` | Dosya seçin. | Choose a file. | اختر ملفًا. | Выберите файл. | — |
| `web/contract-import.js:7` | `contractImport.noDoublePrice` | Çift kişilik oda fiyatı yok | No double room price | لا يوجد سعر غرفة مزدوجة | Нет цены за двухместный номер | — |
| `web/contract-import.js:7` | `contractImport.invalidDateRange` | Geçersiz tarih aralığı | Invalid date range | نطاق تاريخ غير صالح | Неверный диапазон дат | — |
| `web/contract-import.js:7` | `contractImport.overlappingPeriods` | Dönemler çakışıyor, sonraki dönem geçerli | Periods overlap, the next period applies | الفترات متداخلة، تُطبّق الفترة التالية | Периоды пересекаются, применяется следующий период | — |
| `web/contract-import.js:7` | `contractImport.currencyUnreadable` | Para birimi okunamadı | Currency could not be read | تعذّرت قراءة العملة | Не удалось прочитать валюту | — |
| `web/contract-import.js:7` | `contractImport.hotelNameUnreadable` | Otel adı okunamadı | Hotel name could not be read | تعذّرت قراءة اسم الفندق | Не удалось прочитать название отеля | — |
| `web/contract-import.js:25` | `contractImport.freeCancelDaysLabel` | Ücretsiz iptal (girişten kaç gün önceye kadar) | Free cancellation (days before check-in) | الإلغاء المجاني (أيام قبل الوصول) | Бесплатная отмена (дней до заезда) | — |
| `web/contract-import.js:26` | `contract.penaltyType` | İptal cezası türü | Cancellation penalty type | نوع غرامة الإلغاء | Тип штрафа за отмену | — |
| `web/contract-import.js:26` | `contract.nights` | Gece | Nights | ليالٍ | Ночей | — |
| `web/contract-import.js:26` | `contract.percent` | Yüzde | Percent | نسبة مئوية | Процент | — |
| `web/contract-import.js:27` | `contract.penaltyValue` | İptal cezası değeri | Cancellation penalty value | قيمة غرامة الإلغاء | Размер штрафа за отмену | — |
| `web/contract-import.js:28` | `contract.noShowType` | No-show cezası türü | No-show penalty type | نوع غرامة عدم الحضور | Тип штрафа за неявку | — |
| `web/contract-import.js:29` | `contract.noShowValue` | No-show cezası değeri | No-show penalty value | قيمة غرامة عدم الحضور | Размер штрафа за неявку | — |
| `web/contract-import.js:30` | `contract.paymentDue` | Ödeme vadesi (girişten kaç gün önce) | Payment due (days before check-in) | استحقاق الدفع (أيام قبل الوصول) | Срок оплаты (дней до заезда) | — |
| `web/contract-import.js:40` | `= dmc.approvals.hotel` | Otel | — | — | — | already translated |
| `web/contract-import.js:40` | `contractImport.region` | Bölge | Region | المنطقة | Регион | — |
| `web/contract-import.js:40` | `contractImport.money` | Para | Money | المال | Деньги | — |
| `web/contract-import.js:40` | `= hotelbeds.rooms` | Oda | — | — | — | already translated |
| `web/contract-import.js:40` | `search.priceRange` | Fiyat aralığı | Price range | نطاق السعر | Диапазон цен | — |
| `web/contract-import.js:40` | `contractImport.warnings` | Uyarılar | Warnings | تحذيرات | Предупреждения | — |
| `web/contract-import.js:43` | `contractImport.selectSuffix` | seç | select | اختر | выбрать | — |
| `web/contract-import.js:50` | `contractImport.warning` | uyarı | warning | تحذير | предупреждение | — |
| `web/contract-import.js:51` | `contractImport.noIssues` | Sorun yok | No problems | لا مشاكل | Проблем нет | — |
| `web/contract-import.js:62` | `contractImport.fileHint` | Sözleşme dosyası (.xlsx, en fazla 10 MB) | Contract file (.xlsx, max 10 MB) | ملف العقد (.xlsx، بحد أقصى 10 ميغابايت) | Файл контракта (.xlsx, до 10 МБ) | — |
| `web/contract-import.js:64` | `common.select` | Seçin | Select | اختر | Выбрать | — |
| `web/contract-import.js:65` | `contractImport.previewNote` | Önce önizleme gösterilir; onaylamadan hiçbir şey kaydedilmez. Fiyatlar çift kişilik oda fiyatıdır. | A preview is shown first; nothing is saved until you approve. Prices are double room prices. | تُعرض معاينة أولًا؛ لا يُحفظ شيء قبل الموافقة. الأسعار أسعار غرفة مزدوجة. | Сначала показывается предварительная версия; ничего не сохраняется без подтверждения. Цены — за двухместный номер. | long |
| `web/contract-import.js:66` | `contractImport.preview` | Önizle | Preview | معاينة | Предпросмотр | — |
| `web/contract-import.js:71` | `contractImport.uploadExcel` | Sözleşme yükle (Excel) | Upload contract (Excel) | تحميل عقد (Excel) | Загрузить контракт (Excel) | — |
| `web/contract-import.js:79` | `contractImport.approveAndSave` | Onayla ve kaydet | Approve and save | الموافقة والحفظ | Подтвердить и сохранить | — |
| `web/contract-import.js:79` | `contractImport.selectHotel` | En az bir otel seçin. | Select at least one hotel. | اختر فندقًا واحدًا على الأقل. | Выберите хотя бы один отель. | — |
| `web/contract-import.js:82` | `contractImport.previewLabel` | Önizleme · | Preview · | المعاينة · | Предпросмотр · | fragment |
| `web/contract-import.js:83` | `contractImport.termsRequired` | İptal ve ödeme koşulları (zorunlu, tüm fiyat planlarına uygulanır) | Cancellation and payment terms (required, apply to all rate plans) | شروط الإلغاء والدفع (مطلوبة، تُطبّق على كل خطط الأسعار) | Условия отмены и оплаты (обязательно, для всех тарифов) | — |
| `web/contract-import.js:90` | `contractImport.newHotelsDraft` | Yeni oteller "taslak" olarak açılır; Oteller ekranından kontrol edip yayına alın. | New hotels open as "draft"; check them on the Hotels screen and publish. | تفتح الفنادق الجديدة كـ "مسودة"؛ راجعها في شاشة الفنادق ثم انشرها. | Новые отели создаются как «черновик»; проверьте их на экране «Отели» и опубликуйте. | — |
| `web/contract-import.js:98` | `= dmc.subagencies.status` | Durum | — | — | — | already translated |
| `web/contract-import.js:98` | `= dmc.approvals.dates` | Tarih | — | — | — | already translated |
| `web/contract-import.js:98` | `contractImport.result` | Sonuç | Result | النتيجة | Результат | — |
| `web/contract-import.js:100` | `contractImport.previewTitle` | Önizleme | Preview | المعاينة | Предпросмотр | — |
| `web/contract-import.js:101` | `contractImport.recentUploads` | Son yüklemeler | Recent uploads | التحميلات الأخيرة | Последние загрузки | — |

## 7. `web/index.html`

`web/index.html` is one long line of markup, so every row cites line 3. Read the row by its key and the element text, not by the line number. Nine shell strings are visible text nodes;
they need a `data-i18n` attribute or a `t()` call at boot before the dictionary can reach them.

| `file:line` | Proposed key | TR (as found) | EN | AR | RU | Flags |
|---|---|---|---|---|---|---|
| `web/index.html:3` | `shell.tabSearch` | Arama | Search | بحث | Поиск | — |
| `web/index.html:3` | `shell.tabBookings` | Rezervasyonlarım | My bookings | حجوزاتي | Мои бронирования | — |
| `web/index.html:3` | `shell.tabVoucherProforma` | Voucher ve proforma | Voucher and proforma | القسيمة والبروفورما | Ваучер и проформа | — |
| `web/index.html:3` | `shell.globalSearch` | Global arama | Global search | بحث شامل | Глобальный поиск | — |
| `web/index.html:3` | `shell.themeView` | Görünüm | View | طريقة العرض | Вид | — |
| `web/index.html:3` | `shell.themeSystem` | Sistemle Aynı | Same as system | مثل النظام | Как в системе | — |
| `web/index.html:3` | `shell.themeLight` | Gündüz | Day | نهاري | День | — |
| `web/index.html:3` | `shell.themeDark` | Gece | Night | ليلي | Ночь | — |
| `web/index.html:5` | `shell.mainMenu` | Ana menü | Main menu | القائمة الرئيسية | Главное меню | — |

## 8. `errText()` in `web/service.js` — code → message, four languages

`web/service.js:3-43` is a 35-code catalogue with no `t()` call at all; `errText()` at `:44` adds three
non-catalogue branches (`403` → "Yetkiniz yok.", a ` Alanlar: ` suffix built from `e.fields`, and a
`"İşlem başarısız: " + code` fallback). The keys below follow the `service.*` rows in §3; three of them
are new because the catalogue string never appears elsewhere in `web/`.

| Code | Proposed key | TR (as found) | EN | AR | RU |
|---|---|---|---|---|---|
| `DISTRIBUTION_RULE_EXISTS` | `distribution.duplicateRule` | Bu satıcı, alıcı ve otel için zaten bir kural var. Mevcut kuralı düzenleyin. | A rule already exists for this seller, buyer and hotel. Edit the existing rule. | توجد قاعدة بالفعل لهذا البائع والمشتري والفندق. عدّل القاعدة الحالية. | Правило для этого продавца, покупателя и отеля уже есть. Измените существующее. |
| `INVALID_DISTRIBUTION_RULE` | `distribution.invalidRule` | Kural bilgileri geçersiz. | Rule information is invalid. | معلومات القاعدة غير صالحة. | Данные правила неверны. |
| `SELLER_MUST_BE_MASTER` | `distribution.sellerMustBeDmc` | Satıcı bir DMC olmalıdır. | Seller must be a DMC. | يجب أن يكون البائع DMC. | Продавец должен быть DMC. |
| `BUYER_MUST_BE_MASTER` | `distribution.buyerMustBeDmc` | Alıcı bir DMC olmalıdır. | Buyer must be a DMC. | يجب أن يكون المشتري DMC. | Покупатель должен быть DMC. |
| `BUYER_MUST_DIFFER_FROM_SELLER` | `distribution.sameDmc` | Satıcı ve alıcı aynı DMC olamaz. | Seller and buyer cannot be the same DMC. | لا يمكن أن يكون البائع والمشتري نفس الـ DMC. | Продавец и покупатель не могут быть одной DMC. |
| `HOTEL_NOT_OWNED_BY_SELLER` | `distribution.hotelNotOwned` | Seçilen otel satıcı DMC'ye ait değil. | The selected hotel does not belong to the seller DMC. | الفندق المختار لا يخص DMC البائعة. | Выбранный отель не принадлежит DMC-продавцу. |
| `INVALID_CREDENTIALS` | `login.invalidCredentials` | E-posta veya şifre hatalı. | E-mail or password is incorrect. | البريد الإلكتروني أو كلمة المرور غير صحيحة. | Неверный e-mail или пароль. |
| `TOO_MANY_LOGIN_ATTEMPTS` | `login.tooManyAttempts` | Çok fazla giriş denemesi. Daha sonra tekrar deneyin. | Too many sign-in attempts. Try again later. | محاولات دخول كثيرة جدًا. حاول لاحقًا. | Слишком много попыток входа. Повторите позже. |
| `NATIONALITY_REQUIRED` | `service.nationalityRequired` (new) | Aile milliyeti gerekli. | Family nationality is required. | جنسية العائلة مطلوبة. | Требуется гражданство семьи. |
| `VALIDATION_FAILED` | `app.invalidRequest` | Gönderilen bilgiler geçersiz. | The submitted information is invalid. | المعلومات المرسلة غير صالحة. | Отправленные данные неверны. |
| `PRICE_CHANGED` | `service.priceChanged` | Fiyat değişti. Yeni arama yapın. | Price changed. Search again. | تغيّر السعر. ابحث مرة أخرى. | Цена изменилась. Выполните поиск снова. |
| `ALLOTMENT_UNAVAILABLE` | `service.allotmentUnavailable` | Kontenjan tükendi. Yeni arama yapın. | Allotment sold out. Search again. | نفدت الحصة. ابحث مرة أخرى. | Квота исчерпана. Выполните поиск снова. |
| `FX_RATE_UNAVAILABLE` | `service.fxUnavailable` | Güncel döviz kuru bulunamadı. | Current exchange rate could not be found. | تعذّر العثور على سعر الصرف الحالي. | Текущий курс обмена не найден. |
| `PAYMENT_CURRENCY_NOT_SUPPORTED` | `service.unsupportedCurrency` | Ödeme para birimi desteklenmiyor. | Payment currency is not supported. | عملة الدفع غير مدعومة. | Валюта платежа не поддерживается. |
| `UNAUTHENTICATED` | `service.unauthenticated` (new) | Oturum sona erdi. | Session expired. | انتهت الجلسة. | Сессия истекла. |
| `INVALID_CURRENT_PASSWORD` | `service.invalidCurrentPassword` | Mevcut şifre hatalı. | Current password is incorrect. | كلمة المرور الحالية غير صحيحة. | Текущий пароль неверен. |
| `PASSWORD_TOO_SHORT` | `service.passwordTooShort` | Şifre en az 12 karakter olmalı. | Password must be at least 12 characters. | يجب أن تكون كلمة المرور 12 حرفًا على الأقل. | Пароль должен содержать не менее 12 символов. |
| `QUOTE_EXPIRED` | `service.quoteExpired` | Teklif süresi doldu. Yeniden arayın. | The offer has expired. Search again. | انتهت صلاحية العرض. ابحث مرة أخرى. | Срок предложения истёк. Выполните поиск снова. |
| `QUOTE_OCCUPANCY_MISMATCH` | `service.guestCountMismatch` | Misafir sayısı arama koşullarıyla eşleşmiyor. | The number of guests does not match the search conditions. | عدد الضيوف لا يطابق شروط البحث. | Число гостей не совпадает с условиями поиска. |
| `QUOTE_NATIONALITY_MISMATCH` | `service.nationalityMismatch` | Ana misafirin milliyeti aile milliyetiyle eşleşmiyor. | The lead guest's nationality does not match the family nationality. | جنسية الضيف الرئيسي لا تطابق جنسية العائلة. | Гражданство основного гостя не совпадает с гражданством семьи. |
| `CANCEL_NOT_ALLOWED` | `service.cancelNotAllowed` | Bu rezervasyon iptal edilemez. | This booking cannot be cancelled. | لا يمكن إلغاء هذا الحجز. | Это бронирование нельзя отменить. |
| `INVALID_STATUS_TRANSITION` | `service.statusChangeNotAllowed` | Bu durum değişikliği yapılamaz. | This status change is not allowed. | هذا التغيير في الحالة غير مسموح. | Это изменение статуса не разрешено. |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | `service.voucherApprovedOnly` | Voucher yalnızca onaylı rezervasyonda alınabilir. | A voucher can only be issued for an approved booking. | يمكن إصدار القسيمة لحجز موافق عليه فقط. | Ваучер можно получить только для подтверждённого бронирования. |
| `PRODUCT_NOT_PUBLISHED` | `service.productNotAvailable` | Bu ürün acentenize açık değil. | This product is not open to your agency. | هذا المنتج غير متاح لوكالتك. | Этот продукт недоступен вашему агентству. |
| `BOOKING_NOT_FOUND` | `service.bookingNotFound` | Rezervasyon bulunamadı. | Booking not found. | الحجز غير موجود. | Бронирование не найдено. |
| `IDEMPOTENCY_KEY_REQUIRED` | `service.idempotencyKeyMissing` | İşlem anahtarı eksik. | Transaction key is missing. | مفتاح العملية مفقود. | Ключ операции отсутствует. |
| `INVALID_QUOTE` | `service.invalidQuote` | Teklif geçersiz. | The offer is invalid. | العرض غير صالح. | Предложение недействительно. |
| `OCCUPANCY_EXCEEDS_CAPACITY` | `service.occupancyExceeded` | Oda kapasitesi aşıldı. | Room capacity exceeded. | تم تجاوز سعة الغرفة. | Превышена вместимость номера. |
| `ONE_NATIONALITY_PER_FAMILY` | `service.singleNationalityRequired` | Aile için tek milliyet girilmelidir. | One nationality must be entered for the family. | يجب إدخال جنسية واحدة للعائلة. | Для семьи нужно указать одно гражданство. |
| `CONTRACT_NOT_AVAILABLE` | `service.contractExpired` | Kontrat artık geçerli değil. | The contract is no longer valid. | العقد لم يعد صالحًا. | Контракт больше не действителен. |
| `NATIONALITY_NOT_ELIGIBLE` | `service.familyNationalityNotAllowed` | Aile milliyeti bu kontrata uygun değil. | The family nationality is not allowed by this contract. | جنسية العائلة غير مسموح بها في هذا العقد. | Гражданство семьи не допускается этим контрактом. |
| `ALLOTMENT_BELOW_RESERVED` | `service.allotmentBelowReserved` | Kontenjan mevcut rezervasyonlardan düşük olamaz. | Allotment cannot be lower than existing bookings. | لا يمكن أن تكون الحصة أقل من الحجوزات القائمة. | Квота не может быть меньше существующих бронирований. |
| `INVALID_PUBLICATION` | `service.invalidPublication` | Yayın bilgileri geçersiz. | Publication information is invalid. | معلومات المنشور غير صالحة. | Данные публикации неверны. |
| `INVALID_ROOM` | `service.invalidRoom` | Oda bilgileri geçersiz. | Room information is invalid. | معلومات الغرفة غير صالحة. | Данные номера неверны. |
| `INVALID_RATE_PLAN` | `service.invalidRatePlan` | Fiyat planı bilgileri geçersiz. | Rate plan information is invalid. | معلومات خطة الأسعار غير صالحة. | Данные тарифа неверны. |

Non-catalogue branches of `errText()`:

| Branch | Proposed key | TR (as found) | EN | AR | RU |
|---|---|---|---|---|---|
| `e.status === 403` | `service.forbidden` (new) | Yetkiniz yok. | You do not have permission. | ليس لديك صلاحية. | Недостаточно прав. |
| `e.fields` prefix | `service.fieldsPrefix` (new) | ` Alanlar: ` | ` Fields: ` | ` الحقول: ` | ` Поля: ` |
| fallback | `service.requestFailed` | İşlem başarısız: | Request failed: | فشل الطلب: | Запрос не выполнен: |
| fallback, no code | `service.unknownError` | Bilinmeyen hata | Unknown error | خطأ غير معروف | Неизвестная ошибка |

Note: the fallback concatenates `"İşlem başarısız: " + code`; in AR/RU that reads backwards for the code.
Prefer `fmt("service.requestFailed", { code })` once the helper exists.

## 9. `department.*` — 14 keys, and the reason they do not work today

`navLabel(id, fallback)` (`web/app.js:664`) prepends `nav.` to whatever it receives, and the two call
sites already pass `"department." + id` (`:690`, `:695`, `:741`). The lookup therefore asks for
`nav.department.<id>`, which exists in no language, so every menu group renders the English literal from
`operatorDepartments` / `dmcDepartments` (`web/app.js:127-152`). Adding keys alone does not fix it; the
call sites must pass the bare id or the prefix logic must change. Both are `web/` work (Claude-PC lane).

| id | Proposed key | EN (current) | TR | AR | RU |
|---|---|---|---|---|---|
| `dashboard` | `department.dashboard` | Panel / Dashboard | Panel | لوحة التحكم | Панель |
| `management` | `department.management` | Management | Yönetim | الإدارة | Управление |
| `reservations` | `department.reservations` | Reservations | Rezervasyonlar | الحجوزات | Бронирования |
| `product-contracts` | `department.productContracts` | Product & Contracts | Ürün ve Sözleşmeler | المنتجات والعقود | Продукты и контракты |
| `distribution-pricing` | `department.distributionPricing` | Distribution & Pricing | Dağıtım ve Fiyatlama | التوزيع والتسعير | Дистрибуция и цены |
| `finance` | `department.finance` | Finance | Finans | المالية | Финансы |
| `commercial` | `department.commercial` | Commercial | Ticari | التجاري | Коммерция |
| `operations` | `department.operations` | Operations | Operasyon | العمليات | Операции |
| `soon-flight` | `department.flight` | Flight | Uçuş | الطيران | Авиабилеты |
| `integrations` | `department.integrations` | Integrations | Entegrasyonlar | التكاملات | Интеграции |
| `reports` | `department.reports` | Reports | Raporlar | التقارير | Отчёты |
| `soon-hr` | `department.hr` | HR | İnsan Kaynakları | الموارد البشرية | Кадры |
| `my-products` | `department.myProducts` | My Products | Ürünlerim | منتجاتي | Мои продукты |
| `dmc-subagencies` | `department.dmcSubagencies` | My Sub-agencies | Alt Acentelerim | وكالاتي الفرعية | Мои субагентства |

The operator array has 12 entries and the DMC array 8; **14 distinct ids** remain after the overlap
(`dashboard`, `management`, `reservations`, `operations`, `finance`, `reports` appear in both). Only these 14
keys are needed.

Two side notes on the same arrays:

- `dashboard` is special-cased (`web/app.js:689`) only for the operator role, so the DMC panel keeps the
  literal `Dashboard`. Give both roles the same key.
- The arrays carry English literals (`Management`, `Reservations`, `Flight`), so today's operator menu is
  English in every language. Moving the label to `department.*` is what makes TR/AR/RU possible.

## 10. Hard-coded text the literal scanner cannot see

Three cases need a manual pass in the same PR that applies this table:

1. **Weekday abbreviations.** `web/app.js:1542` builds the calendar header from
   `["Pt","Sa","Ça","Pe","Cu","Ct","Pz"]`. They are Turkish abbreviations inside an array, so a string
   scan finds only `Ça` (the others have no Turkish letter). Key: `calendar.weekday.short`, one value per
   language, seven tokens, in that order (Mon→Sun). Values are in §3 under `web/app.js` templates.
2. **Static markup in `web/index.html`.** Nine strings sit inside `<button>`/`<option>`/`<label>` text
   nodes (§7). They cannot be read with a dictionary lookup unless each node gets a `data-i18n` attribute
   or an explicit `t()` call at boot.
3. **`document.title` and `aria-label` values.** They are not in this pass because the base ships none
   with Turkish text; keep it that way when the shell is reworked.

Two more places to check while applying, both outside `web/` and therefore **not** this task: the
`errText()` message for `403` is also produced server-side in some routes (`server/`), and the PDF
documents use `server/documents-i18n.ts`, which is a separate dictionary (see `docs/analysis/VOUCHER-I18N.md`, PR #834).

## 11. Applying this table (order and guardrails)

1. Add the keys to all four blocks of `web/i18n.js` in the same order; `equalKeys()` is asserted by
   `tests/e2e/ai-center-grid.e2e.mjs:53-54`, so a partial block fails that test.
2. Fix `navLabel()` first, then add `department.*`. A key alone leaves the menu English.
3. Add an interpolation helper (`fmt(key, vars)`) before any row flagged `interp` ships; `t()` is a flat
   lookup with no placeholder support today.
4. Do not localise money or dates here: `server/` sends them pre-formatted (see
   `docs/analysis/I18N_R1_strings.md` (PR #742), §"money strings arrive pre-formatted").
5. For Arabic, wrap the shell in `dir="rtl"` and replace physical `left`/`right` with logical
   `inset-inline-*`; `web/styles.css` currently has 2 physical properties and 0 logical ones.
6. Re-run `tests/e2e/ui-shots.e2e.mjs` for the four languages: it writes one screenshot set per language
   and is the only visual guard this table has.

## 12. What is still missing after this table

- **Plural forms.** Every count string ("X gece", "X yetişkin", "X oda") uses one form. Arabic has six
  plural categories and Russian three; a flat key cannot express them. This needs a decision from the
  owner: either `Intl.PluralRules` in `t()` or wording that avoids the count ("Nights: 3").
- **A `department.*` order change.** The operator menu order still differs from §S1.2 of the DMC panel
  spec in three positions (see `docs/analysis/S1-DEPT-GAP.md` §S1-010, PR #727). That is a spec decision, not a
  translation, and `tests/e2e/department-menu.e2e.mjs:20-24` asserts the current order.
- **Server-side text.** Voucher/proforma PDFs and reminder mails are separate dictionaries; they are not
  covered here (see `docs/analysis/VOUCHER-I18N.md`, PR #834, and `docs/analysis/MAIL-I18N.md`, PR #843).

## 13. Re-anchor at `a924b722` (2026-11-26, after #714 merged)

PR #714 (UI-R1 hotel search) rewrote the search screen. Between `a39becf4` and `a924b722` it changed
`web/app.js` by 200 lines and grew the dictionary from 285 to 323 keys per language (the 38 `hs.*`
keys of #736), so the `web/app.js:NNN` cells of this table no longer named the string they list.

**What was done.** Every row was re-anchored at `a924b722`: 270 line cells changed. A row is matched
by its own Turkish literal when that literal now occurs on exactly one line (284 rows). When it occurs
on several lines the old line content is mapped first and the nearest surviving hit is taken (79 rows).
Rows that are runtime-assembled fragments or arrays (22 rows) are mapped by old line content only.

**Rows whose string is no longer hard-coded** (cells marked `(stale)`):

| Rows | State | Meaning for the UI task |
|---|---|---|
| 14 | now keyed | the literal is already a value in `web/i18n.js` at `a924b722`; the row needs wiring, not translation |
| 2 | replaced | #714 introduced keys with different wording: `search.hotelFilterHint` is now `hs.location` (label "Lokasyon / otel adı") plus `hs.locationHint` (hint "Sonuçlarda filtrelenir"), and `search.maxTotalPrice` is `hs.maxPrice` ("Azami fiyat") |
| 4 | rewritten | the fragment is gone from `web/app.js`; the surrounding code was replaced, so the cited line cannot be verified. Search the string before applying the row |

Keyed: `search.searchHotels`, `search.stayRange`, `search.roomRules`, `search.singleNationality`,
`search.failed`, `search.hotelSearch`, `search.familyNationality`, `search.hotelLocation`,
`search.sortPriceAsc`, `search.sortPriceDesc`, `search.sorting`, `common.showMore`,
`search.noResults`, `offer.detail`. Rewritten: `search.availabilityQuerying`, `offer.roomLabel`,
`offer.nightsSuffix`, `offer.payment`.

**Totals after the deltas.** 363 of the 405 rows are still hard-coded literals at `a924b722`.
14 rows move from "needs a new key" to "already keyed" and 6 rows (2 replaced + 4 rewritten) leave the
table, so the working set is **361 - 14 - 6 = 341 new keys** and **44 + 14 = 58 already keyed**.
The 44 already-keyed rows of section 2 were not re-checked one by one; they are unaffected by #714
unless their string moved, and the line cells above now point at the current line.

**Method caveat.** Line cells are correct for string lookup, not proof that the surrounding code is
unchanged. #714 also rewrote the search *layout*, so a row that still resolves can sit in a control
whose behaviour changed. Re-read the code before applying a row.
