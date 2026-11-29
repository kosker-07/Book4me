# PILOT-TRF — Transfer pilot senaryoları S26–S32 (S1.27, S1-260..S1-269)

Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26). Yalnız doküman: kod yok, spec düzenlemesi yok.
Kardeş doküman: `docs/analysis/PILOT-CRM-SCENARIOS.md` (PR #870) — aynı satır biçimi ve aynı pilot hesapları.
Görev metni bu dosyayı `docs/pilot/` altında istiyor; CRM senaryoları `docs/analysis/` altında teslim edilmiş.
Bu dosya görevdeki yolu izler ve `docs/pilot/` dizinini ilk kez oluşturur. CRM dosyasının yolunu değiştirmeyin.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
- §S1.23 Transfer sözleşmesi yükleme — satır 320, test ID listesi satır 328 (`S1-200 .. S1-203`).
- §S1.27 Transfer satışı ve transfer operasyon paneli — satır 363, test ID listesi satır 394 (`S1-260 .. S1-269`).

Kod kanıtı (base'de yok, PR'larda):
- Sözleşme: PR #369 (`server/migrations/098_transfer_contracts.sql`) + PR #696 (`S1-200..203` rota testleri).
- Satış: PR **#933** (`feature/trf-sale-1`) — `server/transfer-sale-routes.ts`, `server/transfer-sale.ts`,
  `server/transfer-contract-routes.ts`, `server/transfer-scope.ts`, migration `146_transfer_sale.sql`.
- Operasyon: PR **#943** (`feature/trf-ops-1`) — `server/transfer-ops-routes.ts`, migrations `153_transfer_ops.sql` + `157_transfer_ops_pickup_region.sql`.
  **#943, #933'ün üzerine kurulu** (aynı commit'leri taşır): önce #933, sonra #943 birleşir.

Ekranlar: #905 (UI-TRF-1 satış) ve #906 (UI-TRF-2 operasyon) — ikisi de yazılmadı.

**Spec-ID notu.** Bu görevde verilen aralıklar doğru: `S1-260..S1-269` §S1.27'de, `S1-200..S1-203` §S1.23'te
gerçekten var (spec satır 394 ve 328). Uydurulmuş ID yok, bu doküman hiçbir yeni ID önermiyor.
Önerilen spec satırı çıkarsa issue'ya yorum olarak yazılır, spec dosyasına dokunulmaz.

**Bugünkü durum.** `93b06085` üzerinde transfer diye bir şey yok: `server/transfer-*` dosyası, `transfer_*`
tablosu veya Transfer API'si yok. `git ls-tree -r origin/claude/clever-thompson-awnwcc server | grep -i transfer`
boş döner; repoda yalnız kurumsal site sayfası ve arama sekmesi ekran görüntüleri var. Yani S26–S32 bugün
koşulursa dürüst sonuç **BLOCKED-NOT-BUILT**, **FAIL** değil. Satırlar #933 ve #943 birleştikten sonra
puanlanır; bu doküman o gün koşulacak adımları ve her adımın kesin yanıt kodunu verir.

## 1. Koşuya başlamadan — dört önkoşul

1. **İki PR'ı yayına al.** #933 satış + sözleşme, #943 operasyon (ve #933'ün tamamı). #943 tek başına
   birleşirse #933'ün commit'leri de gelir; sıra #933 → #943 en temizidir. Migration'lar: 098, 146, 153, 157.
2. **Transfer kapsamı iki ayrı kapıdan geçer; ikisi aynı şeyi ölçmez.**
   - **Satış kapısı** `transferScope()` (`server/transfer-sale.ts:97-117`): acente aktif olmalı; `package_id`
     doluysa `package_modules.transfer` açık olmalı (NULL paket geçer); `agency_module_toggles` satırı
     `false` ise kapalı (satır yoksa açık); `contract_services` **doluysa** içinde `transfer` olmalı.
     Aksi halde `403 TRANSFER_MODULE_REQUIRED`.
   - **Yükleme kapısı** `hasTransferScope()` (`server/transfer-scope.ts:11-16`): `transfer` hem
     `agencies.contract_services` hem de son `dmc_contracts.services` içinde olmalı (büyük/küçük harf
     duyarsız). Aksi halde `403 TRANSFER_SCOPE_MISSING`.
   - **İlk kurulum tuzağı:** `contract_services` boş bir DMC arama yapabilir ama sözleşme yükleyemez.
     Pilot öncesi iki kaynağı da doldurun.
3. **Sözleşme yayınlanmadan satılamaz.** Form ve Excel yalnız `draft` yazar; ürünler normal yayın
   adımıyla satışa açılır (`transfer-contract-routes.ts` başlığı). Taslak ürün aramada görünmez.
4. **Pilot verisi + operasyon kaynakları.** Girişler `PILOT_DATA_V1.md` §5.7'deki hesaplar. Operasyon için
   en az bir araç, bir şoför, bir karşılama görevlisi ve bir havalimanı–bölge alınış kuralı gerekir.
   Transfer için seed script yok; bu satırlar API ile açılır (S30/S31).

