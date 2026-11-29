# PILOT-GUIDE-AGENCY — V1 otel akışı için alt acente adım adım kılavuzu

| Alan | Değer |
|---|---|
| Kapsam | V1 otel araması, rezervasyon, onay, belge, iptal |
| Kullanıcı | `sub_agency` (alt acente) kullanıcısı |
| Sürüm | base `86db134`, 25 Kasım 2026 |
| Dil | Türkçe (Bölüm 1-13), İngilizce özet (Bölüm 14) |
| Şartname | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.1, §S1.2, §S1.4, §S1.8, §S1.11, §S1.24 |
| Test kanıtı | Bölüm 13 |

Bu kılavuz pilot alt acentenin ekranda gördüğü akışı anlatır. Her davranışın arkasındaki
kod satırı ve test Bölüm 13'tedir. Kodda olmayan hiçbir adım burada "yapılabilir" diye
yazılmadı; eksik olanlar Bölüm 12'de açıkça listelendi.

---

## 1. Bu kılavuz kimin için

Alt acente (`sub_agency`) kullanıcısı bu panelde yalnız kendi acentesinin işini görür:

- Kendi otel aramalarını yapar, fiyat görür, rezervasyon oluşturur.
- Kendi rezervasyonlarının durumunu, geçmişini, ödeme ve iptal bilgisini görür.
- Kendi onaylanmış rezervasyonunun voucher'ını, bekleyen veya onaylanmış rezervasyonunun
  proformasını indirir.

Alt acentenin **yapamadığı** işler:

- Başka bir acentenin rezervasyonunu görmek. Böyle bir kimlik istendiğinde cevap, hiç
  olmayan bir kimlikten farksızdır: `404 BOOKING_NOT_FOUND` (§S1.2, S1-002).
- Onaylanmış bir rezervasyonu iptal etmek. Bu iş DMC'de de yoktur; yalnız operatör
  (back office) yapar (Bölüm 10).
- Kendi kredisini, markup'ını veya ürün görünürlüğünü değiştirmek. Bunlar DMC ve
  operatör tarafındadır (§S1.3, S1-022).
- Alt acente hesabı, adres ve alt hesap zinciri açmak. Bunu DMC yöneticisi yapar
  (§S1.5, S1-046, S1-047).

> Pilot'ta üç ayrı ekran karıştırılmasın: **alt acente paneli** (sizin ekranınız),
> **DMC paneli** (kredi onayı, ürün yayını) ve **operatör/back office** (onay, iptal,
> proforma). Aynı rezervasyon üç panelde farklı düğmelerle görünür.

---

## 2. Giriş ve panel kapısı

1. `https://agent.bed4book.com/app/` adresini açın. Giriş ekranı gelir.
2. E-posta ve şifre ile girin (`POST /api/auth/login`). İlk girişten sonra şifre
   değiştirme zorunluluğu ve TOTP zorunluluğu vardır (§S1.12, S1-122).
3. Giriş sonrası oturum çerezi ile devam edilir. 60 dakika işlem yapılmazsa oturum düşer
   (`server/security.ts:5`, S1-126); sayfa yenilendiğinde tekrar giriş istenir.
4. Üst çubukta dil seçimi vardır. Seçim kullanıcı profiline yazılır ve sonraki girişlerde
   korunur (§S1.8, S1-072).
5. Sol menüde alt acente için arama, rezervasyonlar ve ilgili departman başlıkları
   görünür. Bir modül görünmüyorsa sebep **paket**tir, hata değildir: menü,
   paketin modül listesi + sözleşme + rol izni kesişiminden üretilir
   (`server/permissions.ts`, `fromRow()`). Eksik modül için DMC yöneticisine başvurun.

**Sık karşılaşılan iki durum**

| Belirti | Sebep | Çözüm |
|---|---|---|
| Giriş sonrası menü neredeyse boş | Paket modülü veya sözleşme kapsamı eksik | DMC yöneticisi paketi ve sözleşmeyi kontrol eder |
| "Yetki gerekli" ekranı | O ekran o role kapalı (ör. dağıtım kuralları yalnız operatör) | İşi ilgili role devredin |

---

## 3. Arama: kriterler

Arama tek ekranda yapılır ve tek istekle gider: `POST /api/agency/searches`
(`server/app.ts:411`; rol kapısı `sub_agency` + `system_admin`).

Zorunlu ve isteğe bağlı alanlar:

| Alan | Kural | Hata |
|---|---|---|
| Giriş / çıkış tarihi | Geçerli takvim tarihi; çıkış > giriş | `VALIDATION_FAILED` |
| Oda sayısı | 1-5 oda. 6. oda sunucuda reddedilir | `VALIDATION_FAILED` (`rooms`) |
| Gece sayısı | En çok 60 gece; varsayılan üst sınır **21 gece**, otel sözleşmesi uzatabilir | `MAX_STAY` / `VALIDATION_FAILED` |
| Oda başına yetişkin | Oda sayısı kadar en az 1 yetişkin | `AT_LEAST_ONE_ADULT_PER_ROOM` |
| Çocuk yaşları | 0-17; yaş listesi uzunluğu çocuk sayısına eşit; odalara dağıtılan yaşların toplamı genel listeyle aynı | `ARRAY_OF_AGES_0_TO_17`, `LENGTH_MUST_EQUAL_CHILDREN`, `MUST_MATCH_TOTAL_CHILD_AGES` |
| Uyruk | **Her** misafir için ayrı ISO-2 uyruk (yetişkin + çocuk). Uyruk boşsa arama 400 döner | `NATIONALITY_REQUIRED` |
| Ödeme para birimi | Seçilen para birimi aktif kur listesinde olmalı | `PAYMENT_CURRENCY_NOT_SUPPORTED` |
| Kur | Seçilen para birimi için kur yoksa arama fiyat üretmez | `409 FX_RATE_UNAVAILABLE` |
| Otel adı / konum (isteğe bağlı) | En çok 100 karakter; Türkçe küçük harfe çevrilerek eşlenir | `INVALID_LOCATION` |

Notlar:

- **Uyruk ile ikamet ülkesi ayrı şeydir** (§S1.24, S1-210). Fiyat uygunluğu uyruğa bakar;
  ikamet ülkesi ayrı saklanır. Pilot'ta uyruğu misafirin pasaport ülkesi olarak girin.
- Çocuk fiyatı kontrat yaş bantlarından hesaplanır (§S1.24, S1-214). Aynı yaş, farklı
  otelde farklı sonuç verebilir; bu hata değil, kontrat farkıdır.
- Arama **her tedarikçiyi yanıt vermeden önce** çözer. Yani "ilk sonuç 3-5 saniyede gelsin"
  hedefi (S1-215) bugünkü mimaride kısmen karşılanır: yanıt, tüm adaylar fiyatlandıktan
  sonra döner. Pilot'ta yavaş aramada ekranı yenilemeyin, bekleyin.
- Arama stoğu **tutmaz**. Fiyat 30 dakika geçerlidir; bu fiyat geçerliliğidir, oda
  garantisi değildir (`server/quotes.ts:6`, `:49`).

---

## 4. Sonuç kartını okumak

