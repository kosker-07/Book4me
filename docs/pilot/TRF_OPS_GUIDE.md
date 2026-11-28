# TRF_OPS_GUIDE — Transfer masası rehberi (operatör)

**Task:** #990 (SERHAT lane, docs only). **Branch:** `docs/trf-ops-guide`.
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — S1.27 (operasyon kuralları ~l.382, kabul ~l.393, test ID'leri S1-263..S1-267 l.394; kapsam S1-268 (l.385) ve elle kayıt S1-269 (l.394)).
**Kod:** base `93b06085` üzerinde transfer kodu **yok**. Bu rehber iki açık PR'ı anlatır: **#933** (`trf-sale-1`, satış + `transfer_bookings`) ve **#943** (`trf-ops`, operasyon paneli). Yol adları bu iki PR'ın gövdelerinden alınmıştır; migration adları 2026-11-26'da `feature/trf-ops-1` ağacından doğrulanmıştır (`146_transfer_sale.sql`, `153_transfer_ops.sql`, `157_transfer_ops_pickup_region.sql`). Diff satır satır okunmamıştır.
**Alma saati örneği:** `docs/pilot/TRF_PICKUP_TABLE.md` (#978 / PR #983).
**Diller:** Bölüm 1-7 Türkçe, bölüm 8 İngilizce özet. AR/RU sonraki görev.

> Bu dosya yalnız rehberdir. Kod, test, spec veya string değiştirmez. "Base bugün" satırı, ekran gelmeden bir adımın neden çalıştırılamadığını söyler; böylece "ekran yok" ile "hata var" karışmaz.

## 0. Base bugün

| Ne | Base `93b06085` | Nereden gelecek |
|---|---|---|
| Transfer satışı (`bookings.kind='transfer'`, `transfer_bookings`) | Yok | #933, migration `146_transfer_sale.sql` |
| Operasyon paneli (tahta, filo/şoför, alma saati, durum, CSV) | Yok | #943, migrations `153_transfer_ops.sql` + `157_transfer_ops_pickup_region.sql` |
| `POST /api/agency/transfer-sales` (arama, fiyat, satış, liste, uçuş düzeltme) | Yok | #933 (`server/transfer-sale-routes.ts`) |
| Tahta / atama / çıktı rotaları | Yok | #943 (`server/transfer-ops-routes.ts`) |
| Alma saati tablosu (havaalanı-bölge süreleri) | Yok (doküman) | #978 / PR #983 (`TRF_PICKUP_TABLE.md`) |
| Transfer kapsamında test | Yok | #933 `tests/server/trf-sale-1.integration.test.ts`, #943 `tests/server/transfer-ops.integration.test.ts` |

Kural: aşağıdaki adımlardan biri base'de 404 dönerse bu bir hata değil, ekranın henüz gelmediğidir. #933 ve #943 merge edilmeden bölüm 1-6 çalıştırılamaz.

## 1. Günlük transfer tahtası (S1-263)

**Ekran:** Operasyon > Transfer > Günlük tahta. Gün seçilir; satırlar servis gününe (`serviceDate`), yöne (varış / dönüş) ve saatine göre sıralanır.

**Adımlar:**
1. Tarih seç. Varsayılan bugündür; geçmiş gün de açılabilir.
2. Yön filtresini seç (varış / dönüş / tümü).
3. Satırlar uçuşa göre gruplanır; aynı uçuştaki işler tek başlık altında toplanır (S1-263).
4. Bir satıra gir: rezervasyon no, otel, uçuş no ve saati, yolcu sayısı, alma noktası.
5. Uçuş bilgisi boş satırlar işaretlidir; "uçuş bilgisi eksik" işareti satış tarafındaki operasyon ekranından gelir (#933).

**Sistem neyi reddeder:** Başka bir acentenin işini göstermez (tenant kapsamı, #943 M245). Modül kapalıysa tahta açılmaz (#943 M248).

**Base bugün:** YOK — #943.

## 2. Araç ve şoför ataması, kapasite reddi (S1-264)

**Ekran:** Tahta satırı > Ata. Filo listesinden araç, şoför listesinden sürücü seçilir.

**Adımlar:**
1. Satırı aç, "Ata" düğmesine bas.
2. Araç ve şoför seç; kapasite ve dil notu satırda görünür.
3. Kaydet. Atama satırda ve şoför listesinde görünür.

**Sistem neyi reddeder:**
- Yolcu sayısı aracın kapasitesini aşarsa atama reddedilir (#943 M244). Tahta satırı atanmamış kalır; rezervasyon iptal olmaz.
- Kapasite reddi tek başına bir uyarıdır: bir uçuş birden çok araca bölünerek atanabilir (S1-264).
- Aynı araç veya şoför aynı saatte iki işe atanırsa çakışma uyarısı çıkar. Uyarı atamayı engellemez; operatör karar verir ve karar kayda geçer.

**Base bugün:** YOK — #943.

## 3. Alma saati önerisi ve elle düzeltme (S1-265)

**Ekran:** Tahta satırı > Alma saati. Öneri, `TRF_PICKUP_TABLE.md` (PR #983) sürelerinden hesaplanır: `uçuş saati - (sürüş + 180 dk uluslararası pay)`, 5 dakikaya yukarı yuvarlanır. Yurt içi 120 dk pay kullanır.

**Adımlar:**
1. Uçuş saatini kontrol et; yoksa önce uçuş bilgisini gir (satış tarafı, #933 `PATCH` uçuş no/saat, `audit_flight_change`).
2. Öneriyi oku. Bölge satırı tabloda yoksa sistem öneri üretmez; elle saat girilir.
3. Gerekirse saati elle düzelt ve nedeni yaz. Elle düzeltilen satır "gözden geçir" işareti alır (#943 M246).
4. Kaydet; yeni saat şoför listesine yansır.

**Sistem neyi reddeder:** Elle düzeltmeyi sessizce kabul etmez; işaret kaldırılmadan satır "onaylandı" sayılmaz. Uçuş saati değişirse **öneri** yeniden hesaplanır ama elle girilmiş saat otomatik üzerine yazılmaz: yeni öneri yanında gösterilir, satır "gözden geçir" işareti alır (S1-265). Değiştiren kullanıcı ve zaman denetim kaydına yazılır.

**Base bugün:** YOK — #943; süre tablosunun kendisi yalnız doküman (#983).

## 4. Durum geçişleri ve no-show (S1-266)

**Durumlar:** `planlandı → araç atandı → yolda → misafir alındı → tamamlandı`. Yan yol: `gelmedi (no-show)` ve `iptal`. Her geçiş kullanıcı ve zamanla kaydedilir (S1-266). No-show ve iptalin ücret etkisi, fiyatı yükleyenin iptal koşuluna göredir.

**Adımlar:**
1. Atama tamamlanınca satır `atandı` olur.
2. Şoför yola çıkınca `yolda`, teslimde `tamamlandı` işaretlenir.
3. Yolcu bulunamazsa `no-show` işaretlenir; neden alanı zorunludur.
4. İptal yalnız rezervasyon iptal kuralına uyan satırlarda çalışır; iptal edilen iş tahtadan düşer, kaydı kalır.

**Sistem neyi reddeder:** Tanımsız geçiş reddedilir (örn. `tamamlandı` → `yolda`), #943 M247. Aynı satırda iki kez `no-show` yazılamaz.

**Base bugün:** YOK — #943.

## 5. Çıktılar: şoför listesi, otel alma listesi, karşılama tabelası, günlük rapor (S1-267)

**Ekran:** Tahta > Çıktılar. Dört CSV/PDF çıktısı vardır; hepsi seçili servis gününe göre üretilir (#943 CSV outputs, `serviceDate` filtresi).

| Çıktı | Kim için | İçerik |
|---|---|---|
| Şoför listesi | Şoför | Araç bazında yolcu, otel, saat, telefon, not; fiyat ve marj **yok** |
| Otel alma listesi | Otel | Otel bazında alma saati, misafir adı, uçuş no, araç |
| Karşılama tabelası | Karşılama | Misafir adı + uçuş no, büyük punto |
| Günlük rapor | Operasyon | Yapılan, gelmeyen, sorun notu; atanmamış ve kapasite reddi sayısı |

**Adımlar:** Günü seç → çıktı tipini seç → indir. Çıktı, ekrandaki filtreyi izler.

Alma saati misafire/acenteye ve otele e-posta ile bildirilir (S1.27 pt 7, S1.9 tedarikçi e-postaları). Şoför/rehber mobil uygulaması ve QR okutma V1 sonrasıdır, bu rehberde yoktur.

**Sistem neyi reddeder:** Fiyat/marj alanları şoför ve otel çıktısında bulunmaz; bu bir gizlilik kuralıdır, eksik veri değil. Boş gün için çıktı üretilmez, "iş yok" uyarısı döner.

**Base bugün:** YOK — #943.

## 6. Hata ve ret listesi

| Durum | Anlam | Ne yapılır |
|---|---|---|
| Modül kapalı (menüde yok) | Acente/departman anahtarı kapalı (#943 M248) | Operatör anahtarı açar; DMC kendi anahtarını açar |
| Tahta boş, iş var | Tarih `serviceDate` yerine uçuş gününe göre seçilmiş | Servis gününü seç |
| Atama reddedildi | Kapasite aşıldı (#943 M244) | Daha büyük araç veya ikinci araç |
| Alma saati önerilmiyor | Bölge tabloda yok (PR #983) | Elle saat + neden |
| Satır "onaylandı" olmuyor | Elle düzeltme işareti açık (#943 M246) | İşareti kaldır |
| Durum değişmiyor | Tanımsız geçiş (#943 M247) | İzinli geçişi seç |
| Fiyat hatası | Fiyat zinciri (#933 M253) | Satış tarafına dön; fiyat kırılımı tek yerden gelir |
| Kredi onayı bekliyor | Kredi limiti aşıldı (#933 M255) | Rezervasyon onayı gibi DMC onayı beklenir |
| Yabancı kayıt 404 | Başka acentenin işi (S1-268) | Kendi acentenizin işini açın |
| Menüde Transfer yok | Sözleşmede Transfer yok veya pakette transfer modülü kapalı (S1-268) | Sözleşme/paket düzeltilir |

## 7. Kontrol listesi (pilot)

- [ ] Tahta seçili günde işleri gösteriyor, başka acentenin işi görünmüyor.
- [ ] Kapasite aşan atama reddediliyor, rezervasyon durmuyor.
- [ ] Alma saati tablodan öneriliyor; elle düzeltme işaret bırakıyor.
- [ ] Durum geçişleri yalnız izinli yönde çalışıyor.
- [ ] Dört çıktı da seçili güne göre iniyor, fiyat/marj sızdırmıyor.
- [ ] Uçuş saati değişince öneri yeniden hesaplanıyor, elle girilen saat korunuyor ve "gözden geçir" işareti çıkıyor.
- [ ] Çakışma uyarısı görünüyor ve karar kayda geçiyor.
- [ ] Elle açılan transfer kaydı (S1-269) tahtada görünüyor.

## 8. English summary

Same flow, condensed. Transfer operations is the transfer desk's daily board: pick a service date, see arrival and departure jobs with flight number, pick-up point and passenger count, assign a vehicle and driver, accept or override the computed pick-up time, move each job through `planned → vehicle assigned → on the way → guest picked up → done` (plus no-show and cancel), each transition logged with user and time, then export the four outputs (driver list, hotel pick-up list, welcome sign, daily report).

Rules an operator must know:
- Assigning more passengers than the vehicle holds is refused; the booking itself is untouched, so split the flight across two vehicles. A vehicle or driver clash only warns; the operator decides and the decision is logged.
- The pick-up suggestion comes from the airport/region table (`TRF_PICKUP_TABLE.md`, PR #983): flight time minus (drive + 180 min international margin), rounded up to 5 minutes; domestic uses 120. A manual override is allowed but flags the row for review until the flag is cleared.
- Only allowed status transitions run; an undefined transition is refused.
- Driver list carries per vehicle: passengers, hotel, time, phone, note. Hotel list carries pickup time per hotel. Welcome sign carries guest names. Daily report carries done / no-show / problem note. All four are downloadable (S1-115..117) and the pickup time is e-mailed to guest/agency and hotel.
- Driver and hotel outputs never carry price or margin.
- The board is tenant-scoped and module-gated: another agency's job is not visible, and the screen does not open when the module is off.

Base today: none of this exists at `93b06085`. The sale side arrives with #933 (`POST /api/agency/transfer-sales`, `transfer_bookings`, flight-change audit), the operations panel with #943 (`transfer-ops-routes.ts`, migrations 146, 153 and 157). Scope rules are S1-268 (no Transfer service or module means no menu, search or API; a foreign record 404s) and S1-269 (manual transfer record). Tests that will prove it: `tests/server/trf-sale-1.integration.test.ts` (S1-260..262, S1-268) and `tests/server/transfer-ops.integration.test.ts` (S1-262..269). Mutants to trust: M244 capacity, M245 tenant, M246 pick-up flag, M247 transitions, M248 module gate, M253 price chain, M255 credit gate.

## 9. Spec kanıtı

| İddia | Kanıt |
|---|---|
| Günlük transfer tahtası ve servis günü filtresi | S1.27 l.382-394, S1-263 |
| Araç/şoför ataması ve kapasite reddi | S1-264, #943 M244 |
| Alma saati önerisi ve elle düzeltme | S1-265, `TRF_PICKUP_TABLE.md` (PR #983), #943 M246 |
| Durum geçişleri ve no-show | S1-266, #943 M247 |
| Dört çıktı | S1-267, #943 CSV outputs |
| Kapsam: sözleşme/paket yoksa erişim yok, yabancı kayıt 404 | S1-268; #933/#943 |
| Elle açılan transfer kaydı | S1-269 (#943 manual job) |
| Modül kapalı ve kapsam | #943 M248, M245 |
| Satış ve fiyat zinciri | #933 (S1-260..262, S1-268), M253/M255 |
