# TRF-I18N - TR / EN / AR / RU strings for transfer contract, sale and operations (S1.27)

**Task:** #915 (SERHAT lane, docs only). **Branch:** `docs/trf-i18n`.
**Base:** `claude/clever-thompson-awnwcc` @ `40e3fecb`.
**Feeds:** Claude-PC #905 UI-TRF-1 (transfer sale screen), #906 UI-TRF-2 (transfer operations panel);
server #903 TRF-SALE-1 (Jarvis-D) and #904 TRF-OPS-1 (Jarvis-L).

**Spec:** S1.23 transfer contract upload (line 320, IDs S1-200..S1-203) and S1.27 transfer sale and
operations (line 363, IDs S1-260..S1-269) in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
at base `40e3fecb`. Supporting clauses: S1.4 credit chain (line 81), S1.5 DMC contract (line 92),
S1.9 operations and finance details (line 126), S1.16 packages search tab (line 195), S1.2 menu
(line 16). These line numbers are correct at `40e3fecb`; re-check them before trusting them after a
base move.

**Scope:** a key table only. This PR does not touch `web/i18n.js`; Claude-PC adds the keys with the
screens. No spec file is edited here. A proposed spec line, if needed, goes on the issue, not in
this file.

---

## 1. What exists today (checked at `40e3fecb`)

`web/i18n.js` has **285 keys in each of en / tr / ar / ru**, and the four key sets are identical.
The families are `dmc 37, dmcContract 17, intervention 7, globalSearch 5, booking 29, nav 12,
queryLog 31, dashboard 8, ai 44, integrations 21, hotelbeds 34, hotel 4, columns 12, login 6, top 6,
search 12`.

There is **no `trf.*` family and no `transfer.*` family**: `grep -c '"trf\.' web/i18n.js` returns 0.
The word "transfer" has **four** raw matches in the file, and they are the same single key once per
language (`grep -in transfer web/i18n.js` -> lines 192, 452, 712, 999, all `integrations.transfer`).
So exactly one existing key carries the word, and it is not a working screen label. The three rows
below are the keys a reader might mistake for transfer keys:

| existing key | value (EN) | what it is |
| --- | --- | --- |
| `integrations.transfer` | Transfer | connection kind in the integrations list |
| `nav.contract-import` | Upload contract | hotel contract upload; transfer import has no nav entry yet |
| `dmcContract.*` (17 keys) | DMC contract | the DMC signing screen, not a transfer contract |

So this table is almost entirely **new** keys. Where an existing key already covers a cell, the
status column names it so Claude-PC reuses instead of duplicating.

The legacy wording of the transfer screens (this is the source of the TR column where a phrase
already exists in product use) lives in:

- `src/ui/v-sales.js:36` `VS.transfers` - sale tab: from / to, date, pax, one-way / return, result
  card (vehicle + capacity), "no vehicle for this route" message, `openTf` guard.
- `src/ui/v-ops.js:6` `VO.transfers` - operations: route price list, vehicle columns per capacity,
  cancellation condition select, "edit" / "delete".
- `src/readers/xlparse.js:33` `xTransfer` - the Excel transfer sheet: airport >> zone rows,
  `N-N PAX` band, price, currency, `RETURN` section.
- `docs/analysis/TR1_transfer_loading.md` - the transfer loading analysis.
- Vehicle capacity table `src/core/util.js:4` `U.VEH` (Sedan 3, VIP 6, Minivan 7, Minibus 15,
  Midibus 27, Bus 46); cancellation terms `src/domain/product.js:8` `PD.CXO` (non-refundable .. 30
  days before).