Her kart bir **fiyat teklifi**dir, bir otel değil. Aynı otel, farklı oda/pansiyon
kombinasyonlarıyla birden çok kart üretebilir (`web/app.js:2293`).

Kartta bulunan alanlar ve anlamları:

| Alan | Anlamı |
|---|---|
| Otel adı, konum, yıldız | Ürün künyesi. Yıldız `category` alanıdır. |
| Oda adı | Satılan oda tipi. Aynı otelde "Standart" ve "Deluxe" ayrı karttır. |
| Pansiyon | Örn. BB (oda+kahvaltı), HB, AI. Kısaltmalar otelin pansiyon kodudur. |
| Toplam fiyat | Seçilen oda sayısı ve misafir dağılımı için **tüm konaklama** toplamı. |
| Para birimi | Sözleşme para birimi. Ödeme para birimi farklıysa `payment` alanı ayrı gelir. |
| Ödeme tutarı ve kur | Ödeme para birimi sözleşmeden farklıysa kart `payment.total` ve `fx` gösterir; kur anı ve kaynağı fiyata gömülüdür. |
| İptal koşulu | `cancellationPolicy` metni. Boş olabilir; bu "cezasız" demek değildir, sözleşme metnine bakılır. |
| Ödeme koşulu | `paymentTerms` metni (ör. konaklama öncesi ödeme). |
| Gece dökümü | `nights[]` her gecenin fiyatını verir; toplam bunun yuvarlanmış halidir. |

Kartın arkasındaki **teklif kimliği** (`quoteId`) imzalıdır ve aramadan sonra **30 dakika**
geçerlidir. 30 dakikayı geçen kartla rezervasyon denemesi `409 QUOTE_EXPIRED` döner ve
hiçbir kayıt oluşmaz; yeniden arama yapmak gerekir.

> Praktik kural: teklif ekranı açıldıktan sonra 30 dakika içinde bitirin. Pilot'ta
> "müşteri sonra karar verir" akışı için kartı yeniden arayın, eski kartı kullanmayın.

---

## 5. Filtre, sıralama, sayfalama

**Sonuç sayısı** `page` / `limit` ile sayfalanır: varsayılan 50, en çok 100
(`INVALID_PAGINATION` sınır dışında). "Daha fazla göster" bir sonraki sayfayı ister.

**Sunucu tarafında** yalnız iki daraltma vardır:

1. `location` metni (otel adı + konum içinde arama).
2. Sayfalama.

**Arayüz tarafında** şu filtreler çalışır: fiyat aralığı, pansiyon, yıldız, ücretsiz iptal,
otel adına göre sıralama, fiyata göre artan/azalan sıralama. Bunlar **yeni bir sunucu
araması yapmaz**, gelen listeyi daraltır. Bu yüzden:

- Filtre uyguladığınızda sonuç "boş" görünüyorsa önce filtreyi temizleyin; sonra aramayı
  genişletin (tarih, oda sayısı, uyruk).
- Filtre sonucu sayfa başına 50 kartla sınırlıdır. 50'den fazla uygun kart varsa
  "Daha fazla göster" ile devam edin, sonra filtreleyin.

> **Pilot notu:** Ayrı filtre paneli (fiyat kaydırıcısı, pansiyon/yıldız çipleri, sıralama
> açılır menüsü) PR #730 ile geliyor ve base'de yok. Ayrıca `filter.*` / `sort.*` çeviri
> anahtarları da yok (`I18N_R2_strings.md`). Panel geldiğinde metinler bir süre İngilizce
> kalabilir; bu bir hata değil, sıralı teslimattır.

---

## 6. Rezervasyon formu

Akış: kart → **Rezervasyon** → form → **Taslak** veya **Onayla/Gönder**.

### 6.1 Form alanları

| Grup | Alan | Kural |
|---|---|---|
| Misafir | Ad, soyad | Zorunlu, en çok 100 karakter |
| Misafir | E-posta | Zorunlu, geçerli biçim, en çok 254 karakter |
| Misafir | Telefon | Zorunlu, ülke kodlu biçim |
| Misafir | Uyruk | Zorunlu, ISO-2 ülke kodu |
| Misafir | Operasyon notu | **Zorunlu** (en çok 2000 karakter). Boş bırakılırsa `VALIDATION_FAILED` |
| Konaklama | Oda ve misafir dağılımı | Aramadaki dağılımla **birebir** aynı olmalı |
| Diğer misafirler | Reşit olmayan lider misafir dışındaki her kişi | Ad-soyad zorunlu; çocuklar için yaş/ad eşleşmesi |

> Operasyon notu alanı pilot'ta sık atlanır. Otelin göreceği tek serbest metindir
> (ör. "geç giriş 23:00", "bebek yatağı"). Boş gönderim reddedilir.

### 6.2 Taslak ve gönderim

| İşlem | Uç nokta | Sonuç |
|---|---|---|
| Taslak kaydet | `POST /api/agency/bookings` gövdede `asDraft: true` | `201`, durum `draft`. **Stok tutmaz**, kredi kullanmaz. |
| Taslağı gönder | `POST /api/agency/bookings/:id/submit` | Sözleşme, fiyat, kur yeniden doğrulanır; stok tutulur; durum `pending` veya `awaiting_credit_approval` |
| Doğrudan gönder | `POST /api/agency/bookings` (taslak değil) | Aynı doğrulamalar; `201` + rezervasyon numarası |

Taslak gönderiminde fiyat değişmişse `409 PRICE_CHANGED`, stok yoksa
`409 ALLOTMENT_UNAVAILABLE`, kontrat artık geçerli değilse `409 PRODUCT_NOT_PUBLISHED`
döner ve **hiçbir şey yazılmaz**. Müşteriye fiyat teyidi vermeden önce taslağı gönderip
yanıtı bekleyin.

### 6.3 Tekrarlı gönderim (çift rezervasyon koruması)

Her `POST` isteği bir `Idempotency-Key` başlığı taşır (en çok 128 karakter).

- Aynı anahtar + aynı gövde → **aynı rezervasyon** döner, ikinci kayıt açılmaz.
- Aynı anahtar + farklı gövde → `422 IDEMPOTENCY_KEY_REUSED`.
- Başlık hiç yoksa → `400 IDEMPOTENCY_KEY_REQUIRED`.

> Ekranda "gönder"e iki kez basmak pilot'ta en sık görülen panik sebebidir. İki tıklama
> iki rezervasyon **yapmaz**; arayüz aynı anahtarı yeniden kullanır. Yine de yanıt
> gelmeden sayfayı yenilemeyin.

### 6.4 Rezervasyon sırasında dönen iş hataları

