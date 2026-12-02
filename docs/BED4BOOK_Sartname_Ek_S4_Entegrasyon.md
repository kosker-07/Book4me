# BED4BOOK — Şartname Eki S4: Entegrasyon (Giriş ve Çıkış API'si)

**Durum:** Owner kararı, 18 Kasım 2026. Bağlayıcı şartname (R1). 11 Kasım kararı geçerlidir: dış bağlantı henüz kurulmaz ama sistem ona hazır inşa edilir. İlk tedarikçi ve ilk API müşterisi ticari anlaşma netleşince seçilir; o zamana kadar yalnız ortak katman ve test tedarikçisi (mock) yapılır. **Ek (owner kararı, 20 Kasım 2026):** Hotelbeds test ortamına (api.test.hotelbeds.com) staging'den bağlantı serbesttir — bkz. S4.14. Canlı Hotelbeds bağlantısı ve canlı rezervasyon yine ticari anlaşma ve owner onayı gerektirir.

## S4.1 Genel ilkeler
- Dış sistemler bizim veri modelimizi değiştirmez; her bağlantı bir **adapter** üzerinden bizim modele çevrilir.
- Değişmez ürün sahibi kuralları aynen geçerlidir (S1.8): tenant izolasyonu, kimliklerin gizliliği, DMC isimleri dışarıya hiçbir zaman görünmez, fiyat ve marj kararları operatördedir.
- Her dış çağrı loglanır (istek, yanıt özeti, süre, hata) ve audit'e bağlanır. Kimlik bilgileri (API anahtarları, şifreler) şifreli kasada tutulur; ekranda ve logda görünmez.
- Dış sistemin hatası veya yavaşlığı bizim aramayı düşürmez: zaman aşımı, devre kesici ve yeniden deneme kuralları uygulanır; cevap vermeyen tedarikçi aramadan geçici çıkarılır.

## S4.2 Giriş API'si — tedarikçi bağlantı katmanı
**Amaç:** Uluslararası otel ve uçuş tedarikçilerinden ürün almak. Tedarikçinin API'si sabittir; biz uyarız.

**Ortak adapter sözleşmesi** (her tedarikçi bu arayüzü uygular):
- statik içerik (otel/uçuş bilgisi, görsel, açıklama),
- arama ve uygunluk,
- fiyat kontrolü (rezervasyondan hemen önce yeniden fiyatlama),
- rezervasyon, rezervasyon sorgulama, iptal,
- iptal ve ödeme koşullarının bizim modele çevrilmesi.

**Kurallar:**
- Her yeni tedarikçi yalnız yeni bir adapter eklentisidir; çekirdek kod değişmez. Tedarikçi operatör tarafından açılır/kapatılır.
- **Otel eşleştirme:** Tedarikçiden gelen otel, mevcut otel gruplama kuralına göre (11 Kasım: aynı otel otomatik gruplanır, en iyi fiyat öne çıkar) bizim otellerle eşleşir. Eşleşmeyen veya şüpheli eşleşme operatör onay kuyruğuna düşer.
- Tedarikçi fiyatı **net** olarak alınır; satış fiyatı bizim marj/markup zinciriyle oluşur (S1.10). Tedarikçinin kendi tavsiye satış fiyatı kullanılmaz.
- Dış ürün, operatörün belirlediği DMC/alt acentelere bizim pazar kurallarıyla açılır; tedarikçinin adı alt acenteye gösterilmez.
- Rezervasyon anında fiyat veya koşul değiştiyse kullanıcıya yeni fiyat ve fark gösterilir; kısa geçerlilik süresi içinde onaylanırsa rezervasyon yapılır, onaysız rezervasyon yapılmaz. Müsaitlik yoksa işlem başarısız döner ve yeni arama istenir; başka tedarikçiye otomatik geçilmez (owner kararı, 18 Kasım 2026).
- Dış rezervasyon bizim sistemde normal rezervasyon gibi akar (onay, kredi, defter, voucher); tedarikçi referansı ayrıca saklanır. Tedarikçide başarısız olan rezervasyon bizde açık kalmaz.

