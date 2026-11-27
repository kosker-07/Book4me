# PILOT_GUIDE_TRF_SALE — Transfer satışı bölümü (DMC + acente)

**Görev:** #1030 (SERHAT hattı, yalnız doküman). **Dal:** `docs/pilot-guide-trf`, base `a39becf4`.
**Kapsam:** DMC'nin transfer sözleşmesini yüklemesi, acentenin transfer araması, tek başına veya otel rezervasyonuna bağlı satışı, uçuş bilgisinin eklenmesi, rezervasyon listesinde bulunması ve yükleyenin koşuluyla iptali.
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — S1.23 l.320 (pazara açma l.326), S1.27 l.363-394 (satış l.366-375, kabul l.393, test ID S1-260..S1-269 l.394).
**Kaynak PR'lar:** satış **#933** (`feature/trf-sale-1`), liste **#1026** (`feature/trf-list-1`), iptal **#1019** (`feature/trf-cancel-1`), sözleşme yükleme **#369/#696** (`server/transfer-contract-routes.ts`). Satışa açma henüz yok: **#1028** (Jarvis-D, `feature/trf-publish-1`).
**Base durumu:** base `a39becf4` üzerinde transfer kodu **yok** (`git ls-tree -r origin/claude/clever-thompson-awnwcc server | grep -c transfer` = 0). Bu yüzden aşağıdaki adımlar bugün ancak #369 → #696 → #933 → (#1019, #1026, #1028) zinciri merge edilince çalışır; bugün base'de yalnız menüde "Transfer · Yakında" (`web/app.js:118`) ve yer tutucu arama paneli (`web/app.js:1937`) vardır, hiçbir satış ekranı yoktur.
**Kural:** Bu dosya rehberdir; kod, test, spec veya string değiştirmez. "Bugün:" satırı ekranın neden çalışmadığını ayırır: **ekran yok** ile **hata var** karışmaz.

---

## 0. Bugün ne var