| Kod | Anlamı | Ne yapmalı |
|---|---|---|
| `409 QUOTE_EXPIRED` | Teklif 30 dakikayı geçti | Yeniden arayın, yeni kart seçin |
| `409 PRICE_CHANGED` | Fiyat değişti | Yeni fiyatı müşteriye bildirin, yeni teklifle tekrar deneyin |
| `409 ALLOTMENT_UNAVAILABLE` | O gecelerden biri satıldı | Tarih/oda değiştirin |
| `409 QUOTE_OCCUPANCY_MISMATCH` | Formdaki oda/misafir dağılımı aramadan farklı | Aynı dağılımla yeniden arayın |
| `409 QUOTE_NATIONALITY_MISMATCH` | Uyruk listesi aramadan farklı | Uyrukları düzeltip yeniden arayın |
| `409 OCCUPANCY_EXCEEDS_CAPACITY` | Oda kapasitesi aşıldı | Oda sayısını artırın veya kişi azaltın |
| `404 PRODUCT_NOT_PUBLISHED` | Otel/oda artık yayında değil | Listeyi yenileyin |
| `400 VALIDATION_FAILED` | Alan hatası; gövdede alan-alan mesaj var | Mesajdaki alanı düzeltin |

---

## 7. Rezervasyon durumları ve onay

| Durum | Kim oluşturur | Anlamı | Stok | Kredi |
|---|---|---|---|---|
| `draft` | Alt acente (Taslak) | Henüz gönderilmedi | Tutmaz | Kullanmaz |
| `awaiting_credit_approval` | Sistem (limit aşımı) | DMC onayı bekliyor | **Tutmaz** | Rezerve edilmiş sayılır, deftere yazılmaz |
| `pending` | Sistem (limit içinde) | Operatör onayı bekliyor | Tutar | Deftere yazılmaz |
| `approved` | Operatör (back office) | Kesinleşti | Tutar | Defter kaydı oluşur |
| `rejected` | Operatör veya DMC (kredi reddi) | Reddedildi | Bırakılır | Kayıt yok |
| `cancelled` | Alt acente (`draft`, `awaiting_credit_approval`, `pending`; ekranda yalnız `draft`/`pending`), operatör (her durum) | İptal | Bırakılır | Ters kayıt + varsa ceza |

Akış:

```
kart ──► [Taslak] ──submit──┐
  └──── doğrudan gönder ────┴──► limit içinde ──► pending ──BO onayı──► approved
                                  limit aşımı ──► awaiting_credit_approval
                                                     ├─ DMC onayı ──► pending
                                                     └─ DMC reddi ──► rejected
```

Pratik noktalar:

- **Kredi onayı ile operatör onayı iki ayrı adımdır.** Limit aşımında DMC onaylar, sonra
  kayıt yine `pending` olur ve operatör onayı bekler. Pilot'ta "DMC onayladı, neden
  voucher yok?" sorusunun cevabı budur.
- `awaiting_credit_approval` durumu **stok tutmaz**. Onay gecikirse oda satılabilir; DMC
  onayladığında stok yeniden doğrulanır ve yoksa kayıt reddedilir.
- Onaylanmış rezervasyonun fiyatı, uyruğu veya dağılımı değişmez. Değişiklik gerekiyorsa
  iptal + yeniden rezervasyon, ya da operatörün müdahale araçları (§S1.11, S1-113).