**Uçuş tedarikçileri:** GDS (Amadeus, Sabre, Travelport) veya havayolu NDC bağlantısı aynı adapter mantığıyla eklenir. Bilet kesimi IATA akreditasyonu veya konsolidatör anlaşması gerektirir; bu ticari/yasal ön koşul owner'dadır.

## S4.3 Çıkış API'si — ürünümüzü başka şirketlere satmak
**Amaç:** Sistemimizden ürün almak isteyen şirketlere (B2B müşteri, başka operatör, OTA) makineden makineye satış.

**Uç noktalar:** statik içerik, arama ve uygunluk, fiyat kontrolü, rezervasyon, rezervasyon sorgulama, iptal. Biçim: sürümlü JSON REST (v1); talep olursa OTA/XML eşlemesi sonradan eklenir.

**Müşteri yönetimi (operatör):**
- Her API müşterisi bir hesaptır; ayrı API anahtarı, istek limiti (rate limit), IP kısıtı opsiyonel.
- Müşteri bazında görebileceği ürünler ve kendi markup'ı operatör tarafından belirlenir (dağıtım kuralları, S1.10).
- API müşterisi kredi zincirine bağlıdır (S1.4); limit aşımı kural gereği onaya düşer, otomatik onay yok.
- Test ortamı (sandbox) ve canlı anahtar ayrıdır.

**Kurallar:**
- Kimlik gizliliği: DMC adları, tedarikçi adları ve iç kodlar dışarıya verilmez; ürün BED4BOOK markasıyla satılır.
- Aynı istek tekrarlandığında çift rezervasyon oluşmaz (idempotency anahtarı).
- Fiyat ve marj değişikliği en geç 1 saat içinde API'ye de yansır (11 Kasım kuralı).
- API kullanımı, hata oranı ve satış müşteri bazında raporlanır.

## S4.5 Otel eşleştirme (mapping) — GIATA/JP kodları, puanlama, kriz akışı
**Dış kodlar:** Her otel kaydına bağlı bir dış kod listesi tutulur (kaynak + kod: GIATA ID, JP/Juniper kodu, her tedarikçinin kendi kodu). Bir otelin birden fazla kodu olabilir. Hangi kod lisansının (GIATA, Juniper) alınacağı owner'ın ticari kararıdır. DMC Excel şablonunda opsiyonel "GIATA ID / JP kodu" sütunu bulunur.

**Eşleştirme sırası:** (1) GIATA veya JP kodu varsa doğrudan eşleşir; (2) kod yoksa veya çakışıyorsa puanlama: koordinat mesafesi, normalize edilmiş isim benzerliği, adres/şehir/posta kodu, yıldız, telefon ve web sitesi, zincir/marka kodu; (3) yüksek puan otomatik eşleşir, orta puan operatör onay kuyruğuna düşer, düşük puan yeni otel sayılır. Onaylanan eşleşme kalıcı saklanır. Oda ve pansiyon eşleştirmesi aynı mantıkla yapılır. DMC'lerin yüklediği aynı oteller de bu motorla gruplanır (11 Kasım kuralı).

**Satış kapısı:** Eşleşmesi kesinleşmemiş otel **satışa çıkmaz**; aramada görünmez, "eşleşme bekliyor" durumunda kalır.

**Sürekli bildirim:** Eşleşme bekleyen her otel bir listede, bekleme süresi ve kaynağıyla durur. Çözülene kadar her gün operatöre özet bildirim gider (panel + e-posta); bekleme uzadıkça (3 / 7 gün) acil olarak öne çıkar. Bildirim yalnız otel eşleşince veya operatör "alınmayacak" deyince durur.

**Şüpheli eşleşme tespiti (satıştaki otelde):** koordinat/adres çelişkisi; aynı GIATA/JP kodunun iki farklı otele bağlanması; teklifin aynı oteldeki diğer tekliflerden aşırı farklı fiyatı (yanlış eşleşme belirtisi); tedarikçinin kod değiştirmesi; otelin rezervasyonu "kayıt yok" diye reddetmesi. Her biri operatöre uyarı üretir.

