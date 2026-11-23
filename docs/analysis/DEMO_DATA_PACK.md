# DEMO1 — Staging Demo / Test Veri Paketi (operatör → DMC → alt acente → Hotelbeds test)

**Durum:** Analiz dokümanı. **Kod değişikliği yok.** `server/` ve `web/` altında hiçbir dosya değişmez.
**Kapsam:** Staging ortamında uçtan uca bir demo için **hangi kayıtların hangi sırayla, hangi ekrandan** oluşturulacağı ve her adımda **ne görülmesi gerektiği**.
**Kaynak:** `docs/analysis/GOLIVE_OWNER_PACK.md` (cutover/onay listesi), `docs/ui-reference/paketler-arama-v1/`, `docs/ui-reference/booking-detail/`, canlı kod okuması (base `claude/clever-thompson-awnwcc`).
**Issue:** #534 DEMO1. **Test ID:** yok.

**Sert sınırlar (bu doküman hiçbirini yetkilendirmez):**
- Sır değeri yazılmaz. Yalnız değişken **adı** geçer.
- Staging veritabanına **SQL çalıştırılmaz**. Tüm veri **arayüzden** oluşturulur.
- Env, DNS, deploy, migration ve Railway üzerinde **hiçbir işlem** yapılmaz.
- Demo verisi **silmek/geri almak** ayrı bir onay ister; bu doküman silme adımı içermez.

> **Neden arayüzden?** Staging'de elle SQL ile açılan demo verisi, gerçek ürün akışını doğrulamaz. Bu paket, ürünün kendi ekranlarıyla kurulabilen en kısa zinciri tarif eder. Kurulamayan yerler **boşluk** olarak işaretlenir (§7).

---

## 0. Kısaltmalar ve roller

| Kod | Rol (`users.role`) | Arayüzde görünen ad | Ana ekranlar |
|---|---|---|---|
| OP-ADMIN | `system_admin` | Sistem yöneticisi | Acenteler, Şirket bilgileri, Entegrasyonlar, Pazar yeri dağıtımı, Oteller |
| OP-OPS | `back_office` | Operasyon | Oteller, Rezervasyonlar, Acenteler (kısıtlı) |
| DMC | `master_agency` | Ana acente | Otellerim, Rezervasyonlar, Alt acentelerim, Finans |
| SA | `sub_agency` | Acente | Arama, Rezervasyonlar, Hesabım |

Menü etiketleri `web/app.js` içindeki `operatorDepartments` / `dmcDepartments` dizilerinden gelir ve **bugün İngilizce**dir (bkz. `docs/analysis/I18N_parity_22nov.md`); ekran başlıkları Türkçedir. Demo sırasında menü İngilizce, içerik Türkçe görünür — bu beklenen durumdur, hata değildir.

---

## 1. Demo öncesi hazırlık (15 dk, tek seferlik)

| # | Gereken | Kim yapar | Kabul kanıtı (ekran) |
|---|---|---|---|
| 1.1 | Staging URL açılıyor: `/app/` 200, `/ready` → `{"ok":true,"database":"up"}` | OP-ADMIN | Tarayıcı + `curl /ready` çıktısı (sır yok) |
| 1.2 | 4 hesap var: OP-ADMIN, OP-OPS, DMC, SA | OP-ADMIN | *Acenteler ve kullanıcılar* → Kullanıcılar tablosunda 4 satır |
| 1.3 | Hotelbeds **TEST** kimlik bilgileri staging'de tanımlı (yalnız adlar: `HOTELBEDS_API_KEY`, `HOTELBEDS_SECRET`) | Sahip / Jarvis-L | Entegrasyonlar ekranında Hotelbeds satırı `active` |
| 1.4 | Demo için **ayrı** bir otel ve DMC adı seçildi (örn. `DEMO Hotel`, `DEMO DMC`) | OP-ADMIN | Karar kaydı; mevcut gerçek kayıtlara dokunulmaz |

> Demo hesap şifreleri sohbet ekranında, dokümanda veya ekran görüntüsünde yazılmaz. Paylaşım gerekiyorsa ayrı kanaldan, tek seferlik.

---

## 2. Zincir özeti (tek bakışta)

