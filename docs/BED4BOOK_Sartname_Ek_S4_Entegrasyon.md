# BED4BOOK — Şartname Eki S4: Entegrasyon (Giriş ve Çıkış API'si)

**Durum:** Owner kararı, 18 Kasım 2026. Bağlayıcı şartname (R1). 11 Kasım kararı geçerlidir: dış bağlantı henüz kurulmaz ama sistem ona hazır inşa edilir. İlk tedarikçi ve ilk API müşterisi ticari anlaşma netleşince seçilir; o zamana kadar yalnız ortak katman ve test tedarikçisi (mock) yapılır.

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
- Rezervasyon anında fiyat veya koşul değiştiyse kullanıcıya yeni fiyat gösterilir; onaysız rezervasyon yapılmaz.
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