| Parça | Base `a39becf4` | Nereden gelecek |
|---|---|---|
| Transfer sözleşmesi formu ve Excel yüklemesi (taslak) | Yok | #369 / #696 (`server/transfer-contract-routes.ts`, S1-200..203) |
| Satış: arama, teklif, rezervasyon, uçuş düzeltme | Yok | #933 (`server/transfer-sale-routes.ts`) |
| Sözleşme/ürünü **satışa açma** | Yok | **#1028** (issue, henüz PR yok) |
| Rezervasyon listesinde transfer satırı | Yok | #1026 (`feature/trf-list-1`) |
| İptal (yükleyenin koşulu, defter ters kaydı) | Yok | #1019 (`feature/trf-cancel-1`) |
| `web/` satış ekranı | Yok (yalnız menü + yer tutucu panel) | Ayrı UI görevleri (#905/#906) |
| ID'li testler | Yok | `tests/server/trf-sale-1.integration.test.ts`, `tests/server/trf-list-1.integration.test.ts`, `tests/server/s1-261-transfer-cancel.integration.test.ts` |

**Kritik sıra:** sözleşme ve ürünler **draft** doğar. Satış sorgusu yalnız `transfer_contracts.status='active'` ve `transfer_products.status='active'` satırlarını okur (`server/transfer-sale.ts:141,146`). #1028 gelmeden arama **her zaman boş döner**; bu bir hata değil, yayınlanmamış üründür.

---

## 1. DMC: transfer sözleşmesini form ile yükle (S1-200..S1-203)

**Ekran/rota:** `POST /api/admin/transfers/contracts` (`managers`), gövde: sözleşme kodu, adı, para birimi, geçerlilik tarihleri, iptal tipi ve politikası, ürün satırları (çıkış noktası, varış noktası, araç tipi, kapasite, fiyat, fiyat bazı, ürün geçerliliği).

1. DMC panelinde sözleşme formunu açın. Transfer kapsamı iki kaynakta da olmalı: `agencies.contract_services` ve `dmc_contracts.services` (S1-203a).
   **Görmeniz gereken:** form açılır; kapsam yoksa istek `403 TRANSFER_SCOPE_MISSING` döner ve hiçbir satır yazılmaz.
2. Zorunlu alanları doldurun: kod (A-Z, 0-9, `_`, `-`; en çok 40), ad (en çok 200), para birimi (aktif olmalı), `valid_from`/`valid_to`, iptal tipi, iptal politikası.
   **Görmeniz gereken:** eksik/hatalı alan `400 INVALID_TRANSFER_CONTRACT` ile `fields` sözlüğünde alan adıyla döner; işlem başlamaz.
3. En az bir ürün satırı ekleyin: çıkış, varış, araç tipi, kapasite, fiyat (minor birim), fiyat bazı (araç/kişi), ürün geçerlilik tarihleri.
   **Görmeniz gereken:** ürün satırı formda listelenir; para birimi aktif değilse `400 INVALID_TRANSFER_CONTRACT` (`currency: UNKNOWN_CURRENCY`).
4. Kaydedin.
   **Görmeniz gereken:** `201` ve gövdede sözleşme + `products` dizisi; sözleşme ve her ürün `status='draft'`.
5. Aynı kodu ikinci kez kaydedin (deneme).
   **Görmeniz gereken:** `409 TRANSFER_CONTRACT_DUPLICATE`; ilk sözleşme değişmez.
6. Kaydı denetimde doğrulayın.
   **Görmeniz gereken:** denetim kaydı `transfer_contract.created`; aktör, hedef acente ve sözleşme satırı görünür.

**Bugün:** #369/#696 merge edilmeden rota 404 döner.

---

## 2. DMC: aynı sözleşmeyi Excel ile yükle (S1-201..S1-203)

**Akış:** dosya yükle → önizleme → onay. Önizleme satırları doğrular; onay yalnız **taslak** yazar (#696 `contract_imports` `preview` → `confirmed`).

1. Excel dosyasını yükleyin (en çok 10 MB).
   **Görmeniz gereken:** önizleme yanıtı: sözleşme başlıkları, ürün sayıları ve satır hataları; hiçbir satır henüz yazılmadı.
2. Önizlemeyi okuyun: hatalı satır varsa düzeltip yeniden yükleyin.
   **Görmeniz gereken:** hata listesi satır numarası + alan adı verir; geçerli satırlar "yazılacak" olarak işaretlidir.
3. Onaylayın (sözleşme kodu/adı ve iptal tipi/politikası bu adımda verilir; kod verilmezse `XLS-T-<hash>` üretilir).
   **Görmeniz gereken:** `201`; her para birimi için bir sözleşme ve ürünleri `draft` olarak yazılır, `import_meta.source='transfer_excel'`.
4. Aynı içe aktarmayı ikinci kez onaylayın.
   **Görmeniz gereken:** `409 ALREADY_CONFIRMED`; ikinci kez satır yazılmaz.
5. Aktif olmayan para birimi kullanın.
   **Görmeniz gereken:** `400 INVALID_TRANSFER_CONTRACT` (`currency: UNKNOWN_CURRENCY`), işlem geri alınır.

**Bugün:** #369/#696 merge edilmeden rota 404 döner.

---

## 3. DMC: sözleşmeyi ve ürünleri satışa aç (BUGÜN YOK — #1028)

1. Taslak sözleşmeyi açın ve "satışa aç" adımını arayın.
   **Görmeniz gereken:** bugün böyle bir düğme/rota yok; #1028 (TRF-PUBLISH-1) bunu ekleyecek. Base ve `feature/trf-sale-1` üzerinde hiçbir rota `transfer_contracts.status` veya `transfer_products.status` alanını `active` yapmaz.
2. Satışa açma gelmeden aramayı deneyin.
   **Görmeniz gereken:** sonuç listesi boş döner; `200` ve boş dizi. Bu bir hata değildir: sorgu `status='active'` filtreler (`transfer-sale.ts:141,146`), taslak ürün görünmez.
3. Bu adımı pilot kontrol listesinde "engel" olarak işaretleyin.
   **Görmeniz gereken:** #1028 merge edilene kadar transfer satışı pilotta açılamaz; DMC tarafında yapılacak iş yoktur.

---

## 4. Acente: Transfer sekmesinde ara (S1-260)

**Rota:** `POST /api/transfer/search`, rolleri `sub_agency` + `master_agency`. Gövde: `from`, `to`, `date` (YYYY-MM-DD), `pax` (yetişkin/çocuk/bebek).

1. Arama sekmesinde **Transfer**'i seçin (S1.16 sekme kuralı). Çıkış ve varış noktasını girin: havalimanı, bölge veya otel.
   **Görmeniz gereken:** iki nokta alanı ve tarih/kişi alanları görünür; bugün panel yalnız yer tutucudur (`web/app.js:1937`).
2. Tarihi ve kişi sayısını girin (yetişkin, çocuk, bebek).
   **Görmeniz gereken:** kişi alanı boş/geçersizse istek `400 VALIDATION_FAILED` ve `fields.pax=INVALID` döner.
3. Aramayı gönderin.
   **Görmeniz gereken:** teklif satırları: araç tipi, kapasite, servis sınıfı (özel/paylaşımlı/VIP), fiyat ve iptal koşulu. Fiyat otel ile aynı zincirden gelir: net + platform marjı + alıcı markup.
4. Kapasitesi yetmeyen aracı arayın.
   **Görmeniz gereken:** o ürün listede yok; sorgu `p.capacity >= pax` filtreler.
5. Kapsamı olmayan acente ile arayın.
   **Görmeniz gereken:** `403 TRANSFER_SCOPE_MISSING`; menü/arama açılmaz (S1-268).

**Bugün:** #933 merge edilmeden rota 404; #1028 gelmeden sonuç boş.

---

## 5. Acente: transferi tek başına sat (S1-261)

**Rota:** `POST /api/transfer/bookings`. Zorunlu: `Idempotency-Key` başlığı (en çok 128), gövdede `quoteId`, `pax`, `direction` (`arrival` / `departure` / `transfer`), misafir bilgisi; `bookingId` isteğe bağlı (otel bağlantısı, bölüm 6).

1. Teklifi seçin.
   **Görmeniz gereken:** teklif fiyatı kilitlenir (`quoteId`); kişi sayısı araç kapasitesine uyduğu sürece fiyat değişmez, kişi başı fiyat bazında farklı kişi sayısı yeniden fiyatlanır.
2. Misafir bilgisini ve yönü girin.
   **Görmeniz gereken:** yön `arrival`/`departure`/`transfer` dışında ise `400 VALIDATION_FAILED` (`direction: ENUM`).
3. Satışı gönderin.
   **Görmeniz gereken:** `bookings` satırı `kind='transfer'` olarak açılır, `transfer_bookings` 1:1 yazılır, `booking_no` döner; kredi limiti aşılmadıysa durum `pending`, aşıldıysa `awaiting_credit_approval` (otel ile aynı onay kapısı, S1-261c).
4. Aynı isteği aynı `Idempotency-Key` ile tekrar gönderin.
   **Görmeniz gereken:** ikinci rezervasyon açılmaz; ilk yanıt aynen döner.
5. `Idempotency-Key` başlığını kaldırın.
   **Görmeniz gereken:** `400 IDEMPOTENCY_KEY_REQUIRED`; hiçbir satır yazılmaz.
6. Başka acentenin `quoteId`'si ile deneyin.
   **Görmeniz gereken:** `404 PRODUCT_NOT_PUBLISHED`.
7. Teklif alındıktan sonra sözleşme değişsin (yükleyen farklı olsun).
   **Görmeniz gereken:** `409 CONTRACT_CHANGED`; eski fiyatla satış yapılmaz, arama yenilenir.
8. Proforma ve voucher'ı isteyin.
   **Görmeniz gereken:** otel ile aynı belge rotaları `kind='transfer'` dalından çalışır; voucher'da güzergâh, tarih, uçuş ve kişi sayısı yer alır (S1.27 §1).

**Bugün:** #933 merge edilmeden rota 404.

---

## 6. Acente: oteli olan rezervasyona bağlı transfer sat (S1-261)

1. Otel rezervasyonunu açın, "transfer ekle" akışını başlatın (satış aramasını otel bağlamıyla açın).
   **Görmeniz gereken:** arama aynı teklifleri döndürür; seçilen teklif otel rezervasyonuna bağlanacak şekilde işaretlenir.
2. Satışı, `bookingId` alanına otel rezervasyonunun ID'sini koyarak gönderin.
   **Görmeniz gereken:** transfer rezervasyonu `parent_booking_id` ile otel rezervasyonuna bağlanır; iki kayıt ayrı `booking_no` taşır.
3. Geçersiz (UUID olmayan) bir `bookingId` gönderin.
   **Görmeniz gereken:** `404 BOOKING_NOT_FOUND`; `WHERE id=$1::uuid` hatasına düşmez.
4. Voucher ve proformayı kontrol edin.
   **Görmeniz gereken:** transfer satırı otel belgesinden ayrı üretilir; otel belgesi değişmez.

**Bugün:** #933 merge edilmeden rota 404.

---

## 7. Uçuş bilgisini ekle veya değiştir (S1-262)

**Rota:** `PATCH /api/transfer/bookings/:id/flight`. Gövde: `flightNumber` + `flightAt` (ikisi birlikte).

1. Uçuş numarası ve tarih/saati birlikte girin.
   **Görmeniz gereken:** satır güncellenir, yanıt yeni uçuş bilgisini döner; her değişiklik `audit_flight_change` denetimine yazılır.
2. Yalnız birini gönderin (numarasız saat veya saatsiz numara).
   **Görmeniz gereken:** `400 FLIGHT_PAIR_REQUIRED`; ikisi birlikte zorunlu.
3. Geçersiz tarih/saat gönderin.
   **Görmeniz gereken:** `400 VALIDATION_FAILED` (`flightAt: DATETIME`).
4. Operasyon ekranında uçuşu eksik olanları listeleyin (`GET /api/transfer/bookings?date=...&flight=missing`).
   **Görmeniz gereken:** uçuş bilgisi gelmemiş transferler ayrı listede; `flight_required` alanı satırda görünür.

**Bugün:** #933 merge edilmeden rota 404; eksik uçuş listesi operasyon ekranına #943 ile bağlanır.

---

## 8. Acente: rezervasyonu listede bul (S1-261, S1-268)

1. Acente rezervasyon listesini açın (`GET /api/agency/bookings`).
   **Görmeniz gereken:** transfer satırı da listelenir; `kind`, `transfer_date`, `direction`, `from_point`, `to_point` alanları otel alanlarıyla birlikte döner (#1026, `JOIN hotels` → `LEFT JOIN hotels`).
2. Tarih filtresini kullanın.
   **Görmeniz gereken:** transfer satırı `COALESCE(b.check_in, t.transfer_date)` üzerinden filtrelenir; transfer tarihiyle görünür.
3. Başka acentenin transfer ID'sini açın.
   **Görmeniz gereken:** liste göstermez, detay `404` döner (S1-268c).
4. Rapor ve envanter ekranlarını kontrol edin.
   **Görmeniz gereken:** transfer satırı satış raporunda/envanterde görünmez; bu sorgular `hotels` iç birleşimini korur (S1-261e).

**Bugün:** #1026 merge edilmeden transfer satırı listede görünmez (liste `JOIN hotels` kullanır).
PR #1026 hâlâ **draft** (head `080b2a81`), yani staging'de bugün transfer satırı bu listede
görünmez; senaryoyu listede değil, doğrudan rezervasyon ID'siyle deneyin.

---

## 9. Acente: transferi iptal et (yükleyenin koşuluyla, S1-261)

**Rota:** `POST /api/transfer/bookings/:id/cancel` (sub_agency + master_agency). Gövdede isteğe bağlı not.

1. Satılan transferi açın, iptal akışını başlatın.
   **Görmeniz gereken:** iptal önizlemesi: iade tutarı ve kesinti (fee), satışta saklanan yükleyen koşuluyla hesaplanır.
2. İptali onaylayın.
   **Görmeniz gereken:** yanıt iade + kesinti tutarını döner; satışın defter kaydı ters kayıtla kapatılır; operasyon işi `transfer_ops_job_from_cancel()` ile kapanır (#1019, migration `158_transfer_cancel.sql`).
3. No-show durumundaki bir transferi iptal edin.
   **Görmeniz gereken:** iade yok; ücret yükleyenin no-show koşuluna göre kesilir.
4. Tamamlanmış (performed) işi iptal edin.
   **Görmeniz gereken:** ret; tamamlanan iş nihaidir.
5. Başka acentenin transferini iptal edin.
   **Görmeniz gereken:** `404`; yabancı kayıt görünmez.

**Bugün:** #1019 merge edilmeden rota 404.

---

## 10. Hata metinleri

| Kod | HTTP | Anlamı | Ne yapılır |
|---|---|---|---|
| `TRANSFER_SCOPE_MISSING` | 403 | Acentenin sözleşmesinde (`contract_services`) veya DMC sözleşmesinde (`dmc_contracts.services`) Transfer yok | Sözleşmeyi düzeltin; iki kaynakta da `transfer` olmalı |
| `INVALID_TRANSFER_CONTRACT` | 400 | Form/Excel alanı geçersiz; `fields` hangi alan olduğunu söyler | Alanı düzeltin; işlem hiç başlamadı |
| `TRANSFER_CONTRACT_DUPLICATE` | 409 | Aynı `code` ile ikinci sözleşme | Var olan sözleşmeyi kullanın veya kodu değiştirin |
| `ALREADY_CONFIRMED` | 409 | Excel önizlemesi zaten onaylanmış | Yeni yükleme yapın |
| `VALIDATION_FAILED` | 400 | Arama/satış/uçuş gövdesi eksik veya tipi yanlış (`fields` sözlüğü) | `fields` içindeki alanı düzeltin |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | Satış isteğinde `Idempotency-Key` başlığı yok veya 128 karakterden uzun | Başlığı ekleyin; aynı istek için aynı anahtarı kullanın |
| `PRODUCT_NOT_PUBLISHED` | 404 | Teklif başka acenteye ait, ya da ürün/sözleşme satışta değil | Kendi aramanızı yenileyin; #1028 sonrası ürünün `active` olduğunu doğrulayın |
| `CONTRACT_CHANGED` | 409 | Teklif anındaki sözleşme/yükleyen değişti | Aramayı yenileyin, yeni teklifle satın |
| `FLIGHT_PAIR_REQUIRED` | 400 | Uçuş numarası ve saati birlikte verilmedi | İkisini birlikte gönderin |
| `BOOKING_NOT_FOUND` | 404 | Bağlanacak otel rezervasyonu yok veya UUID değil | Rezervasyon ID'sini kontrol edin |

Not: `FLIGHT_PAIR_REQUIRED` operasyon tarafında da aynı kodla döner (`server/transfer-ops-routes.ts:339`, #943).

---

## 11. Pilot kontrol listesi

- [ ] DMC transfer kapsamı iki kaynakta da açık; kapsamsız istek 403 alıyor.
- [ ] Form ile yüklenen sözleşme ve ürünler `draft`; aynı kod 409 veriyor.
- [ ] Excel önizlemesi satır hatasını gösteriyor; ikinci onay 409 `ALREADY_CONFIRMED`.
- [ ] Satışa açma (#1028) yokken arama boş dönüyor, hata vermiyor — bunu "hata" diye raporlamayın.
- [ ] Arama yalnız kapasitesi yeten aktif ürünleri döndürüyor; fiyat otel zinciriyle aynı.
- [ ] `Idempotency-Key` olmadan satış reddediliyor; aynı anahtarla ikinci satış açılmıyor.
- [ ] Kredi aşımında rezervasyon `awaiting_credit_approval`; DMC onaylıyor.
- [ ] Otel bağlantılı transferde `parent_booking_id` dolu; voucher güzergâh/tarih/uçuş/kişi taşıyor.
- [ ] Uçuş numarası ve saati birlikte giriliyor; tek alan `FLIGHT_PAIR_REQUIRED`.
- [ ] Transfer satırı acente listesinde `kind='transfer'` ile görünüyor, yabancı kayıt 404.
- [ ] İptalde iade + kesinti yükleyen koşulundan geliyor; no-show'da iade yok; tamamlanan iş nihai.

---

## 12. English

Same flow, condensed. Numbered steps keep the TR order; each step has one "You should see" line.

**Before you start.** No transfer code exists on base `a39becf4`; the chain is #369/#696 (contract upload) → #933 (sale) → #1026 (lists), #1019 (cancel), #1028 (publish). Contracts and products are created `draft`, and the sale query reads only `status='active'` (`server/transfer-sale.ts:141,146`), so until #1028 lands a search returns an empty list. That is "not published", not an error.

### A. DMC loads a transfer contract (S1-200..203)

1. Open the transfer contract form and fill code, name, currency, validity, cancellation type/policy and at least one product row (from, to, vehicle type, capacity, price, price basis, validity).
   **You should see:** `201` with the contract and its `products`, all `status='draft'`. Missing or bad fields return `400 INVALID_TRANSFER_CONTRACT` with a `fields` map; a scope-less agency gets `403 TRANSFER_SCOPE_MISSING`; a duplicate code gets `409 TRANSFER_CONTRACT_DUPLICATE`. The audit row is `transfer_contract.created`.
2. Or import the same contract from Excel: upload (max 10 MB), read the preview, confirm.
   **You should see:** the preview lists contracts, product counts and row errors and writes nothing; confirm writes drafts per currency with `import_meta.source='transfer_excel'`; confirming twice returns `409 ALREADY_CONFIRMED`; an inactive currency returns `400 INVALID_TRANSFER_CONTRACT` and rolls back.
3. Publish the contract and its products.
   **You should see:** no such route or button today — that is #1028 (TRF-PUBLISH-1). Until it ships, step 4's search is empty by design.

### B. Sub-agency searches (S1-260)

1. Open the Transfer tab, enter from/to (airport, region or hotel), date and pax (adult/child/infant).
   **You should see:** `POST /api/transfer/search` (roles `sub_agency`, `master_agency`) returns offers with vehicle type, capacity, service class (private/shared/VIP), price (same chain as hotels: net + platform margin + buyer markup) and the cancellation condition from S1.23. Bad input returns `400 VALIDATION_FAILED` with `fields`; capacity below pax is filtered out; an agency without transfer scope gets `403 TRANSFER_SCOPE_MISSING`.

### C. Sell a transfer (S1-261)

1. Pick an offer, fill guest and direction (`arrival`/`departure`/`transfer`), send with an `Idempotency-Key` header.
   **You should see:** a `bookings` row with `kind='transfer'`, a 1:1 `transfer_bookings` row and a `booking_no`; status `pending`, or `awaiting_credit_approval` when the credit limit is exceeded (same gate as a hotel sale). Missing key → `400 IDEMPOTENCY_KEY_REQUIRED`; replay with the same key creates nothing new; another agency's quote → `404 PRODUCT_NOT_PUBLISHED`; a changed contract since the quote → `409 CONTRACT_CHANGED`.
2. To attach it to a hotel booking, send that booking's id as `bookingId`.
   **You should see:** `parent_booking_id` set, a separate `booking_no`, and a transfer voucher carrying route, date, flight and pax. A non-UUID id returns `404 BOOKING_NOT_FOUND`.
3. Add or change the flight with `PATCH /api/transfer/bookings/:id/flight`, sending `flightNumber` and `flightAt` together.
   **You should see:** the row updated and an `audit_flight_change` entry; one field alone returns `400 FLIGHT_PAIR_REQUIRED`; a bad datetime returns `400 VALIDATION_FAILED` (`flightAt: DATETIME`); `GET /api/transfer/bookings?date=...&flight=missing` lists transfers still waiting for a flight.

### D. Find and cancel it

1. Open the agency booking list (`GET /api/agency/bookings`).
   **You should see:** the transfer listed with `kind`, `transfer_date`, `direction`, `from_point`, `to_point`; date filters use `COALESCE(b.check_in, t.transfer_date)`; a foreign id is absent from the list and returns `404` on detail; the transfer never appears in the hotel sales report or inventory.
2. Cancel with `POST /api/transfer/bookings/:id/cancel`.
   **You should see:** refund plus fee computed from the uploader condition snapshotted at sale, the sale journal reversed and the operations job closed; no-show means no refund; a performed job is final; a foreign record returns `404`.

### E. Error codes

`TRANSFER_SCOPE_MISSING` 403, `INVALID_TRANSFER_CONTRACT` 400, `TRANSFER_CONTRACT_DUPLICATE` 409, `ALREADY_CONFIRMED` 409, `VALIDATION_FAILED` 400, `IDEMPOTENCY_KEY_REQUIRED` 400, `PRODUCT_NOT_PUBLISHED` 404, `CONTRACT_CHANGED` 409, `FLIGHT_PAIR_REQUIRED` 400, `BOOKING_NOT_FOUND` 404. The TR section explains each one and what to do.

---

**Kaynaklar (2026-11-26, base `a39becf4`):** `server/transfer-sale-routes.ts:51,98,231,265` (#933) ve `:271` (#1019), `server/transfer-sale.ts:141,146`, `server/transfer-contract-routes.ts` (#369/#696), `server/transfer-ops-routes.ts:339` (#943), `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` S1.23 l.320/326 ve S1.27 l.363-394. UI yok: `web/app.js:118` (menü) ve `:1937` (yer tutucu panel). Satışa açma: issue #1028, henüz PR yok.