## 2. Roller

| Etiket | Giriş (PILOT_DATA §5.7) | Rol | Transfer yetkisi |
| --- | --- | --- | --- |
| OP | `pilot.operator@demo.bed4book.test` | `system_admin` | sözleşme yükleme + tüm operasyon panosu; satış araması yapamaz |
| DMCA | `admin@aegean.demo.bed4book.test` | `master_agency` (DMC Aegean) | kendi sözleşmesi, kendi satışı, kendi operasyonu |
| DMCL | `admin@levant.demo.bed4book.test` | `master_agency` (DMC Levant) | aynı, yalnız kendi kaydı; DMCA kaydı 404 |
| A1 | `a1@aegean.demo.bed4book.test` | `sub_agency` | yalnız arama + rezervasyon; operasyon panosu 403 |

Satış uçları `roles("sub_agency","master_agency")` ile korunur (`transfer-sale-routes.ts:48`), yani **operatör
satış araması yapamaz**. Operasyon uçları `system_admin`, `back_office`, `master_agency` kabul eder
(`transfer-ops-routes.ts:11`). Sözleşme uçları `managers` = `system_admin`, `back_office`, `master_agency`
(`transfer-contract-routes.ts`).

## 3. Senaryo dizini

| # | Alan | Rol | Spec ID | Bugün | ID'li otomatik test (PR #943) | Base'de |
| --- | --- | --- | --- | --- | --- | --- |
| S26 | Sözleşme yükleme, sahiplik, kapsam | OP, DMCA, DMCL, A1 | S1-200..203 | API | `tr2a-transfer-contracts.test.ts`, `tr2b-transfer-contract-routes.test.ts` | yok |
| S27 | Transfer arama + fiyat zinciri | A1, DMCA, OP | S1-260 | API | `trf-sale-1.integration.test.ts` | yok |
| S28 | Rezervasyon: kredi, defter, proforma, voucher, iptal koşulu | A1, DMCA | S1-261 | API | `trf-sale-1.integration.test.ts` | yok |
| S29 | Uçuş bilgisi sonradan ekleme/değiştirme + eksik listesi | A1, DMCA, DMCL | S1-262 | API | `trf-sale-1`, `transfer-ops.integration.test.ts` | yok |
| S30 | Günlük pano + elle iş kaydı | OP, DMCA | S1-263, S1-269 | API | `transfer-ops.integration.test.ts` | yok |
| S31 | Araç/şoför/görevli atama, kapasite, çakışma, alınış saati | DMCA, OP | S1-264, S1-265 | API | `transfer-ops.integration.test.ts` | yok |
| S32 | Durum akışı, no-show/iptal, çıktılar, yetki/tenant negatifi | OP, DMCA, DMCL, A1 | S1-266..268 | API | `transfer-ops.integration.test.ts` | yok |

14 test ID'sinin 14'ü de #943 başında ID etiketli bir testle eşleşir; base'de hiçbiri yok.
Operasyon testleri `{ skip }` korumalıdır: `DATABASE_URL` yoksa sessizce atlanır, bu yüzden "yeşil" sayılmaz.

## 4. Senaryolar (TR)

### S26 — Sözleşme yüklenir, sahibi yükleyendir, kapsam iki kapıdan geçer
- **Amaç:** §S1.23 yükleme yolunu ve §S1.26 sahiplik kuralını kanıtlamak; kapsamsız DMC'nin hiç yükleyemediğini göstermek.
- **Rol:** OP (form + Excel), DMCA (kendi sözleşmesi), DMCL (yabancı kayıt), A1 (rol negatifi).
- **Başlangıç verisi:** DMCA'da `agencies.contract_services` ve son `dmc_contracts.services` içinde `transfer`;
  DMCA'da `transfer` modülü açık paket. Kapsamsız bir DMC (yalnız otel) de hazır olsun.
