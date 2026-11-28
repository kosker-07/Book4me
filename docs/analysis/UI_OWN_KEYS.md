# UI_OWN_KEYS — sahiplik ve envanter ekranlarının 4 dilli metin denetimi

İş: #1270 · Şerit: docs only · Kapsam: yalnız PR #1119 (`ui/claude-pc-own-1`) ve PR #1197
(`ui/claude-pc-inv-1`) i18n farkı. Taban: `ae098cda`. Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
(S1.26 = satır 349, test ID satırı 353; S1.30 bölüm 2b PR #1244'te, satır 412-421, ID satırı 425).

## 1. Yöntem

1. `web/i18n.js` iki PR'ın **kendi `base.sha`'sına** karşı okundu, depo tabanına karşı değil (ikisi de
   yığılmış UI dalı): #1119 `1883a821` vs `1fba052f`, #1197 `eae79e18` vs `48ee89b2`.
2. Sözlükler node ile import edildi, anahtar kümeleri karşılaştırıldı: #1119 **10**, #1197 **73** anahtar
   ekliyor, **hiçbir anahtar silinmiyor**. Dört dilde anahtar sayıları eşit (#1119: 1159 > 1169;
   #1197: 1352 > 1425 anahtar/dil).
3. Metinler sözlükten **kopyalanmadı, üretildi**: aşağıdaki tablolar `web/i18n.js` blob'undan betikle
   yazıldı, böylece hiçbir çeviri elle yeniden yazılmadı.
4. Kullanım kontrolü: `own.*` çağrı yerleri `web/app.js` ve `web/contract-import.js` içinde, `inv.*`
   çağrı yerleri `web/inventory.js` içinde arandı; hata metinleri `inv.error.<CODE>` eşlemesiyle
   (`inventory.js:15` `errorText`) doğrulandı.
5. Betik kontrolü: own 10 + inv 73 = 83 anahtar; AR betiksiz 1, RU kirilsiz 2; EN=AR 1, EN=RU 2.

## 2. Anahtar tabloları

### 2.1 `own.*` — 10 anahtar (PR #1119, `ui/claude-pc-own-1` @ `1883a821`)

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `own.owner` | Sahip | Owner | المالك | Владелец | TAM | S1.26:349 / S1-021 |
| `own.ownerOwn` | kendi şirketiniz | your company | شركتك | ваша компания | TAM | S1.26:349 / S1-021 |
| `own.ownerBed4book` | BED4BOOK | BED4BOOK | BED4BOOK | BED4BOOK | MARKA | S1.26:349 / S1-021 |
| `own.market` | BED4BOOK pazarı | BED4BOOK market | سوق BED4BOOK | Рынок BED4BOOK | TAM | S1.26:349 / S1-021 |
| `own.marketOpen` | BED4BOOK'a satışa açık | Open for sale to BED4BOOK | مفتوح للبيع لـ BED4BOOK | Открыто для продажи BED4BOOK | TAM | S1.26:349 / S1-021 |
| `own.marketClosed` | BED4BOOK için kapalı | Deactivated for BED4BOOK | معطّل لـ BED4BOOK | Отключено для BED4BOOK | TAM | S1.26:349 / S1-021 |
| `own.marketNever` | BED4BOOK'a henüz açılmadı | Not opened to BED4BOOK yet | لم يُفتح لـ BED4BOOK بعد | Для BED4BOOK ещё не открыто | TAM | S1.26:349 / S1-021 |
| `own.marketOpenBtn` | BED4BOOK'a aç | Open to BED4BOOK | افتح لـ BED4BOOK | Открыть для BED4BOOK | TAM | S1.26:349 / S1-021 |
| `own.margin` | BED4BOOK marjı (%) | BED4BOOK margin (%) | هامش BED4BOOK (%) | Маржа BED4BOOK (%) | TAM | S1.26:349 / S1-021 |
| `own.ownSubs` | Kendi alt acentelerinize yayınlayın | Publish to your own sub-agencies | انشر لوكالاتك الفرعية | Опубликовать для своих субагентств | TAM | S1.26:349 / S1-021 |

### inv temel + sekmeler

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `inv.title` | Envanter: kontenjan, satışa kapatma ve kampanyalar | Inventory: allotment, stop-sale and offers | المخزون: الحصة وإيقاف البيع والعروض | Инвентарь: квоты, стоп-сейл и спецпредложения | TAM | S1.30 2b (#1244:412-421) |
| `inv.tab.calendar` | Kontenjan & Fiyat | Allotment & price | الحصة والسعر | Квота и цена | TAM | S1.30 2b (#1244:412-421) |
| `inv.tab.stop` | Stop-sale | Stop-sale | إيقاف البيع | Стоп-сейл | KISALTMA | S1.30 2b (#1244:412-421) |
| `inv.tab.spo` | SPO / EB | SPO / EB | العروض الخاصة / الحجز المبكر | SPO / EB | KISALTMA | S1.30 2b (#1244:412-421) |
| `inv.noPlans` | Önce bu otele bir fiyat planı ekleyin. | Add a rate plan to this hotel first. | أضف خطة أسعار لهذا الفندق أولًا. | Сначала добавьте тарифный план отеля. | TAM | S1.30 2b (#1244:412-421) |
| `inv.room` | Oda tipi | Room type | نوع الغرفة | Тип номера | TAM | S1.30 2b (#1244:412-421) |
| `inv.plan` | Fiyat planı | Rate plan | خطة الأسعار | Тарифный план | TAM | S1.30 2b (#1244:412-421) |
| `inv.prev` | Önceki ay | Previous month | الشهر السابق | Предыдущий месяц | TAM | S1.30 2b (#1244:412-421) |
| `inv.next` | Sonraki ay | Next month | الشهر التالي | Следующий месяц | TAM | S1.30 2b (#1244:412-421) |
| `inv.from` | Başlangıç | From | من | С | TAM | S1.30 2b (#1244:412-421) |
| `inv.to` | Bitiş (dahil) | To (inclusive) | إلى (شامل) | По (включительно) | TAM | S1.30 2b (#1244:412-421) |
| `inv.netPrice` | Gecelik net fiyat | Net price per night | السعر الصافي لليلة | Нетто-цена за ночь | TAM | S1.30 2b (#1244:412-421) |
| `inv.allotment` | Kontenjan | Allotment | الحصة | Квота | TAM | S1.30 2b (#1244:412-421) |
| `inv.release` | Release günü | Release days | أيام الإفراج | Дни релиза | TAM | S1.30 2b (#1244:412-421) |
| `inv.minStay` | Minimum konaklama | Minimum stay | الحد الأدنى للإقامة | Минимальный срок | TAM | S1.30 2b (#1244:412-421) |
| `inv.notCarried` | Release günü ve minimum konaklama fiyat API'sinde henüz yok; soluk gösterilir ve kaydedilmez. | Release days and minimum stay are not carried by the price API yet, so they are shown muted and are not saved. | أيام الإفراج والحد الأدنى للإقامة غير مدعومة في واجهة الأسعار بعد، لذلك تظهر باهتة ولا تُحفظ. | Дни релиза и минимальный срок пока не поддерживаются API цен: поля неактивны и не сохраняются. | TAM | S1.30 2b (#1244:412-421) |
| `inv.save` | Aralığı kaydet | Save range | حفظ الفترة | Сохранить период | TAM | S1.30 2b (#1244:412-421) |
| `inv.saved` | Kaydedildi. | Saved. | تم الحفظ. | Сохранено. | TAM | S1.30 2b (#1244:412-421) |
| `inv.loading` | Yükleniyor… | Loading… | جارٍ التحميل… | Загрузка… | TAM | S1.30 2b (#1244:412-421) |
| `inv.noData` | veri yok | no data | لا بيانات | нет данных | TAM | S1.30 2b (#1244:412-421) |
| `inv.allotShort` | Kont. | Allot. | حصة | Квота | TAM | S1.30 2b (#1244:412-421) |
| `inv.soldShort` | Satılan | Sold | مباع | Продано | TAM | S1.30 2b (#1244:412-421) |
| `inv.leftShort` | Kalan | Left | متبقٍ | Осталось | TAM | S1.30 2b (#1244:412-421) |
| `inv.allRooms` | Tüm odalar | All rooms | كل الغرف | Все номера | TAM | S1.30 2b (#1244:412-421) |
| `inv.confirm` | Onayla | Confirm | تأكيد | Подтвердить | TAM | S1.30 2b (#1244:412-421) |
| `inv.cancel` | Vazgeç | Cancel | إلغاء | Отмена | TAM | S1.30 2b (#1244:412-421) |

### inv takvim / kontenjan

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `inv.noPlans` | Önce bu otele bir fiyat planı ekleyin. | Add a rate plan to this hotel first. | أضف خطة أسعار لهذا الفندق أولًا. | Сначала добавьте тарифный план отеля. | TAM | S1.30 2b (#1244:412-421) |
| `inv.room` | Oda tipi | Room type | نوع الغرفة | Тип номера | TAM | S1.30 2b (#1244:412-421) |
| `inv.plan` | Fiyat planı | Rate plan | خطة الأسعار | Тарифный план | TAM | S1.30 2b (#1244:412-421) |
| `inv.prev` | Önceki ay | Previous month | الشهر السابق | Предыдущий месяц | TAM | S1.30 2b (#1244:412-421) |
| `inv.next` | Sonraki ay | Next month | الشهر التالي | Следующий месяц | TAM | S1.30 2b (#1244:412-421) |
| `inv.from` | Başlangıç | From | من | С | TAM | S1.30 2b (#1244:412-421) |
| `inv.to` | Bitiş (dahil) | To (inclusive) | إلى (شامل) | По (включительно) | TAM | S1.30 2b (#1244:412-421) |
| `inv.netPrice` | Gecelik net fiyat | Net price per night | السعر الصافي لليلة | Нетто-цена за ночь | TAM | S1.30 2b (#1244:412-421) |
| `inv.allotment` | Kontenjan | Allotment | الحصة | Квота | TAM | S1.30 2b (#1244:412-421) |
| `inv.release` | Release günü | Release days | أيام الإفراج | Дни релиза | TAM | S1.30 2b (#1244:412-421) |
| `inv.minStay` | Minimum konaklama | Minimum stay | الحد الأدنى للإقامة | Минимальный срок | TAM | S1.30 2b (#1244:412-421) |
| `inv.notCarried` | Release günü ve minimum konaklama fiyat API'sinde henüz yok; soluk gösterilir ve kaydedilmez. | Release days and minimum stay are not carried by the price API yet, so they are shown muted and are not saved. | أيام الإفراج والحد الأدنى للإقامة غير مدعومة في واجهة الأسعار بعد، لذلك تظهر باهتة ولا تُحفظ. | Дни релиза и минимальный срок пока не поддерживаются API цен: поля неактивны и не сохраняются. | TAM | S1.30 2b (#1244:412-421) |
| `inv.save` | Aralığı kaydet | Save range | حفظ الفترة | Сохранить период | TAM | S1.30 2b (#1244:412-421) |
| `inv.saved` | Kaydedildi. | Saved. | تم الحفظ. | Сохранено. | TAM | S1.30 2b (#1244:412-421) |
| `inv.loading` | Yükleniyor… | Loading… | جارٍ التحميل… | Загрузка… | TAM | S1.30 2b (#1244:412-421) |
| `inv.noData` | veri yok | no data | لا بيانات | нет данных | TAM | S1.30 2b (#1244:412-421) |
| `inv.allotShort` | Kont. | Allot. | حصة | Квота | TAM | S1.30 2b (#1244:412-421) |
| `inv.soldShort` | Satılan | Sold | مباع | Продано | TAM | S1.30 2b (#1244:412-421) |
| `inv.leftShort` | Kalan | Left | متبقٍ | Осталось | TAM | S1.30 2b (#1244:412-421) |
| `inv.allRooms` | Tüm odalar | All rooms | كل الغرف | Все номера | TAM | S1.30 2b (#1244:412-421) |
| `inv.confirm` | Onayla | Confirm | تأكيد | Подтвердить | TAM | S1.30 2b (#1244:412-421) |
| `inv.cancel` | Vazgeç | Cancel | إلغاء | Отмена | TAM | S1.30 2b (#1244:412-421) |

### inv stop-sale

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `inv.stop.notConnected` | Stop-sale henüz bağlı değil (#292 ile gelecek). | Stop-sale is not connected yet (it arrives with #292). | إيقاف البيع غير متصل بعد (يصل مع #292). | Стоп-сейл ещё не подключён (появится с #292). | BAYAT | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.rooms` | Oda tipleri | Room types | أنواع الغرف | Типы номеров | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.reason` | Neden | Reason | السبب | Причина | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.create` | Bu geceleri kapat | Close these nights | إغلاق هذه الليالي | Закрыть эти ночи | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.active` | Aktif stop-sale'ler | Active stop-sales | إيقافات البيع النشطة | Действующие стоп-сейлы | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.none` | Aktif stop-sale yok. | No active stop-sale. | لا يوجد إيقاف بيع نشط. | Нет действующих стоп-сейлов. | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.lift` | Kaldır | Lift | رفع | Снять | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.lifted` | Stop-sale kaldırıldı. | Stop-sale lifted. | تم رفع إيقاف البيع. | Стоп-сейл снят. | TAM | S1.30 2b kalem 3 / S1-346 |
| `inv.stop.created` | Stop-sale oluşturuldu. | Stop-sale created. | تم إنشاء إيقاف البيع. | Стоп-сейл создан. | TAM | S1.30 2b kalem 3 / S1-346 |

### inv SPO / EB

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `inv.spo.type` | Kampanya türü | Offer type | نوع العرض | Тип предложения | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.type.early_booking` | Erken rezervasyon | Early booking | حجز مبكر | Раннее бронирование | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.type.last_minute` | Son dakika | Last minute | اللحظة الأخيرة | Горящее | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.type.long_stay` | Uzun konaklama | Long stay | إقامة طويلة | Длительное проживание | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.type.honeymoon` | Balayı | Honeymoon | شهر العسل | Медовый месяц | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.type.discount` | Özel teklif (SPO) | Special offer (SPO) | عرض خاص (SPO) | Спецпредложение (SPO) | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.pct` | İndirim % | Discount % | الخصم % | Скидка % | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.amount` | İndirim tutarı | Discount amount | مبلغ الخصم | Сумма скидки | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.minNights` | Minimum gece | Minimum nights | الحد الأدنى للّيالي | Минимум ночей | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.saleFrom` | Rezervasyon penceresi başı | Booking window from | بداية فترة الحجز | Начало периода бронирования | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.saleTo` | Rezervasyon penceresi sonu | Booking window to | نهاية فترة الحجز | Конец периода бронирования | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.stayFrom` | Konaklama penceresi başı | Stay window from | بداية فترة الإقامة | Начало периода проживания | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.stayTo` | Konaklama penceresi sonu | Stay window to | نهاية فترة الإقامة | Конец периода проживания | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.rooms` | Odalar | Rooms | الغرف | Номера | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.combinable` | Diğer kampanyalarla birleşebilir | Combinable with other offers | قابل للدمج مع عروض أخرى | Сочетается с другими предложениями | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.active` | Aktif | Active | نشط | Активно | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.notCarried` | API yalnızca yüzde taşır: tutar, birleşebilirlik ve fiyat planı seçimi soluktur, kaydedilmez. | The API carries a percentage only: amount, combinable and rate-plan choice are muted and not saved. | الواجهة تدعم النسبة المئوية فقط: المبلغ والدمج واختيار الخطة باهتة ولا تُحفظ. | API принимает только процент: сумма, сочетаемость и выбор тарифа неактивны и не сохраняются. | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.create` | Kampanya oluştur | Create offer | إنشاء العرض | Создать предложение | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.list` | Kampanyalar | Offers | العروض | Предложения | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.none` | Henüz kampanya yok. | No offers yet. | لا توجد عروض بعد. | Предложений пока нет. | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.sale` | rezervasyon | booking | الحجز | бронь | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.stay` | konaklama | stay | الإقامة | проживание | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.on` | aktif | active | نشط | активно | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.off` | pasif | passive | غير نشط | выключено | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.turnOn` | Aktif yap | Activate | تفعيل | Включить | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.turnOff` | Pasif yap | Make passive | تعطيل | Выключить | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.created` | Kampanya oluşturuldu. | Offer created. | تم إنشاء العرض. | Предложение создано. | TAM | S1.30 2b kalem 2 / S1-345 |
| `inv.spo.after863` | Aramada #863'ten sonra uygulanır. | Applies in search after #863. | يُطبَّق في البحث بعد #863. | Применяется в поиске после #863. | SIZINTI | S1.30 2b kalem 2 / S1-345 |

### inv hata kodları

| anahtar | TR | EN | AR | RU | durum | spec |
| --- | --- | --- | --- | --- | --- | --- |

| `inv.error.generic` | İşlem başarısız. Değerleri kontrol edip tekrar deneyin. | The action failed. Check the values and try again. | فشلت العملية. تحقق من القيم وحاول مرة أخرى. | Не удалось выполнить действие. Проверьте значения и повторите. | TAM | S1.30 2b kalem 4 |
| `inv.error.ALLOTMENT_BELOW_RESERVED` | Kontenjan, rezerve edilmiş gecelerden düşük olamaz. | The allotment cannot be lower than the nights already reserved. | لا يمكن أن تقل الحصة عن الليالي المحجوزة. | Квота не может быть меньше уже забронированных ночей. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_DATE_RANGE` | Tarih aralığı geçersiz. | The date range is not valid. | نطاق التاريخ غير صالح. | Неверный диапазон дат. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_ALLOTMENT` | Kontenjan 0 ile 10000 arasında tam sayı olmalı. | The allotment must be a whole number from 0 to 10000. | يجب أن تكون الحصة عددًا صحيحًا بين 0 و10000. | Квота — целое число от 0 до 10000. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_PRICE` | Fiyat bu para birimi için geçersiz. | The price is not valid for this currency. | السعر غير صالح لهذه العملة. | Цена недопустима для этой валюты. | TAM | S1.30 2b kalem 4 |
| `inv.error.STOP_SALE_REASON_REQUIRED` | Stop-sale için bir neden yazın. | Write a reason for the stop-sale. | اكتب سببًا لإيقاف البيع. | Укажите причину стоп-сейла. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_ROOM` | En az bir geçerli oda seçin. | Choose at least one valid room. | اختر غرفة صالحة واحدة على الأقل. | Выберите хотя бы один номер. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_SPECIAL_OFFER` | Kampanya değerleri geçersiz. | The offer values are not valid. | قيم العرض غير صالحة. | Недопустимые значения предложения. | TAM | S1.30 2b kalem 4 |
| `inv.error.INVALID_SPECIAL_OFFER_ROOMS` | Odalardan biri bu otele ait değil. | One of the rooms does not belong to this hotel. | إحدى الغرف لا تنتمي لهذا الفندق. | Один из номеров не относится к этому отелю. | TAM | S1.30 2b kalem 4 |
| `inv.error.NOT_FOUND` | Bulunamadı. | Not found. | غير موجود. | Не найдено. | TAM | S1.30 2b kalem 4 |

## 3. Bulgular

### B1 — BAYAT metin: stop-sale "henüz bağlı değil" diyor, oysa tabanda bağlı

`inv.stop.notConnected` dört dilde "#292 ile gelecek" diyor. #292 **bugün 13:25Z'de birleşti** ve taban `ae098cda`
üç yolu da taşıyor: `server/admin-routes.ts:580` POST, `:605` GET, `:612` DELETE
`/api/admin/hotels/:id/stop-sales`, tablo `server/migrations/084_hotel_stop_sales.sql`.
`web/inventory.js` de bu yolları çağırıyor (`:100`, `:125`, `:137`).

Sonuç: DMC panelinde çalışan bir özellik "henüz yok" diye yazılıyor. Üstelik aynı metin 404/405
yakalayıcısında da kullanılıyor (`inventory.js:101`); oysa yabancı otel de **404** dönüyor
(`inventory.js:3` yorumu). Yani "özellik yok" ile "yetkin yok" ekranda aynı cümleye düşüyor.

Öneri: metni "Stop-sale bu otel için kullanılamıyor." gibi sahiplik/yetki diline çevir, veya 404'ü
"bulunamadı/erişim yok", 405'i "bağlı değil" olarak ayır. Metin değişikliği `web/` işidir; bu doküman
yalnız kaydı tutar (şerit kuralı: `web/` mantığına dokunulmaz).

### B2 — SIZINTI: kullanıcı metninde PR numarası

`inv.spo.after863` = "Applies in search after #863." (#863 açık bir PR). Kullanıcıya dahili takip
numarası gösterilir; PR birleşince metin de yanlış kalır (uygulanmaya başlar ama "sonra" demeye devam eder).
Öneri: PR numarasını kaldır, gerekiyorsa "arama sonuçlarına yansır" gibi davranış diline çevir.
Aynı sınıf: `inv.stop.notConnected` içindeki "#292".

### B3 — Kısaltma korunmuş iki etiket (kusur değil, karar)

`inv.tab.spo` RU'da `SPO / EB` kalıyor, oysa aynı ekranın gövde metinleri RU'da açılıyor
(`inv.spo.type.discount` = "Спецпредложение (SPO)"). Sekme şeridinde yer darsa kısaltma kabul edilebilir;
karar verilirse AR/RU tam karşılık yazılmalı (`العروض الخاصة / الحجز المبكر` zaten var).
`inv.tab.stop` TR/EN aynı ("Stop-sale") — Türkçede yerleşik sektör terimi, kusur değil.

### B4 — Sahip seçici yok: S1.26 kalem 1-3 sağlanıyor

`own.owner` + `own.ownerOwn` / `own.ownerBed4book` yalnız **salt-okunur metin** olarak basılıyor:
`web/app.js:2862` `node("p", ...)`, `web/contract-import.js:65` `owner-readonly` testid'i. Hiçbir yerde
sahip `<select>`/girdisi yok; operatör yüklemesinde sahip BED4BOOK, DMC yüklemesinde DMC'nin kendisi
yazılıyor (S1-250/S1-251 metinleriyle uyumlu, bkz. `PILOT_PROD.md` S221-S223).

### B5 — Departman adı ve ajan adları: kapsam dışı

Bu iki PR menüye yeni girdi eklemiyor (`git diff` `nav.`/`soon-` satırlarında değişiklik yok), bu yüzden
S1.30 §2 "Ürün" departman etiketi bu farkta denetlenecek metin üretmiyor. `4ATLAS`…`4CARE` biçimli ajan
adı da yok (iki dosyada 0 eşleşme). Menü etiketi işi ayrı bir PR'a aittir.

### B6 — Hata kodları eksiksiz eşleniyor

`inventory.js:15` `errorText` = `tr("inv.error." + code(e), t("inv.error.generic"))`. Eklenen 10 kod
sunucunun döndürdüğü adlarla birebir: `ALLOTMENT_BELOW_RESERVED`, `INVALID_DATE_RANGE`,
`INVALID_ALLOTMENT`, `INVALID_PRICE`, `STOP_SALE_REASON_REQUIRED`, `INVALID_ROOM`,
`INVALID_SPECIAL_OFFER`, `INVALID_SPECIAL_OFFER_ROOMS`, `NOT_FOUND`, `generic`. Bilinmeyen kod
`generic`'e düşüyor, ham kod ekrana basılmıyor — doğru davranış.

### B7 — "Taşınmayan alan" uyarıları dürüst

`inv.notCarried` (release günü + minimum konaklama) ve `inv.spo.notCarried` (tutar, birleştirilebilirlik,
fiyat planı) dört dilde de alanın API'de olmadığını söylüyor ve alanı soluk gösteriyor. Bu, #1175'in
"ekran vaat etmiyor" ölçütüne uyar; kusur yok.

## 4. Özet

| Durum | Adet | Anahtarlar |
| --- | --- | --- |
| TAM (dört dilde çevrildi) | 78 | kalan tüm anahtarlar |
| MARKA (çevrilmez, doğru) | 1 | `own.ownerBed4book` |
| KISALTMA (karar bekliyor) | 2 | `inv.tab.stop`, `inv.tab.spo` |
| BAYAT (düzeltilmeli) | 1 | `inv.stop.notConnected` |
| SIZINTI (PR numarası) | 1 | `inv.spo.after863` |

Toplam 83 anahtar. **İki gerçek kusur** (B1, B2) ve **bir karar** (B3) var; üçü de `web/` metin işidir,
sunucu değişikliği gerektirmez. Bulgular Claude-PC şeridine (#898/#1185) taşınmalıdır.