**Table format:** the same shape as `docs/analysis/OPS-I18N.md` (PR #895): one table per screen
group, one row per key, seven columns `area | key | TR | EN | AR | RU | status`. The status cell is
`NEW` or `reuse <key>`.

### 1.1 The Transfer tab already exists as a placeholder in `web/app.js`

There is a compact Transfer tab on base today, so Table B is not starting from nothing. The base
markup (`web/app.js:1937`):

```js
["transfer", "Transfer", compactProductPanel("transfer", "Transfer",
  [["Alis noktasi", "pickup"], ["Birakis noktasi", "dropoff"],
   ["Tarih", "date", "date"], ["Saat", "time", "time"], ["Yolcu", "passengers", "number"]])]
```

(Text shown with Turkish letters in the source; the ASCII above is only to keep this file readable.)
The filter row for this tab is `web/app.js:1896-1897`:

```js
const filterDefinitions = kind === "transfer"
  ? [["Arac tipi", "vehicle", ["Sedan", "Minivan", "Minibus"]],
     ["Transfer tipi", "transferType", ["Tek yon", "Gidis-donus"]]]
```

And the nav entry is `["soon-transfer", "Transfer - Yakinda"]` (`web/app.js:118`), used in both the
operator and the DMC department lists (`:135`, `:145`). The route-to-module map already ties it to
the transfer module: `"soon-transfer": "transfer"` (`web/app.js:156`, `dmcRouteModules`).

Consequences for this table:

1. `trf.sale.tab` labels an existing tab, so it is a label change, not a new screen.
2. The field captions `Alis noktasi` / `Birakis noktasi` are the live base wording; Table B keeps
   that wording in TR so the screen does not change words while it gains keys.
3. The nav label still says "Yakinda" (coming soon). Turning that into a live menu item is a `web/`
   change owned by #905/UI-TRF-1; the key in Table C (`trf.ops.nav`) is for the operations entry.
   No `soon.*` key exists at base - those strings are literals in `web/app.js`.

---

## 2. Proposal rules

1. **Named families.** `trf.contract.*` (transfer contract upload and list), `trf.sale.*` (the
   Transfer search tab, result card, booking form, voucher, cancel), `trf.ops.*` (operations panel,
   daily board, assignment, statuses, outputs). One family per screen group so a screen can be
   translated as a unit.
2. **Flat keys, no nesting.** `t()` in `web/i18n.js` is a flat map read with a fallback to `en`;
   nested objects would silently fall back. Keep the dotted prefix in the key name.
3. **No interpolation helper today.** `t()` does not substitute `{n}`. Any key with a number
   (pax count, capacity, minutes, days) needs either a caller-side replace or a new `fmt(key, vars)`.
   The four values below are written so a plain concatenation still reads correctly. Where a count
   is unavoidable the key carries `{n}` and the note says so.
4. **Server-formatted money stays server-formatted.** Prices, totals and cancellation fees arrive as
   strings from `server/`; do not re-localise them, only label them (`trf.sale.price`,
   `trf.ops.pickupTime`). This is the same rule as `stmt.debit` in OPS-I18N.
5. **RTL is a layout task, not a string task.** Arabic values are written right-to-left in meaning
   only. The screen must set `dir="rtl"`, mirror the "from -> to" arrow, and use logical insets. See
   section 5.
6. **Plural forms.** RU needs three forms (1 / 2-4 / 5+). The table gives the form for a neutral
   count; a key that shows a live number needs the caller to pick the form, see section 5.
7. **No mixed language.** TR / AR / RU cells must hold no English sentence. Brand and code tokens
   (`VIP`, `BED4BOOK`, `EUR`, `PNR`) stay Latin. Vehicle class names (`Sedan`, `Minivan`, `VIP`) are
   product names: keep them Latin in every language, as `PD.CXO` and `U.VEH` are identifier-like.

---

## 3. Key table

Legend: `area` = where the string appears; `status` = `NEW` (add the key) or `reuse <key>` (an
existing key already says it). Every row names the S1-2xx ID it serves in section 4.

### 3.1 Transfer contract upload and list - `trf.contract.*` (UI-TRF-1, #905; spec S1.23)

Contract upload (form or Excel), the read-only list of loaded transfer products, publish state, and
the per-supplier cancellation and validity terms (S1-200..S1-203, S1-268).

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| menu | `trf.contract.nav` | Transfer sözleşmeleri | Transfer contracts | عقود النقل | Договоры трансфера | NEW |
| screen | `trf.contract.title` | Transfer sözleşmesi | Transfer contract | عقد النقل | Договор трансфера | NEW |
| screen | `trf.contract.subtitle` | Güzergâh, araç ve fiyatları sözleşmeden yükleyin | Load routes, vehicles and prices from the contract | حمّل المسارات والمركبات والأسعار من العقد | Загрузите маршруты, машины и цены из договора | NEW |
| upload | `trf.contract.uploadForm` | Formla yükle | Upload with the form | الرفع بالنموذج | Загрузить через форму | NEW |
| upload | `trf.contract.uploadExcel` | Excel ile yükle | Upload with Excel | الرفع بملف Excel | Загрузить через Excel | NEW |
| upload | `trf.contract.chooseFile` | Dosya seç | Choose file | اختيار ملف | Выбрать файл | NEW |
| upload | `trf.contract.dropHint` | Excel dosyasını buraya bırakın veya seçin | Drop the Excel file here or choose it | أفلت ملف Excel هنا أو اختره | Перетащите файл Excel сюда или выберите его | NEW |
| upload | `trf.contract.parsing` | Dosya okunuyor… | Reading the file… | جارٍ قراءة الملف… | Чтение файла… | NEW |
| upload | `trf.contract.validity` | Geçerlilik dönemi | Validity period | فترة الصلاحية | Период действия | NEW label; the two date fields below reuse `dmcContract.starts` / `dmcContract.ends` |
| upload | `trf.contract.validFrom` | Başlangıç tarihi | Start date | تاريخ البدء | Дата начала | reuse `dmcContract.starts` (EN "Start date") |
| upload | `trf.contract.validTo` | Bitiş tarihi | End date | تاريخ الانتهاء | Дата окончания | reuse `dmcContract.ends` (EN "End date") |
| upload | `trf.contract.currency` | Para birimi | Currency | العملة | Валюта | NEW |
| upload | `trf.contract.save` | Fiyatları kaydet | Save prices | حفظ الأسعار | Сохранить цены | NEW |
| upload | `trf.contract.saved` | Transfer fiyatları kaydedildi | Transfer prices saved | تم حفظ أسعار النقل | Цены трансфера сохранены | NEW |
| route | `trf.contract.from` | Nereden | From | من | Откуда | NEW (legacy `VS.transfers` "Nereden") |
| route | `trf.contract.to` | Nereye | To | إلى | Куда | NEW |
| route | `trf.contract.airport` | Havalimanı | Airport | المطار | Аэропорт | NEW |
| route | `trf.contract.zone` | Bölge | Zone | المنطقة | Зона | NEW |
| route | `trf.contract.allProvince` | Tüm il (il geneli fiyat) | Whole province (province-wide price) | المحافظة كاملة (سعر على مستوى المحافظة) | Вся провинция (цена на провинцию) | NEW |
| vehicle | `trf.contract.vehicle` | Araç | Vehicle | المركبة | Машина | NEW |
| vehicle | `trf.contract.capacity` | Kapasite | Capacity | السعة | Вместимость | NEW |
| vehicle | `trf.contract.capacityPax` | {n} kişiye kadar | Up to {n} passengers | حتى {n} راكبًا | До {n} пассажиров | NEW (count from `U.VEH`) |
| vehicle | `trf.contract.class` | Araç sınıfı | Vehicle class | فئة المركبة | Класс машины | NEW |
| vehicle | `trf.contract.class.private` | Özel | Private | خاص | Индивидуальный | NEW |
| vehicle | `trf.contract.class.shared` | Paylaşımlı | Shared | مشترك | Групповой | NEW |
| vehicle | `trf.contract.class.vip` | VIP | VIP | VIP | VIP | NEW - brand token, the four values stay Latin `VIP` |
| price | `trf.contract.pricePerVehicle` | Araç başı fiyat | Price per vehicle | السعر للمركبة | Цена за машину | NEW |
| price | `trf.contract.pricePerPax` | Kişi başı fiyat | Price per passenger | السعر للراكب | Цена за пассажира | NEW (Excel `N-N PAX` band) |
| price | `trf.contract.oneWay` | Tek yön | One way | اتجاه واحد | В одну сторону | NEW (legacy "tek yön") |
| price | `trf.contract.return` | Gidiş-dönüş | Return | ذهاب وعودة | Туда и обратно | NEW (legacy "gidiş-dönüş") |
| cancel | `trf.contract.cancelPolicy` | İptal şartı | Cancellation terms | شروط الإلغاء | Условия отмены | NEW |
| cancel | `trf.contract.cancel.nonRefundable` | İade edilemez | Non-refundable | غير قابل للاسترداد | Без возврата | NEW (from `PD.CXO[-1]`) |
| cancel | `trf.contract.cancel.partial` | Kısmen iade edilebilir | Partly refundable | قابل للاسترداد جزئيًا | Частичный возврат | NEW |
| cancel | `trf.contract.cancel.refundable` | İade edilebilir | Refundable | قابل للاسترداد | С возвратом | NEW |
| list | `trf.contract.list` | Transfer fiyatlarım | My transfer prices | أسعار النقل لديّ | Мои цены трансфера | NEW (legacy "Transfer fiyatlarım") |
| list | `trf.contract.empty` | Henüz transfer fiyatı yok | No transfer prices yet | لا توجد أسعار نقل بعد | Цен трансфера пока нет | NEW (legacy "Henüz transfer fiyatı yok") |
| list | `trf.contract.rowsLoaded` | {n} satır yüklendi | {n} rows loaded | تم تحميل {n} صفًا | Загружено строк: {n} | NEW (Excel result) |
| list | `trf.contract.badRows` | {n} hatalı satır yayına çıkmadı | {n} bad rows were not published | لم يُنشر {n} صفًا خاطئًا | {n} ошибочных строк не опубликованы | NEW (S1-201) |
| list | `trf.contract.publish` | Acenteye yayınla | Publish to agencies | النشر للوكالات | Опубликовать для агентств | NEW (no `publish` key exists at base) |
| list | `trf.contract.unpublish` | Yayını kapat | Unpublish | إيقاف النشر | Снять с публикации | NEW |
| error | `trf.contract.err.required` | Zorunlu alan eksik | A required field is missing | حقل مطلوب مفقود | Не заполнено обязательное поле | NEW (S1-200, 400) |
| error | `trf.contract.err.scope` | Sözleşmenizde Transfer kapsamı yok | Your contract has no Transfer service | لا تتضمن خدمة النقل في عقدك | В вашем договоре нет услуги трансфера | NEW (S1-203, S1-268) |
| error | `trf.contract.err.foreign404` | Kayıt bulunamadı | Record not found | السجل غير موجود | Запись не найдена | NEW (S1-203, S1.1 equivalent-404) |

### 3.2 Transfer sale - `trf.sale.*` (UI-TRF-1, #905; spec S1.27 §1)

The **Transfer** search tab: search form, result card, booking form, voucher lines, cancel. Covers
S1-260 (search and price chain), S1-261 (booking: credit, ledger, proforma, voucher, cancel rule),
S1-262 (flight info added or changed afterwards), S1-268 (scope and foreign 404).

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| tab | `trf.sale.tab` | Transfer | Transfer | النقل | Трансфер | reuse `integrations.transfer` value, but brands the tab: keep as separate key so the tab label can differ from the connection kind |
| search | `trf.sale.from` | Nereden | From | من | Откуда | reuse `trf.contract.from` |
| search | `trf.sale.to` | Nereye | To | إلى | Куда | reuse `trf.contract.to` |
| search | `trf.sale.pickupPoint` | Alınış noktası | Pick-up point | نقطة الالتقاء | Точка посадки | NEW |
| search | `trf.sale.dropoffPoint` | Bırakış noktası | Drop-off point | نقطة الإنزال | Точка высадки | NEW |
| search | `trf.sale.airportOrZone` | Havalimanı veya bölge | Airport or zone | مطار أو منطقة | Аэропорт или зона | NEW |
| search | `trf.sale.date` | Transfer tarihi | Transfer date | تاريخ النقل | Дата трансфера | NEW (legacy "Transfer tarihi") |
| search | `trf.sale.time` | Saat | Time | الوقت | Время | NEW |
| search | `trf.sale.pax` | Yolcu | Passengers | الركاب | Пассажиры | NEW - `search.adults` is "Adults" only, not the passenger group label |
| search | `trf.sale.adults` | Yetişkin | Adults | البالغون | Взрослые | reuse `search.adults` |
| search | `trf.sale.children` | Çocuk | Children | الأطفال | Дети | reuse `search.children` |
| search | `trf.sale.infants` | Bebek | Infants | الرضّع | Младенцы | NEW |
| search | `trf.sale.luggage` | Bagaj | Luggage | الأمتعة | Багаж | NEW |
| search | `trf.sale.flightNo` | Uçuş no | Flight no. | رقم الرحلة | Номер рейса | NEW |
| search | `trf.sale.flightDate` | Uçuş tarihi ve saati | Flight date and time | تاريخ الرحلة ووقتها | Дата и время рейса | NEW |
| search | `trf.sale.oneWay` | Tek yön | One way | اتجاه واحد | В одну сторону | reuse `trf.contract.oneWay` |
| search | `trf.sale.return` | Gidiş-dönüş | Return | ذهاب وعودة | Туда и обратно | reuse `trf.contract.return` |
| search | `trf.sale.direction` | Yön | Direction | الاتجاه | Направление | NEW (legacy "Yön") |
| search | `trf.sale.submit` | Transfer ara | Search transfers | البحث عن النقل | Найти трансфер | NEW (legacy "Transfer ara") |
| search | `trf.sale.searching` | Transferler aranıyor… | Searching transfers… | جارٍ البحث عن النقل… | Поиск трансферов… | NEW - same pattern as `globalSearch.loading` ("Searching…"), but the value names transfers |
| card | `trf.sale.class.private` | Özel | Private | خاص | Индивидуальный | reuse `trf.contract.class.private` |
| card | `trf.sale.class.shared` | Paylaşımlı | Shared | مشترك | Групповой | reuse `trf.contract.class.shared` |
| card | `trf.sale.class.vip` | VIP | VIP | VIP | VIP | reuse `trf.contract.class.vip` |
| card | `trf.sale.capacity` | {n} kişiye kadar | Up to {n} passengers | حتى {n} راكبًا | До {n} пассажиров | reuse `trf.contract.capacityPax` (legacy "{n} yolcuya kadar") |
| card | `trf.sale.price` | Fiyat | Price | السعر | Цена | reuse `search.price` |
| card | `trf.sale.price.oneWay` | tek yön | one way | اتجاه واحد | в одну сторону | NEW (lowercase inline label, legacy "tek yön") |
| card | `trf.sale.price.return` | gidiş-dönüş | return | ذهاب وعودة | туда и обратно | NEW (lowercase inline label) |
| card | `trf.sale.cancelPolicy` | İptal koşulu | Cancellation terms | شروط الإلغاء | Условия отмены | reuse `trf.contract.cancelPolicy` |
| card | `trf.sale.book` | Transferi ayır | Book transfer | احجز النقل | Забронировать трансфер | NEW (legacy "Transfer ayır") |
| card | `trf.sale.empty` | Bu bölgeler arasında {n} yolcuya uygun araç fiyatı yok. Farklı bir bölge seçin. | No vehicle price for {n} passengers between these zones. Choose another zone. | لا يوجد سعر مركبة لـ {n} راكبًا بين هذه المناطق. اختر منطقة أخرى. | Нет цены автомобиля для {n} пассажиров между этими зонами. Выберите другую зону. | NEW (legacy string, `{n}` replaced by caller) |
| form | `trf.sale.summary` | Rezervasyon özeti | Booking summary | ملخص الحجز | Сводка бронирования | NEW |
| form | `trf.sale.paxInfo` | Yolcu bilgileri | Passenger details | بيانات الركاب | Данные пассажиров | NEW |
| form | `trf.sale.mainGuest` | ana misafir | main guest | الضيف الرئيسي | основной гость | NEW (legacy "ana misafir") |
| form | `trf.sale.fullName` | Ad Soyad | Full name | الاسم الكامل | Имя и фамилия | NEW |
| form | `trf.sale.confirm` | Rezervasyonu onayla | Confirm booking | تأكيد الحجز | Подтвердить бронирование | NEW |
| form | `trf.sale.paymentSummary` | Ödeme özeti | Payment summary | ملخص الدفع | Сводка оплаты | NEW |
| form | `trf.sale.dateRequired` | Önce transfer tarihini seçin | Choose the transfer date first | اختر تاريخ النقل أولًا | Сначала выберите дату трансфера | NEW (legacy `openTf` guard) |
| form | `trf.sale.notOnSale` | Bu transfer artık satışta değil | This transfer is no longer on sale | هذا النقل لم يعد معروضًا للبيع | Этот трансфер больше не продаётся | NEW |
| flight | `trf.sale.flight.pending` | Uçuş bilgisi bekleniyor | Flight details pending | بيانات الرحلة قيد الانتظار | Ожидаются данные рейса | NEW (S1-262) |
| flight | `trf.sale.flight.add` | Uçuş bilgisi ekle | Add flight details | إضافة بيانات الرحلة | Добавить данные рейса | NEW (S1-262) |
| flight | `trf.sale.flight.change` | Uçuş bilgisini değiştir | Change flight details | تغيير بيانات الرحلة | Изменить данные рейса | NEW (S1-262) |
| flight | `trf.sale.flight.audited` | Her değişiklik denetim kaydına yazılır | Every change is written to the audit log | يُسجَّل كل تغيير في سجل التدقيق | Каждое изменение записывается в журнал аудита | NEW (S1-262) |
| cancel | `trf.sale.cancel` | Transferi iptal et | Cancel transfer | إلغاء النقل | Отменить трансфер | NEW |
| cancel | `trf.sale.cancelConfirm` | Bu transfer iptal edilsin mi? | Cancel this transfer? | هل تريد إلغاء هذا النقل؟ | Отменить этот трансфер? | NEW |
| cancel | `trf.sale.cancelPolicyNote` | İptal ücreti yükleyenin koşuluna göredir | The cancellation fee follows the loader's terms | رسوم الإلغاء حسب شروط الجهة المحمّلة | Стоимость отмены по условиям загрузившего | NEW (S1-261) |
| voucher | `trf.sale.voucher.route` | Güzergâh | Route | المسار | Маршрут | NEW |
| voucher | `trf.sale.voucher.date` | Tarih | Date | التاريخ | Дата | reuse `columns.date` |
| voucher | `trf.sale.voucher.flight` | Uçuş | Flight | الرحلة | Рейс | NEW - do not reuse `integrations.flight`, its TR is "Uçak" (airplane) and RU "Перелёт" |
| voucher | `trf.sale.voucher.pax` | Kişi sayısı | Passenger count | عدد الركاب | Количество пассажиров | NEW |
| error | `trf.sale.err.scope` | Transfer modülünüz kapalı | Your Transfer module is off | وحدة النقل غير مفعّلة لديك | Ваш модуль трансфера отключён | NEW (S1-268) |
| error | `trf.sale.err.foreign404` | Kayıt bulunamadı | Record not found | السجل غير موجود | Запись не найдена | reuse `trf.contract.err.foreign404` |

### 3.3 Transfer operations - `trf.ops.*` (UI-TRF-2, #906; spec S1.27 §2-§8)

Daily board with Arrivals and Departures in two columns grouped by flight, filters, status chips,
vehicle / driver / greeter assignment, pick-up time suggestion, outputs and the manual record.

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| menu | `trf.ops.nav` | Transfer operasyonu | Transfer operations | عمليات النقل | Операции трансфера | NEW |
| screen | `trf.ops.title` | Transfer operasyon paneli | Transfer operations panel | لوحة عمليات النقل | Панель операций трансфера | NEW |
| board | `trf.ops.date` | Tarih | Date | التاريخ | Дата | reuse `columns.date` |
| board | `trf.ops.airport` | Havalimanı | Airport | المطار | Аэропорт | reuse `trf.contract.airport` |
| board | `trf.ops.arrivals` | Gelişler | Arrivals | الوصول | Прибытия | NEW |
| board | `trf.ops.departures` | Dönüşler | Departures | المغادرة | Отправления | NEW |
| board | `trf.ops.transfers` | Ara transferler | Intermediate transfers | النقل الوسيط | Промежуточные трансферы | NEW (spec §3: separate section) |
| board | `trf.ops.groupByFlight` | Uçuşa göre gruplu | Grouped by flight | مجمّعة حسب الرحلة | Сгруппировано по рейсу | NEW |
| board | `trf.ops.flightNo` | Uçuş no | Flight no. | رقم الرحلة | Номер рейса | reuse `trf.sale.flightNo` |
| board | `trf.ops.flightTime` | Uçuş saati | Flight time | وقت الرحلة | Время рейса | NEW |
| board | `trf.ops.hotelOrZone` | Otel / bölge | Hotel / zone | الفندق / المنطقة | Отель / зона | NEW |
| board | `trf.ops.paxCount` | Kişi | Passengers | الركاب | Пассажиры | reuse `trf.sale.pax` |
| board | `trf.ops.status` | Durum | Status | الحالة | Статус | reuse `columns.status` |
| board | `trf.ops.empty` | Bu tarih ve havalimanı için transfer yok | No transfers for this date and airport | لا يوجد نقل لهذا التاريخ وهذا المطار | На эту дату и аэропорт трансферов нет | NEW |
| filter | `trf.ops.filter.zone` | Bölgeye göre | By zone | حسب المنطقة | По зоне | NEW |
| filter | `trf.ops.filter.hotel` | Otele göre | By hotel | حسب الفندق | По отелю | NEW |
| filter | `trf.ops.filter.class` | Tipe göre | By type | حسب النوع | По типу | NEW |
| filter | `trf.ops.filter.status` | Duruma göre | By status | حسب الحالة | По статусу | NEW |
| filter | `trf.ops.filter.unassigned` | Atanmamışlar | Unassigned | غير المعيَّنة | Неназначенные | NEW |
| filter | `trf.ops.filter.apply` | Uygula | Apply | تطبيق | Применить | NEW - do not reuse `queryLog.apply`, its value is "Apply filters" |
| filter | `trf.ops.filter.clear` | Temizle | Clear | مسح | Сбросить | NEW |
| status | `trf.ops.status.planned` | Planlandı | Planned | مخطط | Запланирован | NEW (spec §6) |
| status | `trf.ops.status.assigned` | Araç atandı | Vehicle assigned | تم تعيين المركبة | Машина назначена | NEW (spec §6) |
| status | `trf.ops.status.enRoute` | Yolda | On the way | في الطريق | В пути | NEW (spec §6) |
| status | `trf.ops.status.pickedUp` | Misafir alındı | Guest picked up | تم استلام الضيف | Гость забран | NEW (spec §6) |
| status | `trf.ops.status.done` | Tamamlandı | Completed | مكتمل | Завершён | NEW (spec §6) |
| status | `trf.ops.status.noShow` | Gelmedi (no-show) | No-show | لم يحضر | Не явился (no-show) | NEW (spec §6) |
| status | `trf.ops.status.cancelled` | İptal edildi | Cancelled | ملغى | Отменено | reuse `booking.status.cancelled` (copy its four values exactly) |
| record | `trf.ops.direction` | Yön | Direction | الاتجاه | Направление | NEW (spec §2; the sale form reuses this, do not add a second key) |
| record | `trf.ops.direction.arrival` | Geliş | Arrival | وصول | Прибытие | NEW (spec §2 `geliş`) |
| record | `trf.ops.direction.departure` | Dönüş | Departure | مغادرة | Отправление | NEW (spec §2 `dönüş`) |
| record | `trf.ops.direction.transferLeg` | Ara transfer | Intermediate transfer | نقل وسيط | Промежуточный трансфер | NEW (spec §2 `ara transfer`) |
| assign | `trf.ops.vehicle` | Araç | Vehicle | المركبة | Машина | reuse `trf.contract.vehicle` |
| assign | `trf.ops.plate` | Plaka | Plate | رقم اللوحة | Номер | NEW |
| assign | `trf.ops.vehicleType` | Araç tipi | Vehicle type | نوع المركبة | Тип машины | NEW |
| assign | `trf.ops.capacity` | Kapasite | Capacity | السعة | Вместимость | reuse `trf.contract.capacity` |
| assign | `trf.ops.driver` | Şoför | Driver | السائق | Водитель | NEW |
| assign | `trf.ops.greeter` | Karşılama görevlisi | Greeter | موظف الاستقبال | Встречающий | NEW |
| assign | `trf.ops.assignVehicle` | Araç ata | Assign vehicle | تعيين مركبة | Назначить машину | NEW |
| assign | `trf.ops.assignDriver` | Şoför ata | Assign driver | تعيين سائق | Назначить водителя | NEW |
| assign | `trf.ops.assignGreeter` | Görevli ata | Assign greeter | تعيين موظف استقبال | Назначить встречающего | NEW |
| assign | `trf.ops.supplier` | Tedarikçi | Supplier | المورّد | Поставщик | NEW (spec §4: name + contact only) |
| assign | `trf.ops.supplierContact` | Tedarikçi iletişimi | Supplier contact | بيانات التواصل مع المورّد | Контакт поставщика | NEW |
| assign | `trf.ops.splitVehicles` | Bir uçuşu birden çok araca böl | Split one flight across several vehicles | تقسيم الرحلة على عدة مركبات | Разделить рейс на несколько машин | NEW (S1-264) |
| assign | `trf.ops.guestName` | Misafir adı | Guest name | اسم الضيف | Имя гостя | NEW |
| assign | `trf.ops.guestPhone` | Misafir telefonu | Guest phone | هاتف الضيف | Телефон гостя | NEW |
| assign | `trf.ops.note` | Not | Note | ملاحظة | Заметка | reuse `booking.notes.label` |
| assign | `trf.ops.linkedBooking` | Bağlı rezervasyon | Linked booking | الحجز المرتبط | Связанное бронирование | NEW |
| assign | `trf.ops.warn.capacity` | Kapasite aşılıyor, kayıt yine de yapılabilir | Capacity is exceeded; the record can still be saved | تجاوز السعة؛ يمكن حفظ السجل رغم ذلك | Вместимость превышена; запись всё равно можно сохранить | NEW (S1-264: warning, not a block) |
| assign | `trf.ops.warn.overlap` | Aynı araç veya şoför çakışan saatte başka işte | The same vehicle or driver is on another job at an overlapping time | المركبة أو السائق نفسه في مهمة أخرى في وقت متداخل | Та же машина или водитель заняты в пересекающееся время | NEW (S1-264) |
| pickup | `trf.ops.pickupTime` | Alınış saati | Pick-up time | وقت الالتقاء | Время посадки | NEW (spec §5) |
| pickup | `trf.ops.pickupSuggested` | Önerilen alınış saati | Suggested pick-up time | وقت الالتقاء المقترح | Рекомендуемое время посадки | NEW (S1-265) |
| pickup | `trf.ops.pickupManual` | Elle düzeltildi | Edited by hand | عُدّل يدويًا | Изменено вручную | NEW (S1-265) |
| pickup | `trf.ops.pickupReview` | Gözden geçir | Review | مراجعة | Проверить | NEW (S1-265: flight changed after a manual edit) |
| pickup | `trf.ops.pickupRule` | Uçuştan {n} dakika önce otelden alınır | Picked up from the hotel {n} minutes before the flight | الالتقاء من الفندق قبل الرحلة بـ {n} دقيقة | Забор из отеля за {n} минут до рейса | NEW (airport-zone value; RU needs plural, see §5) |
| pickup | `trf.ops.pickupArrival` | Gelişte karşılama saati uçuşun iniş saatidir | On arrival the meeting time is the landing time | عند الوصول يكون وقت الاستقبال هو وقت هبوط الرحلة | При прилёте время встречи равно времени посадки | NEW (spec §5) |
| output | `trf.ops.download` | İndir | Download | تنزيل | Скачать | NEW (S1-267, S1-115..117) |
| output | `trf.ops.downloadDriverList` | Şoför listesi | Driver list | قائمة السائقين | Список водителей | NEW (S1-267) |
| output | `trf.ops.downloadHotelPickups` | Otel alınış listesi | Hotel pick-up list | قائمة الالتقاء من الفنادق | Список заборов из отелей | NEW (S1-267) |
| output | `trf.ops.downloadSign` | Karşılama tabelası | Welcome sign | لوحة الترحيب | Табличка встречи | NEW (S1-267) |
| output | `trf.ops.downloadDailyReport` | Günlük transfer raporu | Daily transfer report | تقرير النقل اليومي | Ежедневный отчёт по трансферам | NEW (S1-267) |
| output | `trf.ops.report.done` | Yapılan | Completed | المنجز | Выполнено | NEW (S1-267) |
| output | `trf.ops.report.noShow` | Gelmeyen | No-show | لم يحضر | Не явились | NEW (S1-267) |
| output | `trf.ops.report.issue` | Sorun notu | Issue note | ملاحظة المشكلة | Примечание о проблеме | NEW (S1-267) |
| output | `trf.ops.emailSent` | Alınış saati e-posta ile bildirildi | The pick-up time was sent by e-mail | أُرسل وقت الالتقاء بالبريد الإلكتروني | Время посадки отправлено по эл. почте | NEW (S1-267, S1.9) |
| manual | `trf.ops.manual` | Elle transfer kaydı aç | Create a manual transfer record | إنشاء سجل نقل يدويًا | Создать запись трансфера вручную | NEW (S1-269) |
| manual | `trf.ops.manualSave` | Kaydı aç | Create the record | إنشاء السجل | Создать запись | NEW (S1-269) |
| error | `trf.ops.err.load` | Transfer listesi yüklenemedi | Could not load the transfer list | تعذّر تحميل قائمة النقل | Не удалось загрузить список трансферов | NEW |
| error | `trf.ops.err.save` | Kayıt yapılamadı | Could not save the record | تعذّر حفظ السجل | Не удалось сохранить запись | NEW |
| error | `trf.ops.err.scope` | Transfer modülünüz kapalı | Your Transfer module is off | وحدة النقل غير مفعّلة لديك | Ваш модуль трансфера отключён | reuse `trf.sale.err.scope` |
| error | `trf.ops.err.foreign404` | Kayıt bulunamadı | Record not found | السجل غير موجود | Запись не найдена | reuse `trf.contract.err.foreign404` |

Server error codes for the transfer screens (#903 TRF-SALE-1, #904 TRF-OPS-1) were **not yet
defined** when this table was written: #903 was still at its step-2 design note and #904 was queued
behind FIN-STMT-1, so neither has a route or an error catalogue on base. The `err.*` rows above name
the message the user reads; the wire code column is left to the server PRs. When #903 / #904 publish
their codes (expected shape: `TRANSFER_SCOPE_DENIED`, `TRANSFER_NOT_FOUND`,
`TRANSFER_FLIGHT_REQUIRED`, `TRANSFER_CAPACITY_EXCEEDED`), add a `code` column to this section but
do not rename the keys: the key names the screen text, the code names the API answer.

---

## 4. Spec and test map

Every clause of S1.23 and S1.27, the key groups that serve it, and what test covers it at base
`40e3fecb`. "None on base" means no test file mentions the ID; it does not mean the behaviour is
unwanted.

### 4.1 S1.23 transfer contract upload (line 320)

| ID | clause | key groups | test at base |
| --- | --- | --- | --- |
| S1-200 | form entry, missing required field -> 400, nothing written | `trf.contract.uploadForm`, `trf.contract.err.required` | `tests/server/tr2b-transfer-contract-routes.test.ts` (PR #696, unmerged) |
| S1-201 | Excel load: valid rows load, bad rows listed and not published | `trf.contract.uploadExcel`, `trf.contract.rowsLoaded`, `trf.contract.badRows` | `tests/server/tr2b-transfer-contract-routes.test.ts` (PR #696) |
| S1-202 | cancellation type and validity follow the loader's terms | `trf.contract.cancelPolicy`, `trf.contract.cancel.*`, `trf.contract.validity` | `tests/server/tr2a-transfer-contracts.test.ts` (PR #369, unmerged) |
| S1-203 | DMC without Transfer scope cannot upload; another DMC's transfer is 404 | `trf.contract.err.scope`, `trf.contract.err.foreign404` | `tests/server/tr2a-transfer-contracts.test.ts` (PR #369) |

Note: neither test file is on base. PR #369 adds `server/transfer-scope.ts`,
`server/contract-import/transfer-reader.ts`, `098_transfer_contracts.sql`; PR #696 adds
`server/transfer-contract-routes.ts`. A merger must land both before the contract keys have a
caller. PR #369 is CONFLICTING (it shares `098_` with the transfer contract work); see the #753
coordination channel, not this doc, for the merge order.

### 4.2 S1.27 transfer sale (line 363, §1)

| ID | clause | key groups | test at base |
| --- | --- | --- | --- |
| S1-260 | search and price chain (vehicle type, capacity, class, price, cancellation) | `trf.sale.from/to/pickupPoint/dropoffPoint/date/time/pax/*`, `trf.sale.class.*`, `trf.sale.capacity`, `trf.sale.price*`, `trf.sale.cancelPolicy` | none on base; #903 TRF-SALE-1 |
| S1-261 | booking: credit, ledger, proforma, voucher; cancellation follows the loader's terms | `trf.sale.summary`, `trf.sale.paxInfo`, `trf.sale.confirm`, `trf.sale.voucher.*`, `trf.sale.cancel*` | none on base; #903 |
| S1-262 | flight info added or changed afterwards, audited, incomplete ones listed apart | `trf.sale.flight.*`, `trf.ops.*` flight columns | none on base; #903 (sale) / #904 (ops) |
| S1-268 | DMC without Transfer scope cannot reach it; foreign record 404 | `trf.sale.err.scope`, `trf.sale.err.foreign404` | none on base; #903 |

### 4.3 S1.27 transfer operations (line 363, §2-§8)

| ID | clause | key groups | test at base |
| --- | --- | --- | --- |
| S1-262 | incomplete-flight transfers listed separately on the ops screen | `trf.sale.flight.pending`, `trf.ops.*` | none on base; #904 |
| S1-263 | daily board: arrivals / departures columns, grouped by flight, filters | `trf.ops.arrivals`, `trf.ops.departures`, `trf.ops.filter.*` | none on base; #904 |
| S1-264 | vehicle / driver / greeter assignment, split across vehicles, capacity warning, overlap warning | `trf.ops.assign*`, `trf.ops.warn.*` | none on base; #904 |
| S1-265 | pick-up time suggested from the airport-zone value, manual edit kept, "review" when the flight changes | `trf.ops.pickup*` | none on base; #904 |
| S1-266 | status transitions and no-show | `trf.ops.status.*` | none on base; #904 |
| S1-267 | driver list, hotel pick-up list, sign, daily report downloadable, e-mail notification | `trf.ops.download*`, `trf.ops.report.*`, `trf.ops.emailSent` | none on base; #904 |
| S1-269 | manual transfer record opened by operations | `trf.ops.manual*` | none on base; #904 |

Test ID pattern to reuse when the server PRs land: one `it()` per S1-26x ID in two **new** files,
`tests/server/trf-sale.integration.test.ts` and `tests/server/trf-ops.integration.test.ts` (neither
exists at base or on any open PR - they are a proposal for #903 / #904), the way
`tests/server/booking.integration.test.ts` carries the S1-21x booking IDs. This doc proposes no test;
it only names where each string is read.

Counts at `40e3fecb`: S1.23 has 4 IDs (S1-200..203), S1.27 has 10 IDs (S1-260..269). Of the 14,
**0 have a test on base**. Four (S1-200..203) are asserted by test files that exist only on open PRs
#369 and #696; the other ten (S1-260..269) wait on server tasks #903 and #904. This is a docs-only
table, so a zero on base is expected, not a gap it hides.

---

## 5. Arabic RTL and Russian plural notes

### 5.1 Arabic

1. The transfer screens have a directional pair everywhere: **From -> To**, **Alis noktasi ->
   Birakis noktasi**, **Gelisler | Donusler**. Under `dir="rtl"` the literal arrow `->` must flip to
   `<-` in the DOM, and the column order of the daily board must mirror (Arrivals on the right).
   Strings cannot do this; the `web/` screen must use logical properties
   (`inset-inline-start`, `margin-inline`, `text-align: start`). `web/styles.css` has 0
   `inset-inline-*` properties at base, so the transfer screen is new work, not a fix.
2. Vehicle classes `Sedan`, `Minivan`, `VIP` stay Latin inside Arabic text. Wrap them in
   `<span dir="ltr">` so the bidirectional algorithm does not move the following Arabic word. Same for
   plate numbers (`34 ABC 123`) and flight numbers (`TK 1985`).
3. Times (`14:30`) and dates use Latin digits and a `dir="ltr"` span; the surrounding label is
   Arabic. `trf.ops.pickupRule` reads "before the flight by {n} minutes" - the number is a digit run,
   keep it `ltr`.
4. Do not use `text-transform: uppercase` or letter-spacing on the Arabic status chips
   (`trf.ops.status.*`); Arabic has no case and letter-spacing breaks the joined script.
5. Status chips are one word each in Arabic (`trf.ops.status.*`); the code-like English in
   parentheses (e.g. "no-show") is optional and, if kept, stays Latin.

### 5.2 Russian plurals

RU needs three forms for counted nouns. The keys with a live count are:

| key | 1 | 2-4 | 5+ |
| --- | --- | --- | --- |
| `trf.contract.rowsLoaded` ("{n} rows loaded") | строка | строки | строк |
| `trf.contract.badRows` ("{n} bad rows") | строка | строки | строк |
| `trf.ops.pickupRule` ("{n} minutes") | минуту | минуты | минут |

`trf.contract.capacityPax` ("up to {n} passengers") is the exception: it sits behind the preposition
"до" (up to), which always takes the genitive, so it is **two** forms, not three -
`до 1 пассажира` / `до {n} пассажиров`, with `до 2 пассажиров` .. `до 5 пассажиров` unchanged. If the
final TR wording drops "up to", the three-form rule applies instead
(пассажир / пассажира / пассажиров).

`t()` has no plural helper, and it also has **no interpolation**: the signature is
`t(key, locale = language)` (`web/i18n.js:1140`), so the second argument is a language code, not a
vars object. The legacy screens in `src/` call `t("... {n} ...", { n })` (for example
`src/ui/v-sales.js:39`), and that habit must not be copied into `web/`: it would pass an object as
the locale, miss the dictionary, and return the raw key. So either the caller replaces `{n}` itself,
or Claude-PC adds `fmt(key, vars)` with a plural branch. Do not bake one form into the value and
hope the count is small. Minutes are the common case on the ops screen (15 / 30 / 45 / 60 / 90), so
`trf.ops.pickupRule` needs the helper or five pre-built keys. The full `{n}` set in the tables is
`trf.contract.capacityPax`, `trf.contract.rowsLoaded`, `trf.contract.badRows`, `trf.sale.capacity`
(an alias of `trf.contract.capacityPax`), `trf.sale.empty` and `trf.ops.pickupRule`.

Turkish and Arabic have no plural branching here: TR uses the singular after a number ("{n} kişi",
"{n} dakika"), AR uses the genitive singular plural form shown in the table. That is why the TR / AR
cells carry one form only.

---

## 6. Open points for Claude-PC

1. **`fmt(key, vars)` or caller-side replace.** Six keys carry `{n}` (section 5.2). Without a helper
   they print a literal `{n}`. The cheapest path: add `fmt` once and use it for these six, rather
   than a second `t()`.
2. **One family or three.** This doc proposes `trf.contract.*` (43 keys), `trf.sale.*` (51 keys),
   `trf.ops.*` (71 keys) so each screen translates as a unit: **165 keys in total, 137 NEW and 28
   reuse**. Per screen, contract is 43 keys (41 NEW / 2 reuse), sale is 51 (36 / 15) and ops is 71
   (60 / 11). Count rows whose status cell starts with `reuse`; that is the only reliable split. If
   Claude-PC prefers a single `trf.*` namespace with sub-prefixes, the row content does
   not change, only the key strings; keep the third segment stable so a search for `trf.sale.` still
   finds the sale screen.
3. **`trf.sale.tab` vs `integrations.transfer`.** The tab label and the connection-kind label happen
   to read the same today, but they are different screens. Keep two keys so the tab can become
   "Transfer" while the integrations row stays "Transfer connection kind" later.
4. **Reuse map is deliberate.** Rows marked `reuse <key>` must not be re-added: 28 of the 165 rows
   point at an existing key (2 contract, 15 sale, 11 ops). The high-value reuses are `columns.date`, `columns.status`,
   `search.adults`, `search.children`, `search.price`, `booking.notes.label`. Watch the near misses:
   `queryLog.apply` is "Apply filters" (not "Apply"), and `integrations.transfer` is a connection
   kind, so both need their own key.
5. **Error codes pending.** Do not invent wire codes. Wait for #903 / #904 to publish them, then add
   a `code` column (section 3.3 closing note).
6. **Menu entry.** `soon-transfer` at `web/app.js:118` is a hard-coded literal with the "Yakinda"
   suffix. When the tab goes live, that literal should become `t('trf.ops.nav')` (ops) and the sale
   tab `t('trf.sale.tab')`; no `soon.*` family exists to reuse.

---

## 7. What this PR does not do

- It does not edit `web/i18n.js`. Claude-PC adds the keys with the screens (#905, #906).
- It does not edit any spec file. A proposed spec line goes on issue #915 or #753, not here.
- It does not touch `server/` or `web/` logic.
- It does not claim test coverage that does not exist. Section 4 states 0 of 14 IDs are tested at
  base `40e3fecb` and names the open PRs or server tasks that will carry each test.

## 8. Alignment with UI-TRF-1 (#1059) - key names the shipped screen uses

**Decision:** one screen must not carry two key sets. This section is authoritative for the screens
UI-TRF-1 (#1059, branch `ui/claude-pc-trf-1` @ `b0ae0784`) actually renders. Section 3 above keeps the
original proposal for the operations panel (#906); where the two disagree, the name in section 8 wins
for sale/contract/load screens.

Method: `web/i18n.js` at the #1059 head minus `web/i18n.js` at its own base (`6b216d12`, the
`ui/claude-pc-crm-2` stack parent) = **74 added keys, 4 languages each, 0 removed**. Each UI key was
matched to a section 3 row by its Turkish text (exact, then fuzzy on TR and EN). Result:

- **31** UI keys are renames of a section 3 key (same string, different name).
- **43** UI keys have no section 3 row at all: the screen shipped text the #915 table never listed.
- **137** of the 165 section 3 keys are not used by UI-TRF-1 yet; they stay in the table as
  "for #906" (operations panel) and must not be deleted.

Spec: S1.23 (line 320, S1-200..S1-203), S1.27 (line 363, S1-260..S1-269).

### 8.1 Renames - use the UI key (31)

Of the 31 renamed pairs, **13** carry identical AR and RU text and **18** carry a differing AR or RU cell; the code column names the language so the table row can be corrected to the #1059 value.

| UI key (#1059) | Section 3 key (old) | TR | EN | AR | RU | value drift |
| --- | --- | --- | --- | --- | --- | --- |
| `trf.load.preview` | `trf.ops.pickupReview` | Önizle | Preview | معاينة | Предпросмотр | differs: AR/RU |
| `trf.load.col.status` | `trf.ops.status` | Durum | Status | الحالة | Статус | same |
| `trf.load.col.date` | `trf.sale.voucher.date` | Tarih | Date | التاريخ | Дата | same |
| `trf.col.from` | `trf.contract.from` | Nereden | From | من | Откуда | same |
| `trf.col.to` | `trf.contract.to` | Nereye | To | إلى | Куда | same |
| `trf.col.vehicle` | `trf.contract.vehicle` | Araç | Vehicle | المركبة | Транспорт | differs: RU |
| `trf.col.capacity` | `trf.contract.capacity` | Kapasite | Capacity | السعة | Вместимость | same |
| `trf.col.price` | `trf.sale.price` | Fiyat | Price | السعر | Цена | same |
| `trf.load.cancelType` | `trf.sale.cancelPolicy` | İptal koşulu | Cancellation terms | شروط الإلغاء | Условия отмены | same |
| `trf.cancel.partially_cancellable` | `trf.contract.cancel.partial` | Kısmen iptal edilebilir | Partly cancellable | قابل للإلغاء جزئيًا | Частичная отмена | differs: AR/RU |
| `trf.class.private` | `trf.contract.class.private` | Özel | Private | خاص | Индивидуальный | same |
| `trf.class.shared` | `trf.contract.class.shared` | Paylaşımlı | Shared | مشترك | Групповой | same |
| `trf.class.vip` | `trf.contract.class.vip` | VIP | VIP | كبار الشخصيات | VIP | differs: AR |
| `trf.search.aria` | `trf.sale.submit` | Transfer arama | Transfer search | بحث النقل | Поиск трансфера | differs: AR/RU |
| `trf.search.go` | `trf.sale.submit` | Transfer ara | Search transfers | ابحث عن نقل | Найти трансфер | differs: AR |
| `trf.search.pickup` | `trf.sale.pickupPoint` | Alış noktası | Pick-up | نقطة الاستلام | Место подачи | differs: AR/RU |
| `trf.search.dropoff` | `trf.sale.dropoffPoint` | Bırakış noktası | Drop-off | نقطة التوصيل | Место высадки | differs: AR/RU |
| `trf.search.date` | `trf.sale.voucher.date` | Tarih | Date | التاريخ | Дата | same |
| `trf.search.adults` | `trf.sale.adults` | Yetişkin | Adults | بالغون | Взрослые | differs: AR |
| `trf.search.children` | `trf.sale.children` | Çocuk | Children | أطفال | Дети | differs: AR |
| `trf.search.infants` | `trf.sale.infants` | Bebek | Infants | رضّع | Младенцы | differs: AR |
| `trf.booking.direction` | `trf.sale.direction` | Yön | Direction | الاتجاه | Направление | same |
| `trf.booking.flightAt` | `trf.sale.flightDate` | Uçuş tarihi ve saati | Flight date and time | تاريخ الرحلة ووقتها | Дата и время рейса | same |
| `trf.booking.confirm` | `trf.sale.confirm` | Rezervasyonu onayla | Confirm booking | تأكيد الحجز | Подтвердить бронь | differs: RU |
| `trf.dir.arrival` | `trf.ops.direction.arrival` | Geliş | Arrival | وصول | Прилёт | differs: RU |
| `trf.dir.departure` | `trf.ops.direction.departure` | Gidiş | Departure | مغادرة | Вылет | differs: RU |
| `trf.flight.set` | `trf.sale.voucher.flight` | Uçuş | Flight | الرحلة | Рейс | same |
| `trf.flight.add` | `trf.sale.flight.add` | Uçuş bilgisi ekle | Add flight info | أضف بيانات الرحلة | Добавить данные рейса | differs: AR |
| `trf.flight.change` | `trf.sale.flight.change` | Uçuş bilgisini değiştir | Change flight info | غيّر بيانات الرحلة | Изменить данные рейса | differs: AR |
| `mod.transferload` | `trf.contract.title` | Transfer sözleşmesi yükle | Transfer contract upload | رفع عقد النقل | Загрузка контракта на трансферы | differs: AR/RU |
| `nav.transfer-contracts` | `trf.contract.title` | Transfer sözleşmesi yükle | Transfer contract upload | رفع عقد النقل | Загрузка контракта на трансферы | differs: AR/RU |

Value drift is empty ("same") on every renamed pair except where marked: a differing AR or RU cell
means the #1059 screen would render text the table does not describe, so the table row must take the
#1059 value.

### 8.2 UI keys with no row in section 3 (43)

These render today and the #915 table has no counterpart. Add them to the transfer set with the
values below; they are not new text, they are text the table missed.

| UI key (#1059) | TR | EN | AR | RU |
| --- | --- | --- | --- | --- |
| `trf.download` | CSV indir | Download CSV | تنزيل CSV | Скачать CSV |
| `trf.notConnected` | Henüz bağlı değil: transfer hizmeti bu sunucuda kullanılamıyor. | Not connected yet: the transfer service is not available on this server. | غير متصل بعد: خدمة النقل غير متاحة على هذا الخادم. | Пока не подключено: сервис трансферов недоступен на этом сервере. |
| `trf.load.lead` | Transfer fiyat tablonuzu (.xlsx) yükleyin. Kaydetmeden önce neyin anlaşıldığını ve hangi satırların atlandığını görürsünüz. | Upload your transfer price sheet (.xlsx). You see what was understood and which rows were skipped before anything is saved. | ارفع جدول أسعار النقل (.xlsx). سترى ما تم فهمه والصفوف المتخطاة قبل الحفظ. | Загрузите таблицу цен на трансферы (.xlsx). До сохранения вы увидите, что распознано и какие строки пропущены. |
| `trf.load.file` | Fiyat tablosu | Price sheet | جدول الأسعار | Таблица цен |
| `trf.load.found` | {n} sözleşme bulundu | {n} contract(s) found | تم العثور على {n} عقد | Найдено контрактов: {n} |
| `trf.load.products` | ürün | products | منتج | продуктов |
| `trf.load.skipped` | Atlanan satırlar | Skipped rows | الصفوف المتخطاة | Пропущенные строки |
| `trf.load.row` | satır | row | صف | строка |
| `trf.load.history` | Önceki yüklemeler | Earlier uploads | عمليات الرفع السابقة | Предыдущие загрузки |
| `trf.load.noHistory` | Henüz yükleme yok. | No uploads yet. | لا توجد عمليات رفع بعد. | Загрузок пока нет. |
| `trf.load.col.file` | Dosya | File | الملف | Файл |
| `trf.col.class` | Sınıf | Class | الفئة | Класс |
| `trf.col.cancellation` | İptal | Cancellation | الإلغاء | Отмена |
| `trf.load.confirm` | Sözleşmeyi kaydet | Save contract | حفظ العقد | Сохранить контракт |
| `trf.load.done` | Transfer sözleşmesi kaydedildi. | The transfer contract was saved. | تم حفظ عقد النقل. | Контракт на трансферы сохранён. |
| `trf.cancel.cancellable` | İptal edilebilir | Cancellable | قابل للإلغاء | Отмена возможна |
| `trf.cancel.no_show` | Gelmeme kuralı | No-show rules | قاعدة عدم الحضور | Правило неявки |
| `trf.error.generic` | İşlem başarısız. Tekrar deneyin. | The request failed. Try again. | فشل الطلب. حاول مرة أخرى. | Запрос не выполнен. Повторите. |
| `trf.error.FLIGHT_PAIR_REQUIRED` | Uçuş numarası ve saati birlikte girilir: ikisini de doldurun ya da ikisini de boş bırakın. | Flight number and flight time go together: fill both or leave both empty. | رقم الرحلة ووقتها يُدخلان معًا: املأ الاثنين أو اتركهما فارغين. | Номер и время рейса указываются вместе: заполните оба поля или оставьте пустыми. |
| `trf.error.NO_TRANSFERS_FOUND` | Dosyada transfer satırı bulunamadı. | No transfer rows were found in the file. | لم يتم العثور على صفوف نقل في الملف. | В файле не найдено строк с трансферами. |
| `trf.error.INVALID_XLSX` | Dosya okunabilir bir .xlsx değil. | The file is not a readable .xlsx. | الملف ليس .xlsx قابلًا للقراءة. | Файл не является читаемым .xlsx. |
| `trf.error.FILE_REQUIRED` | Önce bir dosya seçin. | Choose a file first. | اختر ملفًا أولًا. | Сначала выберите файл. |
| `trf.error.DUPLICATE_IMPORT` | Bu dosya daha önce yüklenip kaydedilmiş. | This file was already uploaded and saved. | تم رفع هذا الملف وحفظه سابقًا. | Этот файл уже был загружен и сохранён. |
| `trf.error.TOO_MANY_ROWS` | Dosyada çok fazla satır var. | The file has too many rows. | الملف يحتوي على صفوف كثيرة جدًا. | В файле слишком много строк. |
| `trf.error.FILE_TOO_LARGE` | Dosya çok büyük. | The file is too large. | الملف كبير جدًا. | Файл слишком большой. |
| `trf.error.CONTRACT_CHANGED` | Sözleşme değişti; yeniden arayın. | The contract changed; search again. | تغيّر العقد؛ ابحث مرة أخرى. | Контракт изменился; повторите поиск. |
| `trf.error.PRODUCT_NOT_PUBLISHED` | Bu teklif artık yok; yeniden arayın. | This offer is no longer available; search again. | لم يعد هذا العرض متاحًا؛ ابحث مرة أخرى. | Предложение больше недоступно; повторите поиск. |
| `trf.search.none` | Bu güzergâh ve tarih için transfer yok. | No transfers for this route and date. | لا توجد رحلات نقل لهذا المسار والتاريخ. | Нет трансферов на этот маршрут и дату. |
| `trf.book` | Rezervasyon yap | Book | احجز | Забронировать |
| `trf.booking.title` | Misafir ve uçuş | Guest and flight | الضيف والرحلة | Гость и рейс |
| `trf.booking.first` | Ad | First name | الاسم | Имя |
| `trf.booking.last` | Soyad | Last name | اللقب | Фамилия |
| `trf.booking.email` | E-posta | E-mail | البريد الإلكتروني | Эл. почта |
| `trf.booking.phone` | Telefon | Phone | الهاتف | Телефон |
| `trf.booking.flightNo` | Uçuş numarası | Flight number | رقم الرحلة | Номер рейса |
| `trf.booking.flightLater` | Uçuş bilgisi boş bırakılıp sonra eklenebilir; rezervasyonda “uçuş bilgisi eksik” görünür. | Flight details may be left empty and added later; the booking then shows “flight info missing”. | يمكن ترك بيانات الرحلة فارغة وإضافتها لاحقًا؛ سيظهر في الحجز «بيانات الرحلة ناقصة». | Данные рейса можно оставить пустыми и добавить позже; в брони будет «нет данных о рейсе». |
| `trf.booking.done` | Rezervasyon oluşturuldu | Booking created | تم إنشاء الحجز | Бронь создана |
| `trf.booking.no` | Rezervasyon no | Booking no | رقم الحجز | № брони |
| `trf.booking.open` | Rezervasyonu aç (voucher orada) | Open booking (voucher is there) | افتح الحجز (القسيمة هناك) | Открыть бронь (ваучер там) |
| `trf.dir.transfer` | Noktalar arası | Transfer between places | بين الأماكن | Между точками |
| `trf.flight.title` | Uçuş bilgisi | Flight information | معلومات الرحلة | Данные рейса |
| `trf.flight.missing` | Uçuş bilgisi eksik | Flight info missing | بيانات الرحلة ناقصة | Нет данных о рейсе |
| `trf.list.name` | Transfer: {from} → {to} | Transfer: {from} → {to} | نقل: {from} ← {to} | Трансфер: {from} → {to} |

### 8.3 Section 3 keys unused by UI-TRF-1 (137) - for #906

Kept unchanged for the operations panel. Do not delete them and do not rename them to a `trf.*` name
that UI-TRF-1 already uses with different text. Areas covered: contract upload result,
ops board, vehicle/crew assignment, pickup list, outputs, voucher and status chain.

### 8.4 Text on the screen with no key

The 43 keys in 8.2 are keyed but absent from the table. Separately, any literal still painted in
`web/` has no key at all; that list is posted on #905 (comment, 26 Nov 18:30Z) so Claude-PC can
replace it. This document does not change `web/`.

### 8.5 Counts to keep in sync

| Set | Count |
| --- | --- |
| Section 3 keys (#915 proposal) | 165 |
| UI-TRF-1 added keys (#1059) | 74 |
| Renames (UI key wins) | 31 |
| UI keys absent from section 3 | 43 |
| Section 3 keys unused by UI-TRF-1 | 137 |
| Union of both key sets after 8.1 | 165 + 43 = 208 |