> **Arayüz boşluğu (pilot'ta bilinmeli):** `awaiting_credit_approval` durumu ekranda ham
> anahtar olarak görünür. Diğer durumlar sabit Türkçe etiketle basılır (`statusTR`,
> `web/app.js:2467`): `draft` = Taslak, `pending` = Bekliyor, `approved` = Onaylandı,
> `rejected` = Reddedildi, `cancelled` = İptal edildi. Bu etiketler arayüz dili ne olursa
> olsun Türkçedir; `status.*` çeviri anahtarı `web/i18n.js` içinde yoktur. Pilot'ta doğru
> okuma: `Bekliyor` = operatör onayı bekliyor, `awaiting_credit_approval` = DMC kredi onayı
> bekliyor.

---

## 8. Kredi limiti ve onay kuyruğu

Kredi limiti **EUR** cinsindendir ve acente kaydında tutulur (`agencies.credit_limit_eur`).

Hesap: açık rezervasyonların ( `pending` + `approved` ) dondurulmuş ödeme tutarı × EUR
kuru toplamı + yeni rezervasyon > limit ise rezervasyon `awaiting_credit_approval` olur
(`server/app.ts:759`).

Sonuçları:

- Limit yoksa (`NULL`) hiçbir rezervasyon beklemez.
- Limit aşımı bir "hata" değildir; kayıt oluşur ve onay bekler. Müşteriye "rezervasyon
  alındı, onay bekliyor" demek doğrudur.
- Aynı açık rezervasyonlar limiti doldurduğu için ikinci rezervasyon sürpriz şekilde
  onaya düşebilir. Pilot'ta günlük açık rezervasyon toplamını takip edin.
- Reddedilen kayıt limiti geri açar; iptal edilen kayıt da geri açar.

Onay mercii **DMC**'dir: `GET /api/dmc/credit-approvals` kuyruğu, `approve` / `reject`
uçları (`server/app.ts:931`, `:942`, `:976`). Alt acentenin bu ekranda düğmesi yoktur;
bekleyen kayıt için DMC yöneticisine başvurulur. Operatör de bu kuyruğu göremez; kredi
zinciri DMC ile alt acente arasındadır (§S1.4, S1-030..S1-035).

---

## 9. Belgeler: voucher ve proforma

| Belge | Hangi durumda | Kim indirir | Kural |
|---|---|---|---|
| Voucher (PDF) | **Yalnız `approved`** | Alt acente (kendi), operatör, DMC (kendi oteli) | Onaylanmamış kayıtta `409 VOUCHER_REQUIRES_APPROVED_BOOKING` |
| Proforma (PDF) | `pending` veya `approved` | Alt acente (kendi), operatör | Diğer durumlarda `409 PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` |

Voucher içeriği: BED4BOOK satıcı bilgisi, rezervasyon numarası, otel, giriş/çıkış, gece
sayısı, oda ve pansiyon, misafir adı, yetişkin/çocuk ve yaşlar, uyruk, iptal koşulu,
ödeme koşulu, operasyon notu, acente adı. Belge dili **acente kaydındaki
`document_language`** alanıdır; kullanıcının o anki arayüz dili değildir (§S1.8, S1-072).
Pilot'ta dili değiştirmek için DMC'den acente kaydının dilini güncellemesini isteyin.

Her voucher üretimi SHA-256 özetiyle `vouchers` tablosuna ve audit kaydına yazılır.
Aynı rezervasyon için birden çok kez indirilebilir; her indirme ayrı satırdır.

Proforma, **operatör** tarafından düzenlenir; alt acente yalnız indirir. Proforma
numarası BED4BOOK serisindendir ve düzeltme yeni sürüm numarası üretir; eski sürüm
silinmez, geçmiş listelenir.

> **Arayüz boşluğu:** rezervasyon detay ekranı "Voucher PDF" ve "Proforma PDF"
> düğmelerini **her durumda** gösterir (`web/app.js:1284-1285`). Onay bekleyen kayıtta
> tıklanırsa 409 döner. Pilot'ta bu düğmeleri yalnız durum `approved` olduğunda
> kullanın; "düğme var, demek ki belge var" varsayımı yanlıştır.

---

## 10. İptal ve iptal cezası

| Durum | Alt acente iptal edebilir mi | Not |
|---|---|---|
| `draft` | Evet | Stok yok, ceza yok |
| `awaiting_credit_approval` | **Evet (sunucu), ekranda düğme yok** | Onay bekleyen kaydı iptal etmek için operasyona başvurun |
| `pending` | Evet | ceza kuralı uygulanır |
| `approved` | **Hayır** | `409 CANCEL_NOT_ALLOWED`; iptali operatör yapar |
| `rejected` / `cancelled` | — | Zaten kapalı |

Sunucu kuralı: iptal yalnız `draft`, `awaiting_credit_approval`, `pending` durumlarından
yapılır (`server/app.ts:1114`). Onaylanmış kayıtta `409 CANCEL_NOT_ALLOWED` döner.
DMC (`master_agency`) rolünün iptal hakkı hiç yoktur; DMC denemesi de aynı 404'ü alır
(S1-112, `booking.integration.test.ts` test 08).

**İptal cezası nasıl hesaplanır.** Oran planının iptal koşulu (`cancellation_policy`)
okunur:

- `freeUntilDays`: girişten kaç gün öncesine kadar cezasızdır.
- `penaltyType` ve `penaltyValue`: yüzde veya gece sayısı.
- `deadline`: cezanın başladığı tarih.
- `fee`: o an iptal edilirse ödenecek tutar.

Bu bilgiyi **rezervasyon yapmadan önce** almak için:
`GET /api/bookings/:id/cancel-quote` (`server/cancel-penalty-routes.ts`). Pilot'ta bu
çağrıyı operasyon ekibi yapar; arayüzde "iptal cezası önizleme" ekranı **yoktur**
(`web/app.js` içinde `cancel-quote` geçmez).

Cezanın muhasebeleşmesi: kayıt `cancelled` olduğunda tek bir `booking_cancel_penalty`
defter satırı yazılır (migration `092_cancel_penalty.sql`, trigger). Kurallar:

- Rezervasyon başına **en çok bir** ceza satırı yazılır.
- Doğrudan DMC satışında (alıcı = satıcı) para hareketi olmadığı için ceza satırı yazılmaz.
- Cezası ödenmiş kayıt yeniden iptal edilemez; işlem idempotenttir.

İptal sonrası o gece stokları serbest kalır ve **tam bir kez** iade edilir
(`booking.integration.test.ts` test 12). İptalden sonra hemen aynı tarihleri arayarak
odanın geri geldiğini doğrulayabilirsiniz.

---

## 11. Hata kodları ve ne yapmalı

| HTTP | Kod | Nerede | Ne yapmalı |
|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Arama, rezervasyon | Gövdedeki alan mesajına bakın |
| 400 | `NATIONALITY_REQUIRED` | Arama | Her misafire uyruk girin |
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | Rezervasyon | İstemci hatası; ekibi bilgilendirin |
| 400 | `INVALID_LOCATION` | Arama | Konum metnini 100 karaktere indirin |
| 400 | `INVALID_PAGINATION` | Arama | `page ≥ 1`, `1 ≤ limit ≤ 100` |
| 401 | `INVALID_CREDENTIALS` / oturum | Giriş | Şifre veya oturum süresi |
| 403 | `AGENCY_CONTEXT_REQUIRED` | Tüm acente uçları | Kullanıcı bir acenteye bağlı değil; DMC düzeltir |
| 403 | `CANCEL_NOT_ALLOWED` | Onaylı kayıt iptali | İptali operatörden isteyin |
| 404 | `BOOKING_NOT_FOUND` | Detay, belge, iptal | Kayıt sizin değil, yok, ya da iptal hakkınız yok |
| 404 | `PRODUCT_NOT_PUBLISHED` | Rezervasyon | Ürün yayından çıkmış; yeniden arayın |
| 409 | `QUOTE_EXPIRED` | Rezervasyon | Yeni arama, yeni teklif |
| 409 | `PRICE_CHANGED` | Rezervasyon | Yeni fiyatı müşteriye bildirin |
| 409 | `ALLOTMENT_UNAVAILABLE` | Rezervasyon | Stok yok; tarih değiştirin |
| 409 | `QUOTE_OCCUPANCY_MISMATCH` | Rezervasyon | Aynı dağılımla yeniden arayın |
| 409 | `QUOTE_NATIONALITY_MISMATCH` | Rezervasyon | Uyrukları düzeltin, yeniden arayın |
| 409 | `OCCUPANCY_EXCEEDS_CAPACITY` | Rezervasyon | Oda artırın |
| 409 | `VOUCHER_REQUIRES_APPROVED_BOOKING` | Voucher | Rezervasyon henüz onaylı değil |
| 409 | `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` | Proforma | Kayıt iptal/reddedilmiş |
| 409 | `FX_RATE_UNAVAILABLE` | Arama, rezervasyon | Para birimi kurunu bekleyin |
| 422 | `IDEMPOTENCY_KEY_REUSED` | Rezervasyon | Aynı anahtarla farklı gövde; yeni anahtar |

Hata gövdesi bugün `{ "error": "KOD" }` biçimindedir; `detail` yalnız bazı uçlarda
vardır. Bu, V1 API sözleşmesiyle aynıdır (ayrıntı: `docs/analysis/API_OUT_v1.md`).

---

## 12. V1'de olmayan işler ve bilinen arayüz boşlukları

Pilot'ta bu başlıkları vaat etmeyin:

| Konu | Bugünkü durum | Kanıt |
|---|---|---|
| Ayrı filtre paneli | PR #730, base'de yok; `filter.*` anahtarları yok | `web/app.js`, `web/i18n.js` |
| İptal cezası önizlemesi | Sunucu var, ekran yok | `cancel-penalty-routes.ts` vs `web/app.js` |
| Durum etiketlerinin çevirisi | Etiketler sabit Türkçe (`statusTR`); `awaiting_credit_approval` ham basılır | `web/app.js:2467`; `web/i18n.js` içinde `status.*` yok |
| Yeni fiyat onay akışı | Yeniden fiyatlama ucu yok; `PRICE_CHANGED` tek genel mesaj | `web/app.js:2455` |
| Otel bazında gruplama | Kart = teklif; aynı otel birden çok kart | `web/app.js:2293` |
| Flight / transfer / tur satışı | Menü metni var, satış yok (V1 dışı) | `web/app.js` `soon-flight` |
| Ödeme takvimi | Modül var, ucu ve ekranı yok | `server/payment-schedule.ts` çağrısız |
| Tedarikçi (Hotelbeds) araması | Yalnız operatör görebilir; alt acente kapalı | `web/app.js` `canSearchHotelbeds` |
| Acente kendi kredisini görme | Ekran yok; limit aşımı yalnız durum olarak yansır | `server/app.ts:759` |

Ayrıca rezervasyon listesi (`GET /api/agency/bookings`) **filtre kabul etmez**: son 500
kaydı yeniden-eskiye döner (`server/app.ts:992`). Ekrandaki durum/tarih filtreleri alt
acente için sunucuya gitmez; sonuç değişmez. Bunu pilot'ta "filtre çalışmıyor" olarak
bildirmeyin, bilinen durumdur. Operatör listesinde aynı filtreler sunucuda çalışır
(`S1-114`).

---

## 13. Kanıt tablosu

| Davranış | Kod | Test |
|---|---|---|
| Arama yalnız alt acente + sistem yöneticisi | `server/app.ts:411` | `tenant-404-sweep`, `f1-permissions` |
| En çok 5 oda | `server/validation.ts:7` | `booking.integration.test.ts:452` (S1-211) |
| 21 gece varsayılan üst sınır | `server/app.ts:319` | `occupancy-booking.integration.test.ts:84` (S1-213) |
| Çocuk fiyatı yaş bandı | `server/validation.ts:71`, `occupancy-pricing.ts` | `child-age-bands.integration.test.ts` (S1-214), `occupancy-pricing.test.ts:30` |
| Teklif 30 dakika | `server/quotes.ts:6` | `tests/server/rules.test.ts` (QUOTE_EXPIRED) |
| Rezervasyon, taslak, idempotency, iptal | `server/app.ts:769` | `booking.integration.test.ts` (S1-211) |
| Kredi aşımı → onay, stok tutmama | `server/app.ts:759` | `dmc-credit.integration.test.ts` C1-C4, S1-033a, S1-034a-c |
| DMC kredi kuyruğu ve karar | `server/app.ts:931`, `:942`, `:976` | `dmc-credit.integration.test.ts` C3-C4 |
| Voucher yalnız onaylı kayıtta | `server/app.ts:1422` | `v1-flows.integration.test.ts` A2/A3 |
| Proforma yalnız pending/approved | `server/app.ts:1466` | `j24-proforma-issuer.integration.test.ts` |
| Belge dili = acente `document_language` | `server/app.ts:1431` | `document-language.integration.test.ts` |
| İptal durum kapısı | `server/app.ts:1116` | `booking.integration.test.ts` 11, 11b, 12 |
| DMC iptal edemez | `server/app.ts:1213` | `booking.integration.test.ts` 08 |
| İptal cezası tek satır | `server/migrations/092_cancel_penalty.sql` | `cancel-penalty.integration.test.ts` |
| Yabancı kayıt = 404 | `server/app.ts:1004` | `tenant-404-booking.integration.test.ts` (S1-002) |
| Rezervasyon geçmişi tek ekran | `server/app.ts:1004` | `booking-history.integration.test.ts` (S1-112) |
| Onboarding / alt hesap zinciri | `server/dmc-routes.ts` | `subagency-onboarding.integration.test.ts` (S1-046, S1-047) |
| Alt acente ürün/markup izolasyonu | `server/permissions.ts` | `f3-alt-acente.integration.test.ts` (S1-022) |

Testi olmayan ama kılavuzda anlatılan davranışlar: S1-030 (operatör→DMC limit),
S1-031 (DMC→alt acente limit), S1-032 (aşımda manuel onay), S1-035 (FX ve eşzamanlılık),
S1-210 (ikamet/uyruk ayrımı), S1-212 (15:00 giriş kuralı), S1-215 (ilk sonuç süresi).
Bunlar manuel kabul senaryosuyla doğrulanır (`PILOT-ACCEPT.md` S05, S06, S10).

---

## 14. English summary

This is the condensed English version for pilot sub-agencies. It is not a mirror of the
Turkish text; use Section 1-13 for the full detail.

### 14.1 Scope

You are a `sub_agency` user. You search hotels, book, follow your own bookings, download
your own voucher and proforma. You cannot see another agency's booking (a foreign id
returns `404` like a missing one), cannot cancel an approved booking, and cannot change
your credit limit or markup.