**Kriz akışı (yanlış eşleşme satıştan sonra fark edilirse):** (1) eşleşme ve teklif hemen satıştan çekilir; (2) etkilenen tüm rezervasyonlar listelenir (acente, tarih, misafir); (3) her rezervasyonun tedarikçide gerçekte hangi otele yapıldığı kontrol edilir; (4) etkilenen acentelere bildirim gider, voucher doğru otelle düzeltilir veya alternatif önerilir; (5) eşleşme düzeltilir; (6) giriş tarihi 7 gün içindeki rezervasyonlar acil olarak en üstte gösterilir. Her adım audit'e yazılır.

**Müşteri tarafı eşleşme kontrolü (çıkış API'si):** API müşterisinin bizim otelleri kendi sisteminde eşleştirip eşleştirmediği izlenir: müşterinin gönderdiği eşleşme raporu (kendi kodu ↔ bizim kod) karşılaştırılır; statik içeriği alınıp hiç aranmayan oteller "eşleştirilmemiş olabilir" sayılır; yanlış kodla istenen oteller uyarı üretir. Müşteriye ve operatöre "eşleştirmediğiniz / yanlış eşleştirmiş olabileceğiniz oteller" raporu gider.

## S4.6 Sorgu kayıtları ve talep analizi
**Kapsam:** Öncelik API üzerinden aldığımız sorgulardır; kayıt sistemin tamamında (B2B arayüz, DMC, alt acente, API müşterisi, tedarikçiye giden sorgular) tutulur. **Kontrol operatördedir.**

**Her sorgu için kaydedilir:** kim (API müşterisi / acente / DMC), ne (bölge/otel, giriş–çıkış, oda ve kişi sayısı, milliyet), sonuç (sonuç sayısı, gösterilen fiyatlar, sonuçsuz mu), rezervasyona dönüp dönmediği, süre ve hata.

**Analizler:** otel ve tarih bazında talep; kaçan talep (arandı ama ürün/müsaitlik yoktu, "bu bölgede bu tarihlerde ürün eksik"); API müşterisi başına look-to-book oranı (limit ve ücretlendirme kararına veri); talebe göre fiyatlama önerisi (yönetim asistanı ve rakip analizine girdi).

**Satış:** DMC'ler bu analizleri yalnız operatörün açtığı **ücretli eklenti** olarak kullanır; fiyatı operatör belirler. DMC yalnız kendi ürünleri ve kendi kanalının verisini görür; başka DMC'nin veya operatörün verisini göremez.

**Saklama ve gizlilik:** Ham kayıtlar sınırlı süre (öneri 90 gün), günlük özetler kalıcı saklanır. Sorgu kayıtlarında kişisel veri (misafir adı vb.) tutulmaz (KVKK/GDPR).

## S4.7 Hız, önbellek ve tedarikçi raporlaması (owner kararı, 18 Kasım 2026)
**Kendi ürünümüz tedarikçiyi beklemez:** Arama tedarikçilere paralel ve süre sınırlı (öneri 2–3 sn) sorgu atar; kendi otellerimizin sonuçları beklemeden gösterilir. Zamanında cevap vermeyen tedarikçi o aramada atlanır.
**Beklemez ama raporlar:** Her tedarikçi çağrısı kaydedilir. Tedarikçi bazında rapor: ortalama ve en kötü cevap süresi, zaman aşımı ve hata oranı, sonuç veremediği aramalar (kaçan satış). Operatörün belirlediği eşik aşılınca (ör. günün aramalarının %20'sinde geç kalma) operatöre bildirim gider.
**Talebe dayalı önbellek:** Tedarikçi ürünlerinin statik içeriği her zaman bizde tutulur. Fiyat/müsaitlik önbelleği analizlere dayanır: sorgu kayıtlarından (S4.6) bölge bazında en çok satan ve en çok aranan oteller ve tarihler belirlenir; bunlar için otel + tarih + kişi sayısı başına **en iyi fiyat** önbelleğe alınır ve arama listesi buradan gelir. Popüler kayıtlar daha sık, az aranan seyrek yenilenir; listede olmayan otel canlı sorgulanır. Kullanıcı otele girdiğinde tüm oda/pansiyon seçenekleri canlı sorgulanır. Tedarikçi sözleşmesi fiyat saklamayı veya sorgu/satış oranını kısıtlıyorsa önbellek o tedarikçi için o kurala uyar (ticari koşul owner'dadır). Tedarikçi değişiklik gönderimi (push) destekliyorsa tercih edilir.
**Rezervasyonda canlı kontrol:** Önbellekten gelen her fiyat rezervasyondan hemen önce tedarikçiden canlı doğrulanır (S4.2); fark varsa kullanıcı yeni fiyatı onaylamadan rezervasyon yapılmaz.
**Teklif kuru sabitlenir:** Çıkış API'si ve arayüz teklifi müşterinin para biriminde, o anki bellekteki kurla (S1.9, TCMB) sabitlenmiş ve imzalı döner; teklif süresi içinde rezervasyon aynı kurla yapılır, süre dolunca yeniden fiyatlanır.

## S4.4 Test ID
- **S4-001** adapter sözleşmesi: test tedarikçisi (mock) arama → fiyat kontrolü → rezervasyon → iptal akışını tamamlar.
- **S4-002** tedarikçi zaman aşımı/hatası aramayı düşürmez; devre kesici tedarikçiyi geçici çıkarır.
- **S4-003** otel eşleştirme: aynı otel gruplanır, şüpheli eşleşme operatör kuyruğuna düşer.
- **S4-004** tedarikçi net fiyatı bizim marj zinciriyle satışa döner; tedarikçi adı alt acenteye görünmez.
- **S4-005** rezervasyon anında fiyat değişince onaysız rezervasyon yapılmaz; tedarikçide başarısız rezervasyon bizde açık kalmaz.
- **S4-006** çıkış API'si: geçersiz/eksik anahtar 401, limit aşımı 429, müşteri yalnız kendisine açılan ürünü görür.
- **S4-007** çıkış API'si yanıtlarında DMC/tedarikçi kimliği yoktur; müşteri markup'ı doğru uygulanır.
- **S4-008** idempotency: aynı anahtarla tekrar eden rezervasyon isteği tek rezervasyon üretir.
- **S4-009** API müşterisi kredi limitini aşınca rezervasyon onaya düşer, otomatik onaylanmaz.
- **S4-010** kimlik bilgileri şifreli saklanır; log ve ekranlarda görünmez; her dış çağrı loglanır.
- **S4-011** GIATA/JP kodu olan tedarikçi oteli doğrudan eşleşir; kodsuz otel puanlamayla eşleşir, orta puan onay kuyruğuna düşer.
- **S4-012** eşleşmemiş otel aramada görünmez ve satılamaz.
- **S4-013** eşleşme bekleyen otel için operatöre günlük bildirim gider; süre aşımında acil işaretlenir; eşleşince veya reddedilince durur.
- **S4-014** aynı kodun iki otele bağlanması ve aşırı fiyat sapması şüpheli eşleşme uyarısı üretir.
- **S4-015** kriz akışı: eşleşme dondurulunca teklif satıştan çekilir, etkilenen rezervasyonlar listelenir, düzeltme audit'e yazılır.
- **S4-016** API müşterisinin eşleştirmediği/yanlış eşleştirdiği oteller raporlanır.
- **S4-017** her sorgu kaydedilir (kişisel veri olmadan); look-to-book ve kaçan talep raporu kayıtlarla tutarlıdır.
- **S4-018** sorgu analizi eklentisi kapalı DMC raporu göremez; açık DMC yalnız kendi verisini görür.
- **S4-019** yavaş tedarikçi kendi sonuçlarımızı geciktirmez; süre aşan tedarikçi o aramada atlanır ve olay kaydedilir.
- **S4-020** tedarikçi raporu cevap süresi, zaman aşımı/hata oranı ve kaçan aramaları kayıtlarla tutarlı verir; eşik aşımında operatöre bildirim gider.
- **S4-021** önbellek yalnız analizle seçilen (bölgede en çok satan/aranan) otel-tarihler için en iyi fiyatı tutar; seçilmeyen otel canlı sorgulanır; popüler kayıt daha sık yenilenir.
- **S4-022** önbellekten gelen fiyat rezervasyon öncesi canlı doğrulanır; fark varsa onaysız rezervasyon yapılmaz.
- **S4-023** teklif kuru sabitlenir; teklif süresi içinde kur değişse de rezervasyon teklif fiyatıyla yapılır, süre dolunca yeniden fiyatlanır.

## S4.14 Hotelbeds test bağlantısı (owner kararı, 20 Kasım 2026)
- Yalnız staging ve yalnız Hotelbeds **test** ortamı. Kimlik bilgileri Railway staging değişkenlerinde: `HOTELBEDS_API_KEY`, `HOTELBEDS_SECRET`; repoya, loga, ekrana yazılmaz.
- İmza: `X-Signature` = SHA-256 hex (apiKey + secret + Unix saniye), `Api-key` başlığıyla birlikte.
- Akış Hotelbeds best practice'e uyar: tek arama → yalnız `rateType = RECHECK` ise tek CheckRate (bir rateKey) → tek rezervasyon. rateKey ayrıştırılmaz, alındığı gibi saklanır.
- Rezervasyon bekleme süresi tedarikçiye karşı en az 60 sn; müşteriye 15 sn içinde "onaylandı" veya "işleniyor + takip no" döner. Zaman aşımında rezervasyon tekrar gönderilmez; `clientReference` ile sorgulanır.
- **Varsayılan olarak kapalıdır:** sonuçlar yalnız operatöre görünür. Operatör istediği DMC'ye veya alt acenteye açar, istediğinde tekrar kapatır (owner kararı 23 Kasım 2026). Açma/kapama yeni bir mekanizma değildir: pazarlama aşama 1 dağıtım kurallarının aynısı kullanılır (satıcı = platform; kural satırında `supplier` dolu, `seller_agency_id` boş). Kural yoksa kapsam kapalıdır; deny allow'u yener; DMC kendisi için açamaz. Kural değişikliği en geç 1 saat içinde etkili olur (önbellek yok).
- Açık kapsamdaki alıcı, tedarikçiye ait olduğuna dair hiçbir ipucu görmez (tedarikçi adı, tedarikçi referansı ve net fiyat yok); kapalı kapsamdaki alıcının araması tedarikçi çağrısı yapmaz ve düz aramayla aynı yanıtı verir. Her açma ve kapatma audit'e yazılır.
- Fiyat zinciri her üründe olduğu gibidir: net + platform satış markajı alıcıya gösterilen fiyattır; net alıcıya gösterilmez.
- Her test rezervasyonu iptal edilir. Test ortamında otel eşleştirmesi yapılmaz.
- Voucher'da tedarikçi satırı tedarikçi bazında bir ayardır (white-label izni sözleşmeye bağlı); tedarikçi referansı voucher'a hiçbir zaman basılmaz.
- mTLS sertifikası ayrı adımdır (anahtar sertifikaya bağlanınca 14 gün sonra zorunlu olur).

### Kabul testleri (S4.14)
- **S4-024** imza sabit saat vektörüyle doğru üretilir; anahtar/secret hiçbir log, hata veya ekranda görünmez.
- **S4-026** RECHECK oran → tam bir CheckRate; BOOKABLE → hiç; rezervasyon yalnız 200 CheckRate sonrası.
- **S4-027** rateKey bayt bayt aynı saklanır ve gönderilir.
- **S4-028** rezervasyonda zaman aşımı → `SUPPLIER_UNKNOWN`, tekrar gönderim yok; `clientReference` sorgusu bulursa `CONFIRMED`.
- **S4-029** sorgu bulamazsa `FAILED` + operatör kuyruğu; defter kaydı açılmaz.
- **S4-048** test ortamında uçtan uca: status → arama → (gerekirse) CheckRate → rezervasyon → iptal başarılı; çağrılar loglanır.
- **S4-049** tedarikçi ürünü varsayılan kapalıdır; operatör bir DMC'ye veya alt acenteye açar/kapatır, DMC kendisi için açamaz, deny allow'u yener, kural yoksa alıcı tedarikçi çağrısı görmez ve tedarikçiye dair ipucu almaz; açık kapsamda fiyat zinciri operatörle aynıdır ve net fiyat gösterilmez.

## S4.15 Sorgu sınırları — tedarikçi ve müşteri (owner kararı, 27 Kasım 2026)
**Amaç:** Tedarikçilere (Hotelbeds vb.) giden ve müşterilerden (API / XML ile bağlanan acente ve DMC'ler, S4.3) gelen sorgu yükü operatör tarafından kontrol edilir; ATLAS bu ayarları owner komutuyla değiştirebilir (S2 A3a 2b).
**Tedarikçi tarafı (giden):** tedarikçi başına dakikalık ve günlük azami sorgu; sorgulanacak bölge / otel listesi (izin veya hariç); "önce önbellek" modu (S4.7 önbelleği varsa canlı sorgu atılmaz, rezervasyon öncesi canlı doğrulama S4-022 aynen); sınıra gelince o tedarikçi aramada atlanır, kendi ürünlerimiz etkilenmez (S4.7).
**Müşteri tarafı (gelen):** müşteri hesabı başına dakikalık ve günlük azami arama; **arama / satış oranı** (look-to-book) eşiği; eşik aşılınca seçilen davranış: yavaşlatma, yalnız önbellekten cevap veya geçici durdurma. Sınır aşımında müşteriye standart hata kodu (`429 RATE_LIMITED`) ve tekrar deneme süresi döner; panel kullanıcılarının normal araması bu sınırdan etkilenmez.
**Yönetim:** Ayarlar operatör panelinde Integrations altında tutulur; her değişiklik (kim / ATLAS, eski → yeni değer) denetime yazılır. Günlük kullanım ve sınıra yaklaşma (%80) uyarısı owner'a ve ATLAS'a gider. Değerler kodda sabit değildir.
**Test ID:** S4-050 tedarikçi dakikalık / günlük sınırı aşılınca o tedarikçi atlanır, kendi ürünler döner; S4-051 bölge / otel listesi dışına tedarikçi sorgusu atılmaz; S4-052 önce önbellek modunda canlı sorgu atılmaz, rezervasyon öncesi canlı doğrulama yapılır; S4-053 müşteri sınırı aşılınca 429 ve tekrar deneme süresi; S4-054 look-to-book eşiği aşılınca seçilen davranış uygulanır; S4-055 ayar değişikliği denetime yazılır, %80 uyarısı owner'a ve ATLAS'a gider.

## S4.16 Juniper karşılaştırması — V1'e alınan eksikler (owner kararı, 1 Aralık 2026)
**Karar:** Juniper API belgeleri (api-edocs.ejuniper.com; Hotel, Hotel Push, Extranet, Data Management) şartnamemizle karşılaştırıldı. Aşağıdaki 11 madde bizde yoktur ve owner kararıyla (1 Aralık 2026) **V1 kapsamına alınır**. Madde 7 ve 9 için S4.3 çıkış API'si ve S4.2 giriş adapter'ı da bu maddelerin gerektirdiği ölçüde V1'e girer. Takvim etkisi owner tarafından belirlenir (iş planı #1196); her madde için görev açılırken Test ID ve mutasyon numarası ayrılır. Ticari anlaşma gerektiren bağlantılar (madde 9) anlaşma olmadan canlıya açılmaz; kod ve test ortamı sertifikasyonu V1'de yapılır.

**Yapay zekâ ile kullanım (owner kararı, 1 Aralık 2026):** her madde, ekranı ve API'siyle birlikte **yapay zekâ aracıyla** teslim edilir; araç olmadan madde bitmiş sayılmaz. ATLAS her maddede bulup getirir, rapor ve dosya verir (A3a madde 1) ve yazma işini ilgili departman yapay zekâsına görev olarak devreder (A3b; ör. kısıtlama, teklif, ek, vergi → Ürün; rezervasyon değişikliği, etiket, konfirmasyon numarası → Rezervasyon; kanal ve Juniper bağlantı ayarları → Entegrasyon). Owner komutu onaydır (A3a madde 2a). Para doğuran adımlar (değişiklik cezası ve fiyat farkı, elle düzeltme kalemi, kredi ve defter) her zaman yetkili insanın onayına düşer (A3a madde 3). Her madde için en az bir Test ID: yapay zekâ aracıyla yapılan işlem ekrandan yapılanla aynı sonucu, denetim kaydını ve kapsam / yetki kontrolünü üretir.

**Bizde olanlar (karşılaştırmada eksik çıkmadı):** kontenjan ve release, tarih × oda stop-sale, sor-sat, asgari konaklama, erken rezervasyon ve özel teklif, çocuk yaş aralıkları, pazar / hariç pazar kuralı, iptal koşulları, rezervasyon öncesi canlı fiyat kontrolü (S4.2), kur sabitleme, proforma ve fatura, zorunlu etkinlik eki (S1.31), çıkış API'si (S4.3), sorgu sınırları (S4.15).

**1. Rezervasyon değişikliği** — onaylı rezervasyonda tarih, oda tipi, pansiyon ve kişi değişikliği iptal edip yeniden yapmadan yapılır. İki adım: (a) değişiklik teklifi yeni fiyatı, farkı ve doğan cezayı gösterir, hiçbir şey değiştirmez; (b) onayla uygulanır. Kontenjan, kredi ve defter farkı tek işlemde işlenir; müsaitlik yoksa eski rezervasyon aynen kalır. Dış tedarikçi ürününde tedarikçi desteklemiyorsa değişiklik kapalıdır. Çıkış API'sinde aynı iki adım sunulur.

**2. Konaklama vergisi ve vergi kataloğu** — otelde ödenen veya fiyata dahil olan vergiler (konaklama vergisi, şehir vergisi) fiyattan ayrı kalem olarak tutulur: tutar veya yüzde, kişi / gece / konaklama başı, "fiyata dahil" veya "otelde ödenir". Aramada, voucher ve proformada adıyla görünür. "Otelde ödenir" kalemi satış toplamına, krediye ve deftere girmez.

**3. Konaklama kısıtlamaları** — kontrat dönemi bazında: giriş yapılamayan hafta günleri, çıkış yapılamayan hafta günleri, dönem bazında azami konaklama (bugün yalnız genel 21 gece varsayılanı var). Kısıtlamaya takılan arama sonuç vermez ve nedeni arama durumunda görünür.

**4. Teklif türleri** — bugünkü erken rezervasyon ve özel teklife ek olarak: ücretsiz gece (kal-öde; hangi gecenin ücretsiz sayılacağı kontrattan: en ucuz, ilk, son), ücretsiz çocuk, ücretsiz pansiyon yükseltme. Her teklifte **uygulama tabanı** seçilir: yalnız oda fiyatı, oda + pansiyon farkı, veya toplam. Birleştirme kuralı mevcut "birleşir / birleşmez" kuralıdır.

**5. Genel ekler (süpleman)** — S1.31 etkinlik ekine ek olarak tarihe bağlı olmayan ekler: kısa konaklama eki, pansiyon eki, isteğe bağlı ek. Zorunlu / isteğe bağlı, gece başı / konaklama başı, tutar veya yüzde. Fiyat zincirine S1.31 madde 7 kuralıyla girer.

**6. Kanal yöneticisi giriş API'si** — otelin veya DMC'nin kendi sistemi (kanal yöneticisi) fiyat, kontenjan, stop-sale, release, kısıtlama ve teklifi bize makineden gönderir; rezervasyonları (yeni, değişen, iptal) bizden okur ve otel konfirmasyon numarasını geri yazar. Gönderen yalnız kendi sahip olduğu ürünü günceller (S1.26); her güncelleme denetime yazılır; S1.36 "hiçbir şey uydurulmaz" kuralı geçerlidir: eşleşmeyen oda / pansiyon kodu güncellenmez, hata olarak döner.

**7. Çıkış API'si ekleri (S4.3'e ek)** — (a) statik içerikte "şu tarihten sonra değişenler" filtresi; (b) fiyat ve müsaitlik takvimi (tarih aralığı için gün gün en düşük fiyat); (c) rezervasyon isteğinde müşterinin kabul ettiği **fiyat aralığı** (asgari / azami): fiyat bu aralıkta kaldıysa rezervasyon yapılır, dışına çıktıysa yapılmaz ve yeni fiyat döner; (d) müşterinin gönderdiği azami cevap süresi ve tek istekte azami otel sayısı; (e) cevap sıkıştırma; (f) doğrudan kontratlı ürünün fiyat ve kontenjanının zamanlanmış **dosya** olarak verilmesi (önbellek kuran müşteri için; rezervasyon yine canlı API'den, S4-022 canlı doğrulama aynen).

**8. Rezervasyon yönetimi ekleri** — rezervasyona etiket (operatör tanımlı), elle düzeltme kalemi (tutar, neden, yapan; defterde ayrı kayıt, sahip onayı kuralları S1.4 ile aynı).

**9. Juniper bağlantısı** — (a) **alış:** Juniper kullanan tedarikçiden ürün almak için S4.2 adapter'ı (SOAP/XML, IP izin listesi, Juniper'ın rezervasyon akışı ve statik veri sertifikasyonu; otel adı, adresi ve kategorisi tedarikçinin verdiği gibi gösterilir); (b) **satış:** DMC ürününün Juniper kullanan müşteriye Juniper Extranet API'siyle gönderilmesi (fiyat, kontenjan, stop-sale, release, kısıtlama, teklif) ve oradaki rezervasyonların okunması. Her bağlantı ayrı ticari anlaşma gerektirir; anlaşma owner'dadır.

**10. Tur ve bilet için OCTO standardı** — S1.29 tur ürününün çıkış API'sinde OCTO biçimiyle de sunulması; talep olursa.

**11. Kanal yöneticisi ve Juniper satışı için ek kurallar (Extranet API karşılaştırması; madde 6 ve 9b'ye ek)**
- **Otel konfirmasyon numarası:** rezervasyonda ayrı alan; otel veya kanal yöneticisi yazar, voucher'da görünür, her yazım denetime girer.
- **Değişen rezervasyonlar akışı:** dış sistem "şu andan beri değişenler" diye sorar; yeni, değişen ve iptal rezervasyon değişiklik zamanıyla döner. Gönderen yalnız kendi ürününün rezervasyonunu görür (S1.26).
- **Fiyat modeli çevirisi:** bizim misafir kombinasyonu fiyatımız (S1.36) dış sistemin modeline (oda başı / kişi başı, ek yetişkin sırası, çocuk yaş grupları, bebek) yazılı bir kuralla çevrilir. Çevrilemeyen kombinasyon gönderilmez ve operatöre bildirilir; fiyat uydurulmaz.
- **Gönderilen fiyat tipi:** dışarıya yalnız net (maliyet) mi, tavsiye satış fiyatı mı, ikisi mi gideceği bağlantı bazında owner kararıdır; varsayılan yalnız net. S4.2 "tedarikçinin tavsiye satış fiyatı kullanılmaz" kuralı alış tarafında aynen kalır.
- **Teklif kuralları:** teklif önceliği, aynı güne uygulanabilecek azami teklif sayısı (varsayılan 2), teklifin geçerli olduğu rezervasyon tarihi aralığı ve giriş tarihi aralığı şartnameye yazılır ve aramada uygulanır.
- **Güncelleme disiplini:** tek istekte tek kontrat; aynı kontrata eşzamanlı ikinci güncelleme reddedilir; kontrat tarihleri dışına güncelleme reddedilir.

**Kapsam dışı (bizde karşılığı yok, eklenmez):** araç kiralama, kruvaziyer, sigorta, vize ürünleri; Juniper'ın ödeme geçidi.