- **Ekran:** #905 gelene kadar API. Form, zorunlu alan işareti ve Excel önizlemesi #905'te.
- **Adımlar:**
  1. OP: `POST /api/admin/transfers/contracts` — gövdede `currency` yok. Beklenen: `400`, `fields.currency`,
     ne sözleşme ne ürün yazılır.
  2. OP: geçerli gövde (`code`, `name`, `currency:"EUR"`, `validFrom`, `validTo`, `cancellationType`) →
     `201` taslak. `GET /api/admin/transfers/contracts/<id>` ürün listesini döner.
  3. DMCA: aynı çağrı kendi oturumuyla → `201`; sahip alanı **yoktur**, gönderilse bile yok sayılır
     (§S1.26 satır 349, S1-251 satır 361).
  4. DMCA: `POST /api/transfers/import/preview` (gövde ham `.xlsx`, `X-File-Name` başlığı) — 3 geçerli,
     1 hatalı satır. Beklenen: `201`, `contracts[]` yalnız geçerli satırlar, `skipped[]` hatalı satır;
     hiçbir sözleşme/ürün yazılmaz.
  5. DMCA: `POST /api/transfers/import/<importId>/confirm` — `cancellationType` yok → `400
     INVALID_TRANSFER_CONTRACT`, `fields.cancellationType`, ürün yazılmaz. Geçerli tiple tekrar → başarılı,
     `contracts[]` döner ve her ürünün geçerlilik penceresi Excel'dekiyle aynı kalır (S1-202).
     İkinci confirm → `409 ALREADY_CONFIRMED`; aynı dosya yeniden → `409 DUPLICATE_IMPORT`.
  6. Taslak sözleşmeyi normal yayın adımıyla yayınla. Yayından önce S27 araması bu ürünü **getirmez**.
  7. DMCL: `GET /api/admin/transfers/contracts/<DMCA id>` → `404 TRANSFER_CONTRACT_NOT_FOUND`;
     DMCL'in kendi listesinde DMCA sözleşmesi yok.
  8. A1 (sub_agency): form çağrısı → `403` (rol).
  9. Kapsamsız DMC (`dmc_contracts.services` içinde `transfer` yok): form ve preview → `403
     TRANSFER_SCOPE_MISSING`; menüde Transfer de görünmez (S1.5/S1.6).
- **Beklenen sonuç:** Yükleme daima `draft`; iptal tipi ve geçerlilik yükleyenin girdiğidir; sahip seçimi
  yoktur; yabancı sözleşme "yok" gibi 404 döner; kapsamsız DMC hiç yükleyemez (S1-203).
- **Spec:** §S1.23 satır 320, ID'ler satır 328; sahiplik §S1.26.
- **Otomatik:** `tr2a-transfer-contracts.test.ts`, `tr2b-transfer-contract-routes.test.ts` (S1-200 a/b,
  S1-201 a-d, S1-202 a/b, S1-203 a-d).
- **#905 göstermeli:** zorunlu alan işaretleri, Excel önizlemesinde geçerli/hatalı satır ayrımı, sahip
  seçici **yok**, "yükle" ile "yayınla" iki ayrı düğme.

### S27 — Transfer aranır ve fiyat zinciri otelle aynı çalışır
- **Amaç:** S1-260 arama + fiyat zinciri; yabancı DMC ürününün görünmemesi; operatörün satış araması yapamaması.
- **Rol:** A1 (arayan), DMCA (kendi ürünü), OP (negatif).
- **Başlangıç verisi:** Yayınlanmış DMCA sözleşmesi; AYT → bölge/otel güzergâhı; EUR fiyat; A1'e DMC marjı uygulanmış.
- **Ekran:** #905 Transfer sekmesi. Sekme sırası: Oteller | Uçuşlar | Paketler | Transfer | Turlar.
- **Adımlar:**
  1. A1: `POST /api/transfer/search` `{"from":"AYT","to":"...","date":"2027-05-10","pax":{"adults":2}}`
     → `200`, `offers[]`: `vehicleType`, `capacity`, `serviceClass` (private/shared/vip), `net`,
     `platformMargin`, `buyerMarkup`, `total`, `cancellationType`, `cancellationPolicy`, `quoteId`.
  2. Fiyatı elle doğrula: `total = net + platformMargin + buyerMarkup`. Zincir otel ile aynıdır
     (net → platform marjı → alıcı marjı). `S1-260b` testi 2% + DMC'nin %10'u ile bunu sabitler.
  3. Eksik alan (`to` yok) → `400 VALIDATION_FAILED`, `fields.to`. Yetişkin 0 → `400`, `pax` hatası.
  4. Sözleşme penceresi dışında bir tarih; pax'a dar araç; taslak ürün → teklif **gelmez** (hata değil,
     boş liste). `S1-260c` bunu üçünü birden dener.
  5. OP (`system_admin`): aynı çağrı → `403` (satış araması operatöre kapalı).
  6. DMCL: aynı güzergâh/tarih → yalnız kendi ürünleri; DMCA teklifi listede yok.
- **Beklenen:** Fiyat zinciri ve marka kuralı otelle aynı; teklif iptal tipini/politikasını taşır;
  başka DMC'nin ürünü görünmez.
- **Spec:** §S1.27 §1 satır 367, S1-260 satır 394.
- **Otomatik:** `trf-sale-1.integration.test.ts` (S1-260a-d).
- **#905 göstermeli:** alınış/bırakış, tarih, pax; kartta araç tipi, kapasite, özel/paylaşımlı/VIP,
  fiyat ve iptal koşulu.