### 14.2 Sign in

Open `https://agent.bed4book.com/app/`, sign in with e-mail and password. First login
requires a password change and TOTP. The session drops after 60 minutes of inactivity.
A missing menu entry means the package or contract does not include the module, not that
something is broken.

### 14.3 Search

One request: `POST /api/agency/searches`. Rules:

| Field | Rule |
|---|---|
| Dates | Valid calendar dates, check-out after check-in |
| Rooms | 1-5. A sixth room is rejected |
| Nights | At most 60; default cap is 21 nights unless the hotel contract allows more |
| Adults per room | At least one |
| Child ages | 0-17, one age per child, room split must match the total list |
| Nationality | One ISO-2 country per guest, adults and children |
| Payment currency | Must be active |
| Location text (optional) | At most 100 characters |

Nationality and country of residence are separate (S1-210). The child price follows the
contract age bands (S1-214). A search does not hold stock.

### 14.4 Result cards

One card is one **offer**, not one hotel: the same hotel can repeat with different rooms
or boards. Each card shows hotel, room, board, total, currency, payment amount and FX when
they differ, cancellation policy, payment terms, and a per-night breakdown.

The offer id is signed and valid for **30 minutes**. Booking a stale card returns
`409 QUOTE_EXPIRED` and creates nothing.

### 14.5 Filters and paging

The server narrows only by `location` text and by paging (default 50, maximum 100 per
page). Price, board, star, free-cancellation and sorting filters run in the browser and do
not re-query the server, so they cannot find offers outside the returned page.

The dedicated filter panel is PR #730 and is not on base. Its `filter.*` and `sort.*`
strings do not exist yet, so the panel may show English for a while.

### 14.6 Booking

Open a card, fill the form, then either save a draft or submit.

Required: first name, last name, e-mail, phone, nationality, **operation note**, and the
room/guest split must match the search exactly. Other guests need names; children need
their ages.

| Action | Endpoint | Result |
|---|---|---|
| Save draft | `POST /api/agency/bookings` with `asDraft: true` | `201`, status `draft`, no stock, no credit |
| Submit draft | `POST /api/agency/bookings/:id/submit` | Re-validates contract, price, FX; holds stock; `pending` or `awaiting_credit_approval` |
| Book directly | `POST /api/agency/bookings` | Same validation; `201` with a booking number |

Every POST carries an `Idempotency-Key` header (maximum 128 characters):

- Same key and same body returns the same booking; no duplicate is created.
- Same key with a different body returns `422 IDEMPOTENCY_KEY_REUSED`.
- Missing header returns `400 IDEMPOTENCY_KEY_REQUIRED`.

Booking errors: `QUOTE_EXPIRED`, `PRICE_CHANGED`, `ALLOTMENT_UNAVAILABLE`,
`QUOTE_OCCUPANCY_MISMATCH`, `QUOTE_NATIONALITY_MISMATCH`, `OCCUPANCY_EXCEEDS_CAPACITY`,
`PRODUCT_NOT_PUBLISHED`, `VALIDATION_FAILED`. None of them leaves a partial record.

### 14.7 Statuses and approvals

| Status | Created by | Meaning | Holds stock |
|---|---|---|---|
| `draft` | Sub-agency | Not submitted | No |
| `awaiting_credit_approval` | System, over the limit | DMC credit decision pending | No |
| `pending` | System, within the limit | Operator approval pending | Yes |
| `approved` | Operator | Confirmed | Yes |
| `rejected` | Operator or DMC | Refused | Released |
| `cancelled` | Sub-agency (draft/pending) or operator | Cancelled | Released |

Credit approval and operator approval are two different steps. The DMC approves an
over-limit request, then the booking still waits as `pending` for the operator. An
`awaiting_credit_approval` booking holds no stock, so the allotment is re-checked when the
DMC approves it.

