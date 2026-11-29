# TRF-UI-KEYS — UI-TRF-1 (#905 / PR #1059) metin anahtarları ve dört dil denetimi

Kapsam: PR #1059 (UI-TRF-1) head `b0ae0784`, tabanı `ui/claude-pc-crm-2` @ `6b216d12`; karşılaştırma tabanı repo base `a39becf4`. Bu dosya yalnız denetimdir, kod değiştirmez. Denetim head'i `b0ae0784`; 26 Kasım 2026 akşamı PR head'i `81c77286` ve aradaki tek fark `tests/e2e/compact-five-tabs.e2e.mjs` (+13). `web/i18n.js` değişmediği için anahtar tablosu aynen geçerli.

**Yöntem.** `web/i18n.js` dosyasının PR tabanı (`6b216d12`) ve head (`b0ae0784`) sürümleri `gh api contents` ile alınıp node ile import edildi; sözlükler anahtar bazında karşılaştırıldı. Sonuç: her dilde 1074 anahtar, silinen 0, eklenen **74 x 4 dil** (en/tr/ar/ru kümeleri birebir aynı). Metinlerin kullanımı `web/transfer.js` (196 satır, hepsi `t()` ile) ve `web/app.js` diff'i üzerinden kontrol edildi; #915 tablosundaki 166 `trf.*` anahtarı referans alındı. Not: `web/transfer.js` ve `tests/e2e/transfer-ui|department-landing|department-dmc` dosyaları PR #1059 ile gelen yeni dosyalardır, base `a39becf4` üzerinde yoktur; denetim #1059 head'i üzerinde yapıldı.

## 1. Anahtar tablosu (74 x 4 dil)