```
OP-ADMIN ──► 1) Acente: DEMO DMC (Ana acente)
            2) Acente: DEMO SA (Alt acente, bağlı DMC = DEMO DMC)
            3) Kullanıcı: dmc@demo / sa@demo
            4) Otel + Oda + Fiyat planı + Kontenjan
            5) Yayın: DEMO DMC'ye aç
            6) Pazar yeri dağıtımı: DEMO DMC → DEMO SA (açık kural)   [opsiyonel]
            7) Entegrasyonlar: Hotelbeds (kind=hotel_api, ad=Hotelbeds)
                     │
OP-ADMIN (Hotelbeds test) ──► 8) Arama ekranı + "Hotelbeds test sonuçlarını göster"
                              9) Test bağlantısı (smoke)
                             10) Test rezervasyonu + iptal
                     │
DMC ──► 11) Otellerim: kendi otelini ve fiyat planını görür
        12) Rezervasyonlar: gelen rezervasyonu görür
SA  ──► 13) Arama: DEMO DMC otelini bulur, teklif → rezervasyon
        14) Rezervasyonlar: kendi kaydını görür
```

---

## 3. Adım adım: kayıt oluşturma (arayüzden)

Her satırda **TR ekran/buton** ve parantez içinde **EN karşılığı** verilir.

### Adım 1 — DMC acentesi (Ana acente)

| Alan | Değer |
|---|---|
| Ekran | *Acenteler ve kullanıcılar* (Agencies and users) → kart **Yeni acente** (New agency) |
| Acente adı | `DEMO DMC` |
| Acente türü | **Ana acente** (Master agency) — bu seçenek yalnız `system_admin` oturumunda görünür |
| Bağlı olduğu DMC | — (ana acente üst kayıt taşımaz) |
| Buton | **Acente oluştur** (Create agency) |

**Beklenen ekran:** Liste yenilenir, `DEMO DMC` satırı `master` türüyle görünür. Hata yok.
**Beklenen hata (yanlış giriş):** Alt acente seçilip DMC boş bırakılırsa `400 PARENT_AGENCY_REQUIRED` → formda `parentAgencyId: REQUIRED` uyarısı.

### Adım 2 — Alt acente (SA)

| Alan | Değer |
|---|---|
| Acente adı | `DEMO SA` |
| Acente türü | **Alt acente** (Sub agency) |
| Bağlı olduğu DMC | `DEMO DMC` |

**Beklenen ekran:** `DEMO SA` satırı, üst acente kolonunda `DEMO DMC` ile listelenir.

### Adım 3 — İki kullanıcı

Aynı ekrandaki **Yeni kullanıcı** kartı, iki kez doldurulur:

| E-posta | Rol | Acente |
|---|---|---|
| `dmc@demo.local` | **Ana acente** (master_agency) | `DEMO DMC (master)` |
| `sa@demo.local` | **Acente** (sub_agency) | `DEMO SA (sub)` |

Şifre kuralı: en az 12 karakter. Şifre demo kanalında ayrıca paylaşılır, buraya yazılmaz.

**Beklenen ekran:** *Kullanıcılar (n)* tablosunda iki yeni satır; rol kolonu Türkçe (`Ana acente`, `Acente`).

### Adım 4 — Otel, oda, fiyat planı, kontenjan

`OP-ADMIN` oturumu, menü **Oteller** (Hotels):

| Sıra | Ekran / buton | Alanlar | Değer |
|---|---|---|---|
| 4.1 | **Yeni otel** (New hotel) | Otel adı, şehir/ülke | `DEMO Hotel`, `Antalya / TR` |
| 4.2 | Otel kartı → **Odayı düzenle / Yeni oda** (New room) | Oda adı, yetişkin, çocuk kapasitesi | `Standart`, 2, 0 |
| 4.3 | Oda kartı → **Yeni fiyat planı** (New rate plan) | Pansiyon adı | `Oda Kahvaltı` (BB) |
| 4.4 | Fiyat planı → **Takvim** (Calendar) | Başlangıç, Bitiş (dahil), **Gecelik net fiyat**, **Kontenjan** | Demo tarih aralığı, `100` EUR, `10` |

**Beklenen ekran:** Oda kartında fiyat planı satırı ve `Kontrat yönetimi / Yayınlar / Takvim / Düzenle / Sil` butonları. Takvim kaydından sonra *Mevcut fiyat ve kontenjan* kartında girilen gün sayısı kadar satır.