Status labels are hardcoded Turkish (`statusTR`, `web/app.js:2467`): Taslak, Bekliyor,
Onaylandı, Reddedildi, İptal edildi. `awaiting_credit_approval` has no entry and prints
raw. The labels do not follow the interface language.

### 14.8 Credit limit

The limit is in EUR on the agency record. Open exposure is `pending` plus `approved`
bookings valued at their frozen payment amount and EUR rate. When a new booking would
cross the limit, it is created as `awaiting_credit_approval`: the record exists, no stock
is held, and nothing reaches the ledger.

`NULL` limit means no waiting. The DMC works the queue at `GET /api/dmc/credit-approvals`
with approve and reject endpoints. The sub-agency has no button there.

### 14.9 Documents

| Document | Allowed status | Rule |
|---|---|---|
| Voucher | `approved` only | Otherwise `409 VOUCHER_REQUIRES_APPROVED_BOOKING` |
| Proforma | `pending` or `approved` | Otherwise `409 PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` |

The PDF language is the agency's `document_language`, not the current interface language.
Every voucher generation is stored with its SHA-256 hash and audited. The detail screen
shows both buttons in every status, so a 409 on a pending booking is expected.

### 14.10 Cancellation

You can cancel `draft` and `pending` bookings. `approved` bookings can only be cancelled
by the operator (`409 CANCEL_NOT_ALLOWED` for you, and the DMC has no cancel right at
all). The server also accepts `awaiting_credit_approval`, but the screen has no button for
it, so ask the operator.

The penalty comes from the rate plan policy: `freeUntilDays`, `penaltyType`,
`penaltyValue`, `deadline`, `fee`. Ask the operator for
`GET /api/bookings/:id/cancel-quote` before cancelling; there is no preview screen.

One `booking_cancel_penalty` ledger row is written per booking when it becomes
`cancelled`, never for a direct DMC sale, and never twice. Released nights return to
allotment exactly once.

### 14.11 Not in V1

No filter panel, no penalty preview screen, no translated status labels, no re-price
approval flow, no hotel-level grouping, no flight or transfer sales, no payment schedule
screen, no supplier (Hotelbeds) search for sub-agencies, and no credit-limit view for the
sub-agency.

The sub-agency booking list (`GET /api/agency/bookings`) accepts no filters: it returns
the last 500 bookings, newest first. Filters in that screen do nothing for a sub-agency.

### 14.12 Evidence

Section 13 maps each behaviour to its code line and test. Clauses without an ID-tagged
test are listed there and are covered by the manual scenarios in `PILOT-ACCEPT.md`
(S05, S06, S10).

## 15. Русское резюме

Сокращённая русская версия раздела 14 для пилотных субагентств. Это не дословный перевод
турецкого текста (разделы 1-13); все идентификаторы, эндпоинты, названия статусов, коды
ошибок и суммы остаются латиницей и не переводятся.

### 15.1 Область

Вы пользователь `sub_agency`. Вы ищете отели, бронируете, ведёте свои брони, скачиваете
свой ваучер и проформу. Чужую бронь вы не видите (идентификатор другой компании даёт `404`,
как несуществующий), подтверждённую бронь отменить нельзя, кредитный лимит и наценку
изменить нельзя.

### 15.2 Вход

Откройте `https://agent.bed4book.com/app/`, войдите по e-mail и паролю. При первом входе
нужно сменить пароль и настроить TOTP. Сессия закрывается после 60 минут бездействия.
Если пункта меню нет, значит модуль не входит в пакет или в договор, а не сломан интерфейс.

### 15.3 Поиск

Один запрос: `POST /api/agency/searches`. Правила:

| Поле | Правило |
|---|---|
| Даты | Реальные календарные даты, выезд позже въезда |
| Номера | 1-5. Шестой номер отклоняется |
| Ночи | Не более 60; по умолчанию 21 ночь, если договор отеля не разрешает больше |
| Взрослые в номере | Не менее одного |
| Возраст детей | 0-17, один возраст на ребёнка, разбивка по номерам должна совпадать с общим списком |
| Гражданство | Одна страна ISO-2 на гостя, для взрослых и детей |
| Валюта оплаты | Должна быть активной |
| Текст локации (необязательно) | Не более 100 символов |

Гражданство и страна проживания - разные поля (S1-210). Детская цена считается по
возрастным полосам договора (S1-214). Поиск не резервирует места.

### 15.4 Карточки результатов

Одна карточка - это одно **предложение**, а не один отель: один и тот же отель может
повториться с другими номерами или питанием. В карточке: отель, номер, питание, итог,
валюта, сумма к оплате и курс, если они различаются, условия отмены, условия оплаты и
разбивка по ночам.

Идентификатор предложения подписан и действует **30 минут**. Бронирование устаревшей
карточки возвращает `409 QUOTE_EXPIRED` и ничего не создаёт.

### 15.5 Фильтры и постраничный вывод

Сервер сужает выборку только по тексту `location` и по страницам (по умолчанию 50, максимум
100 на страницу). Фильтры по цене, питанию, звёздам, бесплатной отмене и сортировка
работают в браузере и не повторяют запрос, поэтому не находят предложения за пределами
полученной страницы.

Отдельная панель фильтров - это PR #730, её нет в базовой ветке. Ключей `filter.*` и
`sort.*` пока не существует, поэтому панель какое-то время может показывать английский.

### 15.6 Бронирование

Откройте карточку, заполните форму, затем сохраните черновик или отправьте бронь.

Обязательно: имя, фамилия, e-mail, телефон, гражданство, **примечание к операции**, а
разбивка номеров и гостей должна точно совпадать с поиском. Остальным гостям нужны имена,
детям - возрасты.

| Действие | Эндпоинт | Результат |
|---|---|---|
| Сохранить черновик | `POST /api/agency/bookings` с `asDraft: true` | `201`, статус `draft`, места не держатся, кредит не тратится |
| Отправить черновик | `POST /api/agency/bookings/:id/submit` | Повторно проверяет договор, цену, курс; держит места; `pending` или `awaiting_credit_approval` |
| Забронировать сразу | `POST /api/agency/bookings` | Та же проверка; `201` с номером брони |

Каждый POST несёт заголовок `Idempotency-Key` (не более 128 символов):

- Тот же ключ и то же тело возвращают ту же бронь; дубликат не создаётся.
- Тот же ключ с другим телом возвращает `422 IDEMPOTENCY_KEY_REUSED`.
- Без заголовка возвращается `400 IDEMPOTENCY_KEY_REQUIRED`.

Ошибки бронирования: `QUOTE_EXPIRED`, `PRICE_CHANGED`, `ALLOTMENT_UNAVAILABLE`,
`QUOTE_OCCUPANCY_MISMATCH`, `QUOTE_NATIONALITY_MISMATCH`, `OCCUPANCY_EXCEEDS_CAPACITY`,
`PRODUCT_NOT_PUBLISHED`, `VALIDATION_FAILED`. Ни одна из них не оставляет частичную запись.

### 15.7 Статусы и согласования