| anahtar | TR | EN | AR | RU | #915'te? | sorun |
| --- | --- | --- | --- | --- | --- | --- |
| `trf.download` | CSV indir | Download CSV | تنزيل CSV | Скачать CSV | yok | ok |
| `trf.notConnected` | Henüz bağlı değil: transfer hizmeti bu sunucuda kullanılamıyor. | Not connected yet: the transfer service is not available on this server. | غير متصل بعد: خدمة النقل غير متاحة على هذا الخادم. | Пока не подключено: сервис трансферов недоступен на этом сервере. | yok | ok |
| `trf.load.lead` | Transfer fiyat tablonuzu (.xlsx) yükleyin. Kaydetmeden önce neyin anlaşıldığını ve hangi satırların atlandığını görürsünüz. | Upload your transfer price sheet (.xlsx). You see what was understood and which rows were skipped before anything is saved. | ارفع جدول أسعار النقل (.xlsx). سترى ما تم فهمه والصفوف المتخطاة قبل الحفظ. | Загрузите таблицу цен на трансферы (.xlsx). До сохранения вы увидите, что распознано и какие строки пропущены. | yok | ok |
| `trf.load.file` | Fiyat tablosu | Price sheet | جدول الأسعار | Таблица цен | yok | ok |
| `trf.load.preview` | Önizle | Preview | معاينة | Предпросмотр | yok | ok |
| `trf.load.found` | {n} sözleşme bulundu | {n} contract(s) found | تم العثور على {n} عقد | Найдено контрактов: {n} | yok | ok |
| `trf.load.products` | ürün | products | منتج | продуктов | yok | ok |
| `trf.load.skipped` | Atlanan satırlar | Skipped rows | الصفوف المتخطاة | Пропущенные строки | yok | ok |
| `trf.load.row` | satır | row | صف | строка | yok | ok |
| `trf.load.history` | Önceki yüklemeler | Earlier uploads | عمليات الرفع السابقة | Предыдущие загрузки | yok | ok |
| `trf.load.noHistory` | Henüz yükleme yok. | No uploads yet. | لا توجد عمليات رفع بعد. | Загрузок пока нет. | yok | ok |
| `trf.load.col.file` | Dosya | File | الملف | Файл | yok | ok |
| `trf.load.col.status` | Durum | Status | الحالة | Статус | yok | ok |
| `trf.load.col.date` | Tarih | Date | التاريخ | Дата | yok | ok |
| `trf.col.from` | Nereden | From | من | Откуда | yok | ok |
| `trf.col.to` | Nereye | To | إلى | Куда | yok | ok |
| `trf.col.vehicle` | Araç | Vehicle | المركبة | Транспорт | yok | ok |
| `trf.col.capacity` | Kapasite | Capacity | السعة | Вместимость | yok | ok |
| `trf.col.price` | Fiyat | Price | السعر | Цена | yok | ok |
| `trf.col.class` | Sınıf | Class | الفئة | Класс | yok | ok |
| `trf.col.cancellation` | İptal | Cancellation | الإلغاء | Отмена | yok | ok |
| `trf.load.confirm` | Sözleşmeyi kaydet | Save contract | حفظ العقد | Сохранить контракт | yok | ok |
| `trf.load.cancelType` | İptal koşulu | Cancellation terms | شروط الإلغاء | Условия отмены | yok | ok |
| `trf.load.done` | Transfer sözleşmesi kaydedildi. | The transfer contract was saved. | تم حفظ عقد النقل. | Контракт на трансферы сохранён. | yok | ok |
| `trf.cancel.cancellable` | İptal edilebilir | Cancellable | قابل للإلغاء | Отмена возможна | yok | ok |
| `trf.cancel.partially_cancellable` | Kısmen iptal edilebilir | Partly cancellable | قابل للإلغاء جزئيًا | Частичная отмена | yok | ok |
| `trf.cancel.no_show` | Gelmeme kuralı | No-show rules | قاعدة عدم الحضور | Правило неявки | yok | ok |
| `trf.class.private` | Özel | Private | خاص | Индивидуальный | yok | ok |
| `trf.class.shared` | Paylaşımlı | Shared | مشترك | Групповой | yok | ok |
| `trf.class.vip` | VIP | VIP | كبار الشخصيات | VIP | yok | RU Kiril degil |
| `trf.error.generic` | İşlem başarısız. Tekrar deneyin. | The request failed. Try again. | فشل الطلب. حاول مرة أخرى. | Запрос не выполнен. Повторите. | yok | ok |
| `trf.error.FLIGHT_PAIR_REQUIRED` | Uçuş numarası ve saati birlikte girilir: ikisini de doldurun ya da ikisini de boş bırakın. | Flight number and flight time go together: fill both or leave both empty. | رقم الرحلة ووقتها يُدخلان معًا: املأ الاثنين أو اتركهما فارغين. | Номер и время рейса указываются вместе: заполните оба поля или оставьте пустыми. | yok | ok |
| `trf.error.NO_TRANSFERS_FOUND` | Dosyada transfer satırı bulunamadı. | No transfer rows were found in the file. | لم يتم العثور على صفوف نقل في الملف. | В файле не найдено строк с трансферами. | yok | ok |
| `trf.error.INVALID_XLSX` | Dosya okunabilir bir .xlsx değil. | The file is not a readable .xlsx. | الملف ليس .xlsx قابلًا للقراءة. | Файл не является читаемым .xlsx. | yok | ok |
| `trf.error.FILE_REQUIRED` | Önce bir dosya seçin. | Choose a file first. | اختر ملفًا أولًا. | Сначала выберите файл. | yok | ok |
| `trf.error.DUPLICATE_IMPORT` | Bu dosya daha önce yüklenip kaydedilmiş. | This file was already uploaded and saved. | تم رفع هذا الملف وحفظه سابقًا. | Этот файл уже был загружен и сохранён. | yok | ok |
| `trf.error.TOO_MANY_ROWS` | Dosyada çok fazla satır var. | The file has too many rows. | الملف يحتوي على صفوف كثيرة جدًا. | В файле слишком много строк. | yok | ok |
| `trf.error.FILE_TOO_LARGE` | Dosya çok büyük. | The file is too large. | الملف كبير جدًا. | Файл слишком большой. | yok | ok |
| `trf.error.CONTRACT_CHANGED` | Sözleşme değişti; yeniden arayın. | The contract changed; search again. | تغيّر العقد؛ ابحث مرة أخرى. | Контракт изменился; повторите поиск. | yok | ok |
| `trf.error.PRODUCT_NOT_PUBLISHED` | Bu teklif artık yok; yeniden arayın. | This offer is no longer available; search again. | لم يعد هذا العرض متاحًا؛ ابحث مرة أخرى. | Предложение больше недоступно; повторите поиск. | yok | ok |
| `trf.search.aria` | Transfer arama | Transfer search | بحث النقل | Поиск трансфера | yok | ok |
| `trf.search.go` | Transfer ara | Search transfers | ابحث عن نقل | Найти трансфер | yok | ok |
| `trf.search.pickup` | Alış noktası | Pick-up | نقطة الاستلام | Место подачи | yok | ok |
| `trf.search.dropoff` | Bırakış noktası | Drop-off | نقطة التوصيل | Место высадки | yok | ok |
| `trf.search.date` | Tarih | Date | التاريخ | Дата | yok | ok |
| `trf.search.adults` | Yetişkin | Adults | بالغون | Взрослые | yok | ok |
| `trf.search.children` | Çocuk | Children | أطفال | Дети | yok | ok |
| `trf.search.infants` | Bebek | Infants | رضّع | Младенцы | yok | ok |
| `trf.search.none` | Bu güzergâh ve tarih için transfer yok. | No transfers for this route and date. | لا توجد رحلات نقل لهذا المسار والتاريخ. | Нет трансферов на этот маршрут и дату. | yok | ok |
| `trf.book` | Rezervasyon yap | Book | احجز | Забронировать | yok | ok |
| `trf.booking.title` | Misafir ve uçuş | Guest and flight | الضيف والرحلة | Гость и рейс | yok | ok |
| `trf.booking.first` | Ad | First name | الاسم | Имя | yok | ok |
| `trf.booking.last` | Soyad | Last name | اللقب | Фамилия | yok | ok |
| `trf.booking.email` | E-posta | E-mail | البريد الإلكتروني | Эл. почта | yok | ok |
| `trf.booking.phone` | Telefon | Phone | الهاتف | Телефон | yok | ok |
| `trf.booking.direction` | Yön | Direction | الاتجاه | Направление | yok | ok |
| `trf.booking.flightNo` | Uçuş numarası | Flight number | رقم الرحلة | Номер рейса | yok | ok |
| `trf.booking.flightAt` | Uçuş tarihi ve saati | Flight date and time | تاريخ الرحلة ووقتها | Дата и время рейса | yok | ok |
| `trf.booking.flightLater` | Uçuş bilgisi boş bırakılıp sonra eklenebilir; rezervasyonda “uçuş bilgisi eksik” görünür. | Flight details may be left empty and added later; the booking then shows “flight info missing”. | يمكن ترك بيانات الرحلة فارغة وإضافتها لاحقًا؛ سيظهر في الحجز «بيانات الرحلة ناقصة». | Данные рейса можно оставить пустыми и добавить позже; в брони будет «нет данных о рейсе». | yok | ok |
| `trf.booking.confirm` | Rezervasyonu onayla | Confirm booking | تأكيد الحجز | Подтвердить бронь | yok | ok |
| `trf.booking.done` | Rezervasyon oluşturuldu | Booking created | تم إنشاء الحجز | Бронь создана | yok | ok |
| `trf.booking.no` | Rezervasyon no | Booking no | رقم الحجز | № брони | yok | ok |
| `trf.booking.open` | Rezervasyonu aç (voucher orada) | Open booking (voucher is there) | افتح الحجز (القسيمة هناك) | Открыть бронь (ваучер там) | yok | ok |
| `trf.dir.arrival` | Geliş | Arrival | وصول | Прилёт | yok | ok |
| `trf.dir.departure` | Gidiş | Departure | مغادرة | Вылет | yok | ok |
| `trf.dir.transfer` | Noktalar arası | Transfer between places | بين الأماكن | Между точками | yok | ok |
| `trf.flight.title` | Uçuş bilgisi | Flight information | معلومات الرحلة | Данные рейса | yok | ok |
| `trf.flight.set` | Uçuş | Flight | الرحلة | Рейс | yok | ok |
| `trf.flight.missing` | Uçuş bilgisi eksik | Flight info missing | بيانات الرحلة ناقصة | Нет данных о рейсе | yok | ok |
| `trf.flight.add` | Uçuş bilgisi ekle | Add flight info | أضف بيانات الرحلة | Добавить данные рейса | yok | ok |
| `trf.flight.change` | Uçuş bilgisini değiştir | Change flight info | غيّر بيانات الرحلة | Изменить данные рейса | yok | ok |
| `trf.list.name` | Transfer: {from} → {to} | Transfer: {from} → {to} | نقل: {from} ← {to} | Трансфер: {from} → {to} | yok | TR = EN |
| `mod.transferload` | Transfer sözleşmesi yükle | Transfer contract upload | رفع عقد النقل | Загрузка контракта на трансферы | yok | ok |
| `nav.transfer-contracts` | Transfer sözleşmesi yükle | Transfer contract upload | رفع عقد النقل | Загрузка контракта на трансферы | yok | ok |

