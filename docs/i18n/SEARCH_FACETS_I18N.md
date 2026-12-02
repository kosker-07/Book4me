# SEARCH-FACETS-I18N — filtre + facet etiketleri (TR/EN/AR/RU)

Kapsam: #1488. #747 SEARCH-F1 (base `8981695`) ile her arama teklifi filtre verisi, yanit da
`facets` tasiyor. Bu belge, panelin ve facet satirlarinin ihtiyac duydugu ETIKETLERI tanimlar;
kod, sunucu veya `web/` degismez. Kaynak tipler: `server/search-filters.ts` — `OfferFilters`
(satir 70-81), `SearchFacets` (satir 109-121), `BOARD_ALIASES` (satir 13-21),
`AMENITY_ALIASES` (satir 23-45).

Bugun base'de `web/i18n.js` dil basina **506 anahtar**; `hs.f.*` paneli (18 anahtar) zaten var.
Bu yuzden yeni is **29 anahtar** (`facet.*`) ve **18 anahtarin yeniden kullanimi**. Toplam
506 -> 535 / dil.

Cakisma yok: #1441 `search.empty.*`, `search.status.*`, `search.action.*`; #1448 `map.*`.
Bu belge `facet.*` disinda yeni ad alani acmaz, `search.*`/`map.*` anahtari tekrar tanimlamaz.

## 1. Yeniden kullanilacak anahtarlar (yeni anahtar YOK)