**Kritik:** Kontenjan `0` kalırsa arama sonucu boş döner. Demo öncesi en az bir gün için `>0` kontenjan girilmelidir.

### Adım 5 — Yayın (acente görünürlüğü)

Fiyat planı satırı → **Yayınlar** (Publications) → kart **Acenteye yayınla** (Publish to agency):

| Alan | Değer |
|---|---|
| Acente | `DEMO DMC` |
| Markup türü | **Yüzde** (Percent) |
| Markup değeri | `10` |

**Beklenen ekran:** Yayın kartı `Aktif · percent 10` metniyle listelenir; `Yayını kapat` (Close publication) butonu görünür.

### Adım 6 — Pazar yeri dağıtımı (opsiyonel, DMC → SA görünürlüğü)

Menü **Pazar yeri dağıtımı** (Marketplace distribution), yalnız `system_admin`/`back_office`:

| Alan | Değer |
|---|---|
| Satıcı DMC | `DEMO DMC` |
| Alıcı kapsamı | `DEMO DMC` alt acenteleri (veya `DEMO SA`) |
| Durum | **Açık** (Open) |

**Kural hatırlatması (ekrandaki metin):** kapalı kural açık kuraldan üstündür; bir alt acenteye elle açılmış/kapatılmış yayın kuralı ezer.

> Adım 5 + 6 birlikte yapılmazsa SA aramada oteli görmez. Demo için ikisinden biri yeterlidir; ikisi birden en güvenli sonucu verir.

### Adım 7 — Hotelbeds entegrasyonu

Menü **Entegrasyonlar** (Integrations) → yalnız `system_admin` görür:

| Durum | Ekran | Buton |
|---|---|---|
| Kayıt yok | *Details* kartı, `name` + `kind` | `kind = hotel_api`, `name = Hotelbeds` → **Ekle** |
| Kayıt var ama kapalı | Bağlantılar tablosu, durum `disabled` | **Etkinleştir** (Enable) |
| Kayıt var ve açık | Bağlantılar tablosu, durum `active` | **Test bağlantısı** / **Test rezervasyonu + iptal** |

**Beklenen ekran:** Tablo kolonları: `Ad · Tür · Durum · Son çalışma · Son hata · İşlemler`. Hotelbeds satırının `Son hata` hücresi `—` olmalı.

**Uyarı:** Bu ekran ve Hotelbeds test butonları `system_admin` dışındaki rollerde **görünmez** (bkz. §7.1).

---

## 4. Adım adım: Hotelbeds test görünürlüğü

Bu bölümün tamamı **OP-ADMIN (`system_admin`)** oturumunda yapılır.

### 4.1 Arama ekranı ve test anahtarı

| Adım | TR ekran metni (EN) | Beklenen |
|---|---|---|
| 4.1.1 | Menü **Rezervasyonlar → Arama** (Reservations → Search) | Otel arama formu açılır |
| 4.1.2 | Form altında onay kutusu **"Hotelbeds test sonuçlarını göster"** (Show Hotelbeds test results) | Kutu yalnız `system_admin` oturumunda görünür |
| 4.1.3 | Kutu işaretli + **Ara** | Sonuç listesinin başına sağlayıcı satırları eklenir; her satırda sağlayıcı etiketi bulunur |

**Beklenen ekran:** Sonuçlar `[...kendi otellerin, ...Hotelbeds test sonuçları]` sırasıyla gelir. Hotelbeds kartlarında fiyat/oda bilgisi sağlayıcıdan gelir; `quoteId` her istekte yeniden üretilir, bu normaldir.

**Boş sonuç imzaları:**

| Görünen | Anlamı | Yapılacak |
|---|---|---|
| Kutu hiç yok | Oturum `system_admin` değil | OP-ADMIN ile gir |
| Sonuç boş, hata yok | Kontenjan `0` veya tarih aralığı dışı | Adım 4.4'ü düzelt |
| "Hotelbeds kapalı — önce açın" (`hotelbeds.off`) | Bağlantı `disabled` | Adım 7 |
| "Hotelbeds kimlik bilgileri eksik" (`hotelbeds.disabled`) | Env yok | Sahibe bildir, demo bu adımı atlar |
| "Uygun iade edilebilir oran yok" (`hotelbeds.noRate`) | TEST'te oda/oran yok | Farklı tarih/otel dene |

### 4.2 Test bağlantısı (smoke)