| Статус | Кто создаёт | Значение | Держит места |
|---|---|---|---|
| `draft` | Субагентство | Не отправлена | Нет |
| `awaiting_credit_approval` | Система, при превышении лимита | Ждёт решения DMC по кредиту | Нет |
| `pending` | Система, в пределах лимита | Ждёт одобрения оператора | Да |
| `approved` | Оператор | Подтверждена | Да |
| `rejected` | Оператор или DMC | Отклонена | Освобождены |
| `cancelled` | Субагентство (`draft`/`pending`) или оператор | Отменена | Освобождены |

Одобрение кредита и одобрение оператора - два разных шага. DMC одобряет запрос сверх
лимита, после этого бронь всё ещё ждёт как `pending` у оператора. Бронь в
`awaiting_credit_approval` не держит места, поэтому квота проверяется заново при одобрении
DMC.

Подписи статусов жёстко заданы по-турецки (`statusTR`, `web/app.js:2467`): Taslak, Bekliyor,
Onaylandı, Reddedildi, İptal edildi. Для `awaiting_credit_approval` строки нет, выводится
сырое значение. Подписи не зависят от языка интерфейса.

### 15.8 Кредитный лимит

Лимит задан в EUR в записи агентства. Открытая нагрузка - брони `pending` и `approved` по
зафиксированной сумме платежа и курсу EUR. Если новая бронь выходит за лимит, она создаётся
как `awaiting_credit_approval`: запись есть, места не держатся, в бухгалтерию ничего не
попадает.

`NULL` в лимите означает отсутствие ожидания. DMC обрабатывает очередь в
`GET /api/dmc/credit-approvals` эндпоинтами одобрения и отклонения. У субагентства такой
кнопки нет.

### 15.9 Документы

| Документ | Допустимый статус | Правило |
|---|---|---|
| Ваучер | Только `approved` | Иначе `409 VOUCHER_REQUIRES_APPROVED_BOOKING` |
| Проформа | `pending` или `approved` | Иначе `409 PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` |

Язык PDF берётся из `document_language` агентства, а не из текущего языка интерфейса. Каждая
генерация ваучера сохраняется с хешем SHA-256 и попадает в аудит. На экране деталей обе
кнопки видны при любом статусе, поэтому `409` на брони в `pending` - ожидаемое поведение.

### 15.10 Отмена

Вы можете отменить брони в `draft` и `pending`. Брони `approved` отменяет только оператор
(для вас `409 CANCEL_NOT_ALLOWED`, у DMC права отмены нет вовсе). Сервер принимает также
`awaiting_credit_approval`, но кнопки для этого на экране нет - обращайтесь к оператору.

Штраф берётся из политики тарифного плана: `freeUntilDays`, `penaltyType`, `penaltyValue`,
`deadline`, `fee`. Перед отменой запросите у оператора `GET /api/bookings/:id/cancel-quote`;
экрана предварительного просмотра нет.

При переходе в `cancelled` пишется одна строка журнала `booking_cancel_penalty` на бронь:
никогда для прямой продажи DMC и никогда дважды. Освобождённые ночи возвращаются в квоту
ровно один раз.

### 15.11 Что не входит в V1

Нет панели фильтров, нет экрана предварительного штрафа, нет переведённых подписей статусов,
нет согласования новой цены, нет группировки по отелям, нет продажи перелётов и трансферов,
нет экрана графика платежей, нет поиска у поставщика (Hotelbeds) для субагентств и нет
просмотра кредитного лимита для субагентства.

Список броней субагентства (`GET /api/agency/bookings`) не принимает фильтров: он возвращает
последние 500 броней, новые сверху. Фильтры на этом экране для субагентства ничего не делают.

### 15.12 Доказательства

Раздел 13 связывает каждое поведение со строкой кода и тестом. Пункты без теста с
идентификатором перечислены там и покрыты ручными сценариями в `PILOT-ACCEPT.md`
(S05, S06, S10).

## 16. الملخص العربي

نسخة عربية مختصرة للقسم 14، مخصّصة للوكالات الفرعية في المرحلة التجريبية. ليست ترجمة حرفية
للنص التركي في الأقسام 1-13: تبقى المعرّفات والمسارات وأسماء الحالات ورموز الأخطاء والأرقام
بالأحرف اللاتينية كما هي.

### 16.1 النطاق

أنت مستخدم `sub_agency`. تبحث عن الفنادق وتحجز وتتابع حجوزاتك وتنزّل قسيمة الحجز والفاتورة
المبدئية الخاصة بك. لا ترى حجز وكالة أخرى (معرّف وكالة أخرى يعطي `404` كأنه غير موجود)، ولا
يمكنك إلغاء حجز مؤكد، ولا تغيير حد الائتمان أو هامش الربح.

### 16.2 تسجيل الدخول

افتح `https://agent.bed4book.com/app/` وسجّل الدخول بالبريد الإلكتروني وكلمة المرور. أول
دخول يتطلب تغيير كلمة المرور وإعداد TOTP. تنتهي الجلسة بعد 60 دقيقة من عدم النشاط. غياب
عنصر من القائمة يعني أن الوحدة غير مشمولة في الحزمة أو العقد، وليس عطلاً في النظام.

### 16.3 البحث

طلب واحد: `POST /api/agency/searches`. القواعد:

| الحقل | القاعدة |
|---|---|
| التواريخ | تواريخ تقويمية صحيحة، والمغادرة بعد الوصول |
| الغرف | من 1 إلى 5. الغرفة السادسة مرفوضة |
| الليالي | 60 كحد أقصى؛ الحد الافتراضي 21 ليلة إلا إذا سمح عقد الفندق بأكثر |
| البالغون في الغرفة | بالغ واحد على الأقل |
| أعمار الأطفال | 0-17، عمر واحد لكل طفل، وتوزيع الغرف يجب أن يطابق القائمة الكاملة |
| الجنسية | دولة واحدة بترميز ISO-2 لكل ضيف، للبالغين والأطفال |
| عملة الدفع | يجب أن تكون مفعّلة |
| نص الموقع (اختياري) | 100 حرف كحد أقصى |

الجنسية وبلد الإقامة حقلان منفصلان (S1-210). سعر الطفل يتبع فئات العمر في العقد (S1-214).
البحث لا يحجز أي مخزون.

### 16.4 بطاقات النتائج

كل بطاقة تمثل **عرضًا** واحدًا وليس فندقًا واحدًا: قد يتكرر الفندق نفسه بغرف أو أنواع وجبات
مختلفة. تعرض البطاقة الفندق والغرفة والوجبات والإجمالي والعملة ومبلغ الدفع وسعر الصرف عند
اختلافه وشروط الإلغاء وشروط الدفع وتفصيل السعر لكل ليلة.

معرّف العرض موقّع وصالح لمدة **30 دقيقة**. حجز بطاقة منتهية يعيد `409 QUOTE_EXPIRED` ولا
ينشئ أي شيء.

### 16.5 عوامل التصفية والترقيم

الخادم يضيّق النتائج بنص `location` وبالترقيم فقط (50 افتراضيًا، و100 كحد أقصى للصفحة). عوامل
تصفية السعر والوجبات والنجوم والإلغاء المجاني والترتيب تعمل داخل المتصفح ولا تعيد الاستعلام،
لذلك لا تجد عروضًا خارج الصفحة المستلمة.