| Ihtiyac | Anahtar (base'de var) | EN |
|---|---|---|
| Panel basligi / ac / kapat | `hs.f.title`, `hs.f.open`, `hs.f.close` | Filters / Filters / Close |
| Tumunu temizle | `hs.f.clear` | Clear all |
| Fiyat grubu | `hs.f.price`, `hs.f.min`, `hs.f.max` | Total price / Minimum price / Maximum price |
| Iptal grubu | `hs.f.cancellation`, `hs.f.free` | Cancellation / Free cancellation |
| Yildiz grubu | `hs.f.star` | Stars |
| Tesis turu | `hs.f.type` | Property type |
| Olanaklar | `hs.f.amenities` | Amenities |
| Daha fazla / az | `hs.f.more`, `hs.f.less` | Show more / Show less |
| Uzaklik | `hs.f.distance` | Distance to centre (km) |
| Etkin filtreler | `hs.f.active`, `hs.f.remove` | Active filters / Remove filter: {x} |
| Sonuc dugmesi | `hs.f.show` | Show {n} results |

`hs.f.remove`, `hs.f.show` ve `hs.f.distance` disindaki satirlar statik etiket; `{x}`/`{n}`
yer tutucularini cagiran taraf doldurur (base `t()` duz harita, enterpolasyon yok).

## 2. Yeni anahtarlar — `facet.*` (29)

Pansiyon kodu etiketleri facet `board[].code` degerlerine birebir baglanir (RO/BB/HB/FB/AI/UAI).

| key | EN | TR | AR | RU |
|---|---|---|---|---|
| `facet.board` | Board | Pansiyon | نوع الإقامة | Питание |
| `facet.board.RO` | Room only | Sadece oda | غرفة فقط | Без питания |
| `facet.board.BB` | Bed & breakfast | Oda + kahvaltı | إقامة مع فطور | Завтрак |
| `facet.board.HB` | Half board | Yarım pansiyon | نصف إقامة | Полупансион |
| `facet.board.FB` | Full board | Tam pansiyon | إقامة كاملة | Полный пансион |
| `facet.board.AI` | All inclusive | Her şey dahil | شامل كليًا | Всё включено |
| `facet.board.UAI` | Ultra all inclusive | Ultra her şey dahil | شامل كليًا بلس | Ультра всё включено |
| `facet.board.unknown` | Board not specified | Pansiyon belirtilmemiş | الإقامة غير محددة | Питание не указано |
| `facet.star` | Star rating | Yıldız sayısı | تصنيف النجوم | Категория |
| `facet.star.label` | {n}-star | {n} yıldız | {n} نجوم | {n} звёзд |
| `facet.star.unknown` | Star rating not specified | Yıldız bilgisi yok | التصنيف غير محدد | Категория не указана |
| `facet.propertyType` | Property type | Tesis türü | نوع العقار | Тип объекта |
| `facet.brand` | Brand | Marka | العلامة التجارية | Бренд |
| `facet.amenities` | Amenities | Olanaklar | المرافق | Удобства |
| `facet.amenity.airconditioning` | Air conditioning | Klima | تكييف | Кондиционер |
| `facet.amenity.bar` | Bar | Bar | بار | Бар |
| `facet.amenity.beach` | Beach | Plaj | شاطئ | Пляж |
| `facet.amenity.fitness` | Fitness centre | Spor salonu | صالة رياضية | Фитнес-центр |
| `facet.amenity.kidsclub` | Kids club | Çocuk kulübü | نادي أطفال | Детский клуб |
| `facet.amenity.parking` | Parking | Otopark | موقف سيارات | Парковка |
| `facet.amenity.petsallowed` | Pets allowed | Evcil hayvan kabul | يسمح بالحيوانات | Можно с животными |
| `facet.amenity.pool` | Pool | Havuz | مسبح | Бассейн |
| `facet.amenity.restaurant` | Restaurant | Restoran | مطعم | Ресторан |
| `facet.amenity.spa` | Spa | Spa | سبا | Спа |
| `facet.amenity.waterpark` | Water park | Su parkı | حديقة مائية | Аквапарк |
| `facet.amenity.wifi` | Wi-Fi | Wi-Fi | واي فاي | Wi-Fi |
| `facet.freeUntil` | Free cancellation until {date} | {date} tarihine kadar ücretsiz iptal | إلغاء مجاني حتى {date} | Бесплатная отмена до {date} |
| `facet.prepaid` | Prepayment required | Ön ödeme gerekli | مطلوب دفع مقدم | Требуется предоплата |
| `facet.count` | ({n}) | ({n}) | ({n}) | ({n}) |

`facet.count` facet satirindaki sayac rozetidir; `SearchFacets.board[].count`,
`star[].count`, `amenities[].count`, `propertyType[].count`, `brand[].count`,
`freeCancellation.yes|no|unknown`, `prepayment.yes|no|unknown` icin ayni anahtar kullanilir.

## 3. Kullanilmayan ama veri var: `prepayBy`, `freeCancelUntil`, `price`

- `facet.freeUntil` yalnizca `freeCancellation === true` iken basilir; tarih sunucudan
  `freeCancelUntil` (yerel saat, ofsetsiz) gelir, web tarafi bicimlendirir.
- `prepayBy` icin tarih etiketi **yeni anahtar gerektirir** ama bu turda eklenmedi:
  `facet.prepaid` "gerekli" der, tarihi `{date}` ile ikinci satirda gostermek UI karari (S1.24).
- `facets.price` (`min`/`max`, EUR string) icin `hs.f.min`/`hs.f.max` yeterli; sayi sunucudan
  `formatMinor` ile gelir, web tarafi para birimini yeniden yerelleştirmez.

## 4. AR cogul (plural) notu

`t()` duz harita; cogul/enterpolasyon yardimcisi yok. AR'da sayi ile isim iliskisi:

- `facet.star.label` — 1 icin **نجمة واحدة**, 2 icin **نجمتان**, 3-10 icin **{n} نجوم**,
  11+ icin **{n} نجمة**. Tek anahtar yalnizca 3+ icin dogrudur; 1/2 icin ayri anahtar gerekir
  (`facet.star.one`, `facet.star.two`) veya `fmt(key, {n})` icinde AR icin ozel dal.
- `facet.count` ("({n})") rakam icerdigi icin Arapca metinle karismaz; RTL'de parantez
  yonu bozulmamasi icin satir `dir` miras alir, ayri isaret gerekmez.
- `facet.amenity.*` ve `facet.board.*` tekil oldugu icin cogul kurali uygulanmaz.

## 5. RU cogul notu

`facet.star.label` RU'da uc form ister: 1 -> **{n} звезда**, 2-4 -> **{n} звёзды**,
5+ ve 11-14 -> **{n} звёзд**. Tablodaki deger 5+ icindir (otel yildizlari pratikte 1-5).
`facet.freeUntil` / `facet.prepaid` cogul icermez, "до {date}" tamlama hali dogru.

## 6. RTL ve bicim

- AR panel `dir=rtl`: `hs.f.distance` "(km)" ve fiyat araligi `min – max` tire'si RTL'de
  `–` yerine `-` ile yazilmali; CSS tarafinda `padding-inline` kullanilmali (mevcut
  `web/styles.css` deseni).
- Para: sunucu `price.min`/`max` EUR string uretir; `Intl.NumberFormat("ar-u-nu-latn")`
  kullanilmali, aksi halde AR'da Arap-Hint rakamlari cikar ve `facet.count` ile karisir.

## 7. Test ve kabul

- Sozluk paritesi: `tests/e2e/ai-center-grid.e2e.mjs:53` `equalKeys()` benzeri bir kontrolle
  4 dil ayni anahtar kumesini tasimali (bu belge 29 yeni anahtar onerir, 506 -> 535).
- Bu belge docs-only'dir; `web/i18n.js` degisikligi ayri PR (Claude-PC UI lane).
- Facet verisinin kendisi #747 testlerinde: `tests/server/search-filters.integration.test.ts`
  (S1-212 satirlari) — etiketler o testlerin kapsami disinda.