Adım 7'deki Hotelbeds satırı → **Test bağlantısı** (Test connection).

**Beklenen ekran:** Sonuç kartı `Hotelbeds test sonucu` başlığıyla satır satır: `Bağlantı durumu`, `Müsaitlik`, `Otel`, `Oda`, `Oran`, `Toplam süre` — her satır `<anahtar> · <değer>` biçiminde, süreler `ms` ile. Satırlardan biri hata dönerse **ham sağlayıcı hatası** görünür; sır görünmez.

### 4.3 Test rezervasyonu + iptal

1. Hotelbeds satırı → **Test rezervasyonu + iptal** (Test booking + cancel) → onay penceresi: *"Test ortamında bir test rezervasyonu yapılacak ve hemen iptal edilecek."*
2. Kart **"Açık Hotelbeds test rezervasyonları"** (Open Hotelbeds test bookings) açılır.
3. **Test rezervasyonu yap** (Make test booking) → tabloya satır eklenir.

| Kolon (TR/EN) | İçerik |
|---|---|
| Rezervasyon no (Client reference) | Sağlayıcı istemci referansı |
| Sağlayıcı referansı (Supplier reference) | Hotelbeds referansı |
| Rezervasyon durumu (Booking state) | `CONFIRMED` beklenir |
| İptal son tarihi (Deadline) | Ücretsiz iptalin bitişi |
| Yaş (Age) | Saat cinsinden yaş |

4. **İptal** (Cancel) → ücret teklifi alınır → ücretli ise onay penceresinde biçimlenmiş tutar gösterilir → onayla → satır listeden düşer.

**Beklenen hata imzaları:** `Ücret bilgisi alınamadı` (`feeUnavailable`) → demo sırasında iptal atlanır, rezervasyon açık kalır ve **elle silinmez**; kayıt olarak raporlanır.

---

## 5. Adım adım: DMC ve alt acente görünümü

### 5.1 DMC (`dmc@demo.local`)

| Adım | Beklenen |
|---|---|
| Giriş → menü | `Dashboard`, **My Products**, `Reservations`, `Operations`, `Finance`, `My Sub-agencies`, `Management`, `Reports` |
| My Products → Oteller | `DEMO Hotel` listelenir; oda ve `Oda Kahvaltı` planı görünür |
| Fiyat planı → Yayınlar | `DEMO DMC · Aktif · percent 10` |
| Reservations | SA'dan gelen rezervasyon (Adım 6 sonrası) görünür |
| My Sub-agencies | `DEMO SA` listelenir |

**Beklenen kısıt:** DMC **Hotelbeds test kutusunu görmez** ve *Entegrasyonlar* menüsü yoktur. Bu doğru davranıştır (S4.14: Hotelbeds operatör işidir).

**Beklenen sapma:** DMC menüsü paket atanmadığı için **3 maddeye** düşebilir (`Dashboard`, `My Sub-agencies`, `Management`). Sebep §7.2'dedir.

### 5.2 Alt acente (`sa@demo.local`)

| Adım | Beklenen |
|---|---|
| Giriş → menü | `Acente` rolü için kısa menü (Arama, Rezervasyonlar, Hesabım) |
| Arama | Tarih + 2 yetişkin → `DEMO Hotel` `Standart` oda, `Oda Kahvaltı`, satış fiyatı = net 100 EUR + %10 markup |
| Teklif → Rezervasyon | Misafir bilgileri → rezervasyon oluşur |
| Rezervasyonlar | Kendi kaydı; durum ve tutar DMC ile aynı |
| Hotelbeds | **Görünmez**; `supplier_test` parametresi gönderilmez |

---

## 6. Demo akışı (zaman çizelgesi, 25 dk)

| Dk | Aktör | Yapılan | Ekranda kanıt |
|---|---|---|---|
| 0–3 | OP-ADMIN | Acenteler: iki acente + iki kullanıcı | Liste satırları |
| 3–8 | OP-ADMIN | Otel → oda → fiyat planı → kontenjan → yayın | Oda kartı + yayın `Aktif` |
| 8–10 | OP-ADMIN | Entegrasyonlar: Hotelbeds `active` | Bağlantılar tablosu |
| 10–15 | OP-ADMIN | Arama + Hotelbeds anahtarı → sonuçlar | Karışık sonuç listesi |
| 15–20 | OP-ADMIN | Test bağlantısı → test rezervasyonu → iptal | Sonuç kartı + test tablosu |
| 20–25 | DMC → SA | DMC oteli görür, SA aramada bulur ve rezervasyon yapar | Rezervasyon iki tarafta aynı |