Sonuç: 74 anahtarın **72'si temiz**. İki satır bilinçli istisna:

- `trf.class.vip`: RU değeri `VIP` (marka kısaltması, çevrilmez) - sorun değil.
- `trf.list.name`: TR = EN `Transfer: {from} → {to}` (marka-nötr şablon); AR satırı `←` kullanıyor, RTL'de doğru yön. Bu iki satır FAIL listesine girmez.

## 2. #915 (TRF-I18N) ile eşleşme

#915 tablosu üç alt-ad alanı öneriyor: `trf.contract.*`, `trf.sale.*`, `trf.ops.*` (165 anahtar, sunucu metinleri dahil). PR #1059 ise tek düz `trf.*` alanı açıyor. **74 anahtarın 0'ı #915'te birebir yok**; adlandırma ayrıştı. İki liste çakışmıyor: #915 sunucu/PDF metinleri, #1059 UI metinleri. Karar: UI anahtarları #915 tablosuna geri yazılmalı (ya da #915 "UI dışı" olarak işaretlenmeli), aksi halde aynı ekran için iki farklı anahtar adı üretilir.

## 3. FAIL listesi (Claude-PC için)

| # | dosya:satır (head b0ae0784) | sorun |
| --- | --- | --- |
| 1 | `web/app.js:134` (`navAdmin`) | `["transfer-contracts", "Transfer sözleşmesi yükle"]` - Türkçe literal. `nav.transfer-contracts` anahtarı dört dilde var (i18n.js), yani metin sabit yazılmış. TR/EN/AR/RU menüde aynı Türkçe görünür. |
| 2 | `web/i18n.js` | `nav.transfer-contracts` ve `mod.transferload` anahtarları hiçbir `web/` dosyasında `t()` ile çağrılmıyor (ölü anahtar). 1. satırdaki literal düzeltilirse `nav.transfer-contracts` kullanıma girer; `mod.transferload` yine sahipsiz. |
| 3 | `web/app.js` `dmcRouteModules` | `"transfer-contracts": "transfer"` haritası doğru, `MODULES` içinde `transfer` var (`server/permissions.ts:7`), ama base'de hiçbir ajansın paketinde `transfer` açık değil (PERM-MATRIX #860): DMC menüsünde giriş görünür, sayfa `403` döner. |
| 4 | `web/app.js` `operatorDepartments`/`dmcDepartments` | `"Product & Contracts"`, `"My Products"` gibi grup etiketleri İngilizce sabit - menü TR/AR/RU'da İngilizce kalır (`department.*` anahtarları yok, WEB-I18N-PARITY #853). Yeni satır aynı deseni sürdürüyor. |

AR/RTL notu: `web/styles.css` yeni blok `padding-inline-start` kullanıyor ve `left/right` eklemiyor - RTL'de doğru. `trf.list.name` AR değeri `←` ile yazılmış, bu da doğru. `web/transfer.js` içinde `direction`/`dir=rtl` ayarı gerekmiyor çünkü metinler `t()` üzerinden geliyor.

## 4. Testler

| test | ne kanıtlıyor |
| --- | --- |
| `tests/e2e/transfer-ui.e2e.mjs` (PR #1059, +100) | dört ekran: yükleme, arama, rezervasyon, uçuş kartı |
| `tests/e2e/department-landing.e2e.mjs` (PR #1059, yeni dosya) | menüye `transfer-contracts` girişi (1 satır güncellendi) |
| `tests/e2e/department-dmc.e2e.mjs` (PR #1059, yeni dosya) | DMC menüsünde aynı giriş |
| dil kapsamı | `tests/e2e/ui-shots.e2e.mjs` 136 PNG üretir; bu PR'da dil bazlı metin testi yok - FAIL #2 bu yüzden yakalanmıyor |
