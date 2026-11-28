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

## 10. Adım → şartname ID → mevcut test (R2 izlenebilirlik)

Bu doküman davranış değiştirmez, yalnız demo adımlarını anlatır. Bu yüzden yeni bir test
yoktur; aşağıdaki tablo her adımı **zaten var olan** şartname ID'sine ve o ID'yi taşıyan
**gerçek test başlığına** bağlar. Bir adımın ID'si yalnızca "boşluk" olarak işaretliyse, o
adımı koruyan başlıklı bir test bugün yoktur.

Kanıt kaynağı: `tests/server/` @ `35119c7` — 103 test dosyası, 665 `test()` bloğu. ID'ler
**test başlığından** okundu, kod yorumundan değil (yorum, hiçbir testin doğrulamadığı bir
ID'yi taşıyabilir).

| Demo adımı (§) | Şartname ID | ID'yi taşıyan mevcut test | Durum |
|---|---|---|---|
| 1 — DMC acentesi açılışı (§3 Adım 1) | S1-040 | `dmc-onboarding.integration.test.ts`: `S1-040 DMC is opened by the operator, starts closed, and its admin cannot reach the panel` | var |
| 1 — sözleşme kapsamı (§3 Adım 1) | S1-041 | `dmc-contract.integration.test.ts`: `S1-041c only the operator (or the target's parent DMC) writes a contract; a peer DMC and an anonymous caller are refused` | var |
| 2 — alt acente zinciri (§3 Adım 2) | S1-047 | `subagency-onboarding.integration.test.ts`: `S1-047a1 a sub-agency is created CLOSED and cannot reach the panel`, `S1-047a4 another DMC gets the same 404 on every child onboarding route` | var |
| 2 — askı / üst hesap kapısı (§3 Adım 2) | S1-044, S1-046 | `dmc-gates.integration.test.ts`: `S1-044e a suspended parent refuses the child's live session and its login`; `dmc-admin-gate.integration.test.ts`: `S1-046a a DMC is suspended with a reason and resumed without touching the panel gate` | var |
| 3 — iki kullanıcı, rol (§3 Adım 3) | S1-053 | `f1-session-revocation.integration.test.ts`: `F1 S1-053 an open session loses a module as soon as the package module is switched off`; `f1-permissions.test.ts`: `F1 permissions: role template bounds the user and a denial always wins` | var |
| 3 — paket/modül kapsamı (§3 Adım 3) | S1-051, S1-182 | `f1-permissions.test.ts`: `F1 permissions: contract intersection drops modules outside the signed contract`, `F1 permissions: package module off closes an otherwise allowed module`; `crm2-pipeline.test.ts`: `S1-182: the CRM module stays closed until the operator opens it for the DMC` | var |
| 4 — otel/oda/fiyat/kontenjan (§3 Adım 4) | S1-213, S1-214 | `occupancy-booking.integration.test.ts`: `X13 default 21-night maximum stay and contract override (S1-213)`; `child-age-bands.integration.test.ts`: `S1-214a the same child age costs each hotel's own contract band price` | var |
| 5 — yayın, acente görünürlüğü (§3 Adım 5) | S1-070..S1-073 | `agency-hierarchy.integration.test.ts`: `two-DMC agency/user isolation, parent enforcement, platform role denial and publication isolation` (yayın izolasyonu); oda/otel yayın adımının kendi ID'si başlıklı bir testte yok | kısmi |
| 6 — pazar yeri dağıtımı (§3 Adım 6) | S1-070..S1-073 | aynı `agency-hierarchy` testi yayın izolasyonunu kapsıyor; pazar yeri kuralının (DMC → SA) kendi testi yok | kısmi |
| 7 — Hotelbeds entegrasyon kaydı (§3 Adım 7) | S4-002, S4-024 | `hotelbeds-client.test.ts`: `S4-024 signature is sha256 hex of key+secret+unix seconds at a fixed clock`, `S4-024 the secret never appears in errors or logs`; `supplier-circuit-breaker.test.ts`: `S4-002-1 consecutive failures open the breaker at the threshold and keep the original error` | var |
| 8 — arama + test anahtarı (§4.1) | S4-016 (bkz. not 1) | `hotelbeds-search.integration.test.ts`: `S4-016-1 operator toggle: one availability call, supplier offers after own results, stamped source=supplier`, `S4-016-8 a non-operator gets exactly the response of the same request without the toggle and Hotelbeds is never called` | var |
| 9 — test bağlantısı / smoke (§4.2) | S4-048 | `hotelbeds-smoke.test.ts`: `S4-048 the operator smoke run returns counts and timings, writes an audit row, and leaks no secret`, `S4-048 every non-operator role gets the same 404` | var |
| 10 — test rezervasyonu + iptal (§4.3) | S4-048, S4-050 (bkz. not 2) | `hotelbeds-smoke.test.ts`: `S4-048 book:true picks the cheapest refundable rate, books, then cancels immediately`; `hotelbeds-test-bookings.integration.test.ts`: `S4-050-4 cancelling calls the supplier once, marks the booking CANCELLED and leaves the list` | var |
| 11-14 — DMC/SA görünümü (§5) | S1-110 | `global-search.integration.test.ts`: `S1-110a a DMC's search returns only its own bookings`, `S1-110b sub-agency sees only its own bookings and no supplier identity is returned` | var |

### 10.1 Tabloyu okurken iki not

1. **`S4-016` başka bir şarta gerilmiş.** Şartname `S4-016`'yı "API istemcisinin eşlemediği
   veya yanlış eşlediği oteller bildirilir" diye tanımlar
   (`docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md:97`). Ama `hotelbeds-search` ve
   `hotelbeds-quote-booking` dosyaları `S4-016-1..24` etiketlerini Hotelbeds-arama işi için
   kullanıyor (#290): 24 ayrı ID, 25 test bloğu (`S4-016-14` iki dosyada geçiyor). Yani
   `grep S4-016` yalnız tedarikçi-arama testleri döndürür, eşleme testi döndürmez. Bu demo için sorun değil — 8. adım gerçekten arama davranışı — ama ID'nin
   eşleme şartını göstermediği bilinmeli.
2. **`S4-050-1..11` şartnamede yok.** Şartnamedeki en yüksek S4 ID'si `S4-048`
   (`S4-028`, `S4-029` ve `S4-048` var; `S4-050` yok). Bu etiketler
   `hotelbeds-test-bookings.integration.test.ts` içinde test-rezervasyon akışı için
   kullanılıyor (#285). Hiçbir ID'yi gölgelemiyorlar, ama şartnameye izlenemiyorlar.

### 10.2 Bu dokümanın kendi ID'si yok

"Staging demo veri rehberi yaz" diye bir şartname ID'si yoktur; bu yüzden bu PR'ı sahiplenecek
bir test de yoktur. İnceleme tarafında kullanılan kimlikler zaten mevcut olanlar: `#534`
(görev), `PR #540` (çıktı) ve 2026-11-23T04:29:40Z Claude `ACCEPTED` incelemesi. Bir doküman
için yeni şartname ID'si uydurulmadı.

### 10.3 Kaynak doküman bağımlılığı (#531)

R2 notu `GOLIVE_OWNER_PACK.md` dosyasına bağlı olduğumuzu doğru söylüyor. O dosya base'de
**yok**; yalnız `docs/gl11-golive-owner-pack` dalında (PR #531, hâlâ OPEN). Bu doküman onu
kopyalamıyor, yalnız §9'da kaynak olarak anıyor. #531 merge olmadan bu satır bir bağlantı
olarak kalır; bu PR'ın kapsamını değiştirmez ve bu PR'ı bloke etmez.

---