---

## 7. Bilinen boşluklar (demo sırasında karşılaşılacak, hata değil)

### 7.1 Hotelbeds testi yalnız `system_admin`
`web/app.js:1962` → `canSearchHotelbeds = session.user?.role === "system_admin"`. `back_office` (Operasyon) ne arama anahtarını ne *Entegrasyonlar* menüsünü görür. Demo bu nedenle OP-ADMIN ile yapılmalıdır. Bu bir yetki tasarımı farkıdır; #321 analizinde operatör erişimi için açık madde olarak kayıtlıdır.

### 7.2 Paket / modül ataması için web arayüzü yok
`/api/admin/packages`, `/api/admin/package_modules` uçları var; `web/` içinde bunları çağıran ekran **yok**. Acente formunda paket alanı da yok. Sonuç: arayüzden açılan DMC'nin paketi olmaz ve menü 3 maddeye düşer (`fromRow()` fail-closed). Bu doküman SQL önermez (§ başlık kuralı). Seçenekler:
1. Demo kabul: DMC menüsü 3 madde, anlatım buna göre yapılır.
2. Sahip onayıyla, ayrı bir işte paket atama ekranı açılır (kod işi → bu lane dışı).

### 7.3 Menü etiketleri İngilizce, içerik Türkçe
`operatorDepartments` / `dmcDepartments` etiketleri sabit İngilizce metindir; `navLabel()` çeviri anahtarını bulamaz (kök neden `docs/analysis/I18N_parity_22nov.md` §2). Demo anlatımında menü adı İngilizce, kart başlığı Türkçe söylenmelidir. Hata olarak raporlanmaz.

### 7.4 "Paketler" ekranı arama demosudur
`packagesPanel()` (`web/app.js:1693`) paket **ürün araması** panelidir ve servisi bağlı olmadığı için *"Paket arama servisi bağlı değil. Sonuç uydurulmaz."* mesajını verir. Demo kapsamına alınmamalıdır; alınırsa bu mesaj beklenen çıktıdır.

### 7.5 Hotelbeds test rezervasyon kayıtları kalıcıdır
İptal başarısız olursa kayıt açık kalır; arayüzde silme butonu yoktur. Demo sonrası temizlik ayrı onay ve ayrı iş gerektirir.

---

## 8. Demo öncesi kontrol listesi (kopyala–işaretle)

- [ ] `/ready` → `{"ok":true,"database":"up"}`
- [ ] OP-ADMIN, OP-OPS, DMC, SA hesapları giriş yapabiliyor
- [ ] `DEMO DMC` (`master`) ve `DEMO SA` (`sub`, üst = `DEMO DMC`) var
- [ ] `DEMO Hotel` + `Standart` oda + `Oda Kahvaltı` planı var
- [ ] Takvimde en az bir gün `Kontenjan > 0`, `Gecelik net fiyat > 0`
- [ ] Fiyat planı `DEMO DMC`'ye yayınlı, durum `Aktif`
- [ ] (Opsiyonel) Pazar yeri kuralı `DEMO DMC → DEMO SA` = açık
- [ ] Entegrasyonlar: `Hotelbeds` / `hotel_api` / `active`, `Son hata = —`
- [ ] OP-ADMIN aramasında Hotelbeds kutusu görünüyor
- [ ] Test bağlantısı hatasız (bir kez önceden koşuldu)
- [ ] DMC menüsünün kaç madde olacağı biliniyor (§7.2)
- [ ] Ekran görüntüleri `docs/qa/534/screens/` altına kaydedilecek (sır görünmeyecek şekilde)

---

## 9. Bu dokümanın yapmadıkları

- Hiçbir kayıt oluşturmadı, silmedi veya değiştirmedi.
- Staging'e istek atmadı; tüm davranışlar base `claude/clever-thompson-awnwcc` kaynak kodundan okundu.
- Migration, env, DNS, Railway veya deploy konusunda yetki vermez (bkz. `GOLIVE_OWNER_PACK.md` §1–§2).
- Sır değeri içermez; yalnız değişken **adları** geçer.
