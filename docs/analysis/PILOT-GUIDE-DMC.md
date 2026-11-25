# Pilot DMC Ekibi için Uygulama Kılavuzu — V1 Otel Akışı (Kendi Sözleşmesi)

| | |
|---|---|
| Sürüm | 1.0 — 25 Kasım 2026 |
| Hedef kitle | Pilot DMC'nin operasyon, ürün ve rezervasyon ekibi |
| Kapsam | V1 otel ürünü: kendi sözleşmeniz, kendi otelleriniz, kendi alt acenteleriniz |
| Kod tabanı | `kosker-07/Book4me` @ `d43e63a` (base `claude/clever-thompson-awnwcc`; `86db134`'te `server/`/`web/` değişmedi) |
| Pilot başlangıcı | Pazartesi 14 Aralık 2026 |
| Dil | Türkçe (bu bölüm), English (ikinci bölüm) |

Bu kılavuz yalnızca **V1'de çalışan** akışı anlatır. V1'de olmayan ekranları ve
davranışları §11'de ayrıca listeliyoruz; pilot sırasında bunları beklemeyin.

---

## 0. Bu kılavuz ne kapsar, ne kapsamaz

Kapsar:

- DMC panelinde otel, kontrat, oda, fiyat planı ve takvim oluşturma.
- Excel sözleşme dosyasıyla toplu ürün yükleme.
- Fiyat planını alt acenteye yayınlama (tek tek veya toplu).
- Alt acente açma ve kredi limiti tanımlama.
- Rezervasyon onayı, kredi onayı ve iptal sınırları.
- Fiyat/kontenjan değişikliği ve satışı durdurma.

Kapsamaz (V1'de yok): uçak, transfer, tur satışı; Rebooking ve RateRelay; CRM
otomasyonu; gerçek tedarikçi (Hotelbeds) aramaları; dış API ile rezervasyon;
otomatik ödeme/tahsilat.

---

## 1. Roller ve hesaplar

| Rol | Panelde ne yapar | Pilot'ta kim |
|---|---|---|
| `system_admin` | Platform sahibi; her şey | BED4BOOK teknik ekibi |
| `back_office` | Operatör; DMC'lerin otellerini ve rezervasyonlarını yönetir, iptal edebilir | BED4BOOK operasyon |
| `master_agency` | **Sizin DMC hesabınız.** Ürün, sözleşme, fiyat, yayın, onay | Pilot DMC ekibi |
| `sub_agency` | Arama yapar, rezervasyon oluşturur, kendi rezervasyonunu iptal eder | Pilot alt acente |

İki nokta pilot planlamasını doğrudan etkiler:

1. **Rezervasyonu yalnızca `sub_agency` rolü oluşturur.** Arama ve rezervasyon
   ucu `POST /api/agency/searches` (`server/app.ts:411`) `sub_agency` ve
   `system_admin` rollerine açıktır; rezervasyon ucu
   `POST /api/agency/bookings` (`:769`) yalnız `sub_agency` rolüne açıktır. DMC
   hesabıyla "Arama" ekranına girilirse arama isteği 403 döner; DMC ekibi kendi
   adına rezervasyon oluşturamaz.
2. **Rezervasyon iptalini DMC yapamaz.** `master_agency` rolünün iptal hakkı
   yoktur (`server/app.ts:1207` yorumu ve durum geçişi kontrolü). İptal ya alt
   acentenin kendisi (yalnız `draft`, `awaiting_credit_approval`, `pending`)
   ya da BED4BOOK Back Office tarafından yapılır.

Pilot'ta pratik sonuç: DMC tarafında en az bir ürün/operasyon kullanıcısı, alt
acente tarafında ise rezervasyon yapacak gerçek kullanıcılar olmalı. İkisini tek
hesapta birleştirmeyin.

---

## 2. İlk giriş ve panel kapısı

1. Davet edilen e-posta ve geçici şifre ile giriş yapın.
2. İlk girişte şifre değişikliği zorunludur. Değiştirmeden başka bir ekran
   açılmaz (`PASSWORD_CHANGE_REQUIRED`).
3. Panel kapalıysa `DMC_PANEL_CLOSED` hatası alırsınız. Panel şu dört kapı
   tamamlanınca açılır:
   - DMC sözleşmesi iki imza ile imzalanmış (DMC yetkilisi + platform),
   - dört zorunlu belge yüklenmiş,
   - BED4BOOK tarafında yönetici onayı verilmiş,
   - sözleşme bugünü kapsayan bir dönemde (`starts_on` ≤ bugün ≤ `ends_on`).
4. Sözleşme dönemi bittiyse `DMC_CONTRACT_OUT_OF_TERM` alırsınız. Panel kapanır;
   yalnızca sözleşmeyi okuma ve imzalama uçları açık kalır. Bu durumda BED4BOOK
   ile iletişime geçin, yeni dönem sözleşmesi gerekir.

Panel açıkken menüler paket ve sözleşme modüllerine göre görünür. Bir menü
görünmüyorsa modül paketinizde veya sözleşmenizde yoktur; bu bir hata değil,
kapalı devre (fail-closed) tasarımdır.

DMC hesabında sol menüde gördüğünüz maddeler (etiketler Türkçe): **Panel**,
**Arama**, **Rezervasyonlar**, **Oteller**, **Sözleşme yükle**, **Pazarlar**,
**Acenteler ve kullanıcılar**, **Para birimleri ve kurlar**, **Hesabım**,
**Cari**, **Raporlar**, **AI Center**, **Alt acentelerim**, **Kredi onayları**.
"Yakında" etiketli maddeler (Transfer, Tur, Uçak, Rebooking, Entegrasyonlar,
Platform markası) pilot kapsamı dışındadır.

Menü grup başlıkları kısmen İngilizce kalır ("My Products", "Reservations",
"Finance", "Management"). Bu bilinen bir çeviri eksiğidir; ekran içerikleri
Türkçedir.

Pilot'ta kullanacağınız ekranlar: **Oteller** (ürün kurulumu), **Alt
acentelerim** (dağıtım ve kredi), **Rezervasyonlar** ve **Kredi onayları**.

---

## 3. Ürün kurulumu: otel → kontrat → oda → fiyat planı → takvim

Sıra önemlidir. Fiyat planı bir kontrata, kontrat bir otele, otel bir oda
kaydına bağlıdır. Ters sırada kayıt açılamaz.

### 3.1 Otel oluştur

Menü: **Oteller** → **Yeni otel**

| Alan | Not |
|---|---|
| Otel adı | Pilot'ta otelin ticari adı |
| Konum | Şehir/bölge; aramada görünen metin |
| Sahip ana acente | Listeden kendi DMC'nizi seçin. DMC hesabında sunucu bu alanı yok sayar ve kendi acentenizi yazar (`server/admin-routes.ts:119`) |

Otel **Taslak** durumunda açılır. Taslak otel aramada çıkmaz; yayına almak için
otel detayında **Düzenle** → Durum = **Aktif** → **Kaydet**.

### 3.2 Kontrat oluştur

Menü: otel detayı → **Yeni kontrat**

| Alan | Not |
|---|---|
| Kod | Sizin iç kodunuz; pilot'ta otel kısaltması + yıl |
| Ad | Sözleşme adı; fiyat planı ekranında bu ad görünür |
| Para birimi | Varsayılan `EUR` |
| Satıcı tüzel kişi | Sözleşmedeki satıcı unvanı; faturalarda kullanılır |

Kaydettikten sonra **Kontrat yönetimi** ile sürüm ve koşulları yönetirsiniz.
Fiyat planı oluştururken bu kontratı seçeceksiniz.

### 3.3 Oda ekle

Menü: otel detayı → **Yeni oda**

| Alan | Sınır |
|---|---|
| Oda adı | Örn. "Standart Çift Kişilik" |
| Açıklama | Aramada görünen kısa açıklama |
| Yetişkin kapasitesi | Varsayılan 2 |
| Çocuk kapasitesi | Varsayılan 0 |

Aramada bir rezervasyon en fazla **5 oda** içerebilir. Oda başına en fazla 10
yetişkin; çocuk yaşı 0–17 arasında sorulur. Tek aramada tarih aralığı en fazla
**60 gece** olabilir (`STAY_MUST_BE_1_TO_60_NIGHTS`); daha uzun konaklamayı iki
aramaya bölün.

### 3.4 Fiyat planı ekle

Menü: oda kartı → **Fiyat planı ekle**

Form başlığı "Yeni fiyat planı · <oda adı>".

| Alan | Varsayılan | Not |
|---|---|---|
| Pansiyon | — | Örn. "Kahvaltı dahil", "Her şey dahil" |
| Para birimi | EUR | Kontratla aynı olmalı |
| Kontrat | — | 3.2'de açtığınız kontrat |
| Ücretsiz iptal günü | 7 | 0–365; girişe kaç gün kalana kadar cezasız |
| İptal cezası türü | Gece | Gece veya Yüzde |
| İptal cezası değeri | 1 | Gece: 1–30, Yüzde: 1–100 |
| No-show cezası türü | Yüzde | Gece veya Yüzde |
| No-show cezası değeri | 100 | Gece: 1–30, Yüzde: 1–100 |
| Ödeme vadesi (girişten kaç gün önce) | 14 | 0–365 |

Bu alanlar **zorunludur**. Eksik koşulla plan kaydedilir ama yayınlanamaz:
yayın denemesinde `RATE_PLAN_TERMS_REQUIRED` (409) alırsınız, planda da
"Koşullar eksik – yayınlanamaz" yazar.

Planda ceza yoksa "Ücretsiz iptal günü"nü bugüne yakın, cezayı da 1 gece
seçin; sıfır ceza kabul edilmez (en az 1).

### 3.5 Takvim: fiyat ve kontenjan

Menü: plan kartı → **Takvim**. Güncelleme formunun başlığı "Tarih aralığı
güncelle".

| Alan | Not |
|---|---|
| Başlangıç / Bitiş (dahil) | Tarih aralığı; bitiş günü dahildir |
| Gecelik net fiyat | Oda/gece net fiyat. Ondalık basamak para birimine göre |
| Kontenjan | 0–10000. **0 = satılamaz.** Bu, tarih bazlı satış kapatmadır |

Ekranda mevcut satırlar `date, price, allotment, reserved` olarak JSON görünür.
`reserved` o güne düşen dolu kontenjandır.

Önemli sınırlar:

1. **Takvim ekranı minimum konaklama ve release günü alanlarını göstermez.**
   Bu iki değer yalnızca Excel sözleşme yüklemesiyle (`Release days:`,
   `Min stay:`) veya teknik ekip müdahalesiyle girer. UI'da yok diye
   "kural yok" demeyin; varsa sessizce uygulanır.
2. Fiyat, oda/gece baz fiyattır. Ek yetişkin/çocuk için doluluk bazlı fiyat
   farkı (`occupancy_prices`) yalnızca API ile yazılır; UI bu alanı açmaz.
3. **Tek kayıtta en fazla 400 gün** yazılır (`DATE_RANGE_TOO_LONG`). Bir yılı
   tek seferde açmayın; 3-4 aylık bloklar hâlinde ilerleyin.
4. **Kontenjan, o tarihlerdeki `reserved` değerinin altına inemez**
   (`ALLOTMENT_BELOW_RESERVED`, 409; yanıt dolu tarihleri listeler). Satışı
   kapatmak için dolu tarihi 0 yapmayı denemeyin; o günler zaten kapalıdır.
5. Liste tarih sırasına göre **ilk 1000 satırı** gösterir. Uzun geçmişi olan
   planda ileri tarihler listede görünmeyebilir; yazma yine çalışır.

Rezervasyon anında uygulanan konaklama kuralları:

- Minimum konaklama (`min_stay`) **giriş gecesinden** okunur. Kısa kalış
  `STAY_RESTRICTED / MIN_STAY` ile reddedilir.
- Release günü: girişe kalan gün release'ten azsa `STAY_RESTRICTED /
  RELEASE_PASSED`.
- Maksimum konaklama: kontratta tanımlıysa o, yoksa varsayılan **21 gece**.
  Aşım `STAY_RESTRICTED / MAX_STAY`.

---

## 4. Excel ile toplu sözleşme yükleme (alternatif yol)

Menü: **Sözleşme yükle**

1. Excel dosyasını seçin. Her sayfa (sheet) bir oteldir.
2. **Önizle** düğmesine basın. Hiçbir şey bu adımda kaydedilmez.
3. Önizleme tablosunda otel, bölge, konsept, para birimi, oda sayısı, toplam
   gece ve fiyat aralığı görünür. Uyarılar ve hatalar satır bazında listelenir.
4. İstediğiniz otellerin onay kutularını işaretleyin. Hatalı otelin kutusu
   kapalıdır.
5. **İptal ve ödeme koşulları** alanını doldurun. Bu koşullar seçilen tüm
   fiyat planlarına uygulanır ve zorunludur.
6. **Onayla ve kaydet** düğmesine basın.

Dosyada tanınan satır etiketleri: `Release days:`, `Min stay:`,
`Other conditions:`. Fiyat hücresinde `ON REQUEST` yazıyorsa o tarih satışa
açılmaz ve uyarı üretilir. Okunamayan sayfalar sonuç ekranında listelenir.

Sonuç ekranındaki iki uyarıyı atlamayın:

- **Yeni oteller "taslak" açılır.** Oteller ekranından kontrol edip yayına
  alın, yoksa aramada görünmez.
- Yüklenen planların kontenjanı **0** gelir. Takvimden kontenjan yazmadan
  rezervasyon alınamaz.

---

## 5. Dağıtım: fiyat planını alt acenteye yayınla

İki yol var.

### 5.1 Tek plan, tek acente

Menü: otel detayı → plan kartı → **Yayınlar** → **Acenteye yayınla**

| Alan | Not |
|---|---|
| Acente | Yalnızca sizin alt acenteleriniz listelenir |
| Markup türü | Yüzde veya Sabit |
| Markup değeri | Yüzde ise 0–100, en çok 3 ondalık |

Yayınlandıktan sonra kart **Aktif/Pasif** durumunu ve markup'ı gösterir.
**Yayını kapat** anında satışı durdurur; mevcut rezervasyonları etkilemez ve
**Yayını aç** ile geri alınır. Kapat-aç, planı silmez.

### 5.2 Toplu: tüm otellerimi aç

Menü: **Alt acentelerim**

Alt acente satırında **Kâr oranı (%)** alanını doldurun, **Tüm otellerimi aç**
kutusunu işaretleyin ve satırın **Kaydet** düğmesine basın. Sistem, koşulları
tamam olan tüm fiyat planlarınızı bu alt acenteye açar. Sonuç mesajında üç
sayı görürsünüz: güncellenen yayın, açılan yeni yayın, atlanan plan
(koşulsuz).

Kurallar:

- Kâr oranı tüm yayınlara uygulanır; mevcut rezervasyonlar fiyatını korur.
- Koşulları eksik planlar atlanır, o planlar açılmaz.
- Pasif alt acenteye yayın yapılamaz (`dmc.error.subagencyInactive`).
- Kâr oranı 0–100 aralığında, en çok 3 ondalık olmalı
  (`dmc.error.invalidMarkup`).

Yayın yoksa arama sonucu da yoktur. "Alt acentem hiç sonuç görmüyor"
şikâyetinin ilk kontrolü budur.

---

## 6. Alt acente ve kredi limiti

Menü: **Alt acentelerim**

| Alan | Not |
|---|---|
| Alt acente adı | Zorunlu |
| Kredi limiti (EUR) | Boş = limitsiz. Aşılırsa rezervasyon onaya düşer |
| Kâr oranı (%) | Bu alt acenteye açılan yayınlara uygulanır; satırın **Kaydet** düğmesiyle işlenir |
| Durum | Aktif / Pasif. Pasifken yayın açılamaz; satır başına "Pasif · aktifleştir" bağlantısıyla dönersiniz |

Kredi kontrolü, alt acentenin **bekleyen + onaylı** rezervasyonlarının Euro
karşılığı toplamına yeni rezervasyonu ekleyerek yapılır. Limit aşılırsa
rezervasyon `awaiting_credit_approval` durumunda açılır.

Alt acente kullanıcısı açmak için **Acenteler ve kullanıcılar** ekranını
kullanın; kullanıcı mutlaka doğru acenteye bağlanmalı, yoksa rezervasyon
yanlış acenteye yazılır.

---

## 7. Rezervasyon akışı ve onaylar

### 7.1 Akış

```
Alt acente arar (sub_agency)
        ↓
Teklif (quote) alınır — 30 dakika geçerli
        ↓
Alt acente rezervasyonu oluşturur
        ↓
Kredi limiti aşıldı mı?
   evet → awaiting_credit_approval → DMC kredi onayı
   hayır → pending
        ↓
DMC onaylar → approved → Voucher indirilebilir
```

### 7.2 Teklif süresi

Teklif 30 dakika geçerlidir (`QUOTE_TTL_SECONDS = 30 * 60`). Bu süre fiyat
geçerliliğidir, kontenjan rezervasyonu değildir. 30 dakikayı geçen teklifle
rezervasyon denenirse `QUOTE_EXPIRED` alınır; yeniden arama gerekir.

### 7.3 DMC onayı

Menü: **Rezervasyonlar**

- `pending` rezervasyonu DMC **onaylar** veya **reddeder**. Rezervasyon
  detayında **Durum** açılır listesinden `approved` veya `rejected` seçip
  **Durumu güncelle** düğmesine basın. Onay `approved` yapar; voucher ancak bu
  durumda indirilir (`VOUCHER_REQUIRES_APPROVED_BOOKING`).
- DMC hesabında bu listenin **`cancelled` seçeneği yoktur**; iptal yetkisizliği
  arayüzde de uygulanır.
- `awaiting_credit_approval` rezervasyonlar normal listede görünmez; **Kredi
  onayları** ekranında çıkar.

Rezervasyon detayında iki PDF düğmesi vardır: **Voucher PDF** ve **Proforma
PDF**. Voucher yalnız `approved` rezervasyonda üretilir.

### 7.4 Kredi onayı

Menü: **Kredi onayları**. Ekran başlığı "Kredi onayı bekleyen rezervasyonlar";
satır başına **Onayla** ve **Reddet** düğmeleri vardır. Liste boşsa "Onay
bekleyen rezervasyon yok." yazar. Onay anında **fiyat ve kontenjan yeniden kontrol edilir**:

- Kontenjan yetmiyorsa onay başarısız olur (`dmc.error.allotmentUnavailable`).
- Fiyat değiştiyse onay başarısız olur (`dmc.error.priceChanged`).

Bu yüzden kredi onayı, rezervasyonu "kesinleştirmez"; stok ve fiyat hâlâ
canlıdır. Onay bekleyen rezervasyon **kontenjan tutmaz** — aynı kontenjanı
başka bir alt acente o arada satabilir.

### 7.5 İptal

| Kim | Hangi durumda |
|---|---|
| Alt acente | Kendi rezervasyonu; `draft`, `awaiting_credit_approval`, `pending` |
| Back Office / system_admin | `draft`, `pending`, `approved` |
| **DMC** | **İptal edemez.** Talebi alt acenteye veya BED4BOOK'a yönlendirin |

Onaylı rezervasyonu iptal etmek için Back Office gerekir. Pilot'ta bu, günlük
operasyonun en sık tıkanma noktası olacaktır; süreci baştan konuşun.

---

## 8. Fiyat/kontenjan değişikliği ve satışı durdurma

| Amaç | Yol | Etki |
|---|---|---|
| Belirli tarihlerde fiyat değiştir | Plan → **Takvim** → tarih aralığı + fiyat | Yeni teklifler yeni fiyatı görür |
| Belirli tarihlerde satışı kapat | Plan → **Takvim** → kontenjan = 0 | O günler satılamaz |
| Planın tamamını durdur | Plan → **Fiyat planı düzenle** → Aktif = Hayır → **Kaydet** | Plan hiç satılmaz; denetim kaydı `rate_plan.stop_sale` |
| Odayı durdur | Oda kartı → **Pasif** | Odanın planları satılmaz |
| Oteli durdur | Otel detayı → **Düzenle** → Durum = Pasif → **Kaydet** | Otel aramada çıkmaz |

Var olan rezervasyonlar fiyat anlık görüntüsünü (`booking_price_snapshots`)
korur; sonradan yapılan fiyat değişikliği onları etkilemez.

Kontenjan yazımı `reserved` değerinin altına inemez: dolu bir günü 0 yapmak
`ALLOTMENT_BELOW_RESERVED` ile reddedilir. O gün satışa zaten kapalıdır.

Fiyat planı silinemez eğer rezervasyonu varsa; oda silinemez eğer fiyat planı
varsa. Bu durumda **Pasif** yapın, silmeyin.

---

## 9. Pilot haftası: günlük kontrol listesi

Sabah (açılış):

- [ ] Panel açılıyor mu? `DMC_PANEL_CLOSED` / `DMC_CONTRACT_OUT_OF_TERM` yok.
- [ ] Bugün ve önümüzdeki 14 günün takvimi dolu mu (fiyat > 0, kontenjan > 0)?
- [ ] Yayınlar aktif mi? Alt acente aramasında oteller çıkıyor mu?
- [ ] Kredi onayı bekleyen rezervasyon var mı?

Gün içi:

- [ ] Gelen `pending` rezervasyonları aynı gün onaylayın veya reddedin.
- [ ] Kontenjanı biten tarihleri kapatın (kontenjan 0) ki teklif satılmasın.
- [ ] İptal taleplerini alt acenteye veya BED4BOOK'a yönlendirin.

Akşam (kapanış):

- [ ] Onaysız kalan `pending` var mı?
- [ ] `awaiting_credit_approval` kuyruğu boş mu?
- [ ] Ertesi gün girişi olan rezervasyonların voucher'ı indirildi mi?

Haftalık: fiyat/kontenjan planını gelecek 30 gün için güncelleyin; süresi
dolan sözleşme dönemini kontrol edin.

---

## 10. Hata kodları ve ne yapmalı

| Kod | Anlamı | Yapılacak |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | İlk giriş şifresi değişmemiş | Şifre değiştir |
| `DMC_PANEL_CLOSED` | Onboarding kapıları tamam değil | Sözleşme/imza/belge/onay adımlarını tamamla |
| `DMC_CONTRACT_OUT_OF_TERM` | Sözleşme dönemi bugünü kapsamıyor | BED4BOOK ile yeni dönem |
| `PARENT_SUSPENDED` | Üst DMC pasif (alt acente oturumu) | BED4BOOK ile iletişim |
| `RATE_PLAN_TERMS_REQUIRED` | İptal/ödeme koşulları eksik | Planı düzenle, koşulları doldur |
| `INVALID_PRICE` | Fiyat para birimine göre fazla ondalıklı | Fiyatı yuvarla |
| `INVALID_ALLOTMENT` | Kontenjan 0–10000 dışında | 0–10000 arası tam sayı |
| `ALLOTMENT_BELOW_RESERVED` | O günlerde dolu kontenjan var | Dolu tarihi değiştirme |
| `DATE_RANGE_TOO_LONG` | Tek kayıt 400 günü aşıyor | Aralığı böl |
| `PRICE_CHANGED` | Teklif fiyatı değişti | Yeniden ara, yeni teklif |
| `PRODUCT_NOT_PUBLISHED` | Teklif başka bir acenteye ait veya yayın kapanmış | Yayını kontrol et, yeniden ara |
| `ALLOTMENT_UNAVAILABLE` | Kontenjan yetmiyor | Takvimden kontenjan ekle |
| `QUOTE_EXPIRED` | Teklif 30 dakikayı geçti | Yeniden ara |
| `STAY_MUST_BE_1_TO_60_NIGHTS` | Arama aralığı 1–60 gece dışında | Aralığı böl |
| `OCCUPANCY_EXCEEDS_CAPACITY` | Oda kapasitesi aşıldı | Oda kapasitesini veya kişi sayısını düzelt |
| `STAY_RESTRICTED` | `MIN_STAY` / `MAX_STAY` / `RELEASE_PASSED` | Tarihleri veya takvim kuralını değiştir |
| `CANCEL_NOT_ALLOWED` | Bu rol/durum iptal edemez | Alt acente veya Back Office |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | Rezervasyon onaylı değil | Önce onayla |
| `DISTRIBUTION_RULE_EXISTS` | Aynı kural zaten var | Mevcut kuralı düzenle |
| `INVALID_STATUS_TRANSITION` | Bu durumdan o duruma geçilemez | Mevcut durumu kontrol et (§7) |

Arama/rezervasyon ekranında DMC hesabıyla 403 alıyorsanız bu bir hata değil,
rol sınırıdır (§1).

Sonuç yoksa sırayla kontrol edin: otel **Aktif** mi, oda **Aktif** mi, plan
**Aktif** mi, yayın **Açık** mı, kontenjan o tarihte **> 0** mı, planın para
birimi **aktif** mi. Arama yalnızca bu altısı birlikte doğruyken satır döner.

---

## 11. V1'de olmayanlar (pilot sırasında beklenmeyecekler)

| Konu | V1 durumu | Pilot etkisi |
|---|---|---|
| Uçak, transfer, tur satışı | Menüde "Yakında"; sunucu tarafı yok | Teklif etmeyin |
| Rebooking, RateRelay | Yalnız analiz/PR aşamasında | Teklif etmeyin |
| Hotelbeds / gerçek tedarikçi | Operatör-only, pilot DMC'ye kapalı | Yalnız kendi otelleriniz |
| Dış API ile rezervasyon | Var (outbound v1), pilot kapsamı dışı | Sözleşme gerekir |
| DMC'nin kendi rezervasyonu | `sub_agency` rolü şart | Alt acente hesabı kullanın |
| DMC'nin iptal yetkisi | Yok | Back Office'e yönlendirin |
| Takvimde min-stay / release alanı | UI'da yok, Excel'de var | Excel ile yükleyin |
| Doluluk bazlı ek fiyat | API'de var, UI'da yok | Teknik ekiple konuşun |
| Ödeme/tahsilat | Yok (proforma ve cari var) | Elle takip |
| Otomatik voucher e-postası | Yok; voucher panelden indirilir | Günlük kontrol listesine ekleyin |
| Çoklu dil (panel) | Kısmi; bazı ekranlar İngilizce | Bilinen durum, bkz. I18N-AUDIT-1 |
| RTL (Arapça) düzen | Tam değil | Pilot'ta TR/EN kullanın |

---

## 12. Bu kılavuzun dayandığı kanıtlar

Kılavuzdaki davranışlar aşağıdaki kod ve testlerle doğrulanmıştır:

| Davranış | Kod | Test |
|---|---|---|
| Panel kapıları, sözleşme dönemi | `server/http.ts:104-142` | `tests/server/dmc-gates.integration.test.ts` |
| Onboarding, imza, belge | `server/onboarding-routes.ts` | `tests/server/dmc-onboarding.integration.test.ts`, `dmc-signatures`, `dmc-documents` |
| Otel/oda/fiyat planı/takvim | `server/admin-routes.ts:447-535` | `tests/server/hotel-room-rate-inventory.test.ts`, `hotel-inventory-verification.integration.test.ts` |
| Koşul zorunluluğu | `requirePublishableRatePlan` (`admin-routes.ts:538`) | `tests/server/dmc-markup.integration.test.ts` |
| Excel yükleme | `server/contract-import/grid-reader.ts` | `tests/server/contract-import.integration.test.ts`, `contract-excel.test.ts` |
| Kredi limiti ve onay | `creditExceeded` `server/app.ts:759-767`; onay uçları `926-989` | `tests/server/dmc-credit.integration.test.ts` |
| Rezervasyon durum geçişleri | `server/app.ts:1206-1228` (iptal yetkisi `:1213`) | `tests/server/booking.integration.test.ts` |
| Alt acente iptal sınırı | `server/app.ts:1114` (`draft`, `awaiting_credit_approval`, `pending`) | `tests/server/booking.integration.test.ts` |
| Konaklama kuralları | `stayRestriction` (`server/app.ts:321`) | `tests/server/occupancy-booking.integration.test.ts` |
| Voucher kapısı | `server/app.ts:1422` | `tests/server/booking.integration.test.ts` |

Bu tablo, "hangi davranış nerede kanıtlı" sorusuna hızlı cevap içindir; kod
değiştiğinde satır numaraları kayabilir, dosya adları sabittir.

---

# English — Pilot DMC Staff Guide, V1 Hotel Flow

Same content, same order. Use it for training material and for pilot DMC staff
who do not read Turkish.

## 0. Scope

This guide covers only what works in V1: your own contract, your own hotels,
your own sub-agencies. Not covered: flights, transfers, tours, Rebooking,
RateRelay, CRM automation, real supplier (Hotelbeds) searches, outbound API
bookings, automatic payments.

## 1. Roles

| Role | What it does | Who |
|---|---|---|
| `system_admin` | Platform owner, all rights | BED4BOOK engineering |
| `back_office` | Operator; manages DMC hotels and bookings, can cancel | BED4BOOK operations |
| `master_agency` | **Your DMC account.** Product, contract, price, publication, approval | Pilot DMC staff |
| `sub_agency` | Searches, creates bookings, cancels its own booking | Pilot sub-agency |

Two rules shape the pilot plan:

1. **Only `sub_agency` creates bookings.** `POST /api/agency/searches`
   (`server/app.ts:411`) accepts `sub_agency` and `system_admin`;
   `POST /api/agency/bookings` (`:769`) accepts `sub_agency` only. A DMC account
   gets 403 on the Search screen and cannot book for a sub-agency.
2. **A DMC cannot cancel a booking.** Cancelling is done by the sub-agency
   (`draft`, `awaiting_credit_approval`, `pending` only) or by Back Office.

## 2. First login and panel gate

1. Log in with the invited e-mail and temporary password.
2. The first login forces a password change (`PASSWORD_CHANGE_REQUIRED`).
3. A closed panel answers `DMC_PANEL_CLOSED`. The panel opens only when all
   four gates are satisfied: contract signed twice (DMC + platform), four
   required documents uploaded, admin approval given, and today inside a
   contract window (`starts_on` ≤ today ≤ `ends_on`).
4. If the contract window has passed you get `DMC_CONTRACT_OUT_OF_TERM`. Only
   reading and signing the contract stay reachable; ask BED4BOOK for a new
   term.

Menus appear per package and contract modules. A missing menu means the module
is not in your package or contract, not a bug.

A DMC login sees these left-menu items (labels are Turkish): **Panel**,
**Arama**, **Rezervasyonlar**, **Oteller**, **Sözleşme yükle**, **Pazarlar**,
**Acenteler ve kullanıcılar**, **Para birimleri ve kurlar**, **Hesabım**,
**Cari**, **Raporlar**, **AI Center**, **Alt acentelerim**, **Kredi onayları**.
Items marked "Yakında" (soon: transfers, tours, flights, Rebooking,
integrations, platform branding) are out of pilot scope.

Group headers stay partly English ("My Products", "Reservations",
"Finance", "Management"). That is a known translation gap; the screens
themselves are Turkish.

## 3. Product setup: hotel → contract → room → rate plan → calendar

Order matters. A rate plan needs a contract, a contract needs a hotel, and a
hotel needs a room before it can sell.

### 3.1 Create the hotel

Menu: **Oteller** (Hotels) → **Yeni otel** (New hotel)

| Field | Note |
|---|---|
| Hotel name | Commercial name |
| Location | City/region shown in search |
| Owner master agency | Pick your own DMC. On a DMC login the server ignores the field and writes your own agency (`server/admin-routes.ts:119`) |

New hotels open as **Draft** and do not appear in search. Set
**Düzenle** → Durum = **Aktif** → **Kaydet** on the hotel page before the pilot.

### 3.2 Create the contract

Menu: hotel page → **New contract**

| Field | Note |
|---|---|
| Code | Your internal code |
| Name | Shown when you pick the contract on a rate plan |
| Currency | Default `EUR` |
| Seller legal name | Seller entity used on documents |

Manage versions and terms under **Contract management**.

### 3.3 Add a room

Menu: hotel page → **New room**: name, description, max adults (default 2),
max children (default 0). One booking can hold at most **5 rooms**; each room
at most 10 adults. Child age is asked from 0 to 17. One search can cover at
most **60 nights** (`STAY_MUST_BE_1_TO_60_NIGHTS`); split longer stays.

### 3.4 Add a rate plan

Menu: room card → **Add rate plan** (form title "Yeni fiyat planı · <room>"):
board name, currency (default EUR), contract, free cancellation days (default
7, range 0–365), cancellation penalty type (nights or percent, default 1
night), no-show penalty (default 100 percent), payment due days before
check-in (default 14, range 0–365).

Terms are mandatory. Without them the plan saves but cannot be published:
publishing answers `RATE_PLAN_TERMS_REQUIRED` (409), and the plan shows
"Terms missing – cannot be published". A zero penalty is not accepted; if the
product has no penalty, set free cancellation days close to today and use 1
night.

### 3.5 Calendar: price and allotment

Menu: plan card → **Calendar**: date range (end inclusive), nightly net price,
allotment 0–10000. **Allotment 0 means not for sale.** The screen lists
`date, price, allotment, reserved` rows as JSON.

Five limits matter:

1. **The calendar screen has no minimum-stay or release-days field.** Those
   values enter only through the Excel import (`Release days:`, `Min stay:`)
   or by technical change. Do not assume "no rule" because the field is absent.
2. The price is a per-room, per-night base price. Occupancy-based extra prices
   (`occupancy_prices`) are writable only through the API.
3. **One save covers at most 400 days** (`DATE_RANGE_TOO_LONG`). Open a year in
   3-4 month blocks.
4. **Allotment cannot go below `reserved`** for those dates
   (`ALLOTMENT_BELOW_RESERVED`, 409; the response lists the sold dates). Do not
   try to close a sold date with 0; it is already closed.
5. The list shows the **first 1000 rows** by date. A plan with a long history
   may not show far-future dates; writing still works.

Stay rules at booking time: minimum stay is read from the **arrival night**
(`STAY_RESTRICTED / MIN_STAY`), release days compare days until arrival
(`RELEASE_PASSED`), and maximum stay is the contract value or the default
**21 nights** (`MAX_STAY`).

## 4. Bulk load with Excel

Menu: **Sözleşme yükle** (Contract import)

1. Pick the Excel file; each sheet is one hotel.
2. Press **Preview**. Nothing is saved in this step.
3. The preview lists hotel, region, concept, currency, room count, nights and
   price range, with per-row warnings and errors.
4. Tick the hotels to import. Hotels with errors cannot be ticked.
5. Fill **Cancellation and payment terms**. They are mandatory and apply to
   every imported rate plan.
6. Press **Confirm and save**.

Recognised row labels: `Release days:`, `Min stay:`, `Other conditions:`.
A price cell reading `ON REQUEST` is skipped with a warning. Unreadable sheets
are listed in the result.

Two results to act on: new hotels open as **Draft** (publish them from the
hotel page), and imported plans have **allotment 0** (set allotment in the
calendar).

## 5. Distribution: publish to a sub-agency

Single plan: hotel page → plan card → **Publications** → **Publish to agency**
(agency, markup type percent/fixed, markup value). **Yayını kapat** (Close
publication) stops selling immediately and leaves existing bookings alone;
**Yayını aç** reopens it. Closing never deletes the plan.

Bulk: **Alt acentelerim** (My sub-agencies) → fill **Kâr oranı (%)** → tick the
**Tüm otellerimi aç** (Open all my hotels) checkbox → press **Kaydet** on that
row. The result message reports updated publications, newly opened
publications and skipped plans (missing terms). Profit rate applies to every publication; existing
bookings keep their price. An inactive sub-agency cannot receive publications
(`dmc.error.subagencyInactive`); the profit rate must be 0–100 with at most 3
decimals (`dmc.error.invalidMarkup`).

No publication means no search result. Check this first when a sub-agency
"sees nothing".

## 6. Sub-agency and credit limit

Menu: **Alt acentelerim** (My sub-agencies): name, credit limit in EUR (blank =
unlimited),
profit rate, active/passive. The credit check adds the new booking to the sum
of the sub-agency's **pending and approved** bookings in EUR. Over the limit,
the booking opens as `awaiting_credit_approval`.

## 7. Booking flow and approvals

```
Sub-agency searches and books (sub_agency)
        ↓
Quote is valid for 30 minutes (price validity, not an inventory hold)
        ↓
Booking created: credit over limit ? awaiting_credit_approval : pending
        ↓
DMC approves → approved → voucher downloadable
```

- `pending`: DMC approves or rejects from the booking detail: pick `approved`
  or `rejected` in the **Durum** (status) select and press **Durumu güncelle**.
  A `master_agency` login does not get the `cancelled` option. Only `approved`
  bookings produce a voucher (`VOUCHER_REQUIRES_APPROVED_BOOKING`); the detail
  page has **Voucher PDF** and **Proforma PDF** buttons.
- `awaiting_credit_approval`: not in the normal booking list; it is in
  **Kredi onayları** (Credit approvals), titled "Kredi onayı bekleyen
  rezervasyonlar", with **Onayla** / **Reddet** per row. Approval re-checks
  price and allotment, so it can fail with `dmc.error.allotmentUnavailable`
  or `dmc.error.priceChanged`. A booking awaiting approval **holds no
  allotment**.
- Cancel: sub-agency for its own `draft` / `awaiting_credit_approval` /
  `pending`; Back Office for `draft` / `pending` / `approved`; **DMC cannot
  cancel**.

## 8. Price, allotment and stop-sale

| Goal | Path | Effect |
|---|---|---|
| Change price for dates | Plan → **Calendar** → range + price | New quotes use it |
| Stop selling dates | Plan → **Calendar** → allotment 0 | Those nights cannot sell |
| Stop the whole plan | Plan → **Fiyat planı düzenle** → Aktif = Hayır → **Kaydet** | Audited as `rate_plan.stop_sale` |
| Stop a room | Room card → **Pasif** | Its plans stop selling |
| Stop a hotel | Hotel page → **Düzenle** → Durum = Pasif → **Kaydet** | Hotel leaves search |

Existing bookings keep their price snapshot. Allotment cannot be written below
`reserved`, so setting 0 on a sold date answers `ALLOTMENT_BELOW_RESERVED`. A
plan with bookings cannot be deleted; a room with plans cannot be deleted.
Deactivate instead.

## 9. Daily checklist

Morning: panel opens; today + 14 days have price and allotment; publications
are active and the sub-agency sees hotels; credit queue empty.

During the day: approve or reject `pending` bookings the same day; close sold
out dates (allotment 0); route cancellation requests to the sub-agency or
BED4BOOK.

Evening: no stale `pending`; credit queue empty; vouchers downloaded for
tomorrow's arrivals.

Weekly: extend price and allotment 30 days ahead; check the contract window.

## 10. Error codes

| Code | Meaning | Action |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | First password unchanged | Change it |
| `DMC_PANEL_CLOSED` | Onboarding gates incomplete | Finish contract/signature/document/approval |
| `DMC_CONTRACT_OUT_OF_TERM` | Contract window does not cover today | Ask BED4BOOK for a new term |
| `PARENT_SUSPENDED` | Parent DMC is inactive (sub-agency session) | Contact BED4BOOK |
| `RATE_PLAN_TERMS_REQUIRED` | Terms missing | Edit the plan and fill terms |
| `INVALID_PRICE` | Too many decimals for the currency | Round the price |
| `INVALID_ALLOTMENT` | Outside 0–10000 | Use an integer 0–10000 |
| `ALLOTMENT_BELOW_RESERVED` | Sold nights exceed the new allotment | Leave sold dates alone |
| `DATE_RANGE_TOO_LONG` | One save exceeds 400 days | Split the range |
| `ALLOTMENT_BELOW_RESERVED` | Sold nights exceed the new allotment | Leave sold dates alone |
| `DATE_RANGE_TOO_LONG` | One save exceeds 400 days | Split the range |
| `PRICE_CHANGED` | Quote price changed | Search again |
| `PRODUCT_NOT_PUBLISHED` | Quote belongs to another agency or the publication closed | Check the publication, search again |
| `ALLOTMENT_UNAVAILABLE` | Not enough allotment | Add allotment in the calendar |
| `QUOTE_EXPIRED` | Quote older than 30 minutes | Search again |
| `STAY_MUST_BE_1_TO_60_NIGHTS` | Search range outside 1–60 nights | Split the range |
| `OCCUPANCY_EXCEEDS_CAPACITY` | Room capacity exceeded | Fix capacity or occupancy |
| `STAY_RESTRICTED` | `MIN_STAY` / `MAX_STAY` / `RELEASE_PASSED` | Change dates or calendar rule |
| `CANCEL_NOT_ALLOWED` | This role or status cannot cancel | Sub-agency or Back Office |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | Booking not approved | Approve first |
| `DISTRIBUTION_RULE_EXISTS` | Rule already exists | Edit the existing rule |
| `INVALID_STATUS_TRANSITION` | This status change is not allowed | Check the current status (§7) |

## 11. Not in V1

No flight, transfer or tour sales (menu says "soon", no server side). No
Rebooking or RateRelay. No real supplier search for a pilot DMC. Outbound API
bookings exist but are out of pilot scope. A DMC cannot book or cancel. The
calendar UI has no minimum-stay or release field (use Excel). Occupancy-based
extra prices are API-only. No payment collection; proforma and ledger only.
Vouchers are downloaded, not e-mailed. Panel translations are partially
English; Arabic RTL is incomplete. Use Turkish or English during the pilot.

## 12. Evidence

The behaviour above is grounded in `server/http.ts:104-142` (panel gates),
`server/onboarding-routes.ts` (onboarding, signatures, documents),
`server/admin-routes.ts:447-535` (hotel, room, rate plan, calendar),
`requirePublishableRatePlan` at `server/admin-routes.ts:538` (terms),
`server/contract-import/grid-reader.ts` (Excel), `creditExceeded` at `server/app.ts:759-767` and the approval routes at
`926-989` (credit), `server/app.ts:1206-1228` with the cancel gate at `:1213`
(status transitions), `server/app.ts:1114` (sub-agency cancel statuses),
`stayRestriction` at `server/app.ts:321` (stay rules), and
`server/app.ts:1422` (voucher gate). Corresponding tests:
`dmc-gates`, `dmc-onboarding`, `dmc-signatures`, `dmc-documents`,
`dmc-credit`, `dmc-markup`, `hotel-room-rate-inventory`,
`hotel-inventory-verification`, `contract-import`, `contract-excel`,
`booking`, `occupancy-booking`.
