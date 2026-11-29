# Pilot DMC Ekibi için Uygulama Kılavuzu — V1 Otel Akışı (Kendi Sözleşmesi)

| | |
|---|---|
| Sürüm | 1.1 — 25 Kasım 2026 (2FA, özel fırsatlar, proforma, ödeme takvimi ve S1 eşlemesi eklendi) |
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
- Proforma/voucher indirme, 2FA ile ilk giriş.
- Fiyat/kontenjan değişikliği, satışı durdurma ve özel fırsat kaydı.

Kapsamaz (V1'de yok): uçak, transfer, tur satışı; Rebooking ve RateRelay; CRM
otomasyonu; gerçek tedarikçi (Hotelbeds) aramaları; dış API ile rezervasyon;
otomatik ödeme/tahsilat; özel fırsatların fiyata uygulanması; ödeme takvimi
ekranı (PR #772).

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
3. **İki adımlı doğrulama (2FA).** Yayında `TOTP_ENFORCE=true` ise
   `master_agency` (ayrıca `system_admin` ve `back_office`) girişi 6 haneli kod
   ister; giriş yanıtı oturum yerine
   `{twoFactorRequired, enrolRequired, challenge}` döner
   (`server/app.ts:139-141`).
   - **İlk kurulum (bir kez):** `POST /api/auth/2fa/enrol` `{challenge}` →
     `{secret, otpauthUri}`. URI'yi Google Authenticator, Microsoft
     Authenticator veya 1Password'a ekleyin. Sonra
     `POST /api/auth/2fa/verify` `{challenge, code}` → oturum + **8 tek
     kullanımlık kurtarma kodu**. Kurtarma kodları yalnız bu yanıtta bir kez
     görünür; yazdırıp kasaya koyun.
   - **Sonraki girişler:** `POST /api/auth/2fa/challenge` → yeni `challenge`;
     `POST /api/auth/2fa/verify` `{challenge, code}`.
   - Telefon kaybolursa `POST /api/auth/2fa/recover` + bir kurtarma kodu. Her
     kod bir kez çalışır. Kodlar biterse `system_admin`
     `POST /api/admin/users/:id/2fa/disable` ile 2FA'yı kapatır ve o
     kullanıcının tüm oturumlarını iptal eder.
   - Kod 30 saniyede yenilenir (±1 adım tolerans). 15 dakikada 5 hatalı kod
     `TOO_MANY_2FA_ATTEMPTS` verir; bekleyin.
   - **Pilot uyarısı:** Bu sürümde panelde 2FA ekranı **yoktur** (arayüz
     PR #419'da açık). Kurulumu yukarıdaki uçlarla teknik ekip yapmalı, ya da
     pilot boyunca `TOTP_ENFORCE` kapalı tutulmalıdır. Bunu pilot başlamadan
     netleştirin. Sunucu `TOTP_ENCRYPTION_KEY` (32 bayt hex) olmadan 2FA
     uçlarını çalıştırmaz.
4. Panel kapalıysa `DMC_PANEL_CLOSED` hatası alırsınız. Panel şu dört kapı
   tamamlanınca açılır:
   - DMC sözleşmesi iki imza ile imzalanmış (DMC yetkilisi + platform),
   - dört zorunlu belge yüklenmiş,
   - BED4BOOK tarafında yönetici onayı verilmiş,
   - sözleşme bugünü kapsayan bir dönemde (`starts_on` ≤ bugün ≤ `ends_on`).
5. Sözleşme dönemi bittiyse `DMC_CONTRACT_OUT_OF_TERM` alırsınız. Panel kapanır;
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

### 7.6 Proforma ve ödeme takvimi

**Proforma.** Rezervasyon detayındaki **Proforma PDF** düğmesi DMC hesabında
`/api/backoffice/bookings/:id/proforma` ucunu çağırır; DMC bu uçta yalnız
**kendi otellerinin** rezervasyonlarını görür (`hotels.owner_agency_id`) ve
`awaiting_credit_approval` durumundaki rezervasyon kapsam dışıdır. Proforma
yalnız `pending` veya `approved` rezervasyonda üretilir; iptal veya ret
edilmiş rezervasyonda `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` alırsınız.
Fiyat anlık görüntüsü yoksa `PROFORMA_REQUIRES_PRICE_SNAPSHOT`. Düğmeye ikinci
kez basmak yeni sürüm üretmez, son PDF'i döner; gerekçeli yeniden düzenleme
yalnız Back Office'in yetkisidir (`.../proforma/reissue`). Voucher kapısı daha
sıkıdır: yalnız `approved` (`VOUCHER_REQUIRES_APPROVED_BOOKING`).

DMC proformayı nerede görür (kısa yol):

1. **Rezervasyonlar** → satırı aç (rezervasyon detayı).
2. Sağdaki eylem sütununda **Proforma PDF** düğmesi (`web/app.js:1285`); düğme
   her durumda görünür, sunucu `pending`/`approved` dışında 409 döner.
3. PDF tarayıcıya iner (`BED4BOOK-<numara>.pdf`); aynı numara tekrar basışta
   yeniden üretilmez. "Proforma yeniden düzenle" düğmesi yalnız
   `system_admin`/`back_office` hesaplarında görünür (`web/app.js:1329`).

**Ödeme takvimi — bu sürümde canlı değil.** Base kodda
`GET /api/finance/payment-schedule` ucu **yoktur**; `server/payment-schedule.ts`
içindeki `firstFridayTwoWeeksAfter` yardımcısının çağıranı yoktur (yalnız birim
testi vardır). Uç **PR #772** ile geliyor: yalnız `approved` rezervasyonlar için
`{bookingNo, checkOut, dmcId, dmcName, currency, amount, dueDate}` listesi
(`{book, items}` zarfı), varsayılan vade = çıkıştan 14 gün sonraki ilk cuma
(S1-102). DMC varsayılan olarak kendi defterini görür; alt acente 403 alır,
başka DMC'nin otelindeki rezervasyon listede hiç görünmez. `from`/`to`
süzgeçleri vade tarihine uygulanır. Sözleşmeye özel vade günü #766
(PAYSCHED-2) ile gelecek. #772 merge edilmeden bu işi pilot ekibine "hazır"
diye anlatmayın; vadeyi elle takip edin.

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

### 8.1 Özel fırsatlar (SPO / erken rezervasyon)

Özel fırsat otelin altında tanımlanır; bir yüzde ve dört tarih taşır
(`server/migrations/085_special_offers.sql`):

| Alan | Anlamı |
|---|---|
| `type` | `early_booking`, `last_minute`, `long_stay`, `honeymoon`, `discount` |
| `pct` | İndirim yüzdesi (0 < `pct` ≤ 100) |
| `minNights` | Fırsatın geçerli olduğu en az gece |
| `stayFrom` / `stayTo` | Konaklama tarih aralığı |
| `saleFrom` / `saleTo` | Satış (rezervasyon) tarih aralığı |
| `roomIds` | Fırsatın bağlandığı odalar (`special_offer_rooms` ara tablosu); fiyatlama bu bağlantıyı okumadığı için bugün yalnız kayıt amaçlı |
| `active` | Açık / kapalı |

Uçlar — rol kümesi `system_admin`, `back_office`, `master_agency` ve otel
sahiplik kontrolü (`ownedHotel`): `GET/POST
/api/admin/hotels/:id/special-offers`, `PATCH/DELETE
/api/admin/special-offers/:id`.

**Pilot için iki sınır — baştan bilin:**

1. **Panelde ekranı yok.** Base'de `web/` içinde özel fırsat arayüzü yoktur;
   fırsatlar yalnız API ile girilir. Pilot'ta bu işi Back Office'e verin veya
   teknik ekiple API üzerinden tanımlayın.
2. **Fiyata yansımaz.** Base kodda `special_offers` tablosu arama, teklif ve
   rezervasyon fiyatlamasında **okunmaz**; tek kullanım yeri
   `server/admin-routes.ts` (CRUD). Yani fırsat kaydı tutulur, ama alt acentenin
   gördüğü fiyat değişmez. "Erken rezervasyon %15" gibi bir kampanyayı pilot'ta
   fiyatla anlatmayın; indirimi takvim fiyatına elle yansıtın.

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
| `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` | Rezervasyon iptal/ret edilmiş | Proforma üretilmez; gerekirse Back Office |
| `PROFORMA_REQUIRES_PRICE_SNAPSHOT` | Rezervasyonun fiyat anlık görüntüsü yok | Teknik ekibe bildirin |
| `INVALID_2FA_CODE` | 6 haneli kod yanlış veya süresi geçmiş | Yeni kod üret, tekrar dene |
| `INVALID_2FA_CHALLENGE` | 2FA adımı süresinde tamamlanmadı | Baştan giriş yap |
| `TOO_MANY_2FA_ATTEMPTS` | 15 dakikada 5 hatalı kod | 15 dakika bekleyin |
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
| Ödeme/tahsilat | Yok (proforma ve cari var; ödeme takvimi PR #772) | Elle takip |
| Özel fırsatlar (SPO/erken rezervasyon) | Tablo + API var; panel ekranı yok, fiyata yansımıyor | API ile girin, indirimi takvime elle yazın |
| Panelde 2FA ekranı | Yok (sunucu tarafı hazır, arayüz PR #419) | Kurulumu teknik ekip yapar |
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
| Koşul zorunluluğu | `requirePublishableRatePlan` (`admin-routes.ts:537`) | `tests/server/dmc-markup.integration.test.ts` |
| Excel yükleme | `server/contract-import/grid-reader.ts` | `tests/server/contract-import.integration.test.ts`, `contract-excel.test.ts` |
| Kredi limiti ve onay | `creditExceeded` `server/app.ts:759-767`; onay uçları `926-989` | `tests/server/dmc-credit.integration.test.ts` |
| Rezervasyon durum geçişleri | `server/app.ts:1206-1228` (iptal yetkisi `:1213`) | `tests/server/booking.integration.test.ts` |
| Alt acente iptal sınırı | `server/app.ts:1114` (`draft`, `awaiting_credit_approval`, `pending`) | `tests/server/booking.integration.test.ts` |
| Konaklama kuralları | `stayRestriction` (`server/app.ts:321`) | `tests/server/occupancy-booking.integration.test.ts` |
| Voucher kapısı | `server/app.ts:1422` | `tests/server/booking.integration.test.ts` |
| Proforma üretimi ve kapıları | `issueProforma` `server/app.ts:1461-1524` (kapılar `:1466`, `:1473`); PDF `:1490`, gönderim `:1526`; uçlar `:1535-1560` | `tests/server/booking.integration.test.ts` |
| 2FA kayıt, giriş kodu, kurtarma | `server/totp-routes.ts:8-57`; zorlama `server/app.ts:139-141` | `tests/server/f4-totp.integration.test.ts` |
| Özel fırsat CRUD ve doğrulama | `server/admin-routes.ts:326-442`; tablo `085_special_offers.sql` | `tests/server/special-offers.integration.test.ts` |
| Ödeme takvimi (canlı değil) | PR #772 `server/finance-routes.ts`; base'de yalnız `server/payment-schedule.ts` (çağıransız) | `tests/server/payment-schedule.integration.test.ts` (PR #772) |

Bu tablo, "hangi davranış nerede kanıtlı" sorusuna hızlı cevap içindir; kod
değiştiğinde satır numaraları kayabilir, dosya adları sabittir.

### 12.1 Şartname eşlemesi (S1 ID)

Kılavuz adımlarının şartnamedeki karşılığı
(`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`). Bir adımın ID'si
"tamam" demek değildir; o davranışın hangi maddeye bağlı olduğunu gösterir.
Durum kolonu base `d43e63a` içindir.

| Kılavuz adımı | Şartname | S1 ID | Durum | Test |
|---|---|---|---|---|
| §1 Roller | §S1.2 (satır 16), §S1.3 (45) | S1-010, S1-011, S1-020 | Var | `department-menu.e2e.mjs`, `f1-permissions.test.ts` |
| §2 İlk giriş, panel kapısı, 2FA | §S1.5 (76), §S1.12 (135) | S1-040, S1-041, S1-042, S1-043, S1-044, S1-122 | Var | `dmc-onboarding`, `dmc-signatures`, `dmc-documents`, `dmc-gates`, `f4-totp` |
| §3 Ürün kurulumu | §S1.3 (45) | S1-021, S1-022 | Var | `hotel-room-rate-inventory.test.ts`, `hotel-inventory-verification.integration.test.ts` |
| §4 Excel toplu yükleme | §S1.3 (45) | Otel için ayrı ID yok; transfer eşdeğeri S1-201, uçuş S1-151 | Kısmi | `contract-import.integration.test.ts`, `contract-excel.test.ts` |
| §5 Dağıtım / yayın | §S1.1 (6), §S1.8 (104) | S1-022, S1-070 | Var | `dmc-markup.integration.test.ts`, `marketplace-invariants.test.ts`, `publication-selector.test.ts` |
| §6 Alt acente ve kredi | §S1.4 (66) | S1-030, S1-031, S1-032, S1-033, S1-034, S1-035 | Var | `dmc-credit.integration.test.ts`, `finance-ledger.integration.test.ts` |
| §7.1–7.4 Rezervasyon ve onay | §S1.4 (66), §S1.24 (296) | S1-032, S1-033, S1-035, S1-211, S1-213, S1-214 | Var | `booking.integration.test.ts`, `occupancy-booking`, `occupancy-pricing.test.ts`, `child-age-bands.integration.test.ts` |
| §7.5 İptal | §S1.1 (6) | S1-002, S1-003 | Var | `booking.integration.test.ts` (11b), `tenant-404-booking.integration.test.ts` |
| §7.6 Proforma | §S1.1 (6), §S1.8 (104) | S1-004, S1-071 | Var | `booking.integration.test.ts` |
| §7.6 Ödeme takvimi | §S1.10 (123) | S1-102 | **Kod yok** (PR #772) | `payment-schedule.integration.test.ts` (PR #772) |
| §8 Fiyat/kontenjan/durdurma | §S1.3 (45), §S1.10 (123) | S1-021, S1-101 | Var | `hotel-room-rate-inventory.test.ts` |
| §8.1 Özel fırsatlar | §S1.3 (45) | Ayrı madde yok | API var, fiyat etkisi yok | `special-offers.integration.test.ts` |
| §9 Günlük kontrol listesi | §S1.11 (129) | S1-110, S1-114 | Kısmi | `global-search.integration.test.ts`, `reports.integration.test.ts` |
| §10 Hata kodları | §S1.1 (6) | S1-002 | Var | `tenant-404-sweep.integration.test.ts`, `rules.test.ts` |

**Yorum.** Bu kılavuzun anlattığı akışta şartname ID'si **olmayan** tek konu
özel fırsatlardır; tablo ve API base'de vardır, ancak şartname maddesi ve fiyat
etkisi yoktur. Ödeme takvimi ise ID'si (S1-102) olan ama kodu henüz merge
olmamış tek adımdır. Diğer adımların her biri en az bir mevcut testle
eşleşir.

---

# English — Pilot DMC Staff Guide, V1 Hotel Flow

Condensed reference, same section order as the Turkish guide. Sections 3, 7, 8
and 12 keep only the English-facing summary; the Turkish text stays the
authoritative version for pilot training. Use this part for staff who do not
read Turkish.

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
3. **Two-factor authentication (2FA).** When the deployment sets
   `TOTP_ENFORCE=true`, a `master_agency` login (also `system_admin` and
   `back_office`) returns
   `{twoFactorRequired, enrolRequired, challenge}` instead of a session
   (`server/app.ts:139-141`).
   - **One-time enrolment:** `POST /api/auth/2fa/enrol` `{challenge}` →
     `{secret, otpauthUri}`. Add the URI to Google Authenticator, Microsoft
     Authenticator or 1Password. Then `POST /api/auth/2fa/verify`
     `{challenge, code}` → session + **8 single-use recovery codes**. The codes
     appear once; print them and store them offline.
   - **Later logins:** `POST /api/auth/2fa/challenge` → fresh `challenge`;
     `POST /api/auth/2fa/verify` `{challenge, code}`.
   - Lost phone: `POST /api/auth/2fa/recover` with one recovery code. Each code
     works once. When they run out, `system_admin` clears 2FA with
     `POST /api/admin/users/:id/2fa/disable`, which also revokes that user's
     sessions.
   - Codes roll every 30 s (±1 step tolerance). Five wrong codes in 15 minutes
     answer `TOO_MANY_2FA_ATTEMPTS`; wait.
   - **Pilot note:** this release has **no 2FA screen** in the panel (the UI is
     PR #419, still open). Either the technical team enrols users through the
     endpoints above, or the deployment keeps `TOTP_ENFORCE` off for the pilot.
     Decide before day one. The server refuses the 2FA endpoints without
     `TOTP_ENCRYPTION_KEY` (32-byte hex).
4. A closed panel answers `DMC_PANEL_CLOSED`. The panel opens only when all
   four gates are satisfied: contract signed twice (DMC + platform), four
   required documents uploaded, admin approval given, and today inside a
   contract window (`starts_on` ≤ today ≤ `ends_on`).
5. If the contract window has passed you get `DMC_CONTRACT_OUT_OF_TERM`. Only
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

### 7.6 Proforma and payment schedule

**Proforma.** The **Proforma PDF** button on a booking calls
`/api/backoffice/bookings/:id/proforma` for a DMC account; that endpoint only
returns bookings on **hotels the DMC owns** (`hotels.owner_agency_id`), and a
booking in `awaiting_credit_approval` is out of scope. A proforma is issued for
`pending` or `approved` only; a cancelled or rejected booking answers
`PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`, and a booking without a price
snapshot answers `PROFORMA_REQUIRES_PRICE_SNAPSHOT`. Pressing the button twice
does not create a version, it returns the latest PDF; a reasoned re-issue is
Back Office only (`.../proforma/reissue`). Voucher is stricter still: `approved`
only (`VOUCHER_REQUIRES_APPROVED_BOOKING`).

Where a DMC finds the proforma (short path):

1. **Reservations** → open a row (booking detail).
2. **Proforma PDF** in the action column (`web/app.js:1285`). The button shows in
   every status; the server answers 409 outside `pending` / `approved`.
3. The PDF downloads as `BED4BOOK-<number>.pdf`; pressing again re-uses the same
   number. "Proforma yeniden düzenle" appears only for `system_admin` /
   `back_office` (`web/app.js:1329`).

**Payment schedule — not live in this release.** Base code has **no**
`GET /api/finance/payment-schedule`; `firstFridayTwoWeeksAfter` in
`server/payment-schedule.ts` has no caller (only a unit test). The endpoint
arrives with **PR #772**: approved bookings only, a `{book, items}` envelope
with `{bookingNo, checkOut, dmcId, dmcName, currency, amount, dueDate}`, default
due date = first Friday 14 days after check-out (S1-102). A DMC reads its own
book by default; a sub-agency gets 403, and another DMC's bookings never appear
in the list. The `from`/`to` filters apply to the due date. A contract-specific
due day comes with #766 (PAYSCHED-2). Do not present this as ready to the pilot
team before #772 merges; track due dates by hand.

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

### 8.1 Special offers (SPO / early booking)

A special offer hangs off a hotel and carries a percentage plus four dates
(`server/migrations/085_special_offers.sql`):

| Field | Meaning |
|---|---|
| `type` | `early_booking`, `last_minute`, `long_stay`, `honeymoon`, `discount` |
| `pct` | Discount percentage (0 < `pct` ≤ 100) |
| `minNights` | Minimum nights for the offer to apply |
| `stayFrom` / `stayTo` | Stay date range |
| `saleFrom` / `saleTo` | Booking (sale) date range |
| `roomIds` | Rooms linked to the offer (`special_offer_rooms` join table); pricing never reads the link, so today it is record-only |
| `active` | On / off |

Endpoints — roles `system_admin`, `back_office`, `master_agency` plus the
hotel ownership check (`ownedHotel`): `GET/POST
/api/admin/hotels/:id/special-offers`, `PATCH/DELETE
/api/admin/special-offers/:id`.

**Two pilot limits — know them up front:**

1. **No screen in the panel.** Base `web/` has no special-offer UI; offers are
   entered through the API only. Give this job to Back Office, or have the
   technical team create offers over the API.
2. **It does not reach the price.** Base code never reads `special_offers` in
   search, quoting or booking pricing; the only consumer is
   `server/admin-routes.ts` (CRUD). The record is stored, the price a
   sub-agency sees does not change. Do not advertise "early booking −15%" as a
   price in the pilot; write the discount into the calendar prices by hand.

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
| `TOO_MANY_2FA_ATTEMPTS` | 5 wrong 2FA codes in 15 min | Wait 15 minutes |
| `INVALID_2FA_CODE` | 6-digit code wrong or expired | Wait for the next code and retry |
| `INVALID_2FA_CHALLENGE` | 2FA step not finished in time | Log in again from the start |
| `DMC_PANEL_CLOSED` | Onboarding gates incomplete | Finish contract/signature/document/approval |
| `DMC_CONTRACT_OUT_OF_TERM` | Contract window does not cover today | Ask BED4BOOK for a new term |
| `PARENT_SUSPENDED` | Parent DMC is inactive (sub-agency session) | Contact BED4BOOK |
| `RATE_PLAN_TERMS_REQUIRED` | Terms missing | Edit the plan and fill terms |
| `INVALID_PRICE` | Too many decimals for the currency | Round the price |
| `INVALID_ALLOTMENT` | Outside 0–10000 | Use an integer 0–10000 |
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
| `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` | Booking cancelled or rejected | Issue a proforma only for a live booking |
| `PROFORMA_REQUIRES_PRICE_SNAPSHOT` | Booking has no price snapshot | Report to BED4BOOK |
| `DISTRIBUTION_RULE_EXISTS` | Rule already exists | Edit the existing rule |
| `INVALID_STATUS_TRANSITION` | This status change is not allowed | Check the current status (§7) |

## 11. Not in V1

No flight, transfer or tour sales (menu says "soon", no server side). No
Rebooking or RateRelay. No real supplier search for a pilot DMC. Outbound API
bookings exist but are out of pilot scope. A DMC cannot book or cancel. The
calendar UI has no minimum-stay or release field (use Excel). Occupancy-based
extra prices are API-only. **No 2FA screen** in the panel (API only, PR #419).
**No payment-schedule screen** (PR #772). **No special-offer screen, and an
offer's percentage never reaches the price** (§8.1). No payment collection;
proforma and ledger only. Vouchers are downloaded, not e-mailed. Panel
translations are partially English; Arabic RTL is incomplete. Use Turkish or
English during the pilot.

## 12. Evidence

The behaviour above is grounded in `server/http.ts:104-142` (panel gates),
`server/onboarding-routes.ts` (onboarding, signatures, documents),
`server/admin-routes.ts:447-535` (hotel, room, rate plan, calendar),
`requirePublishableRatePlan` at `server/admin-routes.ts:537` (terms),
`server/contract-import/grid-reader.ts` (Excel), `creditExceeded` at `server/app.ts:759-767` and the approval routes at
`926-989` (credit), `server/app.ts:1206-1228` with the cancel gate at `:1213`
(status transitions), `server/app.ts:1114` (sub-agency cancel statuses),
`stayRestriction` at `server/app.ts:321` (stay rules), and
`server/app.ts:1422` (voucher gate). Proforma: `issueProforma` at
`server/app.ts:1461-1524` (status gate `:1466`, price snapshot `:1473`), PDF
render `:1490`, send `:1526`, routes `:1535-1560`. Payment schedule: planned
in **PR #772** (not on base; `tests/server/payment-schedule.test.ts` only covers
the helper). 2FA: `server/totp-routes.ts:8-57` (endpoints),
`server/app.ts:139-141` (enforcement), `072_totp_2fa.sql` (columns +
`totp_attempts`). Special offers:
`server/migrations/085_special_offers.sql`, `server/admin-routes.ts` (CRUD), and
the fact that no other module reads the table. Corresponding tests:
`dmc-gates`, `dmc-onboarding`, `dmc-signatures`, `dmc-documents`,
`dmc-credit`, `dmc-markup`, `hotel-room-rate-inventory`,
`hotel-inventory-verification`, `contract-import`, `contract-excel`,
`booking`, `occupancy-booking`, `special-offers`, `f4-totp`.

### 12.1 Spec and test mapping (S1 IDs)

Which spec clause each guide step rests on
(`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`). An ID does not mean
"done"; it says which clause the behaviour belongs to. The Status column is for
base `d43e63a`; the Turkish table in §12.1 carries the same rows.

| Guide step | Spec | S1 ID | Status | Test |
|---|---|---|---|---|
| §1 Roles | §S1.2 (line 16), §S1.3 (45) | S1-010, S1-011, S1-020 | Present | `department-menu.e2e.mjs`, `f1-permissions.test.ts` |
| §2 First login, panel gate, 2FA | §S1.5 (76), §S1.12 (135) | S1-040, S1-041, S1-042, S1-043, S1-044, S1-122 | Present | `dmc-onboarding`, `dmc-signatures`, `dmc-documents`, `dmc-gates`, `f4-totp` |
| §3 Product setup | §S1.3 (45) | S1-021, S1-022 | Present | `hotel-room-rate-inventory.test.ts`, `hotel-inventory-verification.integration.test.ts` |
| §4 Excel bulk import | §S1.3 (45) | No hotel-specific ID; transfer equivalent S1-201, flight S1-151 | Partial | `contract-import.integration.test.ts`, `contract-excel.test.ts` |
| §5 Distribution / publish | §S1.1 (6), §S1.8 (104) | S1-022, S1-070 | Present | `dmc-markup.integration.test.ts`, `marketplace-invariants.test.ts`, `publication-selector.test.ts` |
| §6 Sub-agency and credit | §S1.4 (66) | S1-030, S1-031, S1-032, S1-033, S1-034, S1-035 | Present | `dmc-credit.integration.test.ts`, `finance-ledger.integration.test.ts` |
| §7.1-7.4 Booking and approval | §S1.4 (66), §S1.24 (296) | S1-032, S1-033, S1-035, S1-211, S1-213, S1-214 | Present | `booking.integration.test.ts`, `occupancy-booking`, `occupancy-pricing.test.ts`, `child-age-bands.integration.test.ts` |
| §7.5 Cancellation | §S1.1 (6) | S1-002, S1-003 | Present | `booking.integration.test.ts` (11b), `tenant-404-booking.integration.test.ts` |
| §7.6 Proforma | §S1.1 (6), §S1.8 (104) | S1-004, S1-071 | Present | `booking.integration.test.ts` |
| §7.6 Payment schedule | §S1.10 (123) | S1-102 | **No code** (PR #772) | `payment-schedule.integration.test.ts` (PR #772) |
| §8 Price / allotment / stop-sale | §S1.3 (45), §S1.10 (123) | S1-021, S1-101 | Present | `hotel-room-rate-inventory.test.ts` |
| §8.1 Special offers | §S1.3 (45) | No separate clause | API only, no price effect | `special-offers.integration.test.ts` |
| §9 Daily checklist | §S1.11 (129) | S1-110, S1-114 | Partial | `global-search.integration.test.ts`, `reports.integration.test.ts` |
| §10 Error codes | §S1.1 (6) | S1-002 | Present | `tenant-404-sweep.integration.test.ts`, `rules.test.ts` |

---

# Часть II — Русский (сжатый перевод §0–§12)

Тот же порядок и те же номера шагов, что в турецком оригинале и в английском сжатом тексте выше. Названия экранов оставлены на турецком, потому что панель в этой сборке показывает их по-турецки. Где написано **скоро**, функции в этой сборке нет: пилот её не ждёт.
Соглашение о статусе «скоро» в четырёх языках: турецкое **yakında** = английское **soon / coming** = русское **скоро** = арабское **قريبًا**. Один и тот же шаг помечен одинаково во всех четырёх.


## 0. Что покрывает это руководство

Только то, что работает в V1: ваш контракт, ваши отели, ваши субагентства. Не покрыто: авиабилеты, трансферы, туры, Rebooking, RateRelay, автоматизация CRM, поиск у реального поставщика (Hotelbeds), брони через внешний API, автоматические платежи.

## 1. Роли

| Роль | Что делает | Кто |
|---|---|---|
| `system_admin` | Владелец платформы, все права | Инженеры BED4BOOK |
| `back_office` | Оператор; ведёт отели и брони DMC, может отменять | Операции BED4BOOK |
| `master_agency` | **Ваша учётная запись DMC.** Продукт, контракт, цена, публикация, подтверждение | Сотрудники пилотного DMC |
| `sub_agency` | Ищет, создаёт брони, отменяет свою бронь | Пилотное субагентство |

Два правила задают весь план пилота:

1. **Бронь создаёт только `sub_agency`.** `POST /api/agency/searches` принимает `sub_agency` и `system_admin`; `POST /api/agency/bookings` — только `sub_agency`. Учётная запись DMC получает 403 на экране поиска и не может забронировать за субагентство.
2. **DMC не отменяет бронь.** Отменяет субагентство (только `draft`, `awaiting_credit_approval`, `pending`) или Back Office.

Помощник **ATLAS** (окно справа внизу) доступен только `system_admin`. Для DMC сервер отвечает `404 NOT_FOUND`: это правило, а не ошибка.

## 2. Первый вход и ворота панели

1. Войдите с приглашённым адресом и временным паролем.
2. Первый вход требует смены пароля (`PASSWORD_CHANGE_REQUIRED`).
3. **Двухфакторная проверка (2FA).** Если на стенде включено `TOTP_ENFORCE=true`, вход `master_agency` (а также `system_admin` и `back_office`) возвращает `{twoFactorRequired, enrolRequired, challenge}` вместо сессии (`server/app.ts:139-141`).
   - Первое подключение: `POST /api/auth/2fa/enrol` → `{secret, otpauthUri}`. Добавьте URI в Google Authenticator, Microsoft Authenticator или 1Password. Затем `POST /api/auth/2fa/verify` → сессия и **8 одноразовых кодов восстановления**. Коды показываются один раз: распечатайте и храните вне компьютера.
   - Следующие входы: `POST /api/auth/2fa/challenge`, затем `POST /api/auth/2fa/verify`.
   - Потеря телефона: `POST /api/auth/2fa/recover` с одним кодом восстановления. Каждый код работает один раз. `system_admin` снимает 2FA через `POST /api/admin/users/:id/2fa/disable`.
   - Код меняется каждые 30 секунд. Пять неверных кодов за 15 минут дают `TOO_MANY_2FA_ATTEMPTS` — подождите.
   - **Для пилота:** **экрана 2FA в панели нет** (интерфейс в PR #419, ещё не слит). Либо техническая команда подключает пользователей через указанные адреса, либо стенд держит `TOTP_ENFORCE` выключенным. Решите это до первого дня.
4. Закрытая панель отвечает `DMC_PANEL_CLOSED`. Панель открывается, когда выполнены все четыре условия: контракт подписан дважды, загружены четыре обязательных документа, администратор дал подтверждение, сегодня попадает в срок контракта (`starts_on` ≤ сегодня ≤ `ends_on`).
5. Если срок контракта прошёл — `DMC_CONTRACT_OUT_OF_TERM`. Доступны только чтение и подписание контракта; попросите BED4BOOK новый срок.

Меню зависит от пакета и модулей контракта. Нет пункта — значит, модуля нет в пакете или контракте, это не ошибка.

## 3. Настройка продукта: отель → контракт → номер → тариф → календарь

1. **Отель:** название, город/регион, «owner master agency». На входе DMC сервер игнорирует это поле и записывает ваше агентство (`server/admin-routes.ts:119`).
2. **Контракт:** код, название, валюта (по умолчанию `EUR`), юридическое имя продавца.
3. **Номер:** тип, вместимость, количество.
4. **Тариф:** привязка к контракту и номеру; условия тарифа обязательны (`RATE_PLAN_TERMS_REQUIRED`).
5. **Календарь — цена и квоты (allotment):**
   - экран не имеет полей минимального срока и release-days; их задают через Excel;
   - цена — базовая за номер и за ночь; доплаты по загрузке доступны только через API;
   - одно сохранение покрывает не более 400 дней (`DATE_RANGE_TOO_LONG`);
   - квоту нельзя опустить ниже `reserved` (`ALLOTMENT_BELOW_RESERVED`);
   - список показывает первые 1000 строк по дате.

## 4. Массовая загрузка через Excel

1. Выберите файл; каждый лист — один отель.
2. Нажмите **Preview**. На этом шаге ничего не сохраняется.
3. Просмотрите отели, регион, концепцию, валюту, число номеров и ночей.
4. Отметьте отели для импорта. Отели с ошибками отметить нельзя.
5. Заполните **условия отмены и оплаты** — они обязательны для всех импортируемых отелей.
6. Нажмите **Confirm and save**.

## 5. Распространение: публикация субагентству

1. Откройте тариф и нажмите **Acenteye yayınla** (опубликовать в агентство).
2. Публикация привязана к тарифу и к вашей сети агентств; чужое агентство цену не увидит (`PRODUCT_NOT_PUBLISHED`).
3. **Yayını kapat** закрывает публикацию, **Yayını aç** открывает снова.
4. **Tüm otellerimi aç** показывает все ваши отели в одном списке.
5. Наценка DMC задаётся в контракте и меняет цену, которую видит субагентство.

## 6. Субагентство и кредитный лимит

1. Субагентство создаёт DMC (или BED4BOOK) и приглашает пользователей.
2. Кредитный лимит задаётся в EUR (`agencies.credit_limit_eur`).
3. Бронь, которая превышает лимит, попадает в `awaiting_credit_approval`.
4. DMC подтверждает или отклоняет её в **Kredi onayı bekleyen rezervasyonlar** кнопками **Onayla** / **Reddet**.
5. Пока бронь не подтверждена, она не идёт дальше по потоку.

## 7. Поток брони и подтверждения

1. Субагентство ищет → выбирает цену → создаёт бронь (`sub_agency` only).
2. Статусы: `draft` → `awaiting_credit_approval` → `pending` → `approved` / `rejected`; отмена даёт `cancelled`.
3. DMC подтверждает `pending` в тот же день.
4. **7.5 Отмена.** Субагентство отменяет свою бронь в статусах `draft`, `awaiting_credit_approval`, `pending`. Кнопки в панели видны только для `draft` и `pending`. Подтверждённую бронь отменяет Back Office; иначе ответ `CANCEL_NOT_ALLOWED`.
5. **7.6 Проформа.** Кнопка **Proforma PDF** в строке брони (`web/app.js:1285`). PDF скачивается как `BED4BOOK-<номер>.pdf`. Проформа возможна только для `pending` или `approved` (`PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`).
6. **График платежей — скоро.** В этой сборке нет ни маршрута, ни экрана (PR #772). Не обещайте его клиенту.

## 8. Цена, квоты и остановка продаж

1. Цена и квота меняются в календаре (§3.5).
2. Остановка продаж на дату — это квота 0 или выключенный тариф.
3. Специальные предложения (**SPO**) — **два ограничения на пилот:**
   - **экрана в панели нет** (скоро); предложения создаются через API;
   - **скидка не доходит до цены**: ни один модуль не читает таблицу предложений при расчёте цены. Не обещайте скидку клиенту.

## 9. Ежедневный контроль

Утро: панель открыта; на сегодня и +14 дней есть цена и квота; публикации активны и субагентство видит отели; очередь кредитов пуста.

В течение дня: подтвердить или отклонить `pending` в тот же день; закрыть распроданные даты (квота 0); передать запросы на отмену субагентству или BED4BOOK.

Вечер: нет «зависших» `pending`; очередь кредитов пуста; ваучеры на завтрашние заезды скачаны.

Раз в неделю: продлить цену и квоту на 30 дней вперёд; проверить срок контракта.

## 10. Коды ошибок

| Код | Значение | Действие |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | Первый пароль не сменён | Смените пароль |
| `TOO_MANY_2FA_ATTEMPTS` | 5 неверных кодов 2FA за 15 минут | Подождите 15 минут |
| `INVALID_2FA_CODE` | Код неверен или истёк | Дождитесь следующего кода |
| `INVALID_2FA_CHALLENGE` | Шаг 2FA не завершён вовремя | Войдите заново |
| `DMC_PANEL_CLOSED` | Условия онбординга не выполнены | Доделайте контракт, подписи, документы, подтверждение |
| `DMC_CONTRACT_OUT_OF_TERM` | Срок контракта не включает сегодня | Попросите новый срок |
| `PARENT_SUSPENDED` | Родительский DMC отключён | Свяжитесь с BED4BOOK |
| `RATE_PLAN_TERMS_REQUIRED` | Нет условий тарифа | Заполните условия |
| `INVALID_PRICE` | Слишком много знаков после запятой | Округлите цену |
| `INVALID_ALLOTMENT` | Вне 0–10000 | Целое число 0–10000 |
| `ALLOTMENT_BELOW_RESERVED` | Проданные ночи больше новой квоты | Не трогайте проданные даты |
| `DATE_RANGE_TOO_LONG` | Одно сохранение больше 400 дней | Разделите диапазон |
| `PRICE_CHANGED` | Цена изменилась | Ищите заново |
| `PRODUCT_NOT_PUBLISHED` | Публикация закрыта или чужое агентство | Проверьте публикацию, ищите заново |
| `ALLOTMENT_UNAVAILABLE` | Не хватает квоты | Добавьте квоту в календаре |
| `QUOTE_EXPIRED` | Предложению больше 30 минут | Ищите заново |
| `STAY_MUST_BE_1_TO_60_NIGHTS` | Диапазон вне 1–60 ночей | Разделите диапазон |
| `OCCUPANCY_EXCEEDS_CAPACITY` | Превышена вместимость номера | Исправьте вместимость или загрузку |
| `STAY_RESTRICTED` | `MIN_STAY` / `MAX_STAY` / `RELEASE_PASSED` | Смените даты или правило календаря |
| `CANCEL_NOT_ALLOWED` | Роль или статус не позволяют отмену | Субагентство или Back Office |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | Бронь не подтверждена | Сначала подтвердите |
| `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` | Бронь отменена или отклонена | Проформа только для живой брони |
| `PROFORMA_REQUIRES_PRICE_SNAPSHOT` | Нет снимка цены | Сообщите в BED4BOOK |
| `DISTRIBUTION_RULE_EXISTS` | Правило уже есть | Измените существующее |
| `INVALID_STATUS_TRANSITION` | Такой переход статуса запрещён | Проверьте текущий статус (§7) |

## 11. Чего нет в V1

Нет продаж авиабилетов, трансферов и туров (в меню «скоро», серверной части нет). Нет Rebooking и RateRelay. Нет поиска у реального поставщика для пилотного DMC. Брони через внешний API существуют, но вне пилота. DMC не бронирует и не отменяет. В календаре нет полей минимального срока и release-days (только Excel). Доплаты по загрузке — только через API. **Экрана 2FA нет** (только API, PR #419). **Экрана графика платежей нет** (PR #772). **Экрана специальных предложений нет**, и процент предложения не доходит до цены (§8). Нет сбора платежей: только проформа и cari. Ваучеры скачиваются, не отправляются почтой. Переводы панели частично английские; арабский RTL не завершён. На пилоте используйте турецкий или английский.

## 12. На чём основано

Все шаги выше опираются на код базы: `server/http.ts:104-142` (ворота панели), `server/onboarding-routes.ts`, `server/admin-routes.ts:447-535` (отель, номер, тариф, календарь), `requirePublishableRatePlan` (`:537`), `server/contract-import/grid-reader.ts` (Excel), `creditExceeded` (`server/app.ts:759-767`), отмена (`:1114`, `:1213`), `stayRestriction` (`:321`), ваучер (`:1422`), проформа (`:1461-1524`), 2FA (`server/totp-routes.ts:8-57`). Полная таблица «шаг → S1 → тест» — в §12.1 английской части; она не меняется от языка.

---

# القسم الثاني — العربية (ترجمة مختصرة للأقسام §0–§12)

نفس الترتيب ونفس أرقام الخطوات الموجودة في الأصل التركي والنص الإنجليزي المختصر أعلاه. أسماء الشاشات بقيت بالتركية لأن اللوحة في هذا الإصدار تعرضها بالتركية. وحيث تُكتب **قريبًا** فالخاصية غير موجودة في هذا الإصدار، ولا ينتظرها المشغّل في التجربة.
اصطلاح «قريبًا» في اللغات الأربع: التركية **yakında** = الإنجليزية **soon / coming** = الروسية **скоро** = العربية **قريبًا**، والخطوة نفسها تُعلَّم بالطريقة نفسها في اللغات الأربع.


ملاحظة اتجاه: هذه النصوص تُعرض من اليمين إلى اليسار. عند نشرها في صفحة أو PDF يجب `dir="rtl"` ومحاذاة يمين، وقلب السهم `←` في مسار الخطوات، وإلغاء `text-transform: uppercase` و`letter-spacing` لهذا القسم. الرموز اللاتينية (`DRAFT`, `PASSWORD_CHANGE_REQUIRED`, `BED4BOOK-<رقم>.pdf`) تبقى كما هي داخل اتجاه LTR حتى لا ينكسر النص.

## 0. نطاق الدليل

يغطي فقط ما يعمل في V1: عقدك، فنادقك، وكالاتك الفرعية. غير مغطى: الطيران، التحويلات، الجولات، Rebooking، RateRelay، أتمتة CRM، البحث عند مورّد حقيقي (Hotelbeds)، الحجز عبر واجهة برمجية خارجية، والدفع الآلي.

## 1. الأدوار

| الدور | ماذا يفعل | مَن |
|---|---|---|
| `system_admin` | مالك المنصة، كل الصلاحيات | فريق BED4BOOK الهندسي |
| `back_office` | مشغّل؛ يدير فنادق DMC وحجوزاتها، ويمكنه الإلغاء | عمليات BED4BOOK |
| `master_agency` | **حساب DMC الخاص بك.** المنتج، العقد، السعر، النشر، الموافقة | موظفو DMC التجريبي |
| `sub_agency` | يبحث، ينشئ الحجز، ويلغي حجزه | وكالة فرعية تجريبية |

قاعدتان تحكمان خطة التجربة:

1. **الحجز ينشئه `sub_agency` فقط.** المسار `POST /api/agency/searches` يقبل `sub_agency` و`system_admin`، والمسار `POST /api/agency/bookings` يقبل `sub_agency` فقط. حساب DMC يحصل على 403 في شاشة البحث ولا يستطيع الحجز نيابة عن الوكالة الفرعية.
2. **DMC لا يلغي الحجز.** الإلغاء من الوكالة الفرعية (الحالات `draft` و`awaiting_credit_approval` و`pending` فقط) أو من Back Office.

المساعد **ATLAS** (نافذة أسفل اليمين) متاح لـ`system_admin` فقط. أما DMC فيحصل من الخادم على `404 NOT_FOUND`، وهذه قاعدة لا خطأ.

## 2. أول دخول وبوابة اللوحة

1. سجّل الدخول بالبريد المدعو وكلمة المرور المؤقتة.
2. أول دخول يفرض تغيير كلمة المرور (`PASSWORD_CHANGE_REQUIRED`).
3. **التحقق بخطوتين (2FA).** إذا كان النشر يضبط `TOTP_ENFORCE=true`، فإن دخول `master_agency` (وكذلك `system_admin` و`back_office`) يعيد `{twoFactorRequired, enrolRequired, challenge}` بدل جلسة (`server/app.ts:139-141`).
   - التسجيل مرة واحدة: `POST /api/auth/2fa/enrol` ثم `POST /api/auth/2fa/verify`، وبعدها تحصل على الجلسة و**8 رموز استرداد تُستخدم مرة واحدة**. تظهر مرة واحدة: اطبعها واحفظها خارج الجهاز.
   - الدخول لاحقًا: `POST /api/auth/2fa/challenge` ثم `POST /api/auth/2fa/verify`.
   - فقدان الهاتف: `POST /api/auth/2fa/recover` برمز استرداد واحد. `system_admin` يزيل 2FA عبر `POST /api/admin/users/:id/2fa/disable`.
   - الرمز يتغيّر كل 30 ثانية. خمسة رموز خاطئة في 15 دقيقة تُرجع `TOO_MANY_2FA_ATTEMPTS` فانتظر.
   - **للتجربة:** **لا شاشة 2FA في اللوحة** (الواجهة في PR #419، غير مدموجة). إمّا يسجّل الفريق الفني المستخدمين عبر المسارات أعلاه، أو يبقى `TOTP_ENFORCE` مغلقًا. احسم القرار قبل اليوم الأول.
4. اللوحة المغلقة تُرجع `DMC_PANEL_CLOSED`. تُفتح عندما تتحقق الشروط الأربعة: عقد موقّع مرتين، أربعة مستندات مطلوبة مرفوعة، موافقة إدارية، واليوم داخل مدة العقد (`starts_on` ≤ اليوم ≤ `ends_on`).
5. إذا انتهت مدة العقد فالإجابة `DMC_CONTRACT_OUT_OF_TERM`. يبقى متاحًا قراءة العقد وتوقيعه فقط؛ اطلب من BED4BOOK مدة جديدة.

تظهر القوائم حسب الحزمة ووحدات العقد. غياب عنصر يعني أن الوحدة ليست في حزمتك أو عقدك، وليس خللًا.

## 3. إعداد المنتج: فندق ← عقد ← غرفة ← خطة سعر ← تقويم

1. **الفندق:** الاسم، المدينة/المنطقة، و«owner master agency». في دخول DMC يتجاهل الخادم الحقل ويكتب وكالتك (`server/admin-routes.ts:119`).
2. **العقد:** الرمز، الاسم، العملة (الافتراضي `EUR`)، الاسم القانوني للبائع.
3. **الغرفة:** النوع، السعة، العدد.
4. **خطة السعر:** مرتبطة بالعقد والغرفة؛ شروط الخطة إلزامية (`RATE_PLAN_TERMS_REQUIRED`).
5. **التقويم — السعر والحصص:**
   - لا توجد حقول للحد الأدنى للإقامة أو لأيام الإفراج؛ تُضبط عبر Excel؛
   - السعر أساسي للغرفة والليلة؛ والزيادات حسب الإشغال عبر الواجهة فقط؛
   - الحفظ الواحد يغطي 400 يوم كحد أقصى (`DATE_RANGE_TOO_LONG`)؛
   - لا يمكن إنزال الحصة تحت `reserved` (`ALLOTMENT_BELOW_RESERVED`)؛
   - تعرض القائمة أول 1000 سطر حسب التاريخ.

## 4. التحميل الجماعي عبر Excel

1. اختر الملف؛ كل ورقة = فندق واحد.
2. اضغط **Preview**. لا يُحفظ شيء في هذه الخطوة.
3. راجع الفنادق والمنطقة والمفهوم والعملة وعدد الغرف والليالي.
4. علّم الفنادق المطلوب استيرادها. الفنادق التي فيها أخطاء لا يمكن تعليمها.
5. املأ **شروط الإلغاء والدفع**، وهي إلزامية لكل الفنادق المستوردة.
6. اضغط **Confirm and save**.

## 5. التوزيع: النشر إلى وكالة فرعية

1. افتح خطة السعر واضغط **Acenteye yayınla**.
2. النشر مرتبط بخطة السعر وبشبكة وكالاتك؛ والوكالة الأخرى لا ترى السعر (`PRODUCT_NOT_PUBLISHED`).
3. **Yayını kapat** يغلق النشر، و**Yayını aç** يعيده.
4. **Tüm otellerimi aç** يعرض كل فنادقك في قائمة واحدة.
5. هامش DMC مذكور في العقد ويغيّر السعر الذي تراه الوكالة الفرعية.

## 6. الوكالة الفرعية وحد الائتمان

1. الوكالة الفرعية ينشئها DMC (أو BED4BOOK) ويدعو مستخدميها.
2. حد الائتمان باليورو (`agencies.credit_limit_eur`).
3. الحجز الذي يتجاوز الحد يذهب إلى `awaiting_credit_approval`.
4. يوافق DMC أو يرفض في **Kredi onayı bekleyen rezervasyonlar** بزرّي **Onayla** / **Reddet**.
5. الحجز غير الموافق عليه لا يتقدّم في المسار.

## 7. مسار الحجز والموافقات

1. الوكالة الفرعية تبحث ← تختار سعرًا ← تنشئ الحجز (`sub_agency` فقط).
2. الحالات: `draft` ← `awaiting_credit_approval` ← `pending` ← `approved` / `rejected`، والإلغاء يعطي `cancelled`.
3. يوافق DMC على `pending` في اليوم نفسه.
4. **7.5 الإلغاء.** تلغي الوكالة الفرعية حجزها في الحالات `draft` و`awaiting_credit_approval` و`pending`. وأزرار اللوحة تظهر فقط في `draft` و`pending`. الحجز المؤكد يلغيه Back Office، وإلا فالإجابة `CANCEL_NOT_ALLOWED`.
5. **7.6 الفاتورة المبدئية (Proforma).** زر **Proforma PDF** في صف الحجز (`web/app.js:1285`)، ويُحمّل الملف باسم `BED4BOOK-<رقم>.pdf`. الفاتورة المبدئية ممكنة فقط في `pending` أو `approved` (`PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`).
6. **جدول الدفعات — قريبًا.** لا يوجد في هذا الإصدار مسار ولا شاشة (PR #772). لا تعده للعميل.

## 8. السعر والحصص وإيقاف البيع

1. السعر والحصة يُعدّلان في التقويم (§3.5).
2. إيقاف البيع في تاريخ ما هو حصة صفر أو خطة سعر معطّلة.
3. العروض الخاصة (**SPO**) — **حدّان يجب معرفتهما مسبقًا:**
   - **لا شاشة في اللوحة** (قريبًا)، والعروض تُنشأ عبر الواجهة فقط؛
   - **النسبة لا تصل إلى السعر**: لا وحدة تقرأ جدول العروض عند حساب السعر. لا تعِد العميل بخصم.

## 9. المتابعة اليومية

صباحًا: اللوحة مفتوحة؛ اليوم و+14 يومًا لهما سعر وحصة؛ النشر فعّال والوكالة الفرعية ترى الفنادق؛ طابور الائتمان فارغ.

خلال اليوم: وافق على `pending` أو ارفضه في اليوم نفسه؛ أغلق التواريخ المنتهية (حصة صفر)؛ مرّر طلبات الإلغاء إلى الوكالة الفرعية أو BED4BOOK.

مساءً: لا `pending` متروك؛ طابور الائتمان فارغ؛ قسائم وصول الغد محمّلة.

أسبوعيًا: مدّد السعر والحصة 30 يومًا للأمام؛ وراجع مدة العقد.

## 10. رموز الأخطاء

| الرمز | المعنى | الإجراء |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | كلمة المرور الأولى لم تُغيّر | غيّرها |
| `TOO_MANY_2FA_ATTEMPTS` | 5 رموز 2FA خاطئة في 15 دقيقة | انتظر 15 دقيقة |
| `INVALID_2FA_CODE` | الرمز خاطئ أو منتهٍ | انتظر الرمز التالي |
| `INVALID_2FA_CHALLENGE` | خطوة 2FA لم تكتمل في الوقت | أعد الدخول من البداية |
| `DMC_PANEL_CLOSED` | شروط التهيئة غير مكتملة | أكمل العقد والتوقيع والمستندات والموافقة |
| `DMC_CONTRACT_OUT_OF_TERM` | مدة العقد لا تشمل اليوم | اطلب مدة جديدة |
| `PARENT_SUSPENDED` | DMC الأب معطّل | تواصل مع BED4BOOK |
| `RATE_PLAN_TERMS_REQUIRED` | شروط الخطة ناقصة | عدّل الخطة واملأ الشروط |
| `INVALID_PRICE` | منازل عشرية أكثر من العملة | قرّب السعر |
| `INVALID_ALLOTMENT` | خارج 0–10000 | عدد صحيح 0–10000 |
| `ALLOTMENT_BELOW_RESERVED` | الليالي المبيعة تتجاوز الحصة الجديدة | لا تمسّ التواريخ المبيعة |
| `DATE_RANGE_TOO_LONG` | الحفظ الواحد يتجاوز 400 يوم | قسّم النطاق |
| `PRICE_CHANGED` | تغيّر سعر العرض | ابحث من جديد |
| `PRODUCT_NOT_PUBLISHED` | العرض لوكالة أخرى أو النشر مغلق | راجع النشر وابحث من جديد |
| `ALLOTMENT_UNAVAILABLE` | الحصة غير كافية | أضف حصة في التقويم |
| `QUOTE_EXPIRED` | العرض أقدم من 30 دقيقة | ابحث من جديد |
| `STAY_MUST_BE_1_TO_60_NIGHTS` | النطاق خارج 1–60 ليلة | قسّم النطاق |
| `OCCUPANCY_EXCEEDS_CAPACITY` | تجاوز سعة الغرفة | صحّح السعة أو الإشغال |
| `STAY_RESTRICTED` | `MIN_STAY` / `MAX_STAY` / `RELEASE_PASSED` | غيّر التواريخ أو قاعدة التقويم |
| `CANCEL_NOT_ALLOWED` | الدور أو الحالة لا تسمح بالإلغاء | الوكالة الفرعية أو Back Office |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | الحجز غير مؤكد | أكّد أولًا |
| `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING` | الحجز ملغى أو مرفوض | الفاتورة المبدئية للحجز القائم فقط |
| `PROFORMA_REQUIRES_PRICE_SNAPSHOT` | لا لقطة سعر | أبلغ BED4BOOK |
| `DISTRIBUTION_RULE_EXISTS` | القاعدة موجودة | عدّل القاعدة القائمة |
| `INVALID_STATUS_TRANSITION` | هذا الانتقال غير مسموح | راجع الحالة الحالية (§7) |

## 11. ما ليس في V1

لا بيع للطيران أو التحويلات أو الجولات (القائمة تقول «قريبًا» ولا خادم لها). لا Rebooking ولا RateRelay. لا بحث عند مورّد حقيقي لـDMC التجريبي. الحجز عبر الواجهة الخارجية موجود لكنه خارج نطاق التجربة. DMC لا يحجز ولا يلغي. لا حقول للحد الأدنى للإقامة أو الإفراج في التقويم (استخدم Excel). زيادات الإشغال عبر الواجهة فقط. **لا شاشة 2FA** (واجهة فقط، PR #419). **لا شاشة لجدول الدفعات** (PR #772). **لا شاشة للعروض الخاصة**، ونسبة العرض لا تصل إلى السعر (§8). لا تحصيل مدفوعات؛ الفاتورة المبدئية وcari فقط. القسائم تُحمّل ولا تُرسل بالبريد. ترجمة اللوحة جزئية بالإنجليزية، واتجاه RTL العربي غير مكتمل. استخدم التركية أو الإنجليزية خلال التجربة.

## 12. المصادر

كل ما سبق مبني على كود القاعدة: `server/http.ts:104-142` (بوابة اللوحة)، `server/onboarding-routes.ts`، `server/admin-routes.ts:447-535` (الفندق والغرفة وخطة السعر والتقويم)، `requirePublishableRatePlan` (`:537`)، `server/contract-import/grid-reader.ts` (Excel)، `creditExceeded` (`server/app.ts:759-767`)، الإلغاء (`:1114`، `:1213`)، `stayRestriction` (`:321`)، القسيمة (`:1422`)، الفاتورة المبدئية (`:1461-1524`)، 2FA (`server/totp-routes.ts:8-57`). جدول «الخطوة ← S1 ← الاختبار» الكامل في §12.1 من الجزء الإنجليزي، وهو لا يتغير بتغيّر اللغة.