### S28 — Rezervasyon otel zincirini yeniden kullanır: kredi, defter, proforma, voucher
- **Amaç:** S1-261; transfer satışının otel rezervasyonuyla aynı muhasebe ve belge yolunu kullanması.
- **Rol:** A1 (satan), DMCA (limit aşımı onayı), OP (belge okuma).
- **Başlangıç verisi:** S27'den geçerli `quoteId`; A1'e otel rezervasyonu (bağlı satış için); A1 kredi limiti.
- **Ekran:** #905 rezervasyon formu + onay ekranı; belgeler mevcut voucher/proforma indirmeleri.
- **Adımlar:**
  1. A1: `POST /api/transfer/bookings`, `Idempotency-Key` başlığı + `{quoteId, pax, guest, direction:"arrival"}`
     → `201`, `{status:"pending", bookingNo:"B4B-...", total, currency, transfer{from,to,date,vehicleType,
     serviceClass,flightNumber,flightAt}}`.
  2. Aynı anahtar + aynı gövde ile tekrar → aynı yanıt, **ikinci rezervasyon yok**.
  3. Aynı anahtar + farklı `pax` → `422 IDEMPOTENCY_KEY_REUSED`.
  4. `Idempotency-Key` başlığı yok → `400 IDEMPOTENCY_KEY_REQUIRED`.
  5. Limiti aşan satış → `status:"awaiting_credit_approval"`; DMCA mevcut kredi onay ucundan onaylar →
     `pending`. Defter/proforma/voucher bundan sonra otel rezervasyonuyla aynı akar (S1.4, S1.9).
  6. Bağlı satış: `bookingId` aynı acentenin `kind='hotel'` rezervasyonu olmalı; başka acentenin veya
     transfer kaydının id'si → `404 BOOKING_NOT_FOUND`.
  7. Voucher ve proforma indir: güzergâh, tarih, uçuş ve kişi sayısı satırları otel/stay satırlarının
     yerine geçer. **Dil:** belge dili TR ise etiketler Türkçe (`Yolcular`, `Uçuş`); **AR/RU belgede
     `Transfer`, `Service`, `Flight`, `Passengers`, `not provided` İngilizce basar** — bu beş anahtar
     ar/ru sözlüğünde hiç yok (en/tr 56 anahtar, ar/ru 49). RU'da `adult`/`child` anahtarı var ama
     değeri yine İngilizce. Ayrıca kişi satırındaki **`infant` sözcüğü anahtarsız, düz metin**: TR
     belgede "2 yetişkin, 1 çocuk, 0 infant" çıkar. Üçü de bilinen boşluk, FAIL değil (#827 VOUCHER-I18N).
  8. Teklif bayatladıysa veya fiyat değiştiyse: `409 PRODUCT_NOT_AVAILABLE` / `409 PRICE_CHANGED` /
     `409 CONTRACT_CHANGED`. Teklif ömrü otel aramasıyla aynı kurala tabidir.
  9. İptal: mevcut `POST /api/agency/bookings/<id>/cancel` transfer kaydını da iptal eder
     (`draft`/`awaiting_credit_approval`/`pending`); onaylı kayıt → `409 CANCEL_NOT_ALLOWED`.
- **Beklenen:** Transfer satışı yeni bir muhasebe yolu açmaz; otel rezervasyonunun kredi/defter/proforma/
  voucher yolu aynen çalışır. **Ücretli iptal cezası bu iki PR'da yok:** durum değişir, kontratın iptal
  tipine göre fiyatlandırılmış ceza/iyileştirme ayrı iştir; pilot bunu "kaydedildi, ceza hesaplanmadı"
  diye not eder.
- **Spec:** §S1.27 §1 satır 368-369; S1-261 satır 394.
- **Otomatik:** `trf-sale-1.integration.test.ts` (S1-261a-e, S1-268c).
- **#905 göstermeli:** rezervasyon formunda uçuş alanı "sonra ekle" işaretiyle boş bırakılabilir;
  onaydan sonra voucher bağlantısı; detayda "uçuş bilgisi eksik" rozeti.

### S29 — Uçuş bilgisi sonradan eklenir, her değişiklik denetime yazılır
- **Amaç:** S1-262; eksik uçuşlu transferin ayrı listelenmesi ve değişikliklerin izlenmesi.
- **Rol:** A1 (ekler/değiştirir), DMCA (alt acentesinin kaydını görür), DMCL (yabancı kayıt → 404).
- **Başlangıç verisi:** S28'de uçuşsuz açılmış transfer rezervasyonu.
- **Ekran:** #905 rezervasyon detayı; #906 operasyon ekranındaki işaret.
- **Adımlar:**
  1. Rezervasyonu uçuşsuz aç: `flight_number` ve `flight_at` NULL, `flight_required = true`.
  2. A1: `GET /api/transfer/bookings?date=<transferDate>&flight=missing` → rezervasyon listede.
  3. A1: `PATCH /api/transfer/bookings/<id>/flight` `{"flightNumber":"TK2410","flightAt":"2027-05-10T07:30:00Z"}`
     → `200`; `audit_logs` içinde `transfer_booking.flight_updated`, before/after ile.
  4. Yalnız numara (saat yok) → `400 FLIGHT_PAIR_REQUIRED`; bozuk tarih → `400`, `fields.flightAt`.
  5. Aynı uçuşu ikinci kez değiştir → yeni denetim satırı.
  6. Operasyon tarafı: uçuş değişince iş kaydında `transfer_ops.flight.updated` denetimi; alınış saati
     elle girilmişse `pickup_review = true`, otomatik öneri ise yeniden hesaplanır (S31 ile birlikte).
  7. DMCL: A1'in rezervasyonuna PATCH → `404 BOOKING_NOT_FOUND`.
- **Beklenen:** Uçuş alanı her zaman çift (numara + zaman); her değişiklik denetimde; eksikler operasyon
  ekranında "uçuş bilgisi bekleniyor" olarak ayrı.
- **Spec:** §S1.27 §1 satır 369; S1-262 satır 394.
- **Otomatik:** `trf-sale-1.integration.test.ts` (S1-262a-c), `transfer-ops.integration.test.ts` (S1-262).
- **#905 göstermeli:** "uçuş bilgisi eksik" rozeti ve düzenleme; kaydetmeden sonra rozet kalkar.

### S30 — Günlük pano uçuşa göre gruplar; operasyon elle iş açabilir
- **Amaç:** S1-263 günlük ekran + S1-269 elle kayıt.
- **Rol:** OP (`back_office`), DMCA (kendi panosu), DMCL (tenant negatifi).
- **Başlangıç verisi:** S28'den satılmış transfer (otomatik iş kaydı), birkaç uçuş ve iki havalimanı.
- **Ekran:** #906; Operations → Transfers (bugün `soon-transfer` yerine).
- **Adımlar:**
  1. Satıştan sonra iş kaydının kendiliğinden oluştuğunu doğrula: `transfer_bookings` INSERT'i
     `transfer_ops_jobs` satırı açar (`source='sale'`, `direction='transfer'` ise `inter_hotel`).
     Aynı transfer için ikinci satır açılmaz.
  2. OP: `POST /api/transfer-ops/jobs` elle geliş kaydı (`direction:"arrival"`, `fromPoint`, `toPoint`,
     `pax.adults`, `flightNumber` + `flightAt`) → `201`, `source:"manual"`, `status:"planned"`,
     geçmişte `null → planned` satırı.
  3. Eksik `toPoint` → `400 VALIDATION_FAILED`, `fields.toPoint`; yalnız uçuş numarası → `fields.flight:
     PAIR_REQUIRED`; geçersiz `direction` → `400`. Hiçbiri yazılmaz.
  4. Başka acentenin `bookingId`'si ile elle kayıt → `404 NOT_FOUND`.
  5. `GET /api/transfer-ops/board?date=<gün>&airport=AYT` → `{arrivals[], departures[], interHotel[]}`;
     her grup `flightNumber` + `flightAt` anahtarıyla toplanır. Uçuşsuz işler boş uçuş anahtarında tek
     grupta görünür; bunlar ayrıca S29'daki "uçuş bilgisi eksik" listesinde listelenir.
  6. Süzgeçler: `region`, `hotel` (kısmi eşleşme), `type` (private/shared/vip), `status`, `unassigned=1`.
  7. DMCL: aynı tarih/havalimanı → DMCA işi görünmez.
- **Beklenen:** Geliş ve dönüş iki ayrı sütun, uçuşa göre gruplu; ara transferler ayrı; süzgeçler sunucuda.
- **Spec:** §S1.27 §2-§3 satır 371-375; S1-263 ve S1-269 satır 394.
- **Otomatik:** `transfer-ops.integration.test.ts` (S1-263, S1-269 a/b, S1-262).
- **#906 göstermeli:** tarih + havalimanı seçici, iki sütun, ara transfer bölümü, süzgeç çubuğu.

### S31 — Araç/şoför atanır, kapasite reddedilir, çakışma yalnız uyarır, alınış saati önerilir
- **Amaç:** S1-264 atama/kapasite/çakışma + S1-265 alınış saati.
- **Rol:** DMCA (kendi filosu), OP (kendi işi).
- **Başlangıç verisi:** S30'daki işler; en az 4 kişilik ve 16 kişilik iki araç; bir şoför, bir görevli.
- **Ekran:** #906 atama paneli ve ayarlar ekranı.
- **Adımlar:**
  1. `POST /api/transfer-ops/vehicles` `{plate:"34ABC123", vehicleType:"minivan", capacity:16}` → `201`;
     aynı plaka → `409 PLATE_EXISTS`; kapasite 0 veya 101 → `400`.
  2. `POST /api/transfer-ops/crew` `{role:"driver"|"greeter", name, phone}` → `201`; geçersiz rol → `400`.
     Üçü de atanabilir: `POST /api/transfer-ops/jobs/:id/assign` `{vehicleId, driverId, greeterId}`.
     Çakışma uyarısı **yalnız araç ve şoför** için üretilir (`VEHICLE_OVERLAP` / `DRIVER_OVERLAP`) ve
     yalnız **iki işte de uçuş saati varsa**; görevli çakışması sessiz geçer, uçuş saati olmayan işte
     hiç uyarı çıkmaz. Pilot bunu bilerek "uyarı yok = çakışma yok" dememeli.
  3. `PUT /api/transfer-ops/pickup-times` `{airport:"AYT", region:"KEMER", minutesBefore:180}` →
     upsert (`0..720`); her yazma `transfer_ops.pickup_time.updated` denetimi bırakır.
  4. 6 kişilik işe 4 kişilik araç ata → `409 CAPACITY_EXCEEDED`; 16 kişilik araç → `200`, durum
     `planned → vehicle_assigned` ve geçmişe satır.
  5. Bir uçuşun yolcularını iki araca böl: her işe ayrı atama; yeni bir kısıt yok (paylaşımlı satış).
  6. Aynı aracı ±2 saat içinde ikinci işe ata → `200` + `warnings:["VEHICLE_OVERLAP"]` (veya şoför için
     `DRIVER_OVERLAP`); **kayıt engellenmez**, yalnız uyarı döner.
  7. Dönüş işinde alınış önerisi: `pickup_at = flight_at − minutesBefore`; gelişte karşılama saati =
     iniş saati. Elle `PATCH pickupAt` → `pickup_source:"manual"` + `transfer_ops.pickup.updated` denetimi.
  8. Elle saat girilmiş işte uçuş saatini değiştir → saat korunur, `pickup_review = true` (asla üzerine
     yazılmaz). Otomatik saatli işte uçuş değişir → öneri yeniden hesaplanır.
  9. Başka acentenin araç/şoför id'si ile atama → `404 NOT_FOUND`.
- **Beklenen:** Kapasite aşımı reddedilir; çakışma uyarıdır; elle girilen saat korunur ve "gözden geçir"
  işaretlenir.
- **Spec metni notu:** §4 gövdesi "kapasite aşımı **kaydedilmez, uyarı verilir**" derken aynı bölümün test
  ID'si ve kod "**reddedilir**" diyor (`409 CAPACITY_EXCEEDED`). Pilot test ID'sini ve kodu esas alır; spec
  gövdesindeki cümle düzeltilmeli (issue'ya not, spec dosyasına dokunulmaz).
- **Spec:** §S1.27 §4-§5 satır 377-382; S1-264, S1-265 satır 394.
- **Otomatik:** `transfer-ops.integration.test.ts` (S1-264, S1-265).
- **#906 göstermeli:** araç kapasite çubuğu, aşımda engel mesajı, çakışma uyarısı, "uçuştan N dk önce"
  kuralı ve "gözden geçir" rozeti, havalimanı–bölge dakika ayarları.

### S32 — Durum akışı, no-show/iptal, indirilebilir çıktılar ve rol/tenant negatifi
- **Amaç:** S1-266 durumlar + S1-267 çıktılar + S1-268 yetki/kapsam; her rol için bir negatif.
- **Rol:** OP, DMCA, DMCL (yabancı iş → 404), A1 (operasyon → 403).
- **Başlangıç verisi:** S31'de atanmış işler; bir iptal edilecek, bir no-show olacak iş.
- **Ekran:** #906 durum düğmeleri + indirme menüsü.
- **Adımlar:**
  1. `POST /api/transfer-ops/jobs/<id>/status` sırayla: `vehicle_assigned → en_route → picked_up →
     completed`. Her adım `transfer_job_status_history` ve `transfer_ops.status.changed` denetimi yazar.
  2. `completed` sonrası herhangi bir durum → `409 INVALID_TRANSITION`; `planned → picked_up` (aracı
     atlamak) → `409`; bilinmeyen durum adı → `400 INVALID_STATUS`.
  3. No-show: `vehicle_assigned`/`en_route`/`picked_up` → `no_show` kabul; `completed` → `no_show` `409`.
  4. İptal: `planned`/`vehicle_assigned`/`en_route` → `cancelled`. Rezervasyon tarafında iptal
     `POST /api/agency/bookings/<id>/cancel` ile ayrı yürür (S28 adım 9); ücret etkisi S1.23'teki
     yükleyen koşuluna göredir ve bu iki PR'da fiyatlandırılmış ceza yolu yoktur.
  5. `GET /api/transfer-ops/jobs/<id>/history` → her satırda `from`, `to`, `actorId`, `note`, `createdAt`.
  6. İndirmeler: `GET /api/transfer-ops/outputs/{driver-sheet,hotel-list,signs,daily-report}.csv?date=&airport=`
     → `text/csv; charset=utf-8`, BOM, `Content-Disposition: attachment`; iptal edilen işler CSV'de yok.
     Şoför listesi plaka/şoför/uçuş/alınış/otel/misafir/pax/not sütunlarını taşır.
  7. DMCL: DMCA işinin id'si ile board dışı her uç → `404 NOT_FOUND` (varlığı doğrulanmaz).
  8. Transfer modülü kapalı DMC: her operasyon ucu → `403 TRANSFER_MODULE_REQUIRED`; menü, arama ve API kapalı.
  9. A1 (sub_agency): operasyon uçları → `403` (rol).
- **Beklenen:** Yalnız tanımlı geçişler; her geçişte kullanıcı + zaman; dört CSV indirilebilir; yabancı
  kayıt 404, kapsamsız DMC 403.
- **Spec:** §S1.27 §6-§8 satır 384-391; S1-266..268 satır 394.
- **Otomatik:** `transfer-ops.integration.test.ts` (S1-266, S1-267, S1-268).
- **#906 göstermeli:** durum düğmeleri (iptalde onay), dört indirme, telefon genişliğinde çalışan pano.

## 5. Pilotun bugün kanıtlayamadıkları

| Boşluk | Madde | Engel |
| --- | --- | --- |
| Transfer kodunun tamamı | S1.23, S1.27 | base'de yok; PR #933 + #943 (önce #933) |
| Transfer ekranı | #905, #906 | yazılmadı; bugün her adım API |
| Alınış saati e-postası (misafir/acente/otel) | S1-267 | ops PR'ı yalnız CSV üretir, mail göndermez |
| İptal cezasının fiyatlandırılması | S1-261, S1.23 | yalnız durum iptali var, ceza hesabı yok |
| Çakışma uyarısının kapsamı | S1-264 | yalnız araç + şoför; yalnız uçuş saati olan işlerde; görevli sessiz |
| AR/RU belge etiketleri | S1-261 | `transfer`/`service`/`flight`/`flightMissing`/`passengers` ar/ru'da yok; `infant` anahtarsız |
| Şoför/rehber mobil uygulaması, QR okutma | S1.27 §7 | spec gereği V1 sonrası |
| Canlı uçuş takibi | S1.17 F4 | spec gereği V1 sonrası |
| Transfer menüsünün görünmesi | S1.27 §8 | UI olmadığı için bugün menüden koşulamaz |

Bu tabloyu "FAIL" diye puanlamayın: altısı yapılmamış iş, biri (AR/RU) bilinen sözlük boşluğu.
Pilot raporunda her satır "kaydedildi / yapılmadı / sonra" olarak işaretlenir.

## 6. Kanıt tablosu

| Davranış | Kod (PR #943 başı) | Test |
| --- | --- | --- |
| satış kapsamı: paket + toggle + contract_services | `server/transfer-sale.ts:97-117` | `trf-sale-1` S1-268a/b |
| yükleme kapsamı: iki kaynakta transfer | `server/transfer-scope.ts:13-18` | `tr2b` S1-203 a-d |
| form doğrulama, 400 + alan adı, hiç yazmama | `server/transfer-contract-routes.ts` (`POST /api/admin/transfers/contracts`) | `tr2b` S1-200 a/b |
| Excel önizleme/confirm, hatalı satır yazılmaz, çift import | aynı dosya (`preview`, `confirm`) | `tr2b` S1-201 a-d |
| iptal tipi + geçerlilik yükleyenin girdiği | aynı dosya (confirm) | `tr2b` S1-202 a/b |
| arama + fiyat zinciri + marka | `server/transfer-sale-routes.ts:48-88` | `trf-sale-1` S1-260a-d |
| rezervasyon, kredi, bağlı satış, idempotency | `transfer-sale-routes.ts:91-198` | `trf-sale-1` S1-261a-e |
| uçuş sonradan ekleme/değiştirme + denetim | `transfer-sale-routes.ts:201-227` | `trf-sale-1` S1-262a-c |
| eksik uçuş listesi | `transfer-sale-routes.ts:235-270` | `trf-sale-1` S1-262c |
| satıştan otomatik iş kaydı | `server/migrations/153_transfer_ops.sql:103-128` | `transfer-ops` S1-262 |
| günlük pano gruplama + süzgeçler | `server/transfer-ops-routes.ts:248-285` | `transfer-ops` S1-263 |
| atama, kapasite 409, çakışma uyarısı | `transfer-ops-routes.ts:335-383` | `transfer-ops` S1-264 |
| alınış önerisi, elle değer, "review" | `transfer-ops-routes.ts:286-334` | `transfer-ops` S1-265 |
| durum geçişleri + geçmiş | `transfer-ops-routes.ts:385-410` | `transfer-ops` S1-266 |
| dört CSV çıktısı | `transfer-ops-routes.ts:442-466` | `transfer-ops` S1-267 |
| tenant 404 + modül 403 | `transfer-ops-routes.ts:17-75` | `transfer-ops` S1-268 |
| elle iş kaydı | `transfer-ops-routes.ts:191-246` | `transfer-ops` S1-269 a/b |
| voucher/proforma transfer satırları | `server/voucher.ts`, `server/proforma.ts`, `server/documents-i18n.ts` | `trf-sale-1` S1-261d |

## 7. English reference (condensed — same scenarios, same endpoints)

This section is a condensed English translation of §4, not a mirror. Each scenario keeps the role,
the call, and the expected answer; the Turkish section stays the authoritative wording.

**S26 — Contract upload, ownership, scope (S1.23; S1-200..203).** OP or DMCA posts
`/api/admin/transfers/contracts`: a missing field answers `400` with the field name and writes nothing;
a valid body creates a `draft` contract plus its products. Excel goes through
`POST /api/transfers/import/preview` (valid rows in `contracts[]`, bad rows in `skipped[]`, nothing
written) and `POST /api/transfers/import/:id/confirm` (cancellation type required, `409
ALREADY_CONFIRMED` / `409 DUPLICATE_IMPORT`). Ownership is the uploader; there is no owner field.
Another DMC's contract answers `404 TRANSFER_CONTRACT_NOT_FOUND`; a DMC without transfer in both scope
sources gets `403 TRANSFER_SCOPE_MISSING`; a sub-agency gets `403`. A contract is sellable only after
publish.

**S27 — Search and price chain (S1-260).** A1 posts `/api/transfer/search` with from/to/date/pax and
gets offers carrying vehicle type, capacity, private/shared/VIP, `net`, `platformMargin`,
`buyerMarkup`, `total`, cancellation type/policy and a `quoteId`. `total` must equal
net + platform margin + buyer markup. Missing fields answer `400 VALIDATION_FAILED` with `fields`.
A date outside the contract window, a vehicle too small for the party and a draft product are simply
not offered. An operator gets `403`: the sale search is `sub_agency`/`master_agency` only. A second DMC
sees its own products only.

**S28 — Booking reuses the hotel chain (S1-261).** A1 posts `/api/transfer/bookings` with an
`Idempotency-Key`, a `quoteId`, pax and guest. First call `201` with status `pending` (or
`awaiting_credit_approval` over the limit); the same key and body return the same booking; the same key
with a different body answers `422 IDEMPOTENCY_KEY_REUSED`; no key is `400`. A linked sale needs a
`kind='hotel'` booking of the same agency, else `404`. Credit, ledger, proforma and voucher stay the
existing hotel paths. The transfer voucher/proforma replace the stay/room rows with route, date, flight
and pax; TR labels are Turkish, while five row labels (`transfer`, `service`, `flight`,
`flightMissing`, `passengers`) are absent from the ar/ru dictionaries and the passenger line ends in a
hard-coded `infant`, so a TR document reads "2 yetişkin, 1 çocuk, 0 infant" (known gap #827, not a FAIL).
Cancellation uses the existing agency cancel route (`draft`/`awaiting_credit_approval`/`pending` only);
the cancellation fee itself is not priced in these PRs.

**S29 — Flight added or changed later (S1-262).** A booking can start without a flight. `GET
/api/transfer/bookings?date=…&flight=missing` lists it. `PATCH /api/transfer/bookings/:id/flight` needs
both number and time (`400 FLIGHT_PAIR_REQUIRED` otherwise) and writes
`transfer_booking.flight_updated` with before/after. Every change is audited. On the operations side a
flight change keeps a manual pick-up and sets `pickup_review`, or recomputes a suggested one. Another
DMC gets `404`.

**S30 — Daily board and a manual job (S1-263, S1-269).** A sold transfer becomes an operations job
through the `transfer_bookings` trigger (`source='sale'`, `direction='transfer'` maps to `inter_hotel`),
one row per transfer. `POST /api/transfer-ops/jobs` opens a manual job: direction must be
arrival/departure/inter_hotel, from/to point and one adult are required, flight number and time are a
pair, a foreign `bookingId` answers `404`. `GET /api/transfer-ops/board?date=&airport=` returns
`arrivals`, `departures` and `interHotel`, each grouped by flight number + time, with filters region,
hotel, type, status and `unassigned`. A second DMC sees nothing of the first.

**S31 — Assignment, capacity, overlap, pick-up time (S1-264, S1-265).** Create vehicles (duplicate
plate `409 PLATE_EXISTS`), crew (driver or greeter) and the per airport-region minutes (`0..720`).
Assigning a vehicle smaller than the party answers `409 CAPACITY_EXCEEDED`; a fitting vehicle moves the
job `planned → vehicle_assigned`. One flight can be split over several vehicles. Reusing a vehicle or
driver within ±2 hours returns `warnings:["VEHICLE_OVERLAP"|"DRIVER_OVERLAP"]` and still saves. A
departure pick-up is suggested as flight time minus the airport-region minutes; a manual value is
audited, survives a flight change and is flagged `pickup_review` instead of being overwritten. Another
agency's vehicle id answers `404`. All three roles can be assigned (`vehicleId`, `driverId`,
`greeterId`), but the overlap warning covers **vehicle and driver only**, and only when both jobs carry a
flight time: a greeter clash and a job without a flight time pass silently.

**S32 — Status flow, no-show, outputs, scope (S1-266..268).** Only the documented transitions are
accepted (`planned → vehicle_assigned → en_route → picked_up → completed`, plus `no_show`, `cancelled`);
anything else is `409 INVALID_TRANSITION`, an unknown name `400 INVALID_STATUS`. Every transition keeps
actor and time in `transfer_job_status_history` and the audit log. Four CSVs (driver sheet, hotel
pick-up list, greeting signs, daily report) download for a date and airport with a UTF-8 BOM and
`Content-Disposition`, and leave cancelled jobs out. Another DMC's job answers `404`; a DMC without the
transfer module gets `403 TRANSFER_MODULE_REQUIRED` on every operations route; a sub-agency gets `403`
from the role gate.