لوحة التصفية المخصصة هي PR #730 وليست في الفرع الأساسي. مفاتيح `filter.*` و`sort.*` غير موجودة
بعد، لذا قد تعرض اللوحة الإنجليزية لبعض الوقت.

### 16.6 الحجز

افتح البطاقة واملأ النموذج ثم احفظ مسودة أو أرسل الحجز.

المطلوب: الاسم الأول واسم العائلة والبريد الإلكتروني والهاتف والجنسية و**ملاحظة العملية**،
ويجب أن يطابق توزيع الغرف والضيوف نتيجة البحث تمامًا. بقية الضيوف يحتاجون أسماء، والأطفال
يحتاجون أعمارهم.

| الإجراء | المسار | النتيجة |
|---|---|---|
| حفظ مسودة | `POST /api/agency/bookings` مع `asDraft: true` | `201` والحالة `draft`، بلا حجز مخزون وبلا استهلاك ائتمان |
| إرسال المسودة | `POST /api/agency/bookings/:id/submit` | يعيد التحقق من العقد والسعر وسعر الصرف؛ يحجز المخزون؛ `pending` أو `awaiting_credit_approval` |
| الحجز مباشرة | `POST /api/agency/bookings` | التحقق نفسه؛ `201` مع رقم الحجز |

كل طلب POST يحمل ترويسة `Idempotency-Key` (128 حرفًا كحد أقصى):

- المفتاح نفسه والنص نفسه يعيدان الحجز نفسه؛ ولا يُنشأ حجز مكرر.
- المفتاح نفسه مع نص مختلف يعيد `422 IDEMPOTENCY_KEY_REUSED`.
- غياب الترويسة يعيد `400 IDEMPOTENCY_KEY_REQUIRED`.

أخطاء الحجز: `QUOTE_EXPIRED` و`PRICE_CHANGED` و`ALLOTMENT_UNAVAILABLE` و
`QUOTE_OCCUPANCY_MISMATCH` و`QUOTE_NATIONALITY_MISMATCH` و`OCCUPANCY_EXCEEDS_CAPACITY` و
`PRODUCT_NOT_PUBLISHED` و`VALIDATION_FAILED`. لا يترك أي منها سجلًا جزئيًا.

### 16.7 الحالات والموافقات

| الحالة | من ينشئها | المعنى | يحجز مخزونًا |
|---|---|---|---|
| `draft` | الوكالة الفرعية | لم تُرسل | لا |
| `awaiting_credit_approval` | النظام، عند تجاوز الحد | بانتظار قرار الائتمان من DMC | لا |
| `pending` | النظام، داخل الحد | بانتظار موافقة المشغّل | نعم |
| `approved` | المشغّل | مؤكد | نعم |
| `rejected` | المشغّل أو DMC | مرفوض | يُحرَّر |
| `cancelled` | الوكالة الفرعية (`draft`/`pending`) أو المشغّل | ملغى | يُحرَّر |

موافقة الائتمان وموافقة المشغّل خطوتان مختلفتان. يعتمد DMC الطلب الذي تجاوز الحد، ثم يبقى
الحجز `pending` بانتظار المشغّل. الحجز في `awaiting_credit_approval` لا يحجز مخزونًا، لذلك
يُعاد التحقق من الحصة عند اعتماد DMC.

تسميات الحالات مكتوبة بالتركية داخل الشيفرة (`statusTR`، `web/app.js:2467`): Taslak و
Bekliyor وOnaylandı وReddedildi وİptal edildi. ولا توجد تسمية لـ`awaiting_credit_approval`
فتظهر قيمتها الخام. هذه التسميات لا تتبع لغة الواجهة.

### 16.8 حد الائتمان

الحد مسجّل باليورو في سجل الوكالة. التعرّض المفتوح هو حجوزات `pending` و`approved` بقيمة
الدفع المجمّدة وسعر صرف اليورو. إذا تجاوز الحجز الجديد الحد يُنشأ بحالة
`awaiting_credit_approval`: السجل موجود، ولا مخزون محجوز، ولا شيء يصل إلى دفتر الحسابات.

الحد `NULL` يعني عدم الانتظار. يعالج DMC القائمة في `GET /api/dmc/credit-approvals` بمساري
الاعتماد والرفض. ولا يوجد زر مماثل لدى الوكالة الفرعية.

### 16.9 المستندات

| المستند | الحالة المسموحة | القاعدة |
|---|---|---|
| قسيمة الحجز | `approved` فقط | وإلا `409 VOUCHER_REQUIRES_APPROVED_BOOKING` |
| الفاتورة المبدئية | `pending` أو `approved` | وإلا `409 PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` |

لغة ملف PDF تأتي من `document_language` الخاصة بالوكالة، لا من لغة الواجهة الحالية. كل إنشاء
لقسيمة يُخزَّن مع بصمة SHA-256 ويُسجَّل في التدقيق. شاشة التفاصيل تعرض الزرين في كل الحالات،
لذلك فإن `409` على حجز `pending` سلوك متوقع.

### 16.10 الإلغاء

يمكنك إلغاء الحجوزات في `draft` و`pending`. الحجوزات `approved` يلغيها المشغّل فقط (ولك
`409 CANCEL_NOT_ALLOWED`، ولا يملك DMC حق الإلغاء إطلاقًا). الخادم يقبل أيضًا
`awaiting_credit_approval`، لكن الشاشة لا تعرض زرًا لذلك، فاطلب من المشغّل.

غرامة الإلغاء تأتي من سياسة خطة السعر: `freeUntilDays` و`penaltyType` و`penaltyValue`
و`deadline` و`fee`. اطلب من المشغّل `GET /api/bookings/:id/cancel-quote` قبل الإلغاء؛ لا توجد
شاشة معاينة.

يُكتب سجل واحد في `booking_cancel_penalty` لكل حجز عند انتقاله إلى `cancelled`، ولا يُكتب
أبدًا للبيع المباشر من DMC ولا مرتين. الليالي المحرَّرة تعود إلى الحصة مرة واحدة فقط.

### 16.11 ما لا يتضمنه الإصدار الأول

لا لوحة تصفية، ولا شاشة معاينة للغرامة، ولا تسميات حالات مترجمة، ولا مسار اعتماد سعر جديد،
ولا تجميع على مستوى الفندق، ولا بيع رحلات أو تحويلات، ولا شاشة جدول دفعات، ولا بحث لدى المورّد
(Hotelbeds) للوكالات الفرعية، ولا عرض لحد الائتمان للوكالة الفرعية.

قائمة حجوزات الوكالة الفرعية (`GET /api/agency/bookings`) لا تقبل عوامل تصفية: تعيد آخر 500
حجز، الأحدث أولًا. عوامل التصفية في تلك الشاشة لا تفعل شيئًا للوكالة الفرعية.

### 16.12 الأدلة

القسم 13 يربط كل سلوك بسطر الشيفرة واختباره. البنود التي لا يوجد لها اختبار بمعرّف مذكورة
هناك ومغطاة بالسيناريوهات اليدوية في `PILOT-ACCEPT.md` (S05، S06، S10).
