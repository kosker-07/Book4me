# TOUR_I18N - tur ekranlari icin dort dilli metin tablosu (S1.29, UI-TOUR-1 / #1191)

Task: #1192 (SERHAT). Branch: `docs/tour-cases-i18n`. Base: `claude/clever-thompson-awnwcc` @ `ae098cda`.
Yalniz dokuman. Spec: PR #1120 @ `6a09a7a7`, S1.29 `:430-469`.

## 1. Bugun ne var (olculdu)

`ui/claude-pc-tour-1` (PR #1206, #1191) dalindaki `web/i18n.js` sunlari tasiyor:

- **56** `tour.*` anahtari, **dort dilde de 56** (`en/tr/ar/ru` anahtar kumeleri ayni, 0 eksik).
- 0 anahtar EN'e geri dusuyor: her `tour.*` satirinda AR ve RU degeri EN'den farkli.
- Toplam sozluk o dalda **1532** anahtar/dil; `tour.*` bunun %3.7'si.

Yani yukleme/liste/form ekraninin (S1-300, S1-301) metinleri **hazir**. Eksik olan, henuz yazilmamis
ekranlarin (satis sekmesi, operasyon panosu, ciktilar) metinleridir - §5.

## 2. Ad alani karari

Tek duz `tour.*` ad alani kullanilir; `tour.sale.*`, `tour.ops.*` gibi ikinci seviye **onerilmez**.
Gerekce: #1206 zaten duz tasiyor (`tour.tab.list`, `tour.col.name`, `tour.error.*`); ikinci bir
seviye ayni ekranda iki ad alani uretir. Bu, #1064'te kayda gecen `trf.*` uyusmazliginin
(`trf.contract.*` / `trf.sale.*` vs duz `trf.*`) aynisidir - tekrar etmeyelim.

## 3. `trf.*` ile yeniden kullanim

Transfer ekranlarinin anahtarlari base'de yok; PR **#1059** @ `81c77286` uzerinde 74 `trf.*`
anahtari var. Anlami birebir ayni olanlarda **yeni anahtar acilmaz**, transfer anahtari kullanilir:

| Ihtiyac | Kullanilacak anahtar | Kaynak | Not |
| --- | --- | --- | --- |
| Alinis yeri / bolge / saat | `trf.pickup.hotel`, `trf.pickup.region`, `trf.pickup.time` | #1059 | tur alinis noktalari ayni semantik |
| Tarih araliklari | `trf.from`, `trf.to` | #1059 | `tour.from`/`tour.to` #1206'da da var; yeni ekranda `trf.*` secilirse ikisi ayni metni gostermeli |
| Para birimi | `trf.currency` | #1059 | tutarlar sunucudan bicimli gelir, `web/` yeniden bicimlemez |
| Durum: iptal / tamamlandi | `trf.status.cancelled`, `trf.status.completed` | #1059 | tur durumlari farkli oldugu icin **kopyalanmaz**, §5'te `tour.status.*` |

Kural: ayni metin iki ad alaninda iki kez yazilmaz; farkli anlam tasiyorsa ayri anahtar acilir.
`tour.*` ile `trf.*` arasinda deger karsilastirmasi yapilmadan "reuse" yazilmaz (#923 dersi).

## 4. Sunucu hata kodlari vs UI anahtarlari

`feature/tour-1` (PR #1221) dallindaki kodlar `server/tour-routes.ts` ve `server/tour-sale-routes.ts`
icinde; UI anahtarlari #1206'da. Olcum: **17** hata kodu, **2** karsiligi var, **1** yanlis eslesme.

| Sunucu kodu | HTTP | UI anahtari bugun | Islem |
| --- | --- | --- | --- |
| `NOT_FOUND` | 404 | `tour.error.NOT_FOUND` | tamam |
| `INVALID_DATE` | 400 | `tour.error.INVALID_DATE` | tamam |
| `TOUR_SOLD_OUT` | 409 | `tour.error.SOLD_OUT` | **uyusmuyor**: cagiran `tour.error.TOUR_SOLD_OUT` arar, bulamaz, generic'e duser |
| `TOUR_INVALID` | 400 | yok (alan hatalari ayri gosterilir) | `tour.error.TOUR_INVALID` ekle |
| `VALIDATION_FAILED` | 400 | yok | alan bazli gosterim yeterli, genel metin `tour.error.generic` |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | yok | `tour.error.RETRY` ekle (kullaniciya "tekrar dene" demek yeterli) |
| `QUOTE_EXPIRED` | 409 | yok | `tour.error.QUOTE_EXPIRED` |
| `INVALID_QUOTE` | 400 | yok | `tour.error.QUOTE_EXPIRED` ile ayni metin kullanilabilir |
| `QUOTE_AGENCY_MISMATCH` | 403 | yok | `tour.error.generic` |
| `PARENT_BOOKING_NOT_FOUND` | 404 | yok | `tour.error.generic` |
| `TOUR_NOT_ENABLED` | 403 | yok | `tour.notEnabled` (ekran bos durumu) |
| `OWNER_AGENCY_REQUIRED` | 400 | yok | yalniz operator paneli; `tour.error.OWNER_REQUIRED` |
| `INVALID_OWNER_AGENCY` | 400 | yok | ayni anahtar |
| `PLATFORM_OWNER_MISSING` | 409 | yok | operator kurulum hatasi, `tour.error.generic` |
| `CHILD_AGE_OUT_OF_RANGE` | 409 | yok | `tour.error.CHILD_AGE` |
| `UNSUPPORTED_CURRENCY_SCALE` | 400 | yok | `tour.error.generic` |
| `BOOKING_NOT_FOUND` | 404 | yok | `tour.error.NOT_FOUND` |

Ek not: `tour.error.INVALID_PRICE` #1206'da var ama **sunucuda karsiligi yok** (olu anahtar,
#1064'teki "anahtar var, cagiran yok" sinifinin tersi). Silinmesi icin UI PR'inda karar gerekir.

## 5. Onerilen yeni anahtarlar (20)

Satis sekmesi, operasyon panosu ve ciktilar icin. Ad alani duz; EN degerleri kisa tutuldu.

| Anahtar | EN | TR | AR | RU |
| --- | --- | --- | --- | --- |
| `tour.search.title` | Tour search | Tur arama | البحث عن جولات | Поиск туров |
| `tour.col.departure` | Departure | Kalkis | المغادرة | Отправление |
| `tour.col.guide` | Guide | Rehber | المرشد | Гид |
| `tour.col.vehicle` | Vehicle | Arac | المركبة | Транспорт |
| `tour.col.driver` | Driver | Sofor | السائق | Водитель |
| `tour.seatsLeft` | Seats left | Kalan koltuk | المقاعد المتبقية | Осталось мест |
| `tour.minPax` | Minimum pax | En az kisi | الحد الأدنى للأشخاص | Минимум человек |
| `tour.status.planned` | Planned | Planlandi | مخطط | Запланировано |
| `tour.status.guideAssigned` | Guide assigned | Rehber atandi | تم تعيين المرشد | Гид назначен |
| `tour.status.started` | Started | Basladi | بدأت | Начата |
| `tour.status.completed` | Completed | Tamamlandi | مكتملة | Завершена |
| `tour.status.noShow` | No-show | Gelmedi | لم يحضر | Неявка |
| `tour.assign.guide` | Assign guide | Rehber ata | تعيين مرشد | Назначить гида |
| `tour.assign.conflict` | Guide, vehicle or driver overlaps another job. The assignment still goes through. | Rehber, arac veya sofor baska isle cakisiyor. Atama yine de yapilir. | تعارض في المرشد أو المركبة أو السائق مع مهمة أخرى. يمكن المتابعة. | Гид, транспорт или водитель заняты в другой задаче. Назначить всё равно можно. |
| `tour.cancelDeparture` | Cancel departure | Kalkisi iptal et | إلغاء المغادرة | Отменить отправление |
| `tour.mergeDeparture` | Merge departures | Kalkislari birlestir | دمج المغادرات | Объединить отправления |
| `tour.export.guideList` | Guide list | Rehber listesi | قائمة المرشد | Список гида |
| `tour.export.pickupList` | Pickup list | Alinis listesi | قائمة الالتقاط | Список сбора |
| `tour.export.dailyReport` | Daily report | Gunluk rapor | تقرير يومي | Дневной отчёт |
| `tour.soldOut` | Sold out | Doldu | نفدت المقاعد | Мест нет |

Toplam: 56 (bugun) + 20 = **76** `tour.*` anahtari, dort dilde. `tour.soldOut` ile
`tour.error.SOLD_OUT` ayni metni tasimali; ikisi ayri ekran icin (liste rozeti / hata mesaji).

## 6. AR / RTL notlari

- **Muhur (`.special-offer-seal`, `web/styles.css:1310`)** `text-transform: uppercase` +
  `letter-spacing:.04em` tasiyor. Marka terimi Ingilizce kaldigi icin ceviri gerekmez, ama AR
  ekranda harf araligi Arapca bir metne uygulanirsa kelimeyi bozar. Kural: muhur metni **ceviri
  disi** (marka) tutulur; `[dir="rtl"] .special-offer-seal` icin `letter-spacing:normal`.
- **Alinis listesi tablosu** kolon sirasi RTL'de aynalanmali: `padding-left/right` yerine
  `padding-inline-start/end` (bugun `web/styles.css` tur bolumunde fiziksel `left/right` yok, 0 bulgu).
- **Tarih ve saat** AR'de `dir="rtl"` ile `2026-12-01 09:00` karisik yone duser; tablo hucrelerinde
  `dir="ltr"` + `unicode-bidi:isolate` gerekir.
- **Para** sunucudan bicimli gelir (`TRY 1.250,00` gibi); `web/` tarafi yeniden bicimlemez, yalniz
  basamak gruplamasini degistirmez.
- **Dil adlari** (`languages` alani) serbest metin; AR ekranda da urunun yukledigi dille gelir,
  ceviri beklenmez.

## 7. Kapsam

Bu tablo UI-TOUR-1'in (#1191) yukleme ekranini **degistirmez**; yalniz eksik anahtarlari ve hata
kodu eslesmesini kaydeder. Uygulama PR'i (#1206 veya devami) `tour.*` duz ad alanini korumali ve
`tour.error.SOLD_OUT` -> `tour.error.TOUR_SOLD_OUT` duzeltmesini yapmalidir.
