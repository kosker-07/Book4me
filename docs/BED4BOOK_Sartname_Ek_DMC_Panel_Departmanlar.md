# BED4BOOK — Şartname Eki S1: DMC Panelleri ve Departmanlar

**Durum:** Bağlayıcı şartname (R1); owner kararlarıyla kesinleşmiştir, son güncelleme 18 Kasım 2026. Açık owner kararları yalnız metinde "Açık owner kararı" olarak işaretli yerlerdir. **Kapsam:** Ürün ve güvenlik şartnamesi.  
**Referans demo:** `src/domain/parties.js`, `src/domain/tenants.js`, `src/ui/v-hq.js`, `src/ui/v-common.js`, `src/ui/v-dmc.js` ve `src/domain/*`, `src/ui/*`, `src/updates/*`. Demo davranışı ile bu metin çelişirse **ürün sahibi kararları ve mevcut bağlayıcı BED4BOOK kuralları** geçerlidir.

## S1.1 Üç panel ve görünürlük sınırları
1. **Operator / BED4BOOK:** Bütün DMC, alt acente, rezervasyon, finans ve sistem kayıtlarını, görev bazlı yetkilerle yönetir.
2. **DMC:** Sadece kendi tüzel kişiliği, kendi envanteri/kontratları, kendi rezervasyon ve cari kayıtları ile kendi alt acentelerini görür. Diğer DMC'ler, tedarikçi kimlikleri, operatör paneli ve üst platform organizasyonu hiçbir DMC ekranı, API cevabı, dışa aktarımı, hata metni, bildirim veya denetim kaydında ifşa edilmez.
3. **Alt acente:** Yalnızca yetkilendirildiği ürünlerde arama, kendi rezervasyonları, voucher/proforma, kendi cari bakiyesi ve hesap bilgilerini görür. Satıcı/sağlayıcı her yerde **BED4BOOK** olarak gösterilir.
4. Hiyerarşi yukarıya görünmezdir: her seviye yalnızca kendi kapsamını ve altındaki yetkili hesapları bilir. Operatörün tüm sistemi görebilmesi alt seviyeye gösterilmez. DMC'lerin başka DMC'ye erişimi yoktur.
5. Her nesne okuma, listeleme, mutasyon, arama, dosya indirme, rapor ve olay akışında tenant + sahiplik + rol denetimi sunucu tarafında uygulanır. Yabancı ID ile bulunmayan ID **aynı HTTP 404, aynı güvenli gövde ve aynı gözlenebilir davranışı** verir; ID varlığını doğrulayan yan kanal bulunmaz. Kullanıcı arayüzünde menü gizlemek tek başına güvenlik değildir.

**Kabul kriterleri:** Üç panelin ayrı yetki matrisi; hiçbir üst seviye veya yabancı tenant verisi sızmaz; alt acente voucher ve proformasında BED4BOOK satıcıdır.
**Test ID:** S1-001 panel kapsamı; S1-002 yabancı/kayıp ID eşdeğer 404; S1-003 liste/arama/rapor tenant izolasyonu; S1-004 voucher/proforma marka ve satıcı; S1-005 API/dosya/bildirim izolasyonu.

## S1.2 Operatör departmanları ve menü
Operatör menüsü aşağıdaki departmanlar altında gruplanır (27 Kasım 2026 kararlarıyla çelişen yerde **S1.30** geçerlidir); her ekranın görünürlüğü, eylemi ve veri kapsamı ayrı rol/izin denetimine tabidir:

| Departman | Alt modüller |
| --- | --- |
| **Product & Contracts** | Oteller, odalar, fiyat planları, kontratlar (form + Excel yükleme, yükleme istisna kuyruğu), allotment, sözleşme yönetimi |
| **Distribution & Pricing** | Pazar yeri dağıtımı, görünürlük kuralları, marjlar, para birimine göre fiyat zinciri, fiyat benchmark (aynı otel karşılaştırması, DMC bazında yetki — S1.13) |
| **Reservations** | Rezervasyonlar, **Support — vakalar ve SLA (S1.21)**, voucher, proforma, **Rebooking ve RateRelay** (tam otomatik; operatör DMC bazında açar/kapatır — S1.13) |
| **Operations** | Uçuş saatleriyle transferler (uçuş takibi uyarıları, S1.17 F4), turlar, rehberlik, misafir listeleri, servis tedarikçileri ve otomatik tedarikçi e-postaları (S1.9), hatırlatmalar |
| **Flight** | Uçuş sözleşmeleri ve net fare (charter blok / tarifeli), form + Excel yükleme ve yükleme agent'ı istisna kuyruğu, release ve iptal koşulları, satış / PNR / yolcu listesi, uçuş takibi, Flight analizleri (doluluk, satış hızı, koltuk başı kâr), **Rakip uçuş analizi** (ayrı eklenti ve anahtar) — S1.17; operatöre varsayılan açık, DMC'lere varsayılan kapalı |
| **Finance** | Ledger, bakiyeler, kredi limitleri ve onayları, faturalar, para birimleri ve **FX (TCMB, elle sabitleme — S1.9)**, Giderler içinde AI maliyeti (S1.19), iade / tazminat onayları (S1.21) |
| **Commercial** | **DMC Yönetimi** (açılış / onboarding, belgeler, iki imza, admin onayı, sözleşmeler ve versiyonları, panel askıya alma / geri açma, sözleşme bitiş takibi ve yenileme hatırlatması — S1.5, S1.21), lisanslar / paketler ve eklentiler (paket × modül matrisi — S1.7) (CRM, sorgu analizi, rakip analizi, AI asistan), sözleşmeler, Legal, **CRM — müşteri 360, satış hattı, otomatik takip, ilişki zaman çizelgesi, memnuniyet (S1.21)**, pazarlama / otel tanıtım anlaşmaları, duyurular |
| **HR** | Operatörün kendi İK ve şirket içi muhasebesi (personel, maaş, sosyal güvenlik, prim); DMC'ye yalnız operatör açarsa ve yalnız DMC'nin kendi şirketi için (S1.9, S1.3) |
| **Integrations** | Tedarikçi bağlantıları (giriş API, S4.2), API müşterileri (çıkış API: anahtar, limit, sandbox, ürün / markup — S4.3), **Otel eşleştirme kuyruğu** (GIATA / JP, şüpheli eşleşme, kriz akışı — S4.5), bağlantı izleme ve tedarikçi performansı, önbellek kuralları (S4.7), sorgu kayıtları (S4.6), kanal / XML durumu |

**Departmanlar dışında:** **Reports** ve **Management** bağımsız üst düzey menülerdir.
- **Reports:** satış ve kârlılık, acente kârlılığı ve müşteri 360 raporları, talep analizi (talep, kaçan talep, look-to-book — S4.6), tedarikçi performansı (S4.7), Flight analizleri ve yetkiliye rakip analizi (S1.17), hizmet raporları (vaka, SLA, memnuniyet — S1.21), AI maliyeti (S1.19).
- **Management:** kullanıcılar, departman yetki şablonları ve kullanıcı bazlı izinler, platform ayarları, marka/logo, **AI Merkezi** (agent'lar, onay kuyruğu, kişisel asistan atamaları ve kotaları, geliştirme talepleri / talep kutusu — S1.20, AI kullanım ve limitleri), audit log.
- **AI paneli** bir menü değil, her ekranda açılabilen ortak paneldir (S1.22).
- **Üst çubuk (her ekranda):** bildirim zili, tek global arama, My Work, kayıtlı filtreler (S1.11).
Menü ve departman yapısı 18 Kasım 2026'da güncellenmiştir; gerekçe ve doğrulanmış sektör karşılaştırması S1.22'dedir.

**Operations / Guiding:** Rehber listesi; rehberlerin turlara atanması; rehberlerin voucher üzerinden tur satışı; tur bazında voucher satışının Operations tarafından açılıp kapatılması. Kapalı turda yeni voucher satışı engellenir; önceki kayıtlar yetkili kullanıcıya izlenebilir kalır.

**Flight yetkisi:** Operator tek işlemle belirli DMC için Flight açıp kapatabilir; etkinleştirme sözleşmedeki Flight kapsamını ve diğer yetkileri aşamaz. Kapalıyken menü, işlem ve API erişimi kapalıdır; başka DMC etkilenmez.

**Kabul kriterleri:** Departmanlar ve bağımsız Reports/Management menüleri doğru; role göre ekran/eylem koruması; tur voucher satış anahtarı; Flight varsayılan kapalı ve DMC bazında açılabilir.
**Test ID:** S1-010 departman navigasyonu; S1-011 rol izinleri; S1-012 rehber ataması ve voucher satış kapısı; S1-013 Flight varsayılan/tek DMC aç-kapat.

### S1.2b Operatör personel yapısı ve departman yetkileri (owner kararı, 26 Kasım 2026)
Departmanlar yalnız menü grubu değildir; operatör personeli departmanlara bağlanır ve yetkisi departmandan gelir.
1. **Departman üyeliği:** Her operatör kullanıcısı bir veya birden fazla S1.2 departmanına (ve gerekirse Reports / Management'a) atanır. Owner bütün departmanlara erişir; diğer kullanıcılar yalnız atandığı departmanları görür. Personel için ayrı bir "Sistem yöneticisi" rolü yoktur: sistem yöneticisi owner'ın kendisidir (S1.30).
2. **Departman yetki şablonu:** Her departmanın modül bazında eylem şablonu vardır: görüntüle, oluştur, düzenle, onayla, dışa aktar (silme yetkisi ayrıca silme kuralına tabidir — S1.2a önerisi, PR #724). Şablonu Management → Kullanıcılar ve yetkiler ekranında owner / sistem yöneticisi düzenler.
3. **Kişiye özel izin:** Şablonun üstüne kullanıcı bazında ek izin verilebilir veya şablondaki bir izin kaldırılabilir; çakışmada **kaldırma kazanır**. Etkili izin = sözleşme kapsamı ∩ paket ∩ operatör anahtarı ∩ ((departman şablonu ∪ kişiye özel ek izinler) − kişiye özel kaldırmalar) (S1.7 yetki motoru). Kişiye özel ek izin şablonu genişletir, ama sözleşme kapsamını, paketi ve operatör anahtarını **aşamaz**.
4. **Sunucu tarafında denetim:** Yetkisiz departmanın ekranı menüde görünmez; API çağrısı reddedilir (yabancı kayıt için S1.1 eşdeğer 404 kuralı korunur). Menü gizlemek tek başına güvenlik değildir. Yetki her istekte okunur; oturumda önbelleklenmez.
5. **Denetim izi:** Departman ataması, şablon ve kişiye özel izin değişikliklerinin hepsi audit log'a yazılır (kim, ne zaman, önce / sonra). Management → **Audit log** ekranı operatör kapsamındaki kayıtları filtreyle gösterir.
6. **DMC paneli:** DMC yöneticisi kendi kullanıcıları için aynı modeli S1.3 departmanlarıyla kullanır; operatör yapısını göremez.

**Kabul kriterleri:** Departmana atanmamış operatör kullanıcısı o departmanın ekranını görmez ve API'sini kullanamaz; şablon ve kişiye özel izin birlikte doğru hesaplanır, kaldırma kazanır; her değişiklik audit'te; owner tam yetkili.
**Test ID:** S1-014 departman üyeliği menü ve API'de uygulanır; S1-016 şablon + kişiye özel izin hesabı (kaldırma kazanır); S1-017 yetki değişiklikleri audit'e yazılır ve Audit log ekranında görünür; S1-018 yetkisiz departman API çağrısı reddedilir, yabancı kayıt 404 eşdeğerliği korunur.

**B2B duyurular (owner kararı, 26 Kasım 2026; S1.2 Commercial → Duyurular):** Operatör (Commercial departmanı yetkisiyle) duyuru oluşturur: başlık, metin (dört dilde veya tek dil), hedef (tüm DMC'ler, seçili DMC'ler, tüm alt acenteler, seçili DMC'nin alt acenteleri), yayın ve bitiş zamanı, önem (bilgi / önemli). DMC kendi alt acentelerine aynı şekilde duyuru gönderebilir. Alıcı panelde duyuru kutusunu ve önemli duyuru şeridini görür; okundu bilgisi tutulur; isteğe bağlı e-posta kopyası gider. Duyuru başka DMC'nin kimliğini, net fiyatını veya tedarikçisini ifşa edemez (S1.1). Her duyuru audit'e yazılır.
**Test ID (duyuru):** S1-019 duyuru yalnız hedef kitleye görünür, okundu bilgisi tutulur, DMC yalnız kendi alt acentelerine gönderebilir.

## S1.3 DMC paneli
DMC ana menüsü:
- **Dashboard:** Kendi KPI'ları ve drill-down.
- **My Products:** Kendi otellerini, kontratlarını, fiyat ve allotment girişlerini, SPO/EB/stop-sale durumlarını yükleme/yönetme; kendi ürünlerini BED4BOOK pazar yerine açma. Başka DMC'nin envanteri görünmez.
- **Reservations:** Kendi rezervasyonları, satış ekranı ve yetkili işlem akışları.
- **Operations:** Kendi transfer/tur/rehber operasyonları; sözleşme ve paket kapsamında.
- **Finance:** Yalnızca kendi defteri/bakiyesi; kendi alt acentelerinin kredi limitleri, ödeme koşulları ve limit aşımı onayları.
- **My Sub-agencies:** Alt acente oluşturma, açma/kapatma, profil, her alt acentenin görebileceği ürünler, markup ve `can load products` anahtarı.
- **Management:** Kendi kullanıcıları, kendi marka ve alan adı, yalnızca kendi audit kayıtları.
- **Reports:** Yalnızca DMC kapsamındaki raporlar; operatör açarsa sorgu analizi eklentisi yalnız kendi verisiyle (S4-018).
- **Rebooking / RateRelay / fiyat benchmark:** Yalnız operatör DMC bazında açarsa; kurallar S1.13 (gelir payı, kimlik gizliliği).
- **CRM:** Yalnız operatör açarsa; yalnız kendi alt acenteleri için müşteri 360, satış hattı, otomatik takip, vakalar ve memnuniyet; e-postalar DMC'nin kendi posta ayarıyla gider (S1.21).
- **AI paneli ve kişisel asistanlar:** Operatörün verdiği kota ve kapsam içinde; DMC yöneticisi kendi kullanıcılarına açar (S1.20, S1.22).
- **HR:** Yalnızca operatör etkinleştirmişse, sadece DMC'nin kendi şirketi için.
- **Flight:** Ancak operatör etkinleştirmişse ve sözleşme/paket/rol kapsamı uygunsa görünür ve çalışır.

Operatör DMC oluşturur ve **kendi alt acentelerini de açabilir** (owner kararı, 26 Kasım 2026; S1.26): bu alt acentelerin ebeveyni BED4BOOK'tur ve onları yalnız operatör görür ve yönetir. Demo içindeki ebeveynsiz doğrudan `Satış hesapları` kaldırılır. Tek çocuk türü `alt acente`dir; ayrı `alt DMC` türü yoktur. `can load products` yalnızca ilgili alt acenteye ürün yükleme izni verir ve ebeveynin sözleşme/ürün kapsamını aşamaz. DMC kendi açtığı alt acenteleri yönetir; alt acente başka bir ebeveyne (başka DMC'ye veya operatöre) bağlanamaz ve ebeveyni sonradan değişmez. Alt acentenin görünür ürünleri DMC'nin izinli kapsamının alt kümesidir. DMC kendi marka/domain/e-posta kaynaklarını kullanabilir; BED4BOOK posta kutularını kullanamaz.

**Kabul kriterleri:** Tüm DMC menüleri sahiplik/kontrat/paket/rol ile filtrelenir; kendi ürününü pazar yerine açma mümkündür; alt acente ürün ve markup yetkisi yalnızca kendi ebeveynindedir.
**Test ID:** S1-020 DMC menüsü; S1-021 My Products sahipliği; S1-022 alt acente ürün/markup izolasyonu; S1-023 DMC rapor/finans kapsamı; S1-024 Flight kapısı.

## S1.4 Kredi zinciri ve rezervasyon onayı
- **Operator → DMC:** Operatör DMC kredi limiti, kullanılabilir bakiye, para birimi ve ödeme vadesini belirler.
- **DMC → kendi alt acenteleri:** DMC yalnızca kendi alt acenteleri için limit, ödeme koşulları ve onay yetkisini yönetir.
- **Operatör → kendi alt acenteleri (owner kararı, 26 Kasım 2026; S1.26):** Operatörün açtığı alt acentelerde ebeveyn BED4BOOK'tur; limit, ödeme koşulları ve limit aşımı onayı operatördedir.
- Limit içindeki rezervasyonlar diğer rezervasyon kurallarına tabidir; **limit aşımı hiçbir zaman otomatik onaylanmaz**. Limit aşan alt acente talebini **onu açan ebeveyn** (DMC'nin alt acentesi için DMC, operatörün açtığı alt acente için operatör — S1.26), limit aşan DMC talebini operatör onaylar veya reddeder.
- Onay bekleyen talep kesinleşmiş rezervasyon veya tahsil edilmiş işlem olarak gösterilemez; **onaydan önce ledger kaydı oluşturulmaz**. Ret halinde ledger etkisi sıfırdır. Onay sonrası muhasebe kaydı tekil/idempotent oluşturulur. Aynı onay iki kez işlenemez.
- Çoklu para biriminde limit karşılaştırması, geçerli FX kuru ve fiyat anlık görüntüsüyle deterministik yapılır; kur, zaman ve onaylayan audit'te saklanır. Limit kontrolü eşzamanlı taleplerde de aşılamaz.

**Kabul kriterleri:** İki seviyeli kredi sahipliği; limit aşımında doğru ebeveynin manuel onayı; onay öncesi ledger yok; ret ve tekrar denemeler güvenli.
**Test ID:** S1-030 operator→DMC limit; S1-031 DMC→alt acente limit; S1-032 aşımda manuel onay; S1-033 onay öncesi ledger sıfır; S1-034 ret/idempotency; S1-035 FX ve eşzamanlılık.

## S1.5 DMC onboarding ve sözleşme yaşam döngüsü
1. Operatör DMC'yi **firma adı, yönetici e-postası, paket** ile oluşturur; standart adres `firma.bed4book.com` olur. Hesap oluşturulması panel erişimi vermez. **Panel adresi (owner kararı, 26 Kasım 2026):** DMC'nin kendi alan adını kullanıp kullanmayacağını **DMC ile yapılan anlaşma belirler**. Sözleşmede "kendi alan adı" hakkı varsa operatör bu hakkı DMC kaydında açar; DMC kendi alan adını (ör. `b2b.firma.com`) bağlar ve paneli ile alt acenteleri o adresten çalışır. Hak yoksa veya alan adı henüz bağlanmamışsa panel standart `firma.bed4book.com` adresinden açılır. Hakkı yalnız operatör açar / kapatır; değişiklik audit'e yazılır. Alan adı doğrulanmadan (DNS kaydı + sahiplik) kendi adres etkinleşmez; askı (madde 7) her iki adresi de kapatır. E-posta kuralı değişmez: DMC kendi posta kaynaklarını kullanır (S1.3).
2. Sözleşme: başlangıç/bitiş süresi, hizmet kapsamı (**Hotel / Transfer / Flight / Tour**), izinli para birimleri, ek şartlar ve kredi zinciriyle uyumlu ödeme hükümleri.
3. İki imza: BED4BOOK yetkilisi imzalar; DMC yetkilisi sözleşmeyi **kendi seçtiği dilde okuyup kabul kutusunu işaretleyerek** imzalar. İmzacı, zaman ve kabul edilen sözleşme sürümü denetlenebilir.
4. Dört belge: **imzalı sözleşme, şirket bilgileri, vergi levhası, banka bilgileri**. Operatör her belgeyi ayrı ayrı onaylar veya **gerekçeyle** reddeder. Ret halinde yeniden yükleme ve yeniden değerlendirme gerekir.
5. Son operatör admin onayı gerekir. Panel **iki imza + dört onaylı belge + admin onayı** tamamlanana kadar **KAPALI** kalır. Başlangıç/bitiş tarihi, askı ve ebeveyn durumu ayrıca erişim kapısıdır.
6. Onay sonrası kapsam, para birimi ve süre yetkili operatörce **yeniden imza istemeden** güncellenebilir; değişiklikler operatör audit'inde izlenir. Sözleşme dışındaki hizmet ekranları açık olamaz.
7. **Tek tık suspend** DMC panelini ve tüm DMC adreslerini kapatır; çocuk hesaplara erişim de kapanır. Yeniden açma, diğer etkinlik/onay şartlarını baypas etmez.
8. Aynı akış **DMC → kendi alt hesapları** ve **operatör → kendi açtığı alt acenteler** (S1.26) için geçerlidir: ebeveyn taraf imzası, alt hesap imzası, dört belge onayı, ebeveyn admin onayı. Alt hesabın hizmetleri/para birimleri ebeveynin kapsamını aşamaz; ebeveyn kapanırsa alt hesap da kapanır.

**Kabul kriterleri:** Hiçbir eksik kapı ile panel açılmaz; belge reddi gerekçelidir; onay sonrası değişiklik yeniden imza gerektirmez; askı tüm adresleri/çocukları kapatır.
**Test ID:** S1-040 DMC oluşturma ve kapalı başlangıç; S1-041 sözleşme kapsam/dil/kabul; S1-042 iki imza; S1-043 dört belge ayrı onay/ret; S1-044 son admin kapısı; S1-045 onay sonrası güncelleme; S1-046 askı ve adresler; S1-047 alt hesap zinciri; S1-048 panel adresi: kendi alan adı hakkı yalnız sözleşmede varsa ve operatör açtıysa kullanılır, doğrulanmamış alan adı etkinleşmez, hak yoksa standart adres, askı iki adresi de kapatır.

## S1.6 Paket × modül matrisi
Operatör Management ekranında **satırlar modül, sütunlar paket, hücreler checkbox** olacak şekilde paket yetkilerini yönetir. Bir paketteki checkbox değişikliği **o pakete bağlı tüm DMC'lerde derhal** etkili olur; oturum yenilemesi veya yeniden imza beklenmez. Her ekran/endpoint için etkili izin = aktif sözleşme hizmeti ∩ paket modülü ∩ kullanıcı rol izni ∩ varsa operatörün DMC bazlı özel açma izni. Paket açılması sözleşme dışı hizmeti açamaz; paket kapatılması aktif oturumlarda da erişimi engeller. Flight özel açma varsayılan kapalıdır.

**Kabul kriterleri:** Paket matrisi yönetilebilir; değişiklik bütün ilgili DMC'lere anında yayılır; mevcut oturumlarda yetki yeniden değerlendirilir; sözleşme ve rol sınırı korunur.
**Test ID:** S1-050 matris CRUD; S1-051 paket çapında anlık etki; S1-052 kesişim yetkisi; S1-053 aktif oturum yetki iptali.

**Modül fiyatlandırma (owner kararı, 27 Kasım 2026):** Matristeki her modül için operatör panelinde **açık/kapalı** durumu, **fiyat tipi** (ücretsiz / sabit aylık / başarı payı / sabit aylık + başarı payı) ve **fiyat** paket ve DMC bazında saklanır; fiyatları owner belirler, uygulama kodunda sabit fiyat yoktur. Ücretsiz bir modülü satışa açmak kod değişikliği gerektirmez: owner panelden fiyat tipi ve fiyat girer. Değişiklikler denetim kaydına yazılır. Güncel kararlar:
| Modül | Satış durumu |
|---|---|
| AI hizmeti (S2) | Ücretli, isteğe bağlı (S2 A1) |
| Flight paketi, rakip uçuş analizi (S1.17) | Ücretli (Flight varsayılan kapalı; rakip analizi ayrı eklenti) |
| Sorgu analizi / benchmark (S4) | Ücretli eklenti |
| **Rebooking / RateRelay** | **Ücretli, varsayılan kapalı; fiyat tipi başarı payı (gerçekleşen tasarruf veya kârdan yüzde), owner isterse sabit aylık ücret eklenir** |
| **CRM (S1.21)** | **Şimdilik ücretsiz**; satışa açılması owner kararıyla panelden yapılır |
| **Transfer satışı ve transfer operasyon paneli (S1.27)** | **Şimdilik ücretsiz**; satışa açılması owner kararıyla panelden yapılır |
| **HR** | **Şimdilik ücretsiz**; satışa açılması owner kararıyla panelden yapılır |
| **Tur satışı ve tur operasyonu (S1.29)** | **Şimdilik ücretsiz**; satışa açılması owner kararıyla panelden yapılır |
| WhatsApp satış kanalı (S1.28, V2) | Ücretli modül; fiyat tipi ve fiyatı owner belirler; Meta mesaj ücretleri DMC'nin Meta hesabından |
| DMC'ye özel geliştirme (S1.20) | Ücretli, iş bazında owner fiyatı |
Başarı payı yalnız tamamlanmış ve doğrulanmış işlemden (eski rezervasyon iptal edilip yenisi teyit edildikten sonra) hesaplanır ve DMC defterine ayrı satır olarak yazılır.
**Test ID:** S1-054 her modül için fiyat tipi ve fiyat paket/DMC bazında saklanır, koddan sabit fiyat okunmaz, değişiklik denetime yazılır; S1-055 ücretsiz modül panelden fiyat girilerek kod değişmeden ücretliye çevrilir; S1-056 Rebooking/RateRelay başarı payı yalnız teyitli yeniden rezervasyonda, doğru yüzdeyle ve ayrı defter satırı olarak hesaplanır; başarısız veya geri alınan işlemde pay oluşmaz.

## S1.7 Demo düzeltmeleri ve destek modu
- **Marka:** Bütün kullanıcıya görünen metinlerde ve yeni adreslerde `book4me-ai.com` yerine `bed4book.com`. Standart DMC adresi `firma.bed4book.com`; çakışmalarda benzersiz slug. DMC'nin kendi domaini ve **kendi e-posta adresleri/sağlayıcısı** kullanılır; BED4BOOK mailbox, sender identity veya mail hesabı DMC'ye tahsis edilmez. Domain DNS/SSL ve askı kuralları bütün adresleri kapsar.
- **Kredi sözleşmesi:** Demo içindeki **“Platform kredi ile çalışmaz”** ve alt hesaplar için genel kredi yasağı metinleri kaldırılacak; sözleşme dili S1.4'teki operator→DMC→alt acente kredi/onay zincirini yansıtacak.
- **Support mode:** Operatörün DMC paneline destek amaçlı erişimi **yalnızca operatör audit'inde** tutulur. DMC ekranı, kendi audit'i, support log'u, bildirimleri, dışa aktarımları ve API cevaplarında destek oturumu veya operatör kimliği **hiçbir şekilde görünmez**. Operatörün destek yetkisi operatör tarafında denetlenir; destek erişimi tenant izolasyonunu gevşetmez.
- **Demo ile fark:** Demo dosyalarındaki eski marka, kredi yasağı, DMC tarafında supportLog görünümü veya platform posta adresine fallback bu şartnameye uygun değildir; bu PR bunları kodda değiştirmez.

**Kabul kriterleri:** Eski domain kullanıcıya gösterilmez; DMC maili bağımsızdır; kredi sözleşmesi tutarlıdır; support erişimi sadece operatör audit'inde görünür.
**Test ID:** S1-060 marka/domain; S1-061 DMC e-posta izolasyonu; S1-062 kredi sözleşmesi; S1-063 support audit görünmezliği; S1-064 askıda bütün domainler kapalı.

## S1.8 Değişmez ürün sahibi kuralları ve dil
BED4BOOK, DMC master firmalarıyla ve **operatörün kendi açtığı alt acentelerle** ticari ilişki kurar (owner kararı, 26 Kasım 2026; S1.26); başka bir DMC'nin alt acentesiyle doğrudan ilişki kurmaz. DMC hem satıcı hem alıcı olabilir. Pazar yeri envanteri BED4BOOK'a aittir; dağıtımı, görünürlük kurallarını ve marjı operatör belirler. Alıcı DMC veya alt acente **başka DMC'nin/tedarikçinin kimliğini, net maliyetini, marjını ya da platform ücretini** öğrenemez. Alıcıya görünen sağlayıcı ve **proforma satıcısı BED4BOOK**'tur. Alt acenteyi kim açtıysa (DMC veya operatör) o yönetir; DMC'nin açtığı alt acenteleri operatör, operatörün açtığı alt acenteleri DMC satışa açma, markup ve kredi için yönetemez. Her alt acente yalnızca izinli ürünleri görür. Sistem içi adlar, tablo/kolonlar, API, audit olayları ve şablonlar **İngilizce**; arayüz dili **kullanıcı profili → tarayıcı dili → İngilizce** önceliğiyle seçilir; **IP adresinden dil tespiti yapılmaz**. Desteklenen arayüz dilleri **TR/EN/AR/RU**; **sözleşmeler okuyucunun seçtiği dilde okunur**; acentenin **`document_language`** ayarı yalnızca **voucher ve proforma** belgelerine uygulanır. Bu ek, önceki bağlayıcı iş kurallarını yürürlükten kaldırmaz; çelişki uygulamadan önce ürün sahibi ve Claude incelemesinde çözülür.

**Kabul kriterleri:** Gizli kimlikler tüm yüzeylerde gizli; BED4BOOK satıcı kimliği sabit; İngilizce sistem dili ve dört UI dili korunur; önceki kurallar bozulmaz.
**Test ID:** S1-070 marketplace gizlilik; S1-071 proforma BED4BOOK; S1-072 kullanıcı profili → tarayıcı → İngilizce fallback, IP tespiti yok, sözleşmede okuyucunun seçtiği dil, voucher/proformada acente `document_language`; S1-073 regresyon.

## S1.9 Operasyon, uçuş ve finans ayrıntıları
**Operations:** Transfer ve güzergâhlarda uçuş varış/kalkış saatleri; turlar ve satılmış turların ek hizmetleri; rehber ürünleri alış/satış fiyatları, rehber listesi, tur ataması, voucher ile rehber satışı, tur bazında voucher satışını aç/kapat, rehber kasası, rehber/acente satış raporu, servis tedarikçilerine otomatik e-posta, giden e-postalar ve gelen bildirimler. Hatırlatmalar yalnızca e-posta ile gönderilir.

**Flight:** Ayrı departmanda net-fare bilet fiyat girişi, satış ve bilet yönetimi; DMC bazında operatör tarafından tek tıkla açılır, varsayılan kapalıdır.

**Finance:** Tahsilatlar, tek fatura, ön ödeme ve bakiye blokajı, DMC ödemeleri, komisyon faturası ve mahsup, bankalar/ekstreler, ödeme onayları, alacak yaşlandırması ve e-posta hatırlatmaları, finans raporu ve bütçe. Ülkeye göre hesap planı ve vergi/sosyal güvenlik oranları parametreyle tanımlanır; Türkiye varsayılandır. **HR** giderler, maaş, sosyal güvenlik ve primleri kapsar; varsayılan kapalı, operatör DMC bazında açar, DMC yalnız kendi şirketini görür.

**Tahsilat ve ödeme kaydı (owner kararı, 26 Kasım 2026):** Defter yalnız rezervasyon ve iptal kaydı değildir; gelen ve giden para da deftere yazılır. DMC kendi alt acentesinden yaptığı tahsilatı kendi defterine, operatör alıcı DMC'den tahsilatı ve satıcı DMC'ye ödemeyi operatör defterine kaydeder; bakiye buna göre düşer veya artar. Kayıtlar değiştirilemez ve silinemez; yanlış kayıt ters kayıtla düzeltilir. Açık bakiyeyi aşan tutar yalnız "ön ödeme / hesaba alacak" olarak işaretlenirse kabul edilir. Belirlenen eşiğin üstündeki operatör ödemesi owner onayı olmadan uygulanmaz (S1-189 kuralı). Her kayıt audit'e yazılır. DMC yalnız kendi defterine ve kendi alt acentelerine kayıt yapabilir.
**Test ID (tahsilat):** S1-104 alt acente tahsilatı bakiyeyi düşürür; S1-105 operatör tahsilatı ve DMC ödemesi operatör defterinde doğru; S1-106 kayıt değiştirilemez, ters kayıtla düzeltilir; S1-107 kapsam dışı kayıt reddedilir, eşik üstü ödeme owner onayı ister.

**Cari hesap ekstresi (owner kararı, 26 Kasım 2026):** Her taraf (alt acente, DMC, operatör defterindeki DMC) kendi cari ekstresini görür: tarih aralığında açılış bakiyesi, her rezervasyon / iptal / tahsilat / ödeme hareketi (tarih, belge / rezervasyon no, açıklama, borç, alacak, yürüyen bakiye) ve kapanış bakiyesi; para birimine göre ayrı. Ekstre PDF ve CSV olarak indirilir; belge dili `document_language` kuralını izler, satıcı BED4BOOK olarak görünür (S1.1). DMC yalnız kendi defterindeki taraflar için ekstre alır; alt acente yalnız kendi ekstresini görür; yabancı taraf 404 eşdeğerdir.
**Test ID (ekstre):** S1-108 ekstre hareketleri ve yürüyen bakiye defterle birebir tutar; S1-109 ekstre kapsamı (kendi / alt acente / yabancı 404) ve PDF/CSV çıktısı.

**Kartla ödeme (owner kararı, 26 Kasım 2026):** Sanal POS / kartla ödeme V1 kapsamında değildir; V1 kredi limiti ve havale / EFT ile çalışır. Kartla ödeme V1 sonrasında, önce kredi limiti olmayan acenteler için ön ödeme (bakiye yükleme) olarak eklenir; ödeme sağlayıcısı seçimi owner kararıdır.

**Döviz kurları (owner kararı, 18 Kasım 2026):** Kur kaynağı şimdilik **TCMB**dir. Kurlar AI ile değil, sistemin arka plan görevi ile saatte bir kontrol edilir; TCMB yeni kur yayımladığında (iş günleri) veritabanına yazılır, hafta sonu/tatilde son kur geçerli kalır. Sunucu kurları bellekte tutar; arama ve fiyatlama kuru her istekte veritabanından veya dış kaynaktan okumaz. Operatörün yetkili finans kullanıcısı bir para birimi için kuru elle sabitleyebilir (geçerlilik süresiyle); elle sabitleme audit'e yazılır ve otomatik kurdan önce gelir. Kaynağa ulaşılamazsa son geçerli kur kullanılır ve operatöre uyarı gider. Ani büyük kur değişimi yönetim asistanına uyarı olarak düşer.
**Test ID (kur):** S1-096 arka plan görevi TCMB kurunu yazar, kaynak hatasında son kur kalır ve uyarı üretilir; S1-097 arama/fiyatlama her istekte kur sorgusu yapmaz (bellekten okur); S1-098 elle sabitlenen kur otomatik kurdan önce uygulanır, süresi bitince otomatik kura döner, audit'e yazılır.

**Kabul kriterleri:** Operasyon alt fonksiyonları tam; otomatik tedarikçi e-postaları yetkili alıcılara gider; uçuş ve HR bağımsız DMC kapıları; finans modülleri ve ülke parametreleri uygulanabilir.
**Test ID:** S1-090 transfer/uçuş saatleri; S1-091 tur ve rehber voucher; S1-092 tedarikçi e-postaları; S1-093 net-fare Flight; S1-094 finans akışları; S1-095 HR ve ülke parametreleri.

## S1.10 Ticari oranlar ve ödeme koşulları
BED4BOOK hizmet bedeli **DMC bazında varsayılan %0**, BED4BOOK markup **DMC bazında varsayılan %0**; operatör her ikisini de geçerli herhangi bir değere değiştirebilir. Sözleşme oranları fiyat anlık görüntüsüne ve audit'e yansır. Operatörün DMC'ye ödeme varsayılanı **check-out tarihinden iki hafta sonraki ilk cuma**; her DMC sözleşmesinde ayrıca düzenlenebilir. Ön ödeme veya kredi modelinin seçimi iki kademeli kredi onay zincirini baypas edemez.

**Kabul kriterleri:** Sıfır varsayılanlar; DMC bazında bağımsız düzenleme; sözleşmeye özgü ödeme günü; limit üstü rezervasyonun ebeveyn onayı.
**Test ID:** S1-100 sıfır varsayılan; S1-101 DMC oran izolasyonu; S1-102 ödeme takvimi; S1-103 ledger/onay.

## S1.11 Ortak çalışma alanı ve müdahale yetkileri
Tüm panellerde bildirim zili, tek global arama, **My Work**, kayıtlı filtreler/raporlar, sütun seçimi, deep link ve ikinci ekran, tıklanabilir dashboard (detaya iniş, CSV, dönem karşılaştırması) bulunur; tüm sonuçlar tenant ve rol kapsamındadır. Tek rezervasyon ekranı misafirler, hizmet, fiyat, ödeme, iptal, belgeler, notlar ve geçmişi içerir. Rezervasyonu devralma, manuel fiyat düzeltme, ceza affı ve tedarikçi değiştirme **kullanıcı bazlı açık müdahale yetkileri** gerektirir ve audit'e kaydedilir; gizli tedarikçi kimliği DMC'ye açılmaz.

**Kabul kriterleri:** Ortak gezinme ve rezervasyon ekranı; yetkisiz müdahale reddi; rapor/CSV izolasyonu.
**Test ID:** S1-110 global arama ve bildirim; S1-111 My Work/filtreler; S1-112 booking tek ekran; S1-113 müdahale RBAC; S1-114 dashboard/CSV.

**Raporların ve listelerin indirilmesi (owner kararı, 26 Kasım 2026):** Her rapor ve her liste ekranı indirilebilir: rezervasyonlar, satış ve kârlılık, acente kârlılığı, talep analizi, tedarikçi performansı, hizmet raporları, AI maliyeti, defter, bakiyeler, cari ekstre, kredi limitleri, CRM satış hattı ve vakalar, audit log, sorgu kayıtları ve sonradan eklenen her rapor. Biçimler: **Excel (.xlsx) ve CSV** her listede; **PDF** raporlarda ve belgelerde. İndirme ekrandaki filtreleri, sıralamayı ve seçili sütunları aynen uygular; dosyada rapor adı, filtre özeti, oluşturma zamanı ve kullanıcı yazar. İndirme ekranla **aynı tenant ve rol kapsamındadır**; maskeleme kuralları (S1-121, S1-073) ve kimlik gizliliği (S1.1: alıcı dosyasında başka DMC / tedarikçi kimliği, net fiyat, marj veya platform ücreti yoktur) dosyada da geçerlidir. İndirme departman şablonundaki **dışa aktar** yetkisine bağlıdır (S1.2b) ve her indirme audit'e yazılır. Çok büyük dosyalar arka planda hazırlanır ve hazır olduğunda kullanıcıya bildirilir.
**Test ID (indirme):** S1-115 her rapor ve liste ekranında Excel/CSV (raporlarda PDF) indirme vardır ve ekrandaki filtreyle birebir aynı satırları verir; S1-116 indirme kapsamı ve maskeleme ekranla aynıdır (yabancı tenant satırı, gizli kimlik, net fiyat veya marj dosyada yoktur); S1-117 dışa aktar yetkisi olmayan kullanıcı indiremez ve her indirme audit'e yazılır.
**Asistandan rapor dosyası (owner kararı, 26 Kasım 2026):** Kullanıcı ATLAS'tan (ve kendi yetkisi içindeki kişisel asistanından, S1.20) bir raporu istediğinde asistan raporu **PDF veya Excel (.xlsx)** dosyası olarak verir; kullanıcı biçimi söyler, söylemezse asistan sorar. Örnek: "geçen ayın satış raporunu Excel olarak ver", "bu haftanın girişlerini PDF yap". Asistan dosyayı yeni bir yolla değil, **aynı indirme katmanıyla** üretir: aynı rapor tanımları, aynı filtreler, aynı tenant / rol kapsamı, maskeleme ve kimlik gizliliği, aynı **dışa aktar** yetkisi ve audit kaydı (S1-115..117). Sohbette dosya bir indirme kartı olarak görünür (rapor adı, filtre özeti, biçim, satır sayısı, oluşturma zamanı); bağlantı yalnız isteyen kullanıcıya açıktır ve süreli olur. Yetkisi olmayan rapor istenirse asistan dosya üretmez, nedenini söyler. Asistan dosyada veri uydurmaz; rapor boşsa bunu söyler. Bu bir okuma işlemidir: onay gerektirmez, hiçbir kaydı değiştirmez (S2 okuma + öneri modu).
**Test ID:** S1-118 ATLAS istenen raporu PDF ve Excel olarak verir; dosya aynı filtreyle ekrandaki indirmeyle birebir aynı satırları içerir, audit'e yazılır; S1-119 yetkisi olmayan kullanıcı veya yabancı tenant için dosya üretilmez (ret nedeni sohbette), bağlantı başka kullanıcıya açılmaz ve süresi dolunca çalışmaz.

## S1.12 Güvenlik, gizlilik ve üretim
KVKK/GDPR için misafir verisine **veri kategorisi ve ülkeye göre tanımlanabilir saklama süreleri**, süre sonunda silme veya geri döndürülemez anonimleştirme, listelerde ve exportlarda alan bazlı maskeleme uygulanır; hukuki saklama yükümlülükleri ayrıca korunur. **Varsayılan misafir kimlik verisi saklama süresi check-out'tan itibaren 48 aydır** (1461 gün; sahip kararı 25.11.2026); süre sonunda misafir kimlik alanları geri döndürülemez biçimde anonimleştirilir, ülke bazlı kural varsayılanın yerine geçebilir, muhasebe kayıtları (ledger, proforma) bu süreden etkilenmez. **İki adımlı doğrulama (2FA) her kullanıcı için zorunludur** (operatör, DMC ve alt acente kullanıcılarının hepsi; owner kararı, 26 Kasım 2026; önceki kural yalnız operatör ve DMC adminleriydi). Yöntem: uygulama tabanlı **TOTP** veya **e-posta OTP** (aşağıda). Şifre sıfırlama yalnız yetkili admin üzerinden: operatör → DMC admini; DMC admini → kendi kullanıcıları; bu aşamada e-posta reset akışı yoktur. Her panel kendi kapsamına göre audit ekranı görür; support oturumları yalnız operatör audit'inde görünür. Üretim veritabanında **PITR ve günlük/haftalık yedekleme** ile geri yükleme doğrulaması zorunludur. Oturum **1 saat hareketsizlikte** sonlanır; aktif kullanıcı sayfa yenilemesinde çıkış yapmaz.

**Kabul kriterleri:** KVKK/GDPR saklama/maskeleme (varsayılan 48 ay: 1460. günde veri durur, 1462. günde anonimleşir); TOTP; hiyerarşik admin reset; audit izolasyonu; PITR ve yedek geri yükleme; 1 saat idle logout.
**E-posta ile tek kullanımlık kod (OTP) (owner kararı, 26 Kasım 2026):** Uygulama tabanlı TOTP'ye ek olarak ikinci doğrulama yöntemi **e-posta OTP**'dir. Kullanıcı 2FA yöntemini seçer: doğrulama uygulaması (TOTP) veya e-posta kodu; her kullanıcı için zorunlu 2FA ikisinden biriyle karşılanır; yöntem seçmemiş kullanıcı ilk girişte varsayılan olarak e-posta OTP ile doğrulanır ve ardından yöntemini seçer. Kural: 6 haneli kod, **10 dakika** geçerli, **tek kullanımlık**; en fazla 5 hatalı deneme, sonra kod geçersiz olur; yeni kod isteme 60 saniyede bir ve saatte en fazla 5 kez; kod veritabanında yalnız özet (hash) olarak tutulur, log'a ve API cevabına yazılmaz. E-posta kullanıcının arayüz dilinde gider (TR/EN/AR/RU), DMC kullanıcısı için DMC'nin kendi posta ayarı kullanılır (S1.21 kuralıyla). Gönderim, başarılı / başarısız doğrulama ve yöntem değişikliği audit'e yazılır. Kurtarma kodları her iki yöntemde geçerlidir; yöntemi yalnız kullanıcı (mevcut 2FA ile doğrulanmışken) veya yetkili admin sıfırlar. **72 saat cihaz güveni (owner kararı, 26 Kasım 2026):** İkinci adım başarıyla geçildikten sonra **aynı cihaz ve tarayıcıda 72 saat** boyunca yeni girişlerde ikinci adım tekrar istenmez; şifre her girişte istenir ve 1 saatlik hareketsizlik kuralı aynen geçerlidir. Güven bilgisi kullanıcıya ve cihaza bağlı, imzalı, `HttpOnly` / `Secure` bir çerezle tutulur; başka kullanıcıya veya cihaza geçmez. Şifre değişikliği, 2FA yöntemi değişikliği, "tüm oturumlardan çık", admin sıfırlaması, kullanıcı veya acentenin pasifleştirilmesi / askıya alınması bütün cihaz güvenlerini hemen geçersiz kılar. Kullanıcı Hesap → Güvenlik ekranında güvenilen cihazları görür ve kaldırabilir. Güven verme ve kaldırma audit'e yazılır.

**Test ID:** S1-120 retention/anonimleştirme; S1-121 maskeleme; S1-122 TOTP; S1-123 reset yetkisi; S1-124 audit; S1-125 PITR/backup; S1-126 oturum. S1-127 e-posta OTP: 10 dakika, tek kullanım, 5 deneme ve yeniden gönderme sınırı, kod yalnız hash olarak saklanır; S1-128 her rol (operatör, DMC, alt acente) için 2FA zorunludur ve TOTP veya e-posta OTP ile karşılanır; 2FA'sız giriş reddedilir, S1-129 ikinci adımdan sonra aynı cihazda 72 saat ikinci adım istenmez, 72 saat sonunda veya şifre / yöntem değişikliği, tüm oturumlardan çıkış, admin sıfırlaması ve askıya almada yeniden istenir; güven başka cihaz veya kullanıcıya geçmez, yöntem değişikliği ve doğrulamalar audit'e yazılır.

## S1.13 Rebooking ve RateRelay (11 Kasım 2026 kesin kararları)
Bu modüllerde **demo `u002e` referans değildir**; ana kaynak `docs/BED4BOOK_Rebooking_RateRelay_Teknik_Sartname.md` ve bu bölümün kesin kararlarıdır.
- RateRelay teklifinin kazanabilmesi için güncel maliyete göre **en az 10 USD veya kur eşdeğeri net avantaj** gerekir. Yeni teklif mevcut en iyi geçerli tekliften **en az 10 USD eşdeğeri daha iyi** olmalıdır; eşit teklifler kabul edilmez. Verilmiş teklif geri çekilemez/değiştirilemez; yalnız operatör müdahale edebilir.
- Katılımcı kaynak acenteyi, mevcut tedarikçiyi, diğer DMC'leri, teklifleri, teklif sayısını veya sıralamayı göremez. Gizlilik API, UI, export, bildirim ve audit yüzeylerinde korunur.
- Rebooking geliri operatöre aittir; **DMC tarafından kullanılan Rebooking** gelirinde DMC ve operatör **%50/%50** paylaşır; **operatörün kendi yaptığı işlemde %100 operatör** payıdır.
- Alıcı için satış fiyatı, rezervasyon numarası ve voucher **değişmez**.
- **Sonraki faz fiyat benchmark:** Sadece aynı otel karşılaştırılır (ör. Rixos–Rixos), operatör marjı dahil edilir. Yetki verilmiş DMC yalnız **kendi sırasını ve en iyi fiyatı** görür, anlık yüzde indirim sunabilir; rakip kimlikleri ve teklif detayları açılmaz. Operatör DMC bazında etkinleştirir.
- Mevcut kurallar: fiyat değişikliği **en geç 1 saat içinde canlıya yansır**; aynı otel rezervasyonları otomatik gruplanır; hatırlatmalar **yalnız e-posta** ile gönderilir.

**Kabul kriterleri:** 10 USD eşikleri; teklif değişmezliği; kimlik gizliliği; gelir dağıtımı; alıcı kayıtlarının sabitliği; sonraki faz benchmark kapısı; fiyat canlılığı ve aynı otel gruplama.
**Test ID:** S1-130 teklif eşikleri; S1-131 immutable bid; S1-132 anonimlik; S1-133 gelir payı; S1-134 alıcı sabitliği; S1-135 benchmark yetkisi; S1-136 fiyat 1 saat; S1-137 aynı otel grubu; S1-138 e-posta hatırlatma.

## S1.14 Sonraki faz ve teslim
PDF/fotoğraf kontrat okuma (OCR) **v1 kapsamı dışındadır**, sonraki faza aittir.

**Kabul kriterleri:** OCR v1 kapsamına alınmaz; Rebooking ana şartnamesinin açık kararları bu PR'da güncellenir; yalnız doküman değişir.
**Test ID:** S1-140 OCR kapsam dışı; S1-141 RateRelay şartname uyumu; S1-142 docs-only PR.

## S1.15 Doğrulama ve teslim sınırı
Bu görev **yalnızca bu ek Markdown dosyasını ve mevcut Rebooking/RateRelay şartnamesinin açık kararlar bölümünü** günceller; kod, migration, test, CI workflow, konfigürasyon veya canlı ortam değişmez. S1-001…S1-073 kimlikleri, sonraki implementasyon PR'larında otomatik test/manuel kabul senaryolarına bağlanacak gereksinim ID'leridir; bu doküman PR'ında çalıştırılmış test iddiası değildir. Claude, demo ile farkları, mevcut şartname uyumunu ve tenant/credit/onboarding köşe durumlarını inceleyip yorumlayacaktır. PR **draft** kalır; merge ve deploy yapılmaz.

**Kabul kriterleri:** Yalnızca iki doküman; taslak PR; Claude incelemesi; Issue #60 üzerinde `VERIFY S1 | PR=...` bildirimi.
**Test ID:** S1-080 docs-only diff; S1-081 draft PR; S1-082 Issue #60 doğrulama bildirimi.


## S1.16 Paketler arama motoru — 16 Kasım karar kaydı, 18 Kasım kararlarıyla tamamlandı
**Kararlaştırılan arayüz:** Üst sekmeler **Oteller | Uçuşlar | Paketler | Transfer | Turlar** (sıra owner kararı, 26 Kasım 2026; önceki sıra Oteller | Paketler | Transfer | Turlar | Uçuşlar idi; Oteller varsayılan sekmedir, Uçuşlar yalnız Flight açık hesaplarda görünür); seçilen sekmeye göre aranan ürün değişir, tek satırlık arama kartının görsel dili ve yerleşimi korunur. Paketler sekmesinde üstte seçili uçuş şeridi (uçuş numarası, gidiş/dönüş tarih-saatleri, havalimanı, yolcu sayısı ve “Uçuşu değiştir”) bulunur. Altındaki tek satır arama kartı: Bölge/Otel, Giriş–Çıkış (seçili uçuş tarihleriyle ön dolu; gece sayısı), Misafirler & Oda, Milliyet, Konsept, Para Birimi ve Ara. **Onaylı referans tasarım (owner, 18 Kasım 2026):** `docs/ui-reference/paketler-arama-v1/` (README'deki bağlayıcı kurallar dahil: başlık www.bed4book.com ile birebir aynı, kaydırınca 72 px ince başlık). Referans yeniden çizilmez.
**Kararlar (owner, 18 Kasım 2026):** Paket seçilen uçuşla başlar; otel tarihleri uçuştan ön dolar; transfer seçilir; acente tek paket fiyatı görür. Uçuş değişikliği veya uçuş iptalinde sistem otomatik değişiklik yapmaz: müdahale ve tüm inisiyatif satan şirkettedir, aralarındaki anlaşmaya bağlıdır. Paket iptalinde varsayılan **tam no-show** uygulanır; koşulu her zaman fiyatı yükleyen belirler (S1.17).
**Test ID:** S1-160 sekme/arama alanları; S1-161 uçuş seçilince otel tarihlerinin ön dolması ve tek paket fiyatı; S1-162 uçuş değişikliği/iptalinde otomatik değişiklik olmaması ve paket iptal koşulunun yükleyenin koşuluyla uygulanması.
**Paket yolcu–oda eşleşmesi (owner kararı, 18 Kasım 2026):** Paket rezervasyonu için seçili uçuştaki yolcu sayısı, seçilen odalara yerleştirilen toplam misafir sayısıyla **tam olarak eşleşmelidir**. Eksik yerleşimde ekran yerleştirilmeyen yolcu sayısını açıkça gösterir ve rezervasyonu devre dışı bırakır. Fazla yerleşim reddedilir ve açıklayıcı hata mesajı gösterilir. Eşleşme sağlanmadan rezervasyon yapılamaz. Bu kural S1-161/S1-162 paket arka uç çalışmasıyla birlikte uygulanır; yalnız arayüz taslağı kapsamına girmez.
**Test ID S1-163:** Uçuş 5 yolcu, odalar 4 misafir → “1 yolcu yerleştirilmedi” ve rezervasyon kapalı; uçuş 5 yolcu, odalar 5 misafir → rezervasyon (diğer satış koşulları sağlanıyorsa) açık; uçuş 5 yolcu, odalar 6 misafir → işlem reddedilir ve hata mesajı gösterilir.


## S1.17 Flight paketi — uçuş sözleşmesi, net fare, satış ve analiz (owner kararı, 18 Kasım 2026)
**Kapsam:** Flight tek ve satılabilir bir pakettir; operatöre aittir, DMC bazında operatör tarafından tek tıkla açılır, varsayılanı kapalıdır (S1.1, S1.9). Uçuşlar şimdilik manuel yüklenir; mantık otel yüklemesiyle aynıdır: sözleşme yüklenir, uçuşlar sözleşmeden tanımlanır. Charter ve tarifeli uçuşların ikisi de desteklenir. Çıkış API'si bu paketin parçası değildir; ayrı şartname olarak yazılır, veri modeli ona hazır kurulur.

**Modüller:**
- **F1 Uçuş sözleşmesi ve net fare:** Charter blok (allotment) ve tarifeli net fare ayrı tutulur. Alanlar: uçuş no, rota, tarih-saat, uçak tipi ve kapasite, bagaj kg, sınıf, net fiyat, para birimi, release ve iptal koşulları. Giriş formla ve Excel'le yapılır; önce tek standart Excel şablonu, yeni formatlar geldikçe eklenir.
- **F2 Yükleme agent'ı:** Excel'i sistemin kendi kodu okur. Agent yalnız istisnalarda devreye girer (tanınmayan format, eksik alan, şüpheli fiyat) ve kullanıcı onayı ister. Hatalı satır yayına çıkmaz.
- **F3 Satış ve paket:** Net fare'e operatör/DMC markup zinciri eklenir (varsayılan %0). Bilet, PNR ve yolcu listesi yönetilir. Paket bağlantısı S1.16'dadır.
- **F4 Uçuş takibi:** Rötar veya saat değişikliğinde transfer saati güncellenir; şoför, rehber, acente ve otele bildirim gider. Dış uçuş veri API'si gerektirir; satış başladıktan sonraki fazdadır.
- **F5 Kendi analizimiz:** Uçuş bazında doluluk (satılan / blok), satış hızı, koltuk başı kâr, rotasyon ve uçak tipi kârlılığı. Yönetim asistanına öneri üretir.
- **F6 Rakip uçuş analizi (ayrı ücretli eklenti, ayrı anahtar):** Agent'a verilen kullanıcı adı ve şifreyle rakip ekranlarından fiyat ve boş koltuk toplanır. Ekran: rota rekabeti (kim, kaç sefer, uçak tipi), fiyat zaman çizelgesi bizim fiyatla yan yana, tahmini doluluk, sefer değişikliği uyarısı. Kimlik bilgileri şifreli kasada tutulur; operatör DMC şifresini görmez; her kullanım audit'e yazılır. Hukuki taraf owner'dadır.

**Kararlar (owner, 18 Kasım 2026):**
- **Temel ilke: koşulları her zaman fiyatı yükleyen belirler.**
- Operatör ana sağlayıcıdır. DMC yalnız operatör izin verirse uçuş yükler ve **BED4BOOK pazarı için fiyat vermek zorundadır**; fiyatsız blok kaydedilmez. Kimlikler gizli kalır.
- Release: sözleşmedeki release koşulları aynen uygulanır; yükleyen kullanıcı release'leri sonradan yeniden düzenleyebilir.
- İptal koşulu yükleyen tarafından seçilir: tam no-show (iadesiz), iptal edilebilir veya kısmen iptal edilebilir.
- Uçak değişikliği / uçuş iptali: müdahale ve tüm inisiyatif satan şirkettedir; sistem otomatik değişiklik yapmaz.
- Etkili izin = sözleşmedeki Flight kapsamı ∩ paket matrisi ∩ DMC anahtarı ∩ rol (S1.7). F1–F5 Flight paketiyle, F6 ayrı anahtarla açılır.

**Test ID:** S1-150 uçuş sözleşmesi form girişi, zorunlu alan eksikse 400 ve hiçbir şey yazılmaz; S1-151 Excel yükleme, geçerli satırlar yüklenir, hatalı satırlar listelenir ve yayına çıkmaz; S1-152 charter blok ve tarifeli net fare ayrımı, blok aşımı reddedilir; S1-153 Flight kapalı DMC menü/işlem/API'ye erişemez, başka DMC'nin uçuşu yok gibi 404 döner; S1-154 DMC yüklemesinde pazar fiyatı zorunlu; S1-155 net fare + markup zinciri (varsayılan %0); S1-156 release ve iptal tipi yükleyenin koşuluyla uygulanır, release düzenlenebilir; S1-157 uçuş saati değişince transfer saati güncellenir ve bildirim gider; S1-158 doluluk ve satış hızı raporu satışlarla tutarlı; S1-159 F6 anahtarı kapalı DMC ekranı göremez, kimlik bilgileri şifreli ve her kullanım audit'te.

## S1.18 Yönetim asistanı (owner kararları, 16 Kasım 2026)
**Kapsam:** Operatörün şirketi yönetmesi için sistem içi AI yönetim asistanı (arama motoru için değil). Artıları ve eksileri raporlar, neyin düzeltilmesi gerektiğini söyler. Uygulama içi yönetim sohbeti ve e-posta (agent function adresleri) aynı anda çalışır (17 Kasım). Mevcut onay kapıları, rol/tenant izolasyonu ve audit kuralları aynen geçerlidir; AI paneli kuralları S1.22'dedir.
**Kararlar:**
- Yanlış veya zarar ettiren bir işlemde asistan uyarır ("burada zarar edeceksiniz"); işlem yalnız owner zararı kabul edip onaylarsa ilerler. Zarar ettiren her işlem veya rezervasyon **owner'ın kendi onayına** düşer (back office değil).
- Kontenjan (allotment) veya kredi kritik seviyeye düştüğünde asistan her zaman uyarır. Uyarılar hem panelde hem e-postayla gider.
- Asistan owner'a yalnız önemli gördüğü şeyleri gönderir, her şeyi değil (12 Kasım).
- Şimdilik AI bütçe tavanı yoktur: önce sistemin gerçek aylık AI maliyeti ölçülür ve Giderler'de gösterilir (S1.19), sonra optimize edilir.
- Asistan owner onayı olmadan canlıya çıkış veya finansal işlem yapamaz.
**Test ID:** S1-204 zarar ettiren işlem uyarı üretir ve owner onayı olmadan uygulanmaz (back office onayı yetmez); S1-205 kontenjan / kredi kritik eşiğinde panel + e-posta uyarısı gider; S1-206 asistan canlıya çıkış veya finansal işlemi onaysız yapamaz; S1-207 yönetim sohbeti ve e-posta kanalı aynı kayıt üzerinde tutarlı çalışır, audit'e yazılır.

## S1.19 Giderler içinde AI maliyeti (owner kararları, 16 ve 18 Kasım 2026)
**Karar:** AI kullanımı maliyetleri Giderler bölümünde ayrı bir kalem olarak izlenir. Mevcut AI politikası gereği ücretsiz modeller ve BYOK yoktur; model fiyatlarını operatör belirler; yönlendirme DMC'nin izin verdiği azami seviyeyi aşamaz, limit aşıldığında işlem kapalı başarısız olur; kullanım ve maliyet ledger'a ölçülerek yazılır.
**Karar (18 Kasım 2026):** AI maliyeti **sadece ve sadece operatörde** görünür ve operatörün Giderler kalemine yazılır; DMC'ler arasında maliyet dağıtımı yapılmaz. AI hizmetini kullanmak isteyen DMC, operatörün belirlediği paketi alır ve operatör DMC'ye **paket ücretini fatura eder**. DMC hiçbir ekranda, raporda, API'de veya faturada AI maliyetini, model fiyatını veya operatörün marjını görmez. Muhasebe dönemi ve kur dönüşümü operatörün finans ayarlarını (S1.9 FX) izler.
**Test ID:** S1-216 AI kullanımı ve maliyeti ölçülerek ledger'a yazılır; S1-217 maliyet yalnız operatörün Giderler görünümünde; DMC hiçbir yüzeyde maliyet / model fiyatı / marj görmez; S1-218 DMC'ye yalnız paket ücreti faturalanır; S1-219 DMC'nin izin verdiği azami model seviyesi aşılamaz, limit aşımında işlem kapalı başarısız olur.

**S1.16, S1.17, S1.18 ve S1.19 owner kararlarıyla kesinleşmiştir.** Sahibi tarafından karara bağlanmamış alanlar kodlanmaz. Bu PR yalnız doküman değiştirir.

## S1.20 Kişisel AI asistanı (owner kararı, 18 Kasım 2026)
**Kapsam:** Her kullanıcıya kendine ait bir AI asistanı tanımlanabilir. Asistan yalnız kullanıcının kendi işiyle ilgili bölümlerde analiz yapar ve kullanıcının verdiği görevleri yürütür.
**Kurallar:**
- **Asistan kullanıcının yetkisini asla aşamaz.** Kullanıcı adına çalışır ve her istekte aynı yetki motorundan geçer (sözleşme ∩ paket ∩ rol/departman ∩ kullanıcı izni ∩ operatör anahtarı, S1.7). Kullanıcının göremediği ekranı, kaydı ve veriyi asistan da göremez.
- Asistana kullanıcının yetkisinin tamamı değil, bir alt kümesi verilebilir: yalnız okuma/analiz, okuma + taslak, okuma + onaylı işlem.
- **Kim tanımlar:** Operatörün yetkili kişisi operatör kullanıcıları için asistanı açar ve kapatır. DMC yöneticisi kendi operasyonunu yönetir: operatörün o DMC'ye açtığı kapsam ve kota içinde kendi kullanıcılarına asistan açar ve kapatır. DMC kotayı ve kapsamı aşamaz.
- **Fiyatlandırma operatöre aittir.** Asistan hizmetinin DMC'ye satış fiyatını ve kotasını operatör belirler (S2 AI hizmeti fiyat politikası; ücretsiz model ve BYOK yok).
- **Kayıt değiştiren işlemler:** Asistan hazırlar, kullanıcı onaylar. Zarar ettiren işlem owner onayına düşer (yönetim asistanı kararı, 16 Kasım).
- Her asistan işlemi audit'e "asistan üzerinden, kullanıcı X adına" olarak yazılır. Kullanıcı başına AI maliyeti ölçülür ve Giderler'de görünür (S1.19).
- Tenant ve kullanıcı izolasyonu: Asistan başka kullanıcının konuşmasını, verisini veya asistanını göremez; başka DMC'nin kaydı "yok" gibi 404 döner.
- **Mevcut araçlar / yeni yetenek ayrımı:** Asistan yalnız sistemin mevcut fonksiyonlarını (okuma, rapor, arama, taslak, onaylı işlem) birleştirerek çalışır. Şartnamede ayrı madde olarak yazılmamış olsa da mevcut verilerle ve kullanıcının yetkisi içinde yapılabilen analiz veya işlemi yapar. Asistan kod yazmaz, yeni alan, ekran, işlem veya veri bağlantısı oluşturmaz.
- **Geliştirme talebi akışı (talep kutusu):** Yeni bir yetenek gerekiyorsa asistan kullanıcıya bunun sistemde olmadığını söyler ve bir geliştirme talebi oluşturur (ne istendiği, kim istedi, neden, hangi modül). Talep operatörün yetkili kişisine karar için düşer; DMC kullanıcılarının talepleri de operatöre gider. Onaylanan talep önce şartnameye docs PR ile girer (R1), sonra yazılımcı agent'a test ID'li görev olarak verilir. Kullanıcının asistanı yazılımcı agent'a doğrudan iş veremez. Reddedilen talep gerekçesiyle kapanır ve kullanıcıya bildirilir. Operatör talepleri modül, sıklık ve talep eden bazında raporlayabilir.
**Geliştirme talebi akışı — güncelleme (owner kararı, 26 Kasım 2026):** Talepler (kullanıcıların asistanlarından, departman agent'larından ve yazılımcı / teknik agent'tan gelenler) önce **ATLAS**'a gider. ATLAS talebi özetler, benzer / tekrarlanan talepleri birleştirir ve sınıflar: **(a) platformun genel yararına** veya **(b) bir DMC'ye özel**. ATLAS talebi **teknik lidere (Claude)** iletir (GitHub'da `dev-request` etiketli kayıt; talep edenin kişisel verisi ve DMC'nin ticari verisi kayda yazılmaz, yalnız talep özeti, modül, sınıf ve talep sayısı). Teknik lider değerlendirir:
- **(a) Platform yararına ve gerekli:** teknik lider talebi sıraya alır (şartname satırı docs PR ile, sonra test ID'li görev); **ücretsizdir**. Gerekliliği belirsizse owner'a sorar ve birlikte görüşülür; gerekli değilse gerekçesiyle owner'a bildirir.
- **(b) DMC'ye özel:** **son onay owner'dadır.** Teknik lider kapsam ve iş büyüklüğü notunu owner'a sunar; owner onaylarsa geliştirme o DMC'ye **ücretli** yapılır (fiyatı owner belirler, S2 fiyat politikası); onaylamazsa gerekçesiyle kapanır.
- Talebi açan kullanıcı her aşamayı görür (alındı → değerlendiriliyor → sıraya alındı / owner onayı bekliyor / teklif / reddedildi → tamamlandı). Hiçbir agent talebi kendisi kodlamaz veya yazılımcıya doğrudan iş veremez; tek yol bu akıştır.
**Test ID (akış):** S1-178 talep ATLAS'tan geçer, sınıfı (platform / DMC'ye özel) ve özeti kaydedilir, tekrar eden talep birleşir; S1-179 DMC'ye özel talep owner onayı olmadan sıraya giremez, onayda fiyat kaydı zorunludur; platform talebi ücretsiz kaydedilir; talep eden durumu görür ve teknik lidere giden kayıtta kişisel / ticari veri yoktur.
**Test ID:** S1-170 asistan yalnız kullanıcının etkili yetkisi içindeki ekran/kayda erişir; S1-171 asistan kapsamı kullanıcının alt kümesi olarak sınırlanır (okuma-only asistan yazamaz); S1-172 yalnız operatör yetkilisi operatör kullanıcılarına asistan açar/kapatır; S1-173 DMC yöneticisi yalnız kendi kullanıcılarına ve operatörün verdiği kota/kapsam içinde asistan açar, aşım reddedilir; S1-174 kayıt değiştiren işlem kullanıcı onayı olmadan uygulanmaz, zarar ettiren işlem owner onayına düşer; S1-175 her asistan işlemi audit'te asistan + kullanıcı ile görünür ve maliyet kullanıcı başına ölçülür; S1-176 başka kullanıcının/DMC'nin verisi ve konuşmaları asistana kapalı (404); S1-177 yeni yetenek gerektiren istekte asistan kod/işlem üretmez, geliştirme talebi açar; talep yalnız operatör kararıyla ilerler, asistan yazılımcı agent'a doğrudan görev veremez, karar kullanıcıya bildirilir.

## S1.21 CRM — satış, hizmet ve ilişki yönetimi, sistem denetiminde (owner kararı, 18 Kasım 2026)
**V1 kapsamı (owner kararı, 25 Kasım 2026):** CRM ilk ticari sürümde (V1) yer alır; önce arayüz (Commercial → CRM: satış hattı, hatırlatma kuralları), sunucusu olmayan bölümler (müşteri 360, vakalar, memnuniyet) sunucu uçları gelene kadar "yakında" olarak gösterilir.
**Kapsam:** CRM ayrı bir dış ürün değil, sistemin içinde bir modüldür (Commercial departmanındaki CRM menüsü; vakalar Reservations → Support altında; raporlar Reports'ta). Mevcut veriler (rezervasyon, cari/ledger, kredi, sorgu kayıtları S4.6, e-posta altyapısı) kullanılır, kopyalanmaz. **Denetim bir kişide değil sistemdedir:** izleme, atama, yükseltme, hatırlatma ve raporlama otomatik ve 7/24 çalışır; owner ve yetkililer her an canlı panelden görür, müdahale eder ve işi kendisi çözebilir.

**Değişmez kurallar (S1.8 ile uyumlu):**
- Operatör CRM'inde müşteri hesapları DMC'ler ve operatörün kendi açtığı alt acentelerdir (S1.26); ayrıca tedarikçiler ve oteller ilişki kaydı olarak tutulur. Her DMC kendi CRM'inde yalnız kendi alt acentelerini yönetir; başka DMC'nin veya operatörün CRM kaydını göremez.
- Kimlik gizliliği korunur: bir vaka başka DMC'nin/tedarikçinin ürünüyle ilgiliyse süreç BED4BOOK (operatör) üzerinden yürür; alıcı satıcıyı, satıcı alıcıyı görmez. Tedarikçi/DMC puanları yalnız operatöre görünür.
- DMC'nin kendi CRM'inden giden e-postalar DMC'nin kendi domain ve posta ayarlarıyla gider; BED4BOOK posta altyapısı DMC'ler adına kullanılmaz (S1-061).
- Her işlem audit'e yazılır; misafir kişisel verisi S1.12'ye göre saklanır ve maskelenir.

**1. Acente kârlılığı ve sorgu analizi (müşteri 360 ekranı):** Hesap başına tek ekranda ciro, kâr, rezervasyon sayısı, iptal oranı, arama sayısı, look-to-book, kaçan talep, açık bakiye ve kredi kullanımı, açık vakalar, memnuniyet puanı ve son etkileşimler. Satışı veya araması belirgin düşen hesap için otomatik kayıp riski uyarısı üretilir.

**2. İş takibi (satış hattı):** Her fırsat bir kayıttır; aşamalar: aday → görüşme → teklif → anlaşma → aktif müşteri, veya kaybedildi. Her aşamada sorumlu, tarih ve sonraki adım tutulur. Kaybedilen işte sebep seçimi zorunludur (fiyat, ürün yok, rakip, cevap yok, diğer + not). Aynı aşamada operatörün belirlediği süreden uzun bekleyen iş otomatik işaretlenir ve sorumluya, gerekirse yöneticisine yükseltilir.

**3. Otomatik takip ve hatırlatma:** Kural tabanlı e-postalar otomatik gider (ör. teklif X gün cevapsız, satış düştü, sözleşme bitiş tarihi yaklaşıyor, ödeme tarihi yaklaşıyor). Kişiye özel mesajları asistan taslak olarak hazırlar ve kullanıcı onaylar (S1.20). Kurallar ve süreler operatör tarafından, DMC kendi CRM'i için kendisi tarafından ayarlanır.

**4. Rezervasyon sorunları (vaka/ticket):** Her vaka bir rezervasyona bağlıdır (overbooking, yanlış oda, transfer gelmedi, otel şikayeti vb.). Aşamalar: açıldı → inceleniyor → tedarikçi/otel bilgilendirildi → çözüldü → kapandı. Öncelik ve süre hedefi (SLA) vardır; süre aşımında otomatik yükseltme yapılır (önce yetkili, sonra owner); giriş tarihi yakın vakalar en üste çıkar. Gelen şikayet e-postası (inbound) agent tarafından doğru rezervasyona bağlanarak vakaya dönüştürülür ve önceliklendirilir; benzer geçmiş vakalardan çözüm önerilir. Çözümün finansal etkisi (iade, tazminat, ücretsiz yükseltme) cari hesaba işlenir.

**5. Müşteri memnuniyeti:** Konaklama bitince acenteye kısa memnuniyet anketi otomatik gider; misafire anket yalnız satan tarafın izni ve kendi kanalıyla gönderilir. Puanlar otel, tedarikçi, DMC ve acente bazında toplanır; sürekli düşük puanlı otel/tedarikçi için operatöre uyarı üretilir. Puanın arama sıralamasında kullanılması ayrı owner kararıdır.

**6. Şirketler arası ilişkiler:** Her şirket (DMC, alt acente, otel, tedarikçi) için tek zaman çizelgesi: görüşmeler, notlar, e-postalar, sözleşmeler, anlaşmazlıklar, vakalar, ödemeler. Satış trendi, açık vakalar, gecikmiş ödemeler ve memnuniyetten hesaplanan ilişki sağlığı göstergesi bozulduğunda erken uyarı verir.

**7. Agent'lar ve raporlar:** Yönetim asistanı takılan işleri, düşen satışları, tekrarlayan sorunları (ör. bir otelde ayda birden çok overbooking) yakalar; günlük özet, haftalık satış ve hizmet raporu (vaka sayısı, ortalama çözüm süresi, kayıp sebepleri, memnuniyet trendi) ve anlık uyarılar üretir. Kişisel asistanlar her kullanıcının kendi işlerini, yalnız kendi yetkisi içinde takip eder (S1.20).

**8. Onay sınırı:** Para çıkışı veya zarar doğuran çözümler (iade, tazminat, zarar eden işlem) otomatik uygulanmaz: operatör tarafında owner onayına düşer (16 Kasım kararı), DMC'nin kendi defterindeki işlemlerde DMC yöneticisinin onayına düşer. Diğer tüm takip, atama, yükseltme, hatırlatma ve raporlama otomatiktir.

**9. Satış modeli:** CRM ayrı bir modüldür; operatör DMC bazında açar/kapatır. **Şimdilik ücretsizdir** (owner kararı, 27 Kasım 2026); satışa açılması owner kararıyla panelden yapılır (S1.6 modül fiyatlandırma). DMC yalnız kendi alt acenteleri ve kendi verisiyle kullanır.

**Test ID:** S1-180 müşteri 360 ekranı ciro/kâr/look-to-book/bakiye/vaka verisini kaynaklarla tutarlı gösterir; DMC yalnız kendi alt acentelerini görür (başka DMC kaydı 404); S1-181 kayıp riski uyarısı satış/arama düşüşünde üretilir; S1-182 fırsat aşamaları, sorumlu ve sonraki adım tutulur; kaybedilen işte sebep zorunlu; S1-183 süre aşan iş otomatik işaretlenir ve yükseltilir; S1-184 kural tabanlı hatırlatma e-postası doğru zamanda gider; DMC e-postası DMC'nin kendi posta ayarıyla gider; S1-185 vaka rezervasyona bağlı açılır, SLA aşımında otomatik yükselir, giriş tarihi yakın vaka öne çıkar; S1-186 gelen şikayet e-postası doğru rezervasyona bağlı vakaya dönüşür; S1-187 başka DMC/tedarikçi ürünüyle ilgili vakada alıcı ve satıcı kimlikleri birbirine görünmez; tedarikçi/DMC puanı yalnız operatöre görünür; S1-188 anket konaklama sonrası otomatik gider, puanlar otel/tedarikçi/DMC/acente bazında toplanır, düşük puanda uyarı üretilir; S1-189 zarar/para çıkışı doğuran çözüm onaysız uygulanmaz (operatörde owner, DMC defterinde DMC yöneticisi); diğer adımlar otomatik çalışır ve audit'e yazılır.

## S1.22 Menü güncellemesi ve AI paneli (owner kararı, 18 Kasım 2026)
**Amaç:** 16–18 Kasım'da eklenen modüller (Flight paketi S1.16–S1.17, kişisel asistan ve talep kutusu S1.20, CRM S1.21, entegrasyon / eşleştirme / sorgu kayıtları / önbellek S4, FX S1.9) S1.2 ve S1.3 menülerine departmanlara göre yerleştirilmiştir. Arayüz bu yapıya göre şekillenir; owner'ın logosu ve koyu / kırmızı marka dili kullanılır, yeni görsel dil icat edilmez.

**18 Kasım ek kararları:** Rebooking ve RateRelay Reservations içinde kalır, tam otomatik çalışır ve operatör DMC bazında açıp kapatır; DMC sözleşme takibi Commercial → DMC Yönetimi altındadır; operatörün kendi İK'sı için ayrı **HR** departmanı vardır.

**Doğrulanmış sektör karşılaştırması (18 Kasım 2026 araştırması):** İncelenen yapılar departman ayrımımızı destekler:
- WebBeds pazaryeri ekibini teknoloji, kontrat, satış, operasyon, finans ve pazarlama uzmanlıkları olarak tanımlar ve ticari tarafta ayrı bir global ürün grubu kurmuştur.
- Tourplan iş akışını ürün, teklif, satış, rezervasyon, operasyon, muhasebe ve yönetim raporlaması modülleri olarak ayırır; muhasebede çok para birimi ve kur yönetimi yerleşiktir.
- Lemax satış, pazarlama, operasyon, tedarikçi yönetimi, finans ve raporları ayırır; CRM'i sistemin içinde sunar ve XML OUT ile B2B dağıtım yapar.
- Juniper Booking Engine arka ofis erişim yetkileri, kanal yönetimi, CRM ve tedarikçi yönetimi içerir.
- TravelgateX alıcıya göre dağıtım kuralları, bağlantı izleme ve önbellekleme sunar (bizde Integrations).
- Dolphin Dynamics tur operatörü çözümüne kontratlı uçuş koltukları ve tam uçak charter yönetimi modülü eklemiştir (bizde Flight).
- Kaptio CRM ve vaka yönetimini, Bókun envanter, kanal yönetimi, B2B pazaryeri ve raporlamayı ayrı alanlar olarak sunar.
- Softrip CRM ve pazarlama bölümünde acente performansını ve geçmişini tek profilde değerlendirir; Moonstride CRM'i satış hattı ve talepleri ekiplere uzmanlık ve iş yüküne göre dağıtmak için kullanır (bizde Commercial → CRM).
- HBX Group 2025'te organizasyonunu AI'ı operasyonlara daha derin yerleştirecek şekilde yeniden yapılandırdığını açıklamıştır.
Kaynaklar: webbeds.com, Tourplan (GetApp, Tourism Update), lemax.net, ejuniper.com / GetApp, travelgate.com, TravelMole (Dolphin Dynamics), kaptio.notion.site, bokun.is, cms.hotelbeds.com (HBX Group basın açıklaması, 14 Ekim 2025), softrip.com, moonstride.com. Toplam 11 şirket / platform.

**AI paneli — kullanılabilirlik kuralları:**
1. **Her ekranda tek tıkla açılır:** masaüstünde sağ kenar paneli, mobilde tam ekran; ekranı terk etmeden kullanılır.
2. **Bağlamı bilir:** açık ekranı ve kaydı (ör. bir rezervasyon, bir acente, bir uçuş) bilir; o kayıt hakkında soru ve işlem önerir. Her zaman kullanıcının yetkisi içinde kalır (S1.20).
3. **Üç sekme:** *Sor* (sohbet), *Gelen kutusu* (bana bekleyen onaylar, asistan taslakları, uyarılar), *Raporlar* (tek tıkla günlük özet, haftalık satış / hizmet raporu vb.).
4. **Ekrana özel hızlı eylemler:** her ekranda ilgili hazır komutlar gösterilir (ör. rezervasyonda "sorunu özetle", acentede "360'ı göster", uçuşta "doluluk ve satış hızı").
5. **Şeffaflık:** her cevap dayandığı kayıtlara bağlantı verir; kayıt değiştiren her işlem önce önizleme gösterir, onay / ret düğmesiyle uygulanır; uyarılarda "neden" açıklaması bulunur.
6. **Kapsam ve maliyet görünür:** asistanın yetkisi (okuma / taslak / onaylı işlem) ve kullanıcının kota / maliyet kullanımı panelde görünür.
7. **Dil:** arayüz dilini izler (EN / TR / AR / RU, Arapça sağdan sola).
8. **Talep kutusu:** sistemde olmayan bir istekte panel "geliştirme talebi oluştur" seçeneği sunar (S1.20).
9. **Bildirimler:** kritik uyarılar panelde ve e-postayla gelir (16 Kasım kararı).
10. **Gizlilik:** konuşma geçmişi kullanıcıya özeldir; başka kullanıcı veya tenant göremez.
11. **Owner görünümü:** operatör ana panelinde yönetim asistanı canlı göstergeler, uyarılar ve soru alanıyla sabit bulunur.
12. **Ajan adları ve ikonları (owner kararı, 25 Kasım 2026):** Kullanıcıya görünen ajan adlarında "4" yoktur: **ATLAS, GUARD, YIELD, DESK, LEDGER, LINK, SCOUT, CARE** (sistem içi kimlikler 4ATLAS… değişmez). Her ajanın ikonunda adı yazılıdır; ATLAS owner'ın ikonunu kullanır. Sohbet penceresi konuşulan ajanın adlı ikonuyla çalışır (pencere başlığı ve ajanın her mesajı).
13. **Departman alanları ve giriş sayfaları (owner kararı, 25–26 Kasım 2026):** Her S1.2 departmanı menüde ayrı bir alandır ve kendi **giriş sayfası** vardır: departmanın ne yaptığı, S1.2 tablosundaki **bütün** alt modülleri ve departmanın **izleme ekranı** (monitor): Reservations'ta bugünkü / bekleyen / kredi onayı bekleyen rezervasyonlar, Finance'ta tahsilat ve açık / vadesi geçen bakiyeler, Operations'ta günün iş listesi, Commercial'da DMC açılışları ve sözleşme bitişleri. Ekranı yapılmış modül tıklanır; yapılmamış modül adıyla "yakında" olarak sönük görünür; hiçbir şartname modülü menüden veya giriş sayfasından kaldırılmaz, gizlenmez (gizleme yalnız yetki veya kapalı anahtar sebebiyle, S1-190). Şartnamede olmayan öneriler giriş sayfasında ayrı ve işaretli bölümde durur, tıklanmaz, sayılmaz. Kullanıcı izleme ekranlarında kendi filtrelerini kaydeder (S1.11).

**Test ID:** S1-190 menüler S1.2 / S1.3 tablolarına göre departmanlı görünür; yetkisiz veya anahtarı kapalı modül (Flight, rakip analizi, CRM, sorgu analizi, Rebooking / RateRelay, benchmark, HR, Transfer, AI) menüde ve API'de kapalıdır; S1-191 AI paneli her ekranda açılır ve açık kaydın bağlamını alır; S1-192 panel kullanıcı yetkisi dışındaki kaydı göstermez / işlemez (404); S1-193 kayıt değiştiren işlem önizleme + onay olmadan uygulanmaz; S1-194 cevaplar kaynak kayıt bağlantısı içerir; S1-195 kapsam ve kota / maliyet göstergesi doğru; S1-196 panel arayüz dilini izler, Arapça RTL çalışır; S1-197 konuşma geçmişi kullanıcıya özeldir (başka kullanıcı / tenant göremez).
**Test ID (departman alanları):** S1-198 her S1.2 departmanının giriş sayfası vardır ve tablodaki bütün alt modülleri listeler (yapılmamışlar sönük, tıklanmaz); S1-199 departman izleme ekranları kullanıcı kapsamında doğru sayıları gösterir ve her sayı filtreli listeye açılır.

## S1.23 Transfer sözleşmesi yükleme (owner kararı, 16 Kasım 2026; 18 Kasım ilkeleriyle)
**V1 (owner kararı, 26 Kasım 2026):** Transfer sözleşmesi yükleme, transfer satışı ve transfer operasyon paneli V1 kapsamındadır; satış ve operasyon kuralları S1.27'dedir.
**Karar:** Transferler de otel yüklemesiyle aynı mantıkta, **sözleşmeye dayalı manuel yükleme** ile sisteme girer: transfer sözleşmesi yüklenir, transfer ürünleri (güzergâh, araç tipi, kapasite, fiyat, geçerlilik dönemi) sözleşmeden tanımlanır. Paketler (S1.16) transferleri buradan seçer; Operations transfer operasyonunu ve uçuş saati eşleşmesini yürütür (S1.9, S1.17 F4).
**Kurallar:**
- Giriş formla ve Excel'le yapılır; Excel'i sistemin kendi kodu okur, AI yalnız istisnalarda devreye girer ve kullanıcı onayı ister; hatalı satır yayına çıkmaz (otel ve uçuş yükleyicisiyle aynı ilke, S1.17 F2).
- Koşulları fiyatı yükleyen belirler: iptal tipi (tam no-show / iptal edilebilir / kısmen iptal edilebilir) ve geçerlilik dönemleri yükleyenin girdiğiyle uygulanır (18 Kasım ilkesi).
- DMC transfer yükleyebilir ve pazara açabilir; değişmez pazar ve kimlik gizliliği kuralları geçerlidir (S1.8). Sözleşmesinde Transfer kapsamı olmayan DMC yükleyemez (S1.5).
- **Turlar (owner kararları, 27 Kasım 2026):** tur sözleşmesi / tur ürünü yükleme transfer ile aynı mantıkta, sözleşmeye dayalı yüklemedir; operatörde **Operasyon**, DMC'de kendi Operasyon alanı yükler (S1.30). Tur ürünü yükleme, tur satışı ve tur operasyonu **V1 kapsamındadır**; kurallar S1.29'dadır (S1.27'deki "tur satışı V1 sonrası" notunun yerine geçer).
**Test ID:** S1-200 transfer sözleşmesi form girişi, zorunlu alan eksikse 400 ve hiçbir şey yazılmaz; S1-201 Excel yükleme: geçerli satırlar yüklenir, hatalı satırlar listelenir ve yayına çıkmaz; S1-202 iptal tipi ve geçerlilik yükleyenin koşuluyla uygulanır; S1-203 Transfer kapsamı olmayan DMC yükleyemez; başka DMC'nin transferi yok gibi 404 döner.

## S1.24 Arama kuralları (owner kararları, 16 Kasım 2026)
Arama ekranı (S1.16 sekmeleri) ve arama motoru aşağıdaki kurallara uyar:
- **İkamet ülkesi** milliyetten ayrı bir alandır. Tek aile milliyeti kuralı aynen geçerlidir (`docs/NATIONALITY_PRICING_TR.md`).
- Bir aramada **en fazla 5 oda** seçilir; oda bazında misafir adları ve çocuklar girilir.
- Otel giriş saati dünya genelinde **15:00**'tir; daha erken gelen misafir, önceki gece rezerve edilmemişse bekler.
- Varsayılan **azami konaklama 21 gece**dir; otelin kendi kontrat koşulları bu sınırları değiştirebilir.
- **Çocuk fiyatı** her otelin kendi kontratındaki çocuk politikasına (kontrattaki yaş bantları) göre hesaplanır.
- Paket iptal koşulu bileşenlerin en katısıdır; paket iptalinde varsayılan tam no-show (S1.16).
- **İlk arama sonuçları 3–5 saniye** içinde gelir (performans hedefleri PRODUCTION_READINESS ve S4.7 ile birlikte izlenir).
**Test ID:** S1-210 ikamet ülkesi milliyetten ayrı saklanır ve fiyat uygunluğunda milliyet kuralı bozulmaz; S1-211 6. oda reddedilir; S1-212 giriş 15:00 kuralı ve önceki gece istisnası; S1-213 21 gece varsayılan sınırı ve kontrat istisnası; S1-214 çocuk fiyatı kontrat yaş bantlarıyla hesaplanır; S1-215 ilk sonuçlar hedef süre içinde döner (CI ölçümü).

## S1.24b Misafir satışında acente kârı (owner kararı, 26 Kasım 2026)
Acente kendi son kullanıcısına (misafir) satış yaparken arama ekranında **kendi kârını yüzde olarak** ekleyebilir:
- Arama ekranında (Oteller, Uçuşlar, Paketler, Transfer, Turlar sekmelerinin hepsinde) bir **"Müşteri kârı %"** alanı bulunur. Değer 0 ile 100 arasında, en fazla iki ondalık olur. Kullanıcı başına son değer hatırlanır; acente yöneticisi acente için varsayılan değer koyabilir.
- Alan doluysa sonuçlar **müşteri fiyatı** (acentenin net fiyatı × (1 + %)) ile gösterilir. "Net fiyatı gizle" düğmesi acentenin net fiyatını ve kâr tutarını ekrandan kaldırır; misafirin yanında ekran açıkken kullanılır.
- Misafire giden teklif/fiyat dökümü (PDF, e-posta, paylaşım bağlantısı) yalnız müşteri fiyatını gösterir; acentenin net fiyatı ve kâr tutarı hiçbir misafir belgesinde yer almaz.
- Rezervasyonda kullanılan yüzde ve müşteri fiyatı rezervasyon kaydına acentenin kendi bilgisi olarak yazılır. **Kredi, defter, fatura ve BED4BOOK'a ödenen tutar acentenin net fiyatıdır**; acente kârı BED4BOOK fiyat zincirine (S1.10) girmez ve üst seviyeler (DMC, operatör) bu kârı göremez (S1.8 gizlilik).
- Acente raporları (satış, kâr) bu kaydı kullanır; S1-118/119 dışa aktarımı acente kendi kapsamında alabilir.
**Test ID:** S1-270 alan beş sekmede var, 0–100 dışı ve 2 ondalıktan fazlası reddedilir; S1-271 müşteri fiyatı = net × (1 + %) ve kuruş yuvarlaması tutarlı; S1-272 "net fiyatı gizle" net ve kâr tutarını ekrandan kaldırır; S1-273 misafir teklif PDF/e-postasında net ve kâr yok; S1-274 rezervasyonda kredi/defter/fatura net fiyatla, yüzde ve müşteri fiyatı kayıtta; S1-275 üst seviye (DMC/operatör) API ve ekranda acente kârını göremez; S1-276 kullanıcı son değeri ve acente varsayılanı hatırlanır.

## S1.25 Kurumsal site (owner kararları, 25–26 Kasım 2026)
**Amaç:** Kurumsal site (`corporate-site/`) ticari tanıtım yapar ve aramalarda öne çıkar; acente ve DMC'yi kayıt / girişe yönlendirir.
- **Tek görünüm:** Site, onaylı uygulama arayüzüyle (Liquid Glass) aynı görsel dili kullanır: aynı renk ve cam değişkenleri, aynı başlık ve dalga, aynı yazı tipi, düğme ve kart biçimleri, orijinal logo. İki site arasında görünür fark olmaz.
- **İçerik:** Kompakt başlık (logo, menü, ajans girişi ve kayıt, küçük dil seçici), tek mesajlı hero ve iki çağrı (acente ol / giriş), "neden bed4book" kartları, hizmetler, nasıl çalışır, ATLAS bölümü, iletişim ve alt bilgi. Yalnız `corporate-site/AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md`'de izin verilen iddialar kullanılır; rakam, iş ortağı veya özellik uydurulmaz; rakip adı geçmez. Ajan adları "4" olmadan yazılır.
- **Dil:** TR, EN, AR, RU; Arapça sağdan sola; her dil o pazar için yazılır.
- **Teknik SEO:** her sayfada tek başlık (≤ 60 karakter) ve açıklama (≤ 155 karakter), tek `h1`, `hreflang` + canonical, Open Graph / Twitter kartı, `robots.txt` ve `sitemap.xml`, ana sayfada schema.org `Organization`; mobil Lighthouse SEO ≥ 95, erişilebilirlik ≥ 95, performans ≥ 90. Analytics veya izleme betiği eklenmez. Search Console, Bing, Google İşletme Profili ve DNS owner tarafından yapılır.
**Test ID:** S1-240 site uygulamayla aynı tasarım değişkenlerini ve başlığı kullanır (yan yana karşılaştırma); S1-241 her sayfada SEO etiketleri, hreflang, canonical, sitemap ve robots doğrudur; S1-242 yalnız izinli iddialar kullanılır, dört dil ve RTL çalışır, Lighthouse eşikleri sağlanır.

## S1.26 Ürün sahipliği ve satışa açma (owner kararı, 26 Kasım 2026)
**Amaç:** Ürünü kim yüklediyse sahibi odur; yükleme sırasında sahip seçilmez. Satışa açma ayrı bir adımdır ve herkes yalnız kendi alıcılarını görür.
1. **Operatör yükler → sahibi BED4BOOK'tur.** Otel / kontrat yükleme formunda DMC veya sahip seçimi **yoktur**. Operatör ürünleri sistemdeki tek "BED4BOOK" sahip kaydına yazılır.
2. **DMC yükler → sahibi kendisidir.** DMC formunda da sahip seçimi yoktur; istekle gönderilen başka bir sahip yok sayılır.
3. Operatör, normal yükleme ekranından **DMC adına ürün yükleyemez**. (İleride gerekirse ayrı, kayıt altına alınan bir müdahale yetkisiyle yapılır; V1 kapsamında değildir.)
4. **Satışa aç — DMC:** DMC kendi ürünü için iki tür hedef görür: (a) **BED4BOOK** (pazara aç / pasife al), (b) **kendi açtığı alt acenteler** (markup ile). Başka DMC'leri, operatörün alt acentelerini ve başka DMC'lerin alt acentelerini **görmez**.
5. **Satışa aç — operatör:** Operatör kendi ürününü (a) pazar yeri dağıtım kurallarıyla DMC'lere, (b) **kendi açtığı alt acentelere** açar. DMC'nin açtığı alt acenteler operatörün satışa açma listesinde yer almaz; onları yalnız kendi DMC'si yönetir.
6. **Alt acente görünürlüğü:** bir alt acenteyi kim açtıysa (operatör veya DMC) satışa açma, markup ve kredi yönetimi için onu yalnız o görür. Kural sunucuda uygulanır; yabancı kimlik 404 döner (S1.1).
7. **Pazara açılan DMC ürünü:** DMC açar, yönetir veya pasife alır. Pasife alınca yeni satış durur, mevcut rezervasyonlar etkilenmez. Pazardaki dağıtımı, görünürlüğü ve marjı operatör belirler (S1.8); kimlik gizliliği kuralları aynen geçerlidir.
8. **DMC, BED4BOOK ürünlerini alt acentelerine satar (owner kararı, 27 Kasım 2026).** Operatörün pazar yeri dağıtım kurallarıyla DMC'ye açtığı BED4BOOK ürünleri, DMC'nin kendi açtığı alt acentelerine de satılır; bu seçmeli değil, kuraldır. Fiyat zinciri BED4BOOK → DMC → alt acente olur, DMC kendi markup'ını ekler (S1.10). BED4BOOK'un kimlik ve marj gizliliği aynen geçerlidir (S1.8): alt acente BED4BOOK'un net fiyatını ve marjını görmez.
9. **"Special Offer" mührü (owner kararı, 27 Kasım 2026).** DMC'nin kendi yüklediği ürünler, DMC'nin kendi alt acentelerine **"Special Offer"** mührüyle gösterilir: panelde, arama sonuçlarında, teklif/PDF'te ve WhatsApp tekliflerinde (S1.28). BED4BOOK ürünlerinde bu mühür yoktur. Aynı ürün pazara açılırsa (madde 7) diğer acenteler mührü **görmez**; ürün pazarda diğerleri gibi görünür. Mühür sunucuda belirlenir; istemci veya istekle değiştirilemez.
10. **Geçiş:** mevcut oteller bugünkü sahiplerinde kalır, taşınmaz. Fiyat zinciri, marj, rapor ve cari hesap hesapları BED4BOOK sahipli ürünlerde de doğru çalışır.

**Kabul kriterleri:** Yükleme formlarında sahip seçimi yoktur; operatör ürünü BED4BOOK'a, DMC ürünü DMC'ye yazılır; herkes satışa açarken yalnız kendi alıcılarını görür; pazardan pasife alma yeni satışı durdurur.
**Test ID:** S1-250 operatör yüklemesi BED4BOOK sahipli, formda ve API'de sahip seçimi yok; S1-251 DMC yüklemesi kendine, gönderilen başka sahip yok sayılır; S1-252 DMC satışa açma hedefleri yalnız BED4BOOK + kendi alt acenteleri, yabancı hedef 404; S1-253 operatör satışa açma listesinde DMC'nin alt acenteleri yok, operatörün kendi alt acenteleri var; S1-254 DMC pazara açar / pasife alır, pasifte yeni satış yok, mevcut rezervasyon korunur; S1-255 BED4BOOK sahipli üründe fiyat zinciri, marj, rapor ve cari doğru; S1-256 mevcut otellerin sahibi geçişte değişmez; S1-257 operatörün açtığı alt acentenin ebeveyni BED4BOOK'tur: onboarding, kredi limiti ve limit aşımı onayı operatördedir, hiçbir DMC onu göremez (404). S1-258 DMC'ye açılan BED4BOOK ürünü DMC'nin alt acentesinin aramasında çıkar, fiyat BED4BOOK → DMC (markup) → alt acente zinciriyle hesaplanır, alt acente BED4BOOK net ve marjını görmez; S1-259 DMC'nin kendi ürünü yalnız kendi alt acentesine "Special Offer" mührüyle gösterilir (panel, arama, PDF, WhatsApp); BED4BOOK ürününde mühür yok; pazardaki diğer acenteler aynı üründe mühür görmez; istemci mührü değiştiremez.

## S1.27 Transfer satışı ve transfer operasyon paneli — V1 (owner kararı, 26 Kasım 2026)
**Karar:** Transfer **V1 kapsamındadır**: transfer sözleşmesi yükleme (S1.23), fiyatlı transfer satışı (arama sekmesi **Transfer**, S1.16) ve transfer operasyon paneli (Operations). Uçuş paketi ve canlı uçuş takibi (S1.17 F4) V1 sonrasında kalır; **tur satışı ve operasyonu 27 Kasım owner kararıyla V1'e alınmıştır (S1.29)**. Ürün sahipliği ve satışa açma kuralları S1.26 ile aynıdır; pazar ve kimlik gizliliği S1.8 geçerlidir.

**1. Transfer satışı**
- Arama: alınış ve bırakış (havalimanı / bölge / otel), tarih, kişi sayısı (yetişkin / çocuk / bebek). Sonuç: araç tipi, kapasite, özel / paylaşımlı / VIP, fiyat (fiyat zinciri ve markup otel ile aynı kurallarla), iptal koşulu (S1.23).
- Rezervasyon: transfer tek başına veya bir otel rezervasyonuna bağlı satılır. Kredi, defter, proforma ve voucher kuralları otel rezervasyonuyla aynıdır (S1.4, S1.9); voucher'da güzergâh, tarih, uçuş ve kişi sayısı yer alır.
- **Uçuş bilgisi:** havalimanı içeren her transferde uçuş numarası ve uçuş tarihi / saati alanı vardır. Acente rezervasyon sırasında girer veya **sonradan ekler / değiştirir**; her değişiklik denetim kaydına yazılır ve operasyon ekranında işaretlenir. Uçuş bilgisi eksik transferler operasyon ekranında "uçuş bilgisi bekleniyor" olarak ayrı görünür.

**2. Transfer kaydı (operasyon)**
Alanlar: yön (**geliş / dönüş / ara transfer**), havalimanı, uçuş no, uçuş tarihi ve saati, alınış ve bırakış noktası (otel), kişi sayısı (yetişkin / çocuk / bebek), bagaj, tip (özel / paylaşımlı / VIP), misafir adı ve telefonu, not, bağlı rezervasyon. Operasyon, satıştan gelmeyen transfer için **elle kayıt** açabilir.

**3. Günlük operasyon ekranı**
Tarih ve havalimanı seçilir; **Gelişler** ve **Dönüşler** iki sütunda, uçuşa göre gruplu listelenir (uçuş no, saat, otel / bölge, kişi sayısı, durum). Ara transferler ayrı bölümdedir. Süzgeçler: bölge, otel, tip, durum, atanmamışlar.

**4. Araç, şoför ve karşılama görevlisi**
- Operasyonu yürüten taraf (operatör kendi transferleri, DMC kendi transferleri için) araç (plaka, tip, kapasite), şoför ve karşılama görevlisi listesini sistemde tutar ve atar. **Karşılama görevlisi**, havalimanında misafiri karşılayan kişidir (owner'ın "rehber" dediği kişi, 27 Kasım 2026); tur rehberi listesiyle aynı kişi kaydı kullanılabilir (S1.29). İsterse bir **tedarikçi** seçer; o durumda yalnız tedarikçi adı ve iletişimi tutulur.
- Bir uçuşun yolcuları birden çok araca bölünebilir; bir araca birden çok rezervasyon atanabilir (paylaşımlı). **Kapasite aşımı kaydedilmez**, uyarı verilir. Aynı araç / şoför çakışan saatte ikinci işe atanırsa uyarı verilir.

**5. Alınış saati**
Her havalimanı–bölge çifti için "uçuştan kaç dakika önce otelden alınır" değeri tanımlanır. Dönüş transferinde sistem alınış saatini bu değerden **önerir**; operasyon elle değiştirebilir, değiştiren ve zaman denetime yazılır. Gelişte karşılama saati uçuşun iniş saatidir. Uçuş saati değişirse öneri yeniden hesaplanır ve elle girilmiş saat "gözden geçir" olarak işaretlenir; otomatik üzerine yazılmaz.

**6. Durumlar**
`planlandı → araç atandı → yolda → misafir alındı → tamamlandı`; ayrıca `gelmedi (no-show)` ve `iptal`. Her geçiş kullanıcı ve zamanla kaydedilir. No-show ve iptalin ücret etkisi fiyatı yükleyenin koşuluna göredir (S1.23).

**7. Çıktılar ve bildirimler**
Şoför listesi (araç bazında yolcu, otel, saat, telefon, not), otel bazında alınış saati listesi, karşılama tabelası (misafir adı), günlük transfer raporu (yapılan, gelmeyen, sorun notu). Hepsi indirilebilir (S1-115..117). Alınış saati misafire / acenteye ve otele e-posta ile bildirilir (S1.9 tedarikçi e-postaları). Şoför / rehber mobil uygulaması ve QR okutma V1 sonrasındadır.

**8. Yetki ve kapsam**
Sözleşmesinde Transfer kapsamı ve paketinde transfer modülü olmayan DMC transfer menüsünü, aramayı ve API'yi göremez (S1.5, S1.6). Her taraf yalnız kendi transfer operasyonunu görür; yabancı kayıt 404 döner (S1.1).

**Kabul kriterleri:** Transfer aranır, fiyatlanır, rezerve edilir ve voucher üretilir; uçuş bilgisi sonradan eklenip değiştirilebilir; günlük ekranda gelişler ve dönüşler uçuşa göre gruplanır; kapasite aşılamaz; alınış saati önerilir ve elle düzeltilebilir; listeler indirilebilir.
**Test ID:** S1-260 transfer arama ve fiyat zinciri; S1-261 transfer rezervasyonu: kredi, defter, proforma, voucher; iptal koşulu yükleyenin koşuluyla; S1-262 uçuş bilgisi sonradan eklenir / değişir, denetime yazılır, eksik olanlar ayrı listelenir; S1-263 günlük ekran: geliş / dönüş sütunları, uçuşa göre gruplama, süzgeçler; S1-264 araç / şoför / görevli atama, bir uçuş birden çok araca bölünür, kapasite aşımı reddedilir, çakışma uyarısı; S1-265 alınış saati önerisi havalimanı–bölge değerinden, elle düzeltme korunur, uçuş değişince "gözden geçir"; S1-266 durum geçişleri ve no-show; S1-267 şoför listesi, otel alınış listesi, tabela ve günlük rapor indirilebilir, e-posta bildirimi; S1-268 Transfer kapsamı / modülü olmayan DMC erişemez, yabancı kayıt 404; S1-269 elle açılan transfer kaydı.

## S1.29 Tur ürünü, tur satışı ve tur operasyonu — V1 (owner kararı, 27 Kasım 2026)
**Karar:** Turlar **V1 kapsamındadır**: tur ürünü yükleme, fiyatlı tur satışı (arama sekmesi **Turlar**, S1.16) ve tur operasyonu (Operations / Guiding, S1.2, S1.9). Mantık transferle aynıdır (S1.23, S1.27); sahiplik ve satışa açma S1.26, gizlilik S1.8 geçerlidir. DMC'nin kendi turu, kendi alt acentelerine "Special Offer" mührüyle görünür (S1.26 madde 9).

**1. Tur ürünü yükleme**
- **Yeri:** operatörde **Operasyon** departmanı, DMC'de kendi Operasyon alanı (S1.30); tur ve transfer ürünleri / sözleşmeleri Ürün menüsünde yer almaz.
- Form ve Excel ile girilir; Excel'i sistemin kendi kodu okur, hatalı satır yayına çıkmaz (S1.23 ilkesi).
- Alanlar: tur adı, bölge, tür (yarım gün / tam gün / çok günlük), çalıştığı günler, başlangıç saati, süre, diller, dahil / hariç hizmetler, özel / grup (paylaşımlı), kalkış başına en az / en çok kişi (kapasite), geçerlilik dönemleri.
- **Alınış noktaları:** otel veya bölge bazında alınış yeri ve saati.
- **Fiyat:** dönem bazında yetişkin / çocuk / bebek fiyatı. Çocuk yaş bantlarını yükleyen belirler.
- İptal tipi ve koşulları fiyatı yükleyen belirler (18 Kasım ilkesi).
- Operatör yüklerse ürün BED4BOOK'undur, DMC yüklerse kendisinin (S1.26). Sözleşmesinde **Tour** kapsamı olmayan DMC yükleyemez (S1.5).

**2. Tur satışı**
- Arama: tarih, bölge veya otel, kişi sayısı (çocuk yaşlarıyla), dil.
- Sonuç: tur, tarih ve saat, alınış yeri ve saati, dil, fiyat (fiyat zinciri ve markup otelle aynı kurallarla, S1.10), iptal koşulu, kalan kapasite.
- Rezervasyon tek başına veya bir otel rezervasyonuna bağlı yapılır. Kredi, defter, proforma ve voucher kuralları otelle aynıdır (S1.4, S1.9).
- Voucher'da tur, tarih, alınış yeri ve saati, dil, kişi sayısı ve misafir adları yer alır.
- Acentenin müşteri kârı % alanı turlarda da çalışır (S1.24b).

**3. Kalkışlar ve kapasite**
- Her tur ve tarih bir **kalkış**tır ve kapasitesi vardır. Kapasite dolunca yeni satış yapılmaz. Eşzamanlı satışta kapasite aşılmaz (otel kontenjanıyla aynı kilit ilkesi).
- Operations tur veya kalkış bazında satışı açar / kapatır (S1.9). Kapalı kalkışta yeni satış ve voucher yapılmaz; önceki kayıtlar izlenebilir kalır.
- En az kişi sayısına ulaşmayan kalkış için operasyon "iptal et" veya "birleştir" kararı verir. İptalde acenteye ve otele e-posta gider; ücret etkisi yükleyenin koşuluna göredir.

**4. Tur operasyonu (Operations / Guiding)**
- **Günlük tur ekranı:** Tarih seçilir; kalkışlar, kişi sayıları ve otel bazında alınış listesi görünür. Süzgeçler: bölge, tur, dil, durum, atanmamışlar.
- **Atama:**
  - Rehber atanır. Rehber listesinde ad, diller, telefon ve lisans no tutulur; aynı kişi transferde karşılama görevlisi olabilir (S1.27 §4).
  - Araç ve şoför transfer kaynaklarından atanır.
  - Aynı rehber, araç veya şoför çakışan saatte ikinci işe atanırsa uyarı verilir. Kapasite aşımı kaydedilmez.
  - İstenirse bir tedarikçi seçilir; o durumda yalnız tedarikçi adı ve iletişimi tutulur.
- **Durumlar:** `planlandı → rehber atandı → başladı → tamamlandı`; ayrıca `gelmedi (no-show)` ve `iptal`. Her geçiş kullanıcı ve zamanla kaydedilir.
- **Rehberin voucher ile satışı ve rehber kasası** S1.9'daki gibidir: V1'de panelden girilir; rehber mobil uygulaması V1 sonrasındadır.

**5. Çıktılar ve bildirimler**
Rehber listesi (kalkış bazında misafir, otel, alınış saati, telefon, not), otel bazında alınış listesi ve günlük tur raporu (yapılan, gelmeyen, sorun notu) indirilebilir (S1-115..117). Alınış saati acenteye ve otele e-postayla bildirilir (S1.9).

**6. Yetki ve kapsam**
Sözleşmesinde Tour kapsamı ve paketinde tur modülü olmayan DMC tur menüsünü, aramayı ve API'yi göremez (S1.5, S1.6). Her taraf yalnız kendi tur operasyonunu görür; yabancı kayıt 404 döner (S1.1).

**Test ID:** S1-300 tur ürünü form girişi, zorunlu alan eksikse 400 ve hiçbir şey yazılmaz; S1-301 Excel yükleme: hatalı satır yayına çıkmaz; S1-302 Tour kapsamı olmayan DMC yükleyemez, yabancı tur 404; S1-303 tur arama ve fiyat zinciri (yetişkin / çocuk yaş bandı / bebek, markup); S1-304 tur rezervasyonu: kredi, defter, proforma, voucher alanları; S1-305 kapasite dolunca satış yok, eşzamanlı satışta aşım yok; S1-306 Operations kalkış satışını kapatınca yeni satış ve voucher engellenir; S1-307 en az kişi altı kalkış iptali e-posta ve yükleyen koşuluyla ücret; S1-308 rehber, araç ve şoför ataması, çakışma uyarısı; S1-309 durum geçişleri ve no-show denetime yazılır; S1-310 rehber listesi, alınış listesi ve günlük rapor indirilebilir, alınış e-postası; S1-311 DMC'nin kendi turu yalnız kendi alt acentesine "Special Offer" mührüyle görünür.

## S1.28 WhatsApp satış kanalı — DMC modülü, V2 (owner kararı, 27 Kasım 2026)
**Karar:** DMC'nin acenteleri otel sorgusu, fiyat, rezervasyon, voucher ve faturayı DMC'nin WhatsApp kanalından yapabilir. Kanal **DMC'nin kontrolündedir**; alışı **acente** yapar. Modül **V2**'dir (açılıştan sonraki ilk modül), V1 kapsamına girmez. Kanal B2B'dir; son müşteri (misafir) kanalı ayrı bir owner kararıdır.

**1. Modül ve ön şartlar**
- S1.6 matrisinde ayrı modüldür; operatör DMC bazında açar/kapatır, fiyat tipi ve fiyatı owner belirler (S1.6 modül fiyatlandırma). Kapalı DMC'de kanal çalışmaz, webhook mesajları işlenmez.
- Meta mesaj ücretleri DMC'nin kendi Meta hesabından ödenir; BED4BOOK taşımaz. Yapay zekâ maliyeti S2 kotası ve kademesine tabidir.
- Ön şart: BED4BOOK Meta **Tech Provider** olur ve işletme doğrulamasını tamamlar. DMC numarasını panelden Meta **Embedded Signup** ile bağlar; BED4BOOK DMC adına numara açmaz.
- Kanal ajanı S2 ATLAS kurallarına (A3a) bağlı bir kanaldır; ayrı bir agent altyapısı kurulmaz (S2 ilke 7).

**2. DMC kontrolü**
- Numara DMC'nin numarasıdır. 1. aşamada DMC aynı numarada WhatsApp Business uygulamasını kullanmaya devam edebilir (Meta coexistence).
- DMC ayarları: çalışma saatleri, teklif geçerlilik süresi (varsayılan 15 dakika), kanalı kullanabilecek acenteler, onay kuralları (S1.28-7), devralma kuralları.
- DMC personeli bütün sohbetleri panelde canlı izler ve istediği an devralır; devralınan sohbette ajan susar. Ajan anlamadığı durumda iki denemeden sonra sohbeti personele devreder.
- Raporlar DMC'ye aittir: talep, teklif, rezervasyona dönüş, devralma, mesaj adedi. Operatör DMC'nin sohbet içeriğini görmez (S1.8); yalnız modül kullanım adedini görür.

**3. Acente açılışı ve tanıma**
- Kanalı yalnız **DMC'nin kendisinin açtığı alt acenteler** kullanır (S1.26 sahiplik kuralı). BED4BOOK'un acenteleri, başka DMC'nin acenteleri ve kayıtsız numaralar bu kanaldan fiyat ve otel bilgisi alamaz; sohbet DMC personeline düşer.
- Açılış: DMC panelinde alt acentesi için kanalı açar ve acentenin yetkili kullanıcılarının telefon numaralarını girer. Sistem her numaraya WhatsApp'tan doğrulama kodu gönderir; kullanıcı kodu onaylayınca numara aktif olur. Bir numara yalnız bir kullanıcıya bağlanır.
- DMC bir numarayı veya acentenin bütün kanalını istediği an kapatır. Alt acente askıya alınınca (S1-046) kanal da otomatik kapanır.
- Gelen numara aktif bir numarayla eşleşirse o kullanıcının yetkileri, fiyat zinciri ve kredisi uygulanır; eşleşmezse fiyat verilmez.

**4. Talep anlama**
- Okunan alanlar: tarih, bölge veya otel, oda sayısı (**en fazla 5**, S1.24), oda tipi, yetişkin ve çocuk yaşları, milliyet ve ikamet ülkesi, pansiyon. Eksik zorunlu bilgi sorulmadan arama yapılmaz.
- Diller: TR, EN, AR, RU (S1.7 dil kuralları). Sesli mesaj yazıya çevrilerek işlenebilir; çeviri sonucu acenteye özet olarak gösterilir.
- Ajan yalnız seyahat ve rezervasyon konularına cevap verir; genel sohbete girmez (Meta Business Solution Terms, "AI Providers": yapay zekâ işin yardımcısıdır, ana ürün değildir).

**5. Teklif**
- Sonuçlar mevcut arama motorundan ve acentenin fiyat zincirinden gelir; kanal fiyat hesaplamaz. Alt acente panelde gördüğünün aynısını görür: DMC'nin kendi ürünleri ("Special Offer" mührüyle) ve DMC üzerinden satılan BED4BOOK ürünleri (S1.26 madde 8–9). S1.8 gizlilik ve S1.10 zinciri aynen geçerlidir; başka acentenin veya DMC'nin bilgisi sohbete girmez.
- Teklif geçerlilik süresi dolarsa ya da onay anında fiyat veya müsaitlik değişirse yeniden teklif verilir; eski fiyatla rezervasyon yapılmaz.

**6. Rezervasyon**
- Ajan önce özet yazar: otel, odalar, misafir adları, pansiyon, tutar, iptal koşulu. Rezervasyon yalnız acentenin bu özete açık **"ONAY"** cevabıyla yapılır.
- Kredi limitini ve defteri sistem uygular (S1.4, S1.9); ajan kredi kararı vermez (S2 A3a). Limit aşımında rezervasyon yapılmaz, sohbet DMC finansına düşer.
- Rezervasyon panelden yapılmış gibi kaydedilir; kanal bilgisi (`channel = whatsapp`) ve ilgili mesaj referansı rezervasyona yazılır.

**7. Onay kuralları (DMC ayarı)**
Varsayılan: acentenin "ONAY"ı yeterlidir. DMC isterse tutar eşiği koyar; eşik üstündeki rezervasyon DMC personeli onayından sonra kesinleşir ve acenteye sohbetten bildirilir.

**8. Faturalama ve belgeler**
- Kanaldan yapılan rezervasyon **alt acentenin adına** açılır ve **DMC'deki kredisinden ve defterinden** düşer.
- Proforma ve fatura **DMC adına, alt acenteye** kesilir; voucher ile birlikte aynı sohbete PDF olarak gönderilir. Bunlar paneldeki belgelerin aynısıdır (S1.4); kanala özel belge üretilmez.
- DMC ile BED4BOOK arasındaki hesap normal fiyat zinciriyle (S1.10) yürür; alt acente bunu görmez.

**9. Değişiklik ve iptal**
Sohbetten gelen iptal veya değişiklik talebinde ajan iptal koşulunu ve cezayı yazar ve "ONAY" ister. Ceza doğuran işlem DMC ayarına göre personel onayına gider.

**10. Mesaj kuralları**
24 saatlik pencere dışında acenteye yalnız Meta onaylı şablonlarla yazılır (hatırlatma, belge, durum değişikliği). Şablonlar dört dilde hazırlanır.

**11. Kişisel veri ve kayıt**
- Sohbetler rezervasyona bağlanır ve S1 saklama kurallarına tabidir. KVKK ve Körfez veri koruma yasaları için aydınlatma metni kanal açılışında gösterilir.
- WhatsApp verisiyle genel yapay zekâ modeli eğitilmez (Meta Business Solution Terms); yalnız BED4BOOK'un kendi kullanımı için ince ayar yapılabilir.
- Her ajan işlemi denetim kaydına yazılır: kim, ne, hangi mesajdan, hangi teklif.

**12. Aşamalar**
- **1. aşama — birebir sohbet:** DMC'nin mevcut numarası (coexistence). Not: coexistence açılınca DMC personelinin diğer cihazlardaki WhatsApp Web bağlantıları kopar; personel S1.28-2 panel ekranını kullanır.
- **2. aşama — gruplar:** Ajan her acente için grup açar ve davet bağlantısı gönderir; mevcut gruplara katılamaz. Meta şartları: grup özelliği coexistence numarasında çalışmaz, bu yüzden DMC'nin yalnız kanala ait **ikinci bir numarası** ve Meta **resmi işletme hesabı** gerekir; grup başına **en fazla 8 kişi**. Grupta düğmeli mesaj yoktur; onay "ONAY" yazılarak verilir. Gruptaki her yazan ayrı ayrı S1.28-3 ile tanınır; tanınmayan kişiye fiyat verilmez.

**13. Kabul ölçüsü**
Ajanın ilk teklifi, arama motorunun hedef süresine (S1.24) en fazla 5 saniye eklenerek gelir.

**Test ID:** S1-280 modül kapalı DMC'de kanal çalışmaz, webhook işlenmez; S1-281 tanınmayan veya askıdaki acente numarasına fiyat verilmez, sohbet personele düşer; S1-282 bir numara tek kullanıcıya bağlanır; S1-283 6. oda reddedilir; S1-284 eksik çocuk yaşı veya milliyetle arama yapılmaz; S1-285 teklif fiyatı panel fiyatıyla aynıdır, başka acente/DMC bilgisi sızmaz; S1-286 "ONAY" olmadan rezervasyon yapılmaz; S1-287 süresi dolmuş veya fiyatı değişmiş teklifle rezervasyon yapılmaz, yeniden teklif verilir; S1-288 kredi aşımında rezervasyon yapılmaz; S1-289 DMC tutar eşiği üstü personel onayı; S1-290 voucher/fatura PDF'leri paneldekiyle aynıdır; S1-291 devralmada ajan susar, iki başarısız denemede devreder; S1-292 seyahat dışı soruya genel cevap verilmez; S1-293 iptal/değişiklikte koşul ve ceza gösterilir, "ONAY" istenir; S1-294 her işlem denetim kaydında mesaj referansıyla görünür, rezervasyonda `channel = whatsapp`; S1-295 operatör DMC sohbet içeriğini göremez; S1-296 (2. aşama) grupta her yazan ayrı tanınır, 9. katılımcı eklenemez; S1-297 yalnız DMC'nin kendi açtığı alt acente kanalı kullanır, BED4BOOK / başka DMC acentesine fiyat verilmez; S1-298 numara WhatsApp doğrulama koduyla aktif olur, DMC kapatınca veya acente askıya alınınca kanal kapanır; S1-299 kanal rezervasyonu alt acentenin DMC kredisinden ve defterinden düşer, proforma/fatura DMC adına alt acenteye kesilir.

## S1.30 Menü, departman, yetki ve arayüz kuralları (owner kararı, 27 Kasım 2026)
**Amaç:** Panel menüsünün, departmanların, yetki mantığının ve arayüz kurallarının tek bağlayıcı kaydı. Bu bölüm S1.2, S1.2b, S1.3 ve S1.23 ile çelişen yerde geçerlidir. Kural: **her iş tek yerde durur; aynı işlev ikinci bir menüde tekrar edilmez.**

### 1. Yetki ve personel
1. Operatör personeli için ayrı sistem rolü yoktur. Operatör kullanıcısının yetkisi departman üyeliğinden ve sayfa izinlerinden gelir (S1.2b). "Sistem yöneticisi", "Ana acente" ve "Acente" rolleri personel rolü olarak kalkar. Sistem yöneticisi owner'ın kendisidir ve her yerde tam yetkilidir.
2. Owner yetkiyi yöneticilere verir; yöneticiler kendi ekiplerine devam ettirir. Owner isterse ATLAS'a ("şu personele şu yetkiyi ver") söyler; ATLAS yetkiyi hazırlar, owner onaylar, sistem uygular (S1.20 onay kuralı). Yetki ekranı yedek olarak kalır. Her yetki değişikliği audit'e yazılır (S1.2b).
3. Operatör personelini owner açar ve ilk şifreyi owner verir. Kullanıcılar ve yetkiler ekranı yalnız iç personel içindir; acente ve DMC kullanıcıları orada yönetilmez.

### 2. Operatör menüsü ve departmanlar
| Departman | Altında olanlar |
| --- | --- |
| **Panel** | Ana ekran; en üstte. |
| **Yönetim** | Kullanıcılar ve yetkiler (yalnız iç personel), Şirket bilgileri, Hesabım, AI Center, Denetim kaydı. "Acenteler ve kullanıcılar" ekranı ve Modül fiyatları bu departmandan kalkar. |
| **Ürün** (S1.2'de Product & Contracts) | Oteller, odalar, fiyat planları, otel kontratı yükleme (form + Excel), allotment, **Pazarlar**, otel sözleşme yönetimi. **Otelle ilgili her şey burada durur; otel operasyonu bu departmanda döner.** "Ürün ve Sözleşmeler" adlı grup kalkar. |
| **Dağıtım ve Fiyatlandırma** | S1.2'deki gibi, değişmedi. |
| **Rezervasyon** | Rezervasyonlar, Otel arama, Destek (vakalar ve SLA), voucher, proforma, Rebooking ve RateRelay. Oteller ve otel sözleşmesi bu departmanda **bulunmaz**. |
| **Operasyon** | Transfer, Tur, rehberlik, misafir listeleri, servis tedarikçileri; **transfer sözleşmesi yükle ve tur sözleşmesi / tur yükle** (S1.23). Tur ve transfer ürünleri ve sözleşmeleri yalnız burada durur. |
| **Charter** (S1.2'de Flight) | Ayrı ana başlıktır, Operasyon'un altında değildir. Adı Charter'dır (eski "Uçak" adı kalkar). İçeriği S1.17'dir; uçuş paketi V1 sonrasıdır (S1.27), bu sebeple menüde "yakında" olarak sönük görünür. |
| **Finans** | Para birimleri ve kurlar, defter, bakiyeler, faturalar, **Modül fiyatları**, satılabilir ürün fiyatlandırma, satış muhasebesi ve komisyonlar. Satılan ürünün hesabı ve komisyonu muhasebe tarafında yapılır. |
| **Ticari** | DMC Yönetimi; CRM (Satış hattı, Hatırlatma kuralları, Müşteri 360 — kendi alt başlığı altında, DMC Yönetimi'nin içinde değil); Duyurular; Sözleşmeler ve Legal (yalnız DMC ve müşteri sözleşmeleri); **Benim ticari alanım** (her kullanıcının kendi ticari alanı). |
| **İK, Entegrasyonlar, Raporlar** | S1.2'deki gibi, değişmedi. |

Hiçbir şartname modülü menüden kaldırılmaz veya gizlenmez (S1.22 madde 13); yapılmamış modül adıyla "yakında" olarak sönük görünür. Gizleme yalnız yetki veya kapalı anahtar sebebiyledir.

### 2b. Ürün departmanı: iki panelde aynı ekranlar (owner kararı, 27 Kasım 2026)
1. **Aynı ekranlar iki panelde:** Ürün işleri operatörde **Ürün** departmanında, DMC'de **My Products** altında aynı ekranlarla yapılır: oteller, odalar ve pansiyonlar, fiyat planları, kontrat yükleme (form + Excel, istisna kuyruğu), allotment ve release, stop-sale, SPO / erken rezervasyon, Pazarlar, sözleşme yönetimi, satışa açma (S1.26). Fark yalnız veri kapsamıdır: operatör BED4BOOK sahipli ürünleri, DMC kendi ürünlerini görür ve yönetir; yabancı kayıt 404 döner (S1.1, S1.26). Otel detayı içinde çalışan alt modül, departman giriş sayfasında "bağlı" sayılır ve ilgili sekmeyi açar.
2. **SPO ve erken rezervasyon:** İndirim, gecenin **net fiyatına**, markup ve platform payından **önce** uygulanır (otel kendi kontrat fiyatını düşürür). Uygun tekliflerden **en yüksek yüzde** kazanır, indirimler üst üste binmez. İade edilemez fiyat planına da uygulanır. Arama, teklif ve rezervasyon aynı fonksiyonla hesaplanır; fiyat anlık görüntüsü uygulanan teklifi taşır.
3. **Stop-sale kapsamı (V1):** oda × tarih aralığı yeterlidir; otel açık kalır, aralık dışı geceler etkilenmez. Fiyat planını pasife alma ayrı ve mevcut davranıştır.
4. **Yetki:** Ürün yükleme, SPO, stop-sale ve pazar kuralı işlemlerini DMC'de DMC yöneticisi ve `can load products` anahtarı açık alt acente yapar; operatörde Ürün departmanı yetkisi olan kullanıcı yapar (S1.2b). Yetkisiz çağrı reddedilir, yabancı kayıt 404 döner.
**Test ID:** S1-344 Ürün alt modülleri operatörde ve DMC'de aynı ekranlarla bağlıdır, kapsam sahiplikle sınırlıdır; S1-345 SPO indirimi net fiyata markup ve platform payından önce uygulanır, iade edilemez planda da uygulanır, en yüksek yüzde kazanır; S1-346 stop-sale oda × tarih kapatır, otel açık kalır; S1-347 yetkisiz kullanıcı ürün yükleme, SPO ve stop-sale işlemini yapamaz, yabancı kayıt 404 döner.

### 3. DMC açılışı ve hiyerarşi
1. Operatör DMC'yi **firma adı, yönetici e-postası ve paket** ile açar (S1.5); form başka alan istemez. Sistem DMC'ye e-posta gönderir. DMC kendi şifresini belirler, kendi onboarding'inde belgelerini yükler ve sözleşmesini doldurur. İki imza, dört onaylı belge ve admin onayı tamamlanana kadar DMC paneli kapalı kalır (S1.5).
2. Operatör kendi alt acentelerini de açabilir (S1.26). Operatörün açtığını yalnız operatör, DMC'nin açtığını yalnız o DMC yönetir.
3. **DMC kendi alanında bağımsızdır:** kendi kullanıcılarını, alt acentelerini ve onların yetkilerini kendisi belirler; kendi otel, transfer, tur ve kontrat yükleme alanı vardır (sözleşme kapsamı ve paket sınırında); personelinin yetkisini DMC verir. DMC yalnız kendi operasyonunu görür; operatör verisini, başka DMC'leri ve tedarikçileri görmez (S1.1).
4. Owner, DMC'nin hangi modülleri kullanabileceğini kısıtlayabilir (S1.6, S1.7).

### 3b. Paket ve modül fiyatları (owner kararı, 27 Kasım 2026)
1. **DMC sözleşmesi yıllıktır; DMC için aylık sözleşme açılmaz.** Aylık ve yıllık fiyat, DMC'nin satın aldığı **paketler ve modüller (eklentiler: CRM, AI vb.)** içindir: her paketin ve modülün aylık ve yıllık fiyatı vardır, ikisi birlikte tanımlanır. Fiyatlar paket ve DMC bazında belirlenebilir; kodda sabit fiyat bulunmaz (S2 ilke 2, S2-A1). Fiyatlar Finans → **Modül fiyatları** ekranında tutulur. **S1.6 ile ilişki:** S1.6 "Modül fiyatlandırma" bölümü fiyat tipini (ücretsiz / sabit aylık / başarı payı / sabit aylık + başarı payı) ve modül bazında paket ve DMC fiyatını tanımlar; bu bölüm ona **dönem (aylık / yıllık), indirim, yenileme, ödeme bildirimi ve kapanma** kurallarını ekler ve S1.6 ile çelişmez. S1.6'da "şimdilik ücretsiz" yazan modüllerde (CRM, Transfer, HR, Tur) bu bölümün ücret, fatura ve kapanma kuralları owner panelden fiyat girene kadar uygulanmaz. Hangi paketin hangi modülü açtığı (paket × modül matrisi) S1.6 / S1.2'de olduğu gibi Ticari'de kalır.
2. **Ticari** paketi ve modülleri DMC'ye satar; DMC'nin seçtiği dönem (aylık veya yıllık) DMC kaydında tutulur. **Finans** o fiyat ve döneme göre faturayı keser, tahsilatı kaydeder ve deftere yazar (S1.9 tahsilat ve ödeme kaydı kuralları). DMC yalnız kendi paket ve modül ücretini görür; başka DMC'nin fiyatını görmez.
3. AI paketi ücreti bu kuralla faturalanır; DMC hiçbir yüzeyde AI maliyetini, model fiyatını veya operatör marjını görmez (S1.19).
4. **İndirim:** Operatör isterse paket ve DMC bazında indirim uygular (indirim oranı ve kapsamı fiyat kaydında görünür, audit'e yazılır).
5. **Yenileme:** Sözleşme, taraflardan biri müdahale etmedikçe **otomatik yenilenir**.
6. **Ödenmeyen ücret (yıllık sözleşme):** Ödeme tarihinden **10 gün önce** DMC'ye ve operatöre bildirim gider. Ödeme tarihinden **5 gün önce** "ödenmezse paket kapanacak" bildirimi gider. Ödeme tarihinde ücret hâlâ ödenmemişse paket **aynı gün kapanır**. Kapanma, S1.5 madde 7'deki askı akışıyla aynı kapıdan yürür; ödeme alınınca yeniden açma, diğer onay şartlarını baypas etmez.
7. **Para birimi:** Fiyatlar her para biriminde tanımlanabilir. Modül fiyatları ekranında para birimi seçicisi ve para birimine göre filtre bulunur (S1.30 madde 4.3 arama, filtre ve sayfalama kuralı da geçerlidir).
8. **Aylık paket ve modül ücreti ödenmezse:** 3c'deki bildirim takvimi uygulanır (vadeden 7 gün önce başlayan günlük hatırlatma, kapanma uyarısı); ödeme tarihinde ücret hâlâ ödenmemişse paket **aynı gün kapanır**. Kapanan paket yalnız o paketin modüllerini kapatır, DMC sözleşmesini ve temel rezervasyon işlevlerini kapatmaz (S2 ilke 6).

### 3d. Paket katmanları ve satış stratejisi (owner kararı, 27 Kasım 2026)
1. Her modül ve eklenti (CRM, AI vb.) için operatör **katmanlı paketler** tanımlar (ör. Ücretsiz, Küçük, Orta, Ultra). Katman adları, sayısı, kotaları, özellik sınırları ve fiyatları operatör ekranından tanımlanır; kodda sabit değildir.
2. **Ücretsiz paket vardır** ve kısıtlıdır: DMC modülü deneyip beğenirse üst pakete geçer. Ücretsiz paket, AI için ücretsiz model kullanmak demek değildir; sağlayıcı ücretli kalır ve maliyet operatörün Giderler kalemine yazılır (S1.19, S2 ilke 3).
3. DMC panelinde mevcut paketini, **tüketimini ve kotasını** ve üstündeki paketleri görür; paketler karşılaştırmalı sunulur. Tüketim kota eşiklerinde (%80, %100) uyarı üretir (S2-A2).
4. Operatör Ticari'de **tüketim ve yenileme listesini** görür: hangi DMC hangi pakette, ne kadar tüketti, hangi paketi yenilenecek, hangisi kotasına yaklaştı. Liste arama, filtre ve sayfalama kurallarına uyar (madde 4.3).
5. Sistem, paket, katman, kota, fiyat ve dönem verisini bu şekilde operatörün yönetebileceği yapıda tutar; yeni paket veya kampanya kod değişikliği gerektirmez.
6. **Üst pakete geçiş:** DMC üst paket için istek açar; geçiş **Ticari onayıyla** olur. Onaydan önce paket değişmez; istek, onay veya ret audit'e yazılır ve DMC'ye bildirilir.

### 3c. Ödeme bildirimleri (owner kararı, 27 Kasım 2026)
1. **Ödemeyle ilgili her kalemde** (paket ve modül ücreti, cari bakiye, rezervasyon ödeme süresi, kredi limiti ödemesi) bildirim zorunludur. Tespiti yapay zekâ yapar (LEDGER ajanı, S1.21 ve iş planı AG4); ödeme vadesi takvimi sistem verisinden okunur, kullanıcı elle takip etmez.
2. **Muhatap** ödemeyi yapacak taraftır: kişi, şirket, DMC veya alt acente. Bildirim ödeme tarihinden **7 gün önce başlar ve her gün** gider, ödeme yapılana kadar sürer.
3. Ödenmemesi hâlinde **iptal veya kapanma** doğuran kalemlerde (rezervasyon ödeme süresi, paket ücreti), iptal / kapanma gününden önce "ödeme yapılmazsa iptal olacak (kapanacak), ödeme yapılmalıdır" bildirimi gider. Yıllık paket ücretinde ilk bildirim ödeme tarihinden 10 gün önce, "kapanacak" uyarısı 5 gün önce gider (3b madde 6); 7 günlük günlük hatırlatma da bu sürede çalışır.
4. Kanal e-postadır ve panel bildirimidir (zil). DMC'nin kendi alt acentesine giden bildirim DMC'nin kendi posta ayarıyla gider (S1.21). Ödeme alındığı anda hatırlatmalar durur.
5. Gönderilen her bildirim audit'e yazılır (kime, ne zaman, hangi kalem). Bildirim, başka tarafın kimliğini, net fiyatı veya marjı açığa çıkarmaz (S1.1).

### 3e. Fatura, tahsilat ve defter altyapısı (owner kararı, 27 Kasım 2026)

1. **Belge türü:** paket ve modül ücreti için sistem kendi belgesini otomatik keser. BED4BOOK şirketi kurulana kadar bu belge **proforma faturadır** (mevcut proforma altyapısı; resmi fatura değildir, damga eklenmez). Şirket kurulup fatura kesen firma bilgisi (unvan, adres, vergi dairesi, vergi no) platform ayarlarına girildikten sonra aynı akış resmi faturaya geçer; resmi e-fatura (GİB) entegrasyonu ayrı karardır.
2. **Dönem:** aylık pakete aylık, yıllık pakete yıllık belge; dönem başına tek belge. Numara firma ve yıl bazlıdır; kesilen belge değişmez, düzeltme yeni belge ile yapılır.
3. **Tahsilat:** Finans "ödeme alındı" kaydını elle girer, kayıt onaya düşer; onaylanınca deftere yazılır ve belge ödendi olur. Kartla online ödeme ve banka ekstresi eşleştirme bu kapsamda değildir.
4. **Defter:** ödeme, tahsilat ve ücret kayıt türleri ile banka / kasa karşı tarafı eklenir; defter tek bakiye kaynağı kalır, mevcut rezervasyon kayıtları değişmez.
5. **Vadesi geçen:** vadesi geçen liste ve §3c hatırlatmaları (7 gün önceden günlük, 10 ve 5 gün uyarıları) bu kayıtlardan çalışır.
6. **Zamanlayıcı:** yenileme, vade günü kapanma ve bildirimler günlük çalışan bir iş ile yürür; her kapanma ve açılma audit'e yazılır.
7. **Yetki:** Finans uçları `finance` modül yetkisini her istekte denetler; tenant testleri yeşil olmadan merge edilmez.
8. **Kapsam dışı:** komisyon faturası ve mahsup, alacak yaşlandırma raporu, ülke hesap planı.

**Test ID:** S1-340 belge şirket kurulana kadar proforma olarak kesilir, firma bilgisi girilince resmi faturaya geçer; S1-341 dönem başına tek belge, numara firma ve yıl bazlı, kesilen belge değişmez; S1-342 ödeme kaydı onaysız deftere yazılmaz, onayla defter dengeli yazılır ve belge ödendi olur; S1-343 yetkisiz kullanıcı finans uçlarına erişemez, başka DMC kaydı 404.

### 4. Arayüz kuralları (operatör, DMC ve alt acente panelleri)
1. **Üst çubuk** www.bed4book.com'un başlığıyla birebir aynıdır (`docs/ui-reference/paketler-arama-v1/` kuralları). Panelin eski üst çubuğu kalkar; bildirim zili, tek global arama, My Work, AI asistan ve kullanıcı menüsü yeni üst çubukta yer alır (S1.11).
2. **Dil seçici yalnız üst çubukta ve tek tanedir** (TR / EN / AR / RU). Seçim kullanıcı profiline kaydedilir; yoksa tarayıcı dili, yoksa İngilizce; IP ile tespit yoktur (S1.8). **Biçimi tek bir açılır listedir (owner kararı, 29 Kasım 2026):** üst çubukta yalnız geçerli dil görünür, diğer diller liste açılınca seçilir; yan yana dil düğmeleri kullanılmaz. Kurumsal sitede de aynıdır.
3. **Tablolar kompakttır:** dev kartlar ve ekranı dolduran formlar kullanılmaz. **Her menü sayfasında arama, filtre ve sayfalama vardır;** sütun seçimi, kayıtlı filtre ve indirme S1.11'e göredir.
4. **Para birimleri** yalnız Finans içindedir: tek kompakt tablo ve tek bir ekle / etkinleştir paneli. Başka bir menüde para birimi yönetimi bulunmaz.
5. **Duyurular:** Owner ATLAS'a duyuruyu söyler; ATLAS TR / EN / AR / RU çevirir ve owner onayından sonra yayınlar. Elle giriş için kompakt bir ekran yedek olarak kalır. Hedef, zamanlama ve okundu bilgisi S1.2b'deki gibidir.
6. **Departman giriş sayfaları** S1.22 madde 13'e göredir.
7. **Tek tip takvim (owner kararı, 29 Kasım 2026):** Uygulamadaki her tarih alanı otel aramasındaki bed4book takvimini kullanır: başlangıç–bitiş çiftlerinde aralık seçimi, tek tarihte (transfer, tur, uçuş) tek gün seçimi. Tarayıcının kendi tarih penceresi hiçbir ekranda açılmaz. Açılan takvim her zaman diğer içeriğin üstünde durur ve tıklanabilir.
8. **Kullanıcı profili (owner kararı, 29 Kasım 2026):** Her kullanıcının "Hesabım" içinde bir profili vardır ve yalnız şunları gösterir: kimlik (ad, e-posta, rol), dil, bağlı olduğu departman(lar) ve kendi etkili yetkileri (salt okunur). Başka bilgi gösterilmez. Yetkiyi yönetici verir (madde 1.2, S1.2b); kullanıcı kendi yetkisini değiştiremez. Menüde yalnız yetkisi olan departman ve sayfalar görünür (S1-321).
9. **Envanter ekranı (owner kararı, 29 Kasım 2026):** Kontenjan ve fiyat takvimi kompakttır (bir ay, kayıt formuyla birlikte tek ekrana sığar). Stop-sale ve SPO / erken rezervasyon sekmeleri de aynı takvimi kendi verileriyle gösterir (kapalı günler oda bazında, kampanya rezervasyon ve konaklama pencereleri). Release günü ve minimum konaklama takvimden girilir ve kaydedilir. Aynı ekran DMC'de My Products altında aynı kurallarla çalışır (madde 3.1).

### 5. Kurumsal site (S1.25'e ek)
1. **Başvuru Paneli formu** ana sayfanın en üstündeki hero içindedir: dünya küresi ortada ve dönerek durur, başlık küçüktür, form kürenin yanındadır. Tasarım ve renkler korunur.
2. Hero ve alt bölümlerde global sorular ve arka ofis (back office) mesajı yer alır. "Dönüşü durdur" düğmesi ve "NASA Blue Marble" ibaresi kaldırılır.
3. "Global bağlantı ağı" ve "Örnek iş akışı" bölümleri kaldırılır. "Yol haritası" kalır. "Hakkımızda" sayfanın en altına taşınır.
4. "Ekosistem" metni yeniden yazılır; yalnız `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md`'de izin verilen iddialar kullanılır (S1.25).
5. Dil seçici yalnız üst çubukta ve tektir.
6. **Sayı yok, özellik şeridi var (owner kararı, 29 Kasım 2026):** Hero altındaki şerit doğrulanamayan sayı (kontrat, DMC, otel, ülke adedi) göstermez; platformun özelliklerini anlatır (merkezi pazaryeri, akıllı dağıtım, kontrat ve fiyat yönetimi, API ve entegrasyon, yapay zekâ ve otomasyon, 7/24 operasyon). Bölge bazlı otel sayıları da kullanılmaz.
7. **Tanıtım videosu alanı:** Ana sayfada bir video alanı bulunur; video gelene kadar oynatma düğmesi olmadan "yakında" olarak durur.
8. **Marka:** Yalnız depodaki orijinal logo kullanılır; logo çeşitlemesi üretilmez. Marka tescilli olana kadar **® işareti hiçbir yerde kullanılmaz**.
9. **İletişim bilgileri (yalnız kurumsal sitede; uygulamada gösterilmez):** İletişim bölümünde ve alt bilgide Isa Köşker — Founder, telefon +90 532 725 31 07, e-posta founder@bed4book.com, www.bed4book.com yer alır; telefon ve e-posta tıklanabilir bağlantıdır ve schema.org `Organization` verisine yazılır.
**Test ID (madde 6–9):** S1-365 sitede doğrulanamayan sayı ve ® işareti yoktur, logo orijinal dosyadır; S1-366 iletişim bölümü ve alt bilgi dört dilde telefon, e-posta ve site adresini tıklanabilir gösterir, uygulama ekranlarında bu bilgiler yoktur; S1-367 video alanı video yokken "yakında" durumundadır ve bozuk oynatıcı göstermez.

**Kabul kriterleri:** Menü bu bölümdeki departmanlara göre görünür; Oteller, otel sözleşmesi ve Pazarlar yalnız Ürün'dedir; hiçbir iş iki menüde yoktur; personel rol listesi yoktur; üst çubuk ve dil seçici kurumsal siteyle aynıdır; her menü sayfasında arama, filtre ve sayfalama vardır.
**Test ID:** S1-348 dil seçici tek açılır listedir, üst çubuktadır, sayfada başka dil denetimi yoktur; S1-349 uygulamada tarayıcı tarih penceresi açan alan yoktur, takvim sonuç ve kartların üstünde açılır ve gün seçilebilir; S1-350 profil yalnız kimlik, dil, departman ve kendi yetkilerini gösterir, kullanıcı yetkisini değiştiremez; S1-351 takvimden girilen release günü ve minimum konaklama kaydedilir, okunur ve aramada sözleşmeden yüklenenle aynı kuralla uygulanır; stop-sale ve SPO / EB takvimde görünür; S1-320 operatör menüsü departman ve içerikleri (Ürün'de Oteller / otel sözleşmesi / Pazarlar; Rezervasyon'da Oteller yok; "Ürün ve Sözleşmeler" grubu yok; Charter ayrı ana başlık); S1-321 personel rol seçeneği yok, yetki departman ve sayfa izninden gelir, Yönetim'de acente / DMC kullanıcı yönetimi yok; S1-322 üst çubuk kurumsal siteyle aynı, tek dil seçici, dil sırası profil → tarayıcı → İngilizce; S1-323 her menü sayfasında arama, filtre ve sayfalama, kompakt tablo; S1-324 para birimleri yalnız Finans'ta, tek tablo ve tek panel; S1-325 Modül fiyatları ve satılabilir ürün fiyatlandırma Finans'ta; S1-326 Sözleşmeler ve Legal Ticari'de ve yalnız DMC / müşteri sözleşmeleri; S1-327 Benim ticari alanım kullanıcıya özel; S1-328 duyuru ATLAS ile dört dilde hazırlanır, owner onayıyla yayınlanır, elle ekran yedek; S1-329 DMC açma formu yalnız firma adı, e-posta, paket ister ve DMC e-posta ile kendi şifresini belirler; S1-330 DMC kendi kullanıcı, alt acente ve yükleme alanını yönetir, personel yetkisini DMC verir, başka DMC ve operatör verisi 404; S1-331 kurumsal site: form hero'nun üstünde, küre ortada, kaldırılan bölümler yok, Hakkımızda en altta; S1-332 transfer ve tur sözleşmesi yükleme yalnız Operasyon / DMC Operasyon alanında. S1-333 paket ve modül için aylık ve yıllık fiyat tanımlanır; Ticari satar, Finans seçilen döneme göre fatura keser ve tahsilatı deftere yazar; DMC yalnız kendi ücretini görür. S1-334 operatör indirim uygular ve audit'e yazılır; sözleşme müdahale edilmedikçe otomatik yenilenir; S1-335 yıllık ücret ödenmezse 10 gün ve 5 gün önce bildirim gider, ödeme tarihinde aynı gün kapanır, ödeme sonrası yeniden açma onay şartlarını baypas etmez; S1-338 operatör bir modül için ücretsiz dahil katmanlı paket tanımlar, kota ve fiyat kodsuz değişir; ücretsiz paket kısıtlarına uyar; S1-339 DMC kendi paketini, tüketimini ve üst paketleri görür, operatör Ticari'de tüketim ve yenileme listesini filtreyle görür, kota eşiğinde uyarı gider; aylık paket ödenmezse yalnız o paketin modülleri kapanır; üst pakete geçiş Ticari onayı olmadan uygulanmaz. S1-337 ödeme vadesinden 7 gün önce başlayarak her gün muhataba (kişi, şirket, DMC, alt acente) hatırlatma gider; iptal / kapanma doğuran kalemde iptal gününden önce uyarı gider; ödeme alınınca durur, audit'e yazılır, DMC bildirimi DMC'nin posta ayarıyla gider. S1-336 fiyat her para biriminde tanımlanır, ekranda para birimi seçicisi ve filtresi vardır.

## S1.31 Otel etkinlik ekleri — özel gün, gala yemeği ve diğer organizasyonlar (owner kararı, 29 Kasım 2026)
**Karar:** Otelin belirli tarihlerde uyguladığı ekler (yılbaşı / Noel gala yemeği, özel gün, diğer organizasyonlar) kontrata bağlı **etkinlik eki** olarak sisteme girer. V1 kapsamındadır (otel akışı); sırası iş planındadır.
1. **Kim yükler:** kontratı yükleyen taraf (operatör kendi ürününde, DMC kendi ürününde; S1.26, S1.30 madde 3.1). Koşulu her zaman fiyatı yükleyen belirler (18 Kasım ilkesi). Form ve Excel yüklemesinde aynı alanlar vardır.
2. **Alanlar:** ad, etkinlik tarihi (tek gün veya aralık), **zorunlu / isteğe bağlı**, yetişkin fiyatı, çocuk yaş bandı fiyatları (bantlar kontrattaki çocuk bantlarıdır; bebek ücretsiz ise 0 girilir), para birimi kontratın para birimidir, geçerli pansiyon tipleri (boş ise tümü).
3. **Ücret esası kişi başıdır** (yetişkin ve çocuk bandına göre); oda başı ek tanımlanmaz.
4. **Tetikleme:** misafir etkinlik gecesinde otelde konaklıyorsa uygulanır (giriş ≤ etkinlik tarihi < çıkış).
5. **Zorunlu ek** aramada ve rezervasyonda satış toplamına dahildir; fiyat dökümünde, voucher ve proformada adıyla ayrı satır olarak görünür. Acenteden gizlenmez. İptal koşulu rezervasyonun iptal koşuluyla aynıdır.
6. **İsteğe bağlı ek** V1'de otel ve teklif detayında yalnız bilgi olarak gösterilir; satışı V1 sonrasıdır.
7. **Fiyat zinciri (owner kararı, 29 Kasım 2026):** zorunlu ek fiyat zincirine girer: otel fiyatıyla aynı kurallarla platform marjı ve alıcı markup'ı uygulanır (S1.24, S1.24b müşteri markup'ı dahil); SPO / erken rezervasyon indirimi eke uygulanmaz. Ek **kişi başıdır ve çocuklar dahildir:** her yetişkin yetişkin fiyatını, her çocuk kendi yaş bandının fiyatını öder; bandı tanımlı olmayan çocuk için yükleme reddedilir (eksik bant sessizce 0 sayılmaz); ücretsiz bant açıkça 0 girilir.
8. Envanter takviminde etkinlik günleri işaretli görünür (S1.30 madde 4.9).
**Araştırma notu:** Tourpaq ve Clock PMS+ kılavuzları (kontrat düzeyinde, yaş bandına göre kişi başı, etkinlik gecesinde otelde olana uygulanır, zorunlu olan toplam fiyata dahil); bunlar yalnız referanstır.
**Test ID:** S1-352 etkinlik eki form ve Excel ile yüklenir; zorunlu alan eksikse 400 ve hiçbir şey yazılmaz; başka sahibin oteli 404; S1-353 zorunlu ek yalnız etkinlik gecesini kapsayan konaklamada, yetişkin ve çocuk bandına göre kişi başı uygulanır (2 yetişkin + 2 farklı bantta çocuk = dört ayrı kişi fiyatı); marj ve markup otel fiyatıyla aynı zincirden geçer, SPO indirimi eke uygulanmaz; eksik çocuk bandı olan yükleme 400 döner; S1-354 zorunlu ek toplamda, dökümde, voucher ve proformada adıyla görünür; isteğe bağlı ek toplama girmez; S1-355 takvimde etkinlik günü işaretlidir.

## S1.32 Otel arama sonuçları — otel bazında liste, oda seçenekleri otelin içinde, otel detayı (owner kararı, 29 Kasım 2026)
**Karar:** Otel arama sonuç listesi oda bazında değil **otel bazında** gösterilir. V1 kapsamındadır (otel akışı). Tek kazanan fiyat kuralı (Arama Motoru şartnamesi §2.2) **değişmez** (owner teyidi, 29 Kasım 2026): aynı otel, aynı oda, aynı pansiyon ve aynı koşul birden çok DMC / tedarikçiden geliyorsa yalnız en düşük fiyatlı olan görünür; oda tipi, pansiyon veya koşulu farklı olanlar ayrı seçeneklerdir. Bu bölüm yalnız listenin biçimini belirler.
1. **Otel başına tek kart:** Aynı otel (birden çok DMC'den gelse de, `group_key`) listede bir kez görünür; oda tipleri listede ayrı ayrı görünmez. Kart **kompakttır** (S1.30 madde 4.3): otel fotoğrafı (S1.33; yoksa yer tutucu), otel adı, yıldız / kategori, bölge, en düşük seçeneğin oda tipi ve pansiyonu, **toplam fiyat**, "Odayı Seç" düğmesi.
2. **Kartta her zaman toplam fiyat görünür:** aramanın tamamı (bütün geceler, bütün odalar, bütün misafirler; zorunlu ekler dahil, S1.31) için o otelin aramaya ve seçili filtrelere uyan **en düşük** seçeneğinin toplamı. Kişi başı veya gecelik fiyat kartta gösterilmez. Üstü çizili eski fiyat ve indirim yüzdesi yalnız gerçek bir SPO / erken rezervasyon indirimi uygulanmışsa gösterilir.
3. **Liste ve sıralama:** Aramaya ve filtrelere uyan **bütün oteller** listelenir; liste sayfalıdır (S1.30 madde 4.3) ve varsayılan sıra otelin en düşük toplam fiyatına göre artandır (eşitlikte deterministik). Gruplama, sıralama ve sayfalama sunucuda yapılır. Listenin üstündeki özet otel ve oda seçeneği sayısını verir ("128 otel · 923 oda seçeneği").
4. **Ekran dili:** Bu ekranlarda satılabilir fiyatlar için "teklif" sözü kullanılmaz ("oda seçeneği" / "fiyat"); acente buradan doğrudan rezervasyon yapar.
5. **Filtreler otel sayar:** Bir otelin en az bir oda seçeneği filtreye uyuyorsa otel listede kalır ve içinde yalnız uyan seçenekler görünür. Filtre seçeneklerinin yanındaki sayılar (pansiyon, yıldız vb.) otel sayısıdır. Aynı filtre iki kez etiket olarak eklenemez (büyük / küçük harf farkı ayrı filtre değildir).
6. **"Odayı Seç" / tek tık — yerinde açılır:** Karta veya "Odayı Seç" düğmesine tek tıklanınca kart aşağı doğru açılır ve otelin oda seçenekleri minimal, sıkı bir tabloda görünür: oda tipi, pansiyon, iptal koşulu, toplam fiyat, "Rezervasyon yap". Seçenekler en düşükten yükseğe sıralıdır; otelin aramaya uyan bütün oda tipleri görünür. Bu adım rezervasyon ekranına götürmez.
7. **Çift tık — ayrı sekmede detay sayfası:** Karta çift tıklanınca aynı otel **ayrı sekmede detay sayfasında** açılır (aynı oda seçenekleri tablosu, aynı arama ölçütleri; adres paylaşılabilir ve yenilemede aynı aramayı gösterir). Dokunmatik cihazlar ve keşfedilebilirlik için kartta ayrıca bir **"ayrı sayfada aç"** simgesi vardır; çift tık ile aynı sayfayı açar. Alt alan adları ertelendiği için detay sayfası şimdilik mevcut uygulamanın içinde bir sayfadır; alan adı taşımasında (M4b) ekran değişmez.
8. **Rezervasyon akışı** her iki yerde aynıdır: oda tipini seç → "Rezervasyon yap" → misafir isimleri → rezervasyon (yeniden doğrulama ve fiyat farkı kuralı Arama Motoru §2.3'teki gibidir). Oda seçilmeden rezervasyon ekranına gidilmez.
9. **İptal koşulu metni:** İptal koşulu hiçbir ekranda ham veri (JSON) olarak görünmez; kullanıcının dilinde tek satır okunur metindir ("28 Kas 23:59'a kadar ücretsiz, sonrası 139,99 EUR").
**Kabul kriterleri:** Aynı otel listede bir kez görünür; liste en düşük toplam fiyata göre sıralı ve sayfalıdır; kartta toplam fiyat vardır; tek tık yerinde açar, çift tık ve simge detay sayfasını ayrı sekmede açar; iki yoldan da rezervasyon tamamlanır; ekranda JSON ve "teklif" sözü yoktur.
**Test ID:** S1-356 arama yanıtı otel bazındadır: aynı otel (birden çok sahipten gelse de) bir kez gelir, toplam fiyata göre artan ve deterministik sıra, otel toplamı o otelin filtreye uyan en düşük seçeneğidir, sayfalama otel sayar, otel ve seçenek toplamları yanıttadır; tek kazanan kuralı değişmez (eşdeğer pahalı seçenek yanıtta yoktur); S1-357 otel içi liste: filtreye uyan bütün oda seçenekleri en düşükten yükseğe; filtre sayaçları otel sayar; tenant ve görünürlük kuralları değişmez (yabancı tenant seçeneği sayıya ve listeye girmez); S1-358 arayüz: kompakt otel kartı ve toplam fiyat, tek tık / "Odayı Seç" yerinde açılma, çift tık ve "ayrı sayfada aç" simgesi ayrı sekmede detay sayfası, yinelenen filtre etiketi yok, "teklif" sözü yok; S1-359 iptal koşulu arama, detay ve rezervasyon ekranlarında okunur metindir, JSON görünmez; S1-360 detay sayfasından ve yerinde açılan karttan rezervasyon aynı akışla tamamlanır (oda seçimi → misafir isimleri → rezervasyon).

## S1.33 Otel içeriği — otel ve oda fotoğrafları, adres ve iletişim (owner kararı, 29 Kasım 2026)
**Karar:** Her otelin fotoğrafları, oda fotoğrafları, adresi ve iletişim bilgisi sistemde tutulur ve arama kartında, otel detayında ve oda seçeneklerinde gösterilir. Doğrulanmamış içerik yayınlanmaz.
1. **Kaynak sırası:** (a) tedarikçi içeriği: oteli satan tedarikçinin içerik servisinden gelen fotoğraf, adres ve koordinat (Hotelbeds içeriği; kendi otellerimizle eşleştirme yalnız canlı tedarikçi kontratından sonra, S4.5); (b) kontratı yükleyenin (operatör / DMC) kendi yüklediği fotoğraf ve bilgiler; (c) **yapay zekâ ile toplama:** sistem otelin resmi web sitesini bulur, aynı otel olduğunu ad + adres + konumla doğrular, otel ve oda fotoğraflarını, adres ve iletişim bilgisini **öneri** olarak hazırlar.
2. **İnsan onayı zorunludur:** (c) ile bulunan içerik yayınlanmadan önce yetkili kullanıcıya (Ürün departmanı) kaynak adresiyle birlikte gösterilir; kullanıcı onaylarsa sistem yükler, reddederse hiçbir şey yüklenmez. Sistem doğrulayamadığı oteli hiç önermez.
3. **"Fotoğrafsız" listesi:** Hiçbir kaynaktan doğrulanmış fotoğrafı olmayan otel "fotoğrafsız" olarak işaretlenir ve Ürün departmanında filtrelenebilir bir listede görünür; kullanıcı fotoğrafı kendisi bulup yükler. Fotoğrafsız otel satıştan kalkmaz; kartta yer tutucu görünür.
4. **Kayıt:** Her fotoğraf ve bilginin kaynağı (tedarikçi / yükleyen / yapay zekâ önerisi + kaynak adresi), onaylayan kullanıcı ve zamanı saklanır; içerik sonradan kaldırılabilir. Fotoğraf kullanım hakkı yükleyenin / onaylayanın sorumluluğundadır; otelden gelen kaldırma talebi aynı gün uygulanır.
5. **Sıra (V1 / sonrası):** V1: arama kartında ve detayda fotoğraf gösterimi, tedarikçi içeriği olan otellerde fotoğraf + adres, "fotoğrafsız" işareti ve listesi. Pilot sonrası: dosya yükleme ve saklama altyapısı, oda fotoğrafları, yapay zekâ ile toplama + onay ekranı.
**Test ID:** S1-361 arama kartı ve detay, fotoğrafı olan otelde fotoğrafı, olmayanda yer tutucuyu gösterir; fotoğrafsız otel satılabilir kalır; S1-362 "fotoğrafsız" listesi yalnız doğrulanmış fotoğrafı olmayan otelleri verir, filtrelenir ve indirilebilir (S1-115); S1-363 yapay zekâ önerisi onaylanmadan hiçbir ekranda görünmez; ret hiçbir şey yazmaz; onay kaynağı, kullanıcıyı ve zamanı kaydeder; S1-364 başka sahibin oteline içerik yüklenemez (404), her içerik kaydında kaynak vardır.

## S1.34 Sade ve yoğun ekran — ölçü standardı (owner kararı, 29 Kasım 2026)
**Karar:** Ekranlar gereğinden büyük ve kalabalıktır; bütün arayüzler (operatör, DMC, alt acente, giriş sayfaları) aşağıdaki ölçülere ve sadelik kurallarına uyar. Bu bölüm S1.30 madde 4'ü tamamlar; tasarım skill'lerinin önerileri bu ölçüleri aşamaz (sıra: şartname → uygunluk testi → skill çıktısı). Önce ortak stil dosyasında bir kez uygulanır, sonra ekran ekran düzeltilir.
1. **Ölçüler:** gövde ve tablo yazısı 13 px, sayfa başlığı en çok 18 px; tablo satırı en çok 32 px; giriş alanı, seçim kutusu ve düğme en çok 32 px yükseklik; kutu / panel iç boşluğu 8–12 px, öğeler arası boşluk en çok 12 px; yan menü açıkken en çok 220 px genişlikte ve simgelere daraltılabilir. Alanlar içeriğe göre genişlikte durur; tek bir kısa alan sayfanın bütün genişliğine yayılmaz.
2. **Üst çubuk** S1.30 madde 4.1'deki gibi kurumsal siteyle aynıdır ve yüksekliği değişmez (109 px). **Kırmızı dalga çizgisi düğmelerin, dil seçicinin ve logonun arkasından geçmez;** çubuğun alt kenarında durur, düğme yazıları her zaman okunur. Kurumsal sitede de aynıdır.
3. **Listelerde kapalı satır sadedir (bütün listeler):** kapalı satırda yalnız kaydın kimliği (ad / numara) ve durumu ile o listeye özgü en çok iki ana alan görünür (örn. rezervasyonda tarih ve tutar). **Otel listesinde kapalı satırda yalnız otel adı ve durum vardır.** Diğer bilgiler (odalar, fiyat planları, yayınlar, sahip acente vb.) satıra tıklanınca aynı satırın altında açılır. Sütun seçici (S1.11) kullanıcıya ek sütun açtırabilir; varsayılan görünüm bu kuraldır.
4. **İşlemler tek menüdedir:** satır başına düğme dizisi yerine tek bir "⋯" menüsü vardır; silme ve pasifleştirme onay ister, rezervasyonu veya bağlı kaydı olan kayıt silinemez (yalnız pasifleştirilir).
5. **Filtreler tek satırdadır:** kalıcı sol filtre paneli kullanılmaz; listenin üstünde tek satır arama, bir "Filtre" düğmesi (açılır panel) ve seçili filtrelerin silinebilir etiketleri bulunur.
6. **Formlar kapalı başlar:** yeni kayıt formları (yeni oda, yeni kampanya, yeni kullanıcı vb.) sayfada sürekli açık durmaz; bir düğmeyle yan panelde veya pencerede açılır ve kaydedince kapanır. Varsayılan değerler anlamlıdır (örn. kampanyada başlangıç ve bitiş aynı gün olarak doldurulmaz).
7. **Kullanıcıya iç not gösterilmez:** görev numarası (#…), "sunucu henüz göndermiyor", "API yalnızca…" gibi geliştirici notları hiçbir ekranda görünmez. Sunucusu hazır olmayan alan gizlenir veya "yakında" olarak pasif görünür; seçilip de kaydedilmeyen alan gösterilmez. Değeri olmayan alan "—" gösterir.
8. **Dil ve biçim:** Stop-sale, SPO, EB, allotment, release gibi sektör terimleri olduğu gibi kalır; diğer bütün metinler kullanıcının dilindedir (örn. "Contract rate" değil, dildeki karşılığı). Pansiyon kodları dildeki adıyla gösterilir (BB → "Oda + Kahvaltı", RO → "Sadece Oda"); sayı ve para kullanıcının dil biçimindedir (TR: 301,17 EUR). Uzun adlar kesildiğinde üzerine gelince tamamı görünür.
9. **Oda adı yalnız oda tipidir (owner kararı, 29 Kasım 2026):** ekranlarda (envanter sekmeleri, oda listesi, kampanya / stop-sale listeleri, arama ve voucher dahil) oda yalnız tip adıyla görünür, örn. "DUBLEX FAMILY ROOM LAND VIEW". Kontrattaki oda sayısı, m² ve "Can take additionally 2 infants…" gibi notlar adın parçası değildir; ayrı alanlarda saklanır (S1.35, S1.36) ve oda ayrıntısında gösterilir. Kontrattaki tam metin kaynağıyla birlikte kayıtta kalır.
10. **Envanter takvimi okunur (owner kararı, 29 Kasım 2026):** Kontenjan & Fiyat, Stop-sale ve SPO / EB sekmelerindeki ay takvimi sağa doğru uzamaz: genişliği sınırlıdır (içerik alanının en çok yarısı kadar, form yanında durur), hücreler yukarıdan aşağı yeterince yüksektir ve içindeki bilgi kesilmeden okunur (fiyat, kontenjan / kalan, stop, kampanya etiketi — en az üç satır). Kesilen metin yoktur; hücreye gelince ayrıntının tamamı görünür.
**Kabul kriterleri:** 1440 × 900 ekranda 15 satırlık bir liste, üst çubuk ve filtre satırıyla birlikte kaydırmadan sığar; hiçbir ekranda iç not veya görev numarası yoktur; otel listesi kapalı satırda yalnız ad ve durum gösterir.
**Test ID:** S1-368 ortak ölçüler: her liste sayfasında tablo satırı ≤ 32 px, alan ve düğme ≤ 32 px, gövde yazısı 13 px, 1440 × 900'de 15 satırlık liste kaydırmasız sığar (operatör ve DMC); S1-369 kapalı satır kuralı: otel listesinde yalnız ad ve durum, tıklayınca ayrıntı aynı satırın altında açılır, işlemler tek "⋯" menüsünde, silme onay ister ve bağlı kaydı olan kayıt silinemez; S1-370 kalıcı sol filtre paneli yoktur, filtre tek satır + açılır panel + etiketlerdir; S1-371 hiçbir ekranda görev numarası (`#` + rakam) veya geliştirici notu yoktur, yeni kayıt formları kapalı başlar; S1-372 üst çubukta dalga çizgisi düğme, dil seçici ve logonun arkasından geçmez (uygulama ve kurumsal site, 1440 ve 390); S1-373 pansiyon adı, sayı ve para biçimi dile göredir, sektör terimleri sabittir; S1-381 hiçbir ekranda oda adında oda sayısı, m² veya kapasite notu yoktur (kontrat yüklemesinden gelen odalar dahil), tam kontrat metni oda ayrıntısındadır; S1-382 envanter takvimi üç sekmede de 1440 genişlikte içerik alanının yarısını aşmaz, hücre en az üç satır gösterir ve hiçbir hücre metni kesilmez (operatör ve DMC).

## S1.35 Sözleşme yüklemede oda kapasitesi (owner kararı, 29 Kasım 2026)
**Karar:** Sözleşme (Excel / PDF / form) ile açılan her odanın yetişkin, çocuk ve bebek kapasitesi sözleşmeden alınır. Bugüne kadar yükleme odayı yalnız adıyla açtığı için kapasite varsayılan değerde (2 yetişkin, 0 çocuk) kalıyor ve çocuklu aramada bu odalar hiç çıkmıyordu.
1. Yükleyici kapasiteyi sözleşmenin oda tanımından ve doluluk fiyatlarından okur (örn. "2 bebek ücretsiz kalabilir", çocuklu doluluk fiyatı).
2. **Okunamayan kapasite sorulur:** yükleme önizlemesinde kapasitesi okunamayan oda işaretlenir ve kullanıcı girmeden yükleme onaylanamaz; kapasite sessizce varsayılan değerle yazılmaz.
3. Yeniden yüklemede sözleşmedeki kapasite odaya yazılır; elle düzeltilmiş kapasite kullanıcıya gösterilerek değiştirilir.
4. Daha önce yüklenmiş odalar bir kez düzeltilir: kapasite import kaydındaki sözleşme verisinden yeniden hesaplanır; hesaplanamayan odalar Ürün departmanında "kapasite eksik" listesinde görünür.
**Test ID:** S1-374 sözleşmede çocuk / bebek kabul eden oda çocuk kapasitesiyle açılır ve 2 yetişkin + 1 çocuk aramasında bulunur; S1-375 kapasitesi okunamayan oda önizlemede işaretlenir, kapasite girilmeden onay 400 döner ve hiçbir şey yazılmaz; eski odaların düzeltmesi tekrar çalıştırıldığında aynı sonucu verir.

## S1.36 Kontrat Excel'leri olduğu gibi okunur — hiçbir şey atlanmaz, hiçbir şey uydurulmaz (owner kararı, 29 Kasım 2026)
**Karar:** Otel kontratları otelin kendi Excel formatında yüklenir ve sistem bu formatları **olduğu gibi** okur. Sabit bir şablon beklenmez. Kontratta yazmayan hiçbir değer sistem tarafından üretilmez; okunamayan veya belirsiz her şey kullanıcıya sorulur. Referans formatlar `tests/fixtures/contract-formats/` altındadır (Rixos Premium Belek, Rixos Sungate, Granada Okurcalar, Serenity Queen, Sejour örneği; kişisel bilgiler çıkarılmıştır) ve beklenen okuma `docs/analysis/CONTRACT_FORMATS_1.md`'dedir. Bugünkü yükleyici bu beş formattan dördünü hiç okumamaktadır (oda altında "Allotment" satırı arar).
1. **Okunan her şey:** otel, bölge, konsept / pansiyon, para birimi, dönemler (bir sütunda birden çok tarih aralığı dahil), oda tipleri ve oda sayısı / m², her dönem için fiyat (kişi başı, oda başı, unit) ve **listelenen her kişi kombinasyonu** (yetişkin + çocuk + bebek, yaş bantlarıyla), maksimum kapasite (kombinasyonlardan ve "Max 2+2 or 3+1" gibi metinlerden), kontenjan, release, minimum konaklama ve tarih istisnaları, kapalı / close-out / sor-sat (ASK&SALE, ON REQUEST) durumları, erken rezervasyon (satış dönemi, konaklama dönemi, oran, ödeme oranı ve tarihi), diğer indirimler (uzun konaklama, balayı, yaş, grup, Turbo Bonus, kickback vb.) ve birleşme / hesap sırası kuralları, etkinlik ekleri (S1.31), pazar ve hariç pazar, ödeme, iptal ve no-show koşulları, serbest notlar.
2. **Kaynak izi:** her okunan değer sayfa ve hücre adresiyle saklanır; formüllü hücrede Excel'in hesapladığı değer alınır, para 2 ondalığa yuvarlanır (945,0000000001 → 945,00).
3. **Atlanmaz:** önizlemede dolu olup hiçbir alana eşlenmeyen her hücre "okunmadı" listesinde görünür. Liste boşalmadan veya kullanıcı her satırı açıkça "bilgi / yüklenmeyecek" olarak işaretlemeden yükleme onaylanamaz.
4. **Uydurulmaz, sorulur:** kontratta olmayan alan "kontratta yok" olarak işaretlenir ve varsayılan değerle doldurulmaz. Örnekler: Rixos dosyalarında EB maddesine atıf var ama oranı yok → kontrat EB'siz yüklenir, EB "eksik" işaretlenir ve sonradan eklenir (owner kararı); Serenity'de dönemi belirtilmemiş kontenjan → yükleme sırasında kullanıcıya sorulur (owner kararı); bozuk tarih (Excel 00:00) → hata, kullanıcı düzeltir; fiyat yerine yer tutucu (örn. otelin kapalı olduğu dönemde 2000) → fiyat olarak yüklenmez, not ile eşleşiyorsa kapalı gün, değilse sorulur.
5. **Satış koşulları (owner kararı):** pazar ve hariç pazar kuralları sistemde uygulanır (S1.26 / pazar kuralları). "Yalnız paket satış", "B2C için %20 ekleme" gibi diğer koşullar kontratta ve satış ekranında not olarak görünür, sistem zorlamaz.
6. **Fiyatlama:** aramada ve rezervasyonda misafir kombinasyonuna karşılık gelen kontrat satırının fiyatı kullanılır (yalnız çift kişilik fiyat değil); kontratta olmayan kombinasyon satılmaz. Bebek kapasiteye sayılıyorsa ("Infants are included in the maximum capacity") öyle uygulanır.
7. **İndirim sırası** kontrattaki kurala göre uygulanır (örn. Rixos: önce EB, sonra uzun konaklama veya balayından biri, kümülatif değil; Sejour: yüzde önce, tutar sonra; Turbo Bonus EB ile kademeli; gala ücreti indirime girmez).
**Test ID:** S1-376 beş referans dosyanın her biri yüklenir; önizlemedeki her oda × dönem × kişi kombinasyonu fiyatı kontrattaki hücreyle birebir aynıdır ve kaynağı gösterilir; "okunmadı" listesi beklenen dosyadakiyle aynıdır; S1-377 kontratta olmayan alan varsayılanla doldurulmaz: Rixos EB "eksik", Serenity kontenjanı sorulur, bozuk tarih ve yer tutucu fiyat onayı engeller (400, hiçbir şey yazılmaz); S1-378 aramada 2 yetişkin + 1 çocuk + 1 bebek kontrattaki satırın fiyatıyla gelir, kontratta olmayan kombinasyon gelmez, close-out ve kapalı günler satılmaz; S1-379 pazar / hariç pazar kuralı uygulanır, diğer koşullar notta görünür; S1-380 indirimler kontrattaki sıra ve birleşme kuralıyla hesaplanır.

## S1.37 Sistem içi e-posta (Posta) — departman ve kişisel kutular (owner kararı, 1 Aralık 2026; V1, M3d)
**Karar:** Operatör ve her DMC için sistem içinde tam bir e-posta modülü ("Posta") kurulur. Otel, acente ve misafir yazışmasının tamamı burada, ilgili kayda bağlı ve kalıcı tutulur. Mevcut altyapı (gelen e-posta kaydı, ekler, giden kuyruk, DMC e-posta ayarı) genişletilir; paralel bir e-posta sistemi kurulmaz. Yapay zekâ işlemleri S2 A10'a, saklama S1.12'ye tabidir.

**1. Kutular**
- **Departman kutuları:** Kontrat, Rezervasyon, Muhasebe, Destek, Ticari / Satış, Operasyon (S1.30 departmanları; kiracı yeni departman kutusu ekleyebilir). Operatörde `@bed4book.com`, DMC'de DMC'nin kendi alan adı (DMC e-posta ayarı); platform adresleri hiçbir DMC yazışmasında kullanılmaz.
- **Kişisel kutu:** her kullanıcıya bir adres (ör. `ad.soyad@` alan adı). Kullanıcı ayrıldığında kutusu silinmez, yöneticisine devredilir (denetimli).
- **Yönlendirme:** DMC isterse mevcut dış kutusunu (Gmail, Outlook vb.) buraya yönlendirir; yönlendirilen e-posta asıl göndereniyle kaydedilir ve doğrulama sonucu (S2 A10 madde 2) korunur.

**2. Yetki ve kapsam**
- Departman kutusunu yalnız o departmanın üyeleri görür (S1.30 sayfa yetkisi, S1-321). Kişisel kutuyu yalnız sahibi görür; vekâlet yalnız açıkça verilirse, süreli ve denetimli olur.
- Kiracı ayrımı kesindir: operatör DMC kutularını, DMC başka DMC'nin veya operatörün kutusunu göremez. Alt acentenin kutusu yoktur; alt acente yazışması DMC'nin kutusuna düşer.

**3. E-posta programı**
- Yeni e-posta, yanıtla, tümünü yanıtla, ilet; otomatik kaydedilen taslak; zamanlanmış gönderim; gönderimi 10 saniye içinde geri alma.
- Zincir (konuşma) görünümü; klasör, etiket, yıldız, okundu / okunmadı, arşiv; çöp kutusu 30 gün sonra kalıcı silinir (S1.12 saklama süresinden önce silinemeyen kayıtlar hariç).
- İmza (kullanıcı ve departman), şablonlar (TR / EN / AR / RU; rezervasyon no, otel, tarih gibi değişkenlerle), kişi rehberi (otel, acente ve misafir kişileri CRM ve kayıtlardan gelir, elle eklenir).
- **Toplu gönderim:** yalnız rıza vermiş / sözleşmeli alıcı listesine; her e-postada abonelikten çıkma bağlantısı; günlük gönderim sınırı kiracı ayarıdır; çıkanlara bir daha gönderilmez.
- Ekler: tek ek 15 MB (mevcut sınır); arama: gönderen, alıcı, konu, metin, ek adı, tarih, bağlı kayıt, etiket, durum.
- Liste ekranları S1-115 Download kuralına tabidir; tek e-posta `.eml` olarak indirilir.

**4. Kayda bağlama**
- Otomatik: rezervasyon / voucher / proforma numarası, otelin bildirim adresi (S2 A10), acente veya misafir e-postası tanınırsa ilgili rezervasyon, otel, kontrat, acente ve CRM müşteri kaydına bağlanır. Belirsiz eşleşme önerilir, otomatik bağlanmaz.
- Elle bağlama ve bağlantıyı kaldırma (denetimli). Her bağlı kayıtta **"Yazışmalar"** sekmesi kronolojik zinciri gösterir; rezervasyondan e-posta yazıldığında bağlantı kendiliğinden kurulur.

**5. İş akışı**
- Atama (kişiye), durum (açık / beklemede / bitti), öncelik; departman ayarıyla cevap süresi (SLA) ve gecikme uyarısı.
- İç not ve kullanıcı anma (@ad) — dışarıya asla gitmez.
- Aynı zincire iki kişi aynı anda yanıt yazıyorsa uyarı; gönderilmiş yanıt herkese görünür.
- Departman panosunda: açık, bana atanmış, geciken, cevapsız sayıları.

**6. Yapay zekâ (AI modülü açıksa, A1; kapalıysa Posta aynen çalışır)**
- Her gelen e-postaya özet, tür (rezervasyon talebi, değişiklik, iptal, şikâyet, fatura, stop-sale / SPO / kontrat …) ve aciliyet.
- **Yanıt taslağı:** yapay zekâ taslak hazırlar, insan düzenleyip gönderir; yapay zekâ kendiliğinden dışarıya e-posta göndermez. Taslakta S2 ilke 5 verileri (net fiyat, marj, gizli tedarikçi, başka DMC) yer alamaz.
- A10 işlemleri (stop-sale, kontenjan, SPO, kontrat) e-postanın yanında görünür, buradan onaylanır veya geri alınır.
- ATLAS kutularda bulup getirir ve rapor verir (A3a madde 1); yazma işini departman yapay zekâsına devreder (A3b). Kullanım A2'ye ölçülür.

**7. Güvenlik**
- Her gelen e-postada SPF / DKIM / DMARC sonucu görünür; benzer alan adı (ör. `bed4b00k.com`) ve görünen ad sahteciliği uyarısı.
- Sağlayıcının spam / virüs işaretli e-postaları "Karantina"ya düşer; karantinadan çıkarmak denetimlidir. Tehlikeli ek türleri (çalıştırılabilir dosya) açılamaz.
- Dışarıya yalnız doğrulanmış (SPF / DKIM kurulu) alan adından gönderilir; doğrulanmamış DMC alan adı gönderemez, panelde kurulum adımları gösterilir.
- E-posta metni gösterilirken betik ve uzak içerik engellenir (uzak görsel kullanıcı izniyle yüklenir).
- Gizli bilgi (şifre, kart numarası) e-posta metninde tanınırsa maskelenmiş gösterilir ve yapay zekâya gitmez.

**8. Teslim ve kayıt**
- Giden e-posta kuyruktan gönderilir, hata halinde tekrar denenir; teslim, geri dönen (bounce) ve hata durumu e-postanın yanında görünür. Okundu bilgisi toplanmaz.
- Her gönderim, silme, taşıma, bağlama, atama, vekâlet ve karantinadan çıkarma denetime yazılır.
- Saklama S1.12'ye göre; yasal saklama işaretli e-posta silinemez.

**9. Ekran:** S1.34 kompakt standart, 4 dil + RTL, 390 px'te yatay kaydırma yok, bed4book takvimi (S1-349) tarih seçiminde. Menüde her departmanın kendi grubunda "Posta" ve üst barda okunmamış sayısı.

**Test ID (her test hem doğru sonucu hem "başka hiçbir şeyin değişmediğini / görünmediğini" doğrular; sıfır atlama):**
- **S1-383** departman kutusu yalnız o departman üyelerine görünür; başka departman kullanıcısı 403 alır ve kayıt dönmez.
- **S1-384** kişisel kutu yalnız sahibine görünür; vekâlet verilince süresi içinde görünür, süre bitince görünmez; her erişim denetimde.
- **S1-385** kiracı ayrımı: operatör DMC kutusunu, DMC-A DMC-B kutusunu göremez (liste, arama, ek indirme, `.eml`).
- **S1-386** platform adresinden DMC yazışması gönderilemez; doğrulanmamış DMC alan adı gönderemez.
- **S1-387** yanıt aynı zincire girer (In-Reply-To / References); ilet ekleri korur; taslak otomatik kaydedilir; geri alma 10 saniye içinde gönderimi durdurur.
- **S1-388** otomatik bağlama: rezervasyon numaralı e-posta doğru rezervasyona bağlanır; belirsiz eşleşme bağlanmaz, öneri olur; kayıttaki "Yazışmalar" sekmesi zinciri gösterir.
- **S1-389** atama, durum ve SLA: gecikmede uyarı oluşur; iç not dışarıya giden e-postada hiçbir biçimde yer almaz.
- **S1-390** toplu gönderim yalnız izinli listeye gider; abonelikten çıkan alıcıya ikinci gönderim yapılmaz; günlük sınır aşılamaz.
- **S1-391** yapay zekâ taslağı gönderilmeden dışarıya hiçbir e-posta çıkmaz; taslakta S2 ilke 5 verisi yoktur; AI modülü kapalı kiracıda Posta tam çalışır.
- **S1-392** SPF / DKIM / DMARC sonucu görünür; benzer alan adı uyarısı; karantinadaki e-posta normal kutuda görünmez, çıkarma denetimde.
- **S1-393** e-posta gösteriminde betik çalışmaz, uzak görsel izinsiz yüklenmez; çalıştırılabilir ek açılmaz.
- **S1-394** maskelenen gizli bilgi ekranda ve yapay zekâ isteğinde görünmez.
- **S1-395** teslim / bounce durumu görünür; hata kuyrukta tekrar denenir, e-posta kaybolmaz.
- **S1-396** çöp kutusu 30 gün sonra temizlenir; S1.12 saklama veya yasal saklama altındaki e-posta silinmez.
- **S1-397** arama tüm alanlarda çalışır ve yalnız yetkili kutuları tarar; liste Download (S1-115) ve `.eml` indirme.
- **S1-398** ayrılan kullanıcının kutusu silinmez, yöneticiye devredilir; devir denetimde.
- **S1-399** ekran: 4 dil + RTL, 390 px yatay kaydırma yok, S1-320 / S1-321 / S1-323 / S1-349 uyumu.

**Mutasyonlar (görev açılırken M numarası ayrılır; hepsi YAKALANDI olmadan birleştirme yok):** departman yetki kontrolünü kaldır → S1-383 kırmızı; kiracı filtresini kaldır → S1-385 kırmızı; iç notu giden e-postaya ekle → S1-389 kırmızı; abonelik kontrolünü kaldır → S1-390 kırmızı; yapay zekâ taslağını otomatik gönder → S1-391 kırmızı; karantina filtresini kaldır → S1-392 kırmızı; HTML temizlemeyi kaldır → S1-393 kırmızı.

## S1.38 Sözleşme hizmet kuralları — cevap süreleri, teyit, itiraz: otomatik takip, uyarı ve bekleyenler (owner kararı, 1 Aralık 2026; V1, M3d)
**Karar:** Taraflar arasındaki sözleşmelerde yazan hizmet kuralları (cevap ve teyit süreleri, bildirim süreleri, overbooking yükümlülüğü, şikâyet ve itiraz süreleri) sisteme **otomatik olarak** girer ve her olayda kendiliğinden işler: süre başlar, yaklaşınca uyarır, aşılınca yükseltir, "Bekleyenler" listesinde görünür. S1.21 vaka / SLA motoru, S1.37 Posta ve S2 A10 okuma kuralları yeniden kullanılır; paralel sistem kurulmaz. Hiçbir süre uydurulmaz (S1.36).

**1. Taraf ilişkileri:** Otel ↔ DMC (otel kontratı); DMC ↔ BED4BOOK (platform sözleşmesi, S1.5); alt acente / müşteri ↔ DMC (acente sözleşmesi); BED4BOOK ↔ dış tedarikçi (S4.2); BED4BOOK ↔ API müşterisi (S4.3). Her kural bir taraf çiftine ve geçerlilik dönemine bağlıdır.

**2. Kural kataloğu (en az):**
- **Cevap süreleri:** sor-sat (on request) rezervasyonun onay / ret süresi; rezervasyon değişikliği ve iptal talebinin cevap süresi; genel soru / e-posta cevap süresi.
- **Teyit:** otel konfirmasyon numarası en geç varıştan X gün önce (S4.16 madde 11); isim listesi (rooming list) son tarihi; varış öncesi yeniden teyit.
- **Bildirim süreleri:** otelin stop-sale, kontenjan düşürme, fiyat değişikliği ve kontrat değişikliğini en az X gün önce bildirmesi; DMC'nin no-show bildirim süresi.
- **Overbooking yükümlülüğü:** eşit / üst sınıf otele yerleştirme, transfer, ücretsiz gece veya tazminat koşulu.
- **Şikâyet ve itiraz:** şikâyet / talep açma süresi (ör. çıkıştan sonra X gün), karşı tarafın cevap süresi, kanıt şartı, yükseltme basamakları; fatura itiraz süresi.
- **Ödeme:** vade ve gecikme koşulu (S1.4 / finans kuralları aynen; burada yalnız takip ve uyarı).

**3. Otomatik giriş:**
- Kontrat dosyası S1.36 okuyucusuyla okunurken bu maddeler de okunur; e-postayla gelen sözleşme ve ekleri S2 A10 okuma kurallarıyla okunur (PDF sayfa kaynağıyla). Her kural kaynağıyla (dosya / sayfa / hücre / satır) saklanır.
- Okunan kural önizlemede gösterilir ve sözleşme onayıyla birlikte onaylanır; belirsiz değer soru olur.
- **Uydurulmaz:** sözleşmede yazmayan kural "sözleşmede yok" işaretlenir. Owner (operatörde) veya DMC yöneticisi (kendi ilişkilerinde) taraf türü başına **varsayılan** tanımlayabilir; varsayılandan gelen kural ekranda "varsayılan" diye ayrı gösterilir, sözleşmeden gelmiş gibi gösterilmez.
- Elle ekleme / düzeltme yetkili tarafından yapılır ve denetime yazılır; sözleşme revizyonunda yeni kural eskisinin yerine geçer, eski kural geçmişte görünür.

**4. Otomatik işleme:**
- Olay olduğunda (sor-sat rezervasyon oluştu, değişiklik / iptal talebi gönderildi, Posta'ya karşı taraftan e-posta geldi veya gönderildi, vaka / itiraz açıldı, varış yaklaştı) ilgili kural bulunur ve **süre başlar**; bitiş anı otelin / tarafın saat dilimiyle hesaplanır.
- **Uyarılar:** sürenin %50'si, %80'i ve aşımında (oranlar kiracı ayarı); sorumluya, sonra yöneticisine, sonra owner'a / DMC yöneticisine yükselir (S1.21 madde 4 ile aynı yol).
- **Karşı tarafa hatırlatma:** süre yaklaşırken karşı tarafa şablonlu hatırlatma e-postası Posta'dan gider (kiracı ayarıyla açılır; deterministik şablon, yapay zekâ kendiliğinden göndermez).
- **Aşım kaydı:** karşı tarafın aştığı her süre o tarafın performans kaydına yazılır (otel / tedarikçi / acente / DMC karnesi: zamanında cevap oranı, ortalama cevap süresi, aşım sayısı); S1.21 madde 5–6 ilişki sağlığına girer.
- Sor-sat onayı süresinde gelmezse ne olacağı (otomatik ret, alternatif önerme, bekletme) sözleşmede veya varsayılanda yazdığı gibi uygulanır; yazmıyorsa yalnız yükseltme yapılır, rezervasyon kendiliğinden iptal edilmez.

**5. Bekleyenler:** Her kiracı ve departman için "Bekleyenler" ekranı ve üst barda sayı: bizim cevap vermemiz gereken işler ve karşı taraftan beklediğimiz cevaplar ayrı listelerde; her satırda kural, kaynak, kalan süre, sorumlu, bağlı kayıt (rezervasyon / vaka / itiraz / e-posta). Filtre (taraf, otel, kural türü, geciken), S1-115 Download. Kişisel asistan ve ATLAS günlük özette bekleyenleri ve aşımları verir (A3a madde 1).

**6. İtiraz (dispute) akışı:**
- İtiraz bir rezervasyona, faturaya veya vakaya bağlı açılır; taraf, konu, istenen sonuç, kanıt (Posta e-postaları, dosyalar) ve uygulanan kural (açma süresi, cevap süresi) kaydedilir. Açma süresi geçmişse uyarı verilir ve kayıt "süre dışı" işaretlenir (açılması engellenmez, karar yetkiliye kalır).
- Aşamalar: açıldı → karşı tarafa iletildi → cevap bekleniyor → değerlendiriliyor → karar → kapandı; her aşamanın süresi kuraldan gelir ve 4. maddeye göre işler.
- Kararın para etkisi (iade, tazminat, ceza, fatura düzeltmesi) her zaman yetkili insan onayıyla deftere işlenir (S1.21 madde 8, S2 A3a madde 3).
- Yapay zekâ itirazı özetler, kanıtları toplar ve yanıt taslağı hazırlar; insan gönderir (S1.37 madde 6).

**7. Kapsam:** Her kiracı yalnız kendi taraf olduğu ilişkileri görür; operatör DMC ↔ alt acente ilişkisinin iç kurallarını göremez (yalnız DMC ↔ BED4BOOK ilişkisini görür).

**Test ID (her test doğru sonucu ve başka hiçbir şeyin değişmediğini doğrular; sıfır atlama):**
- **S1-400** referans kontratlardaki cevap / teyit / bildirim maddeleri kaynağıyla okunur; yazmayan kural "sözleşmede yok" olur, varsayılan "varsayılan" diye ayrı gösterilir.
- **S1-401** e-postayla gelen PDF sözleşmedeki kural sayfa kaynağıyla önizlemeye düşer, onaysız kural etkin olmaz.
- **S1-402** sor-sat rezervasyonda süre başlar; %50 / %80 / aşım uyarıları doğru zamanda, doğru kişiye; aşımda yükselme zinciri.
- **S1-403** saat dilimi: bitiş anı tarafın saat dilimiyle hesaplanır (DST geçişi dahil).
- **S1-404** sözleşmede onay süresi aşımında "otomatik ret" yazıyorsa ret uygulanır; yazmıyorsa rezervasyon iptal edilmez, yalnız yükselir.
- **S1-405** karşı tarafa hatırlatma yalnız kiracı ayarı açıksa ve şablonla gider; yapay zekâ kendiliğinden göndermez.
- **S1-406** aşımlar tarafın karnesine yazılır; karne sayıları olay kayıtlarıyla birebir tutar.
- **S1-407** "Bekleyenler" iki listeyi (bizden / karşıdan) doğru ayırır; tamamlanan iş listeden düşer; üst bar sayısı listeyle aynı.
- **S1-408** itiraz süresi dışında açılan itiraz "süre dışı" işaretlenir; aşamaların süreleri kuraldan gelir.
- **S1-409** itiraz kararının para etkisi onaysız deftere yazılmaz; onayla tek kayıt oluşur (çift kayıt yok).
- **S1-410** sözleşme revizyonu yeni kuralı etkinleştirir; açık süreler başladıkları andaki kurala göre biter, geçmiş korunur.
- **S1-411** kapsam: DMC-A, DMC-B'nin kurallarını / bekleyenlerini / itirazlarını göremez; operatör DMC ↔ alt acente iç kuralını göremez.
- **S1-412** ekranlar: 4 dil + RTL, 390 px yatay kaydırma yok, S1-320 / S1-321 / S1-323 / S1-349, Download S1-115.

**Mutasyonlar (görev açılırken M numarası ayrılır; hepsi YAKALANDI olmadan birleştirme yok):** varsayılanı sözleşme kuralı gibi işaretle → S1-400 kırmızı; uyarı eşiğini kaldır → S1-402 kırmızı; saat dilimini UTC'ye sabitle → S1-403 kırmızı; onay süresi aşımında rezervasyonu iptal et → S1-404 kırmızı; para etkisini onaysız yaz → S1-409 kırmızı; kiracı filtresini kaldır → S1-411 kırmızı.

## S1.39 İletişim ve işlem ağacı — misafir, acente / müşteri, DMC, operatör, otel / tedarikçi (owner kararı, 1 Aralık 2026; V1, M3d)
**Karar:** Her rezervasyon, itiraz, vaka ve kontrat için taraflar arasında geçen bütün yazışma ve işlemler tek bir **ağaç** olarak gösterilir: kim, kime, ne zaman, neye cevaben, sonucu ne oldu. Kaynak veriler S1.37 Posta, S1.38 kurallar / süreler, S1.21 vakalar, S2 A10 işlemleri, rezervasyon durum geçmişi, onaylar ve defter kayıtlarıdır; ayrı bir kayıt deposu kurulmaz, ağaç bu kayıtların görünümüdür.

**1. Düğümler:** e-posta (gelen / giden, ekler), iç not, rezervasyon durum değişikliği, değişiklik / iptal talebi ve cevabı, sor-sat onayı / reddi, otel konfirmasyon numarası, voucher / proforma / fatura gönderimi, S1.38 süre başlangıcı / uyarı / aşım, vaka ve itiraz aşamaları, S2 A10 yapay zekâ işlemi ve geri alma, onay / ret, defter kaydı (iade, tazminat, ceza).

**2. Bağlar:** cevap (In-Reply-To), iletme, "şu talep üzerine" (talep → cevap → sonuç), "şu kural yüzünden" (süre → uyarı → yükseltme), "şu e-postadan" (A10 kaynağı). Bir dal kapanmadan (cevapsız talep, süresi işleyen kural) açık görünür.

**3. Taraf şeritleri:** misafir, acente / müşteri, DMC, BED4BOOK operatör, otel / tedarikçi ayrı şeritlerde; her düğüm gönderen ve alan tarafla işaretlenir. Görünüm: ağaç (dallar açılır / kapanır) ve zaman çizelgesi; filtre: taraf, tür, açık dallar, gecikenler.

**4. Görünürlük (kesin kural):** her kiracı ağacın yalnız kendi taraf olduğu dallarını görür.
- Otel / tedarikçi tarafı acente fiyatını, marjı ve acente yazışmasını görmez; acente, DMC ↔ otel yazışmasını ve net fiyatı görmez (S2 ilke 5 verileri hiçbir dalda karşı tarafa açılmaz).
- Operatör, DMC ↔ alt acente iç yazışmasını görmez; yalnız kendi taraf olduğu dalları görür (S1.38 madde 7).
- Misafirin girişi yoktur; misafir yazışması satan tarafın dalında görünür (S1.21 madde 5).
- İç notlar yalnız kendi kiracısının kullanıcılarına görünür.

**5. Kullanım:** rezervasyon, vaka, itiraz ve kontrat ekranlarında "İşlem ağacı" sekmesi; S1.37 "Yazışmalar" sekmesi bu ağacın e-posta filtresidir. Ağaç ya da seçilen dal **kanıt paketi** olarak PDF + ekler (ZIP) indirilir (itirazlarda kullanılır; S1-115 kuralına tabi, maskeleme korunur). ATLAS ve departman yapay zekâsı ağacı okuyup özetler, açık dalları ve geciken cevapları listeler (A3a madde 1); ağacı değiştiremez.

**Test ID (her test görünen dalları ve görünmemesi gereken dalları birlikte doğrular; sıfır atlama):**
- **S1-413** rezervasyon ağacı Posta, durum geçmişi, S1.38 süreleri, A10 işlemleri ve defter kayıtlarını doğru bağlarla gösterir; düğüm sayısı kaynak kayıtlarla birebir tutar.
- **S1-414** cevapsız talep ve süresi işleyen kural dalı "açık" görünür; cevap gelince kapanır.
- **S1-415** görünürlük: otel kullanıcısı acente fiyatını / acente yazışmasını, acente DMC ↔ otel dalını ve net fiyatı, operatör DMC ↔ alt acente iç dalını, DMC-B DMC-A dalını göremez (ekran, API, arama ve kanıt paketi dahil).
- **S1-416** iç not yalnız kendi kiracısına görünür; kanıt paketine karşı taraf için girmez.
- **S1-417** kanıt paketi seçilen dalın düğümlerini ve eklerini içerir, maskeleme korunur, indirme denetime yazılır.
- **S1-418** yapay zekâ ağacı okur ve özetler; ağaca yazma girişimi reddedilir ve denetime yazılır.
- **S1-419** ekran: 4 dil + RTL, 390 px yatay kaydırma yok, 1.000 düğümlük ağaç 2 saniyede açılır.

**Mutasyonlar (görev açılırken M numarası ayrılır; hepsi YAKALANDI olmadan birleştirme yok):** dal görünürlük filtresini kaldır → S1-415 kırmızı; iç not filtresini kaldır → S1-416 kırmızı; kanıt paketinde maskelemeyi kaldır → S1-417 kırmızı.

## S1.40 Otel Extranet — otelin kendi paneli (owner kararı, 1 Aralık 2026; V1, Ürün aşaması)
**Karar:** Oteller sisteme kendi kullanıcılarıyla girer ve kendi ürünlerini, rezervasyonlarını ve yazışmalarını yönetir. Extranet paneli ile kanal yöneticisi API'si (S4.16 madde 6) **aynı servisi** kullanır: hangi kanaldan gelirse gelsin aynı doğrulama, aynı sonuç, aynı denetim kaydı.

**1. Kim girer:** otel kullanıcılarını **kontrat sahibi** davet eder: DMC kendi kontratlı otelleri için, operatör BED4BOOK'un doğrudan kontratlı otelleri için. Bir otel birden çok kontrat sahibiyle çalışıyorsa her ilişki ayrıdır; otel kullanıcısı her kontrat sahibiyle yalnız kendi kontratını görür, bir kontrat sahibinin koşullarını diğerinde göremez. Giriş aynı kimlik sistemiyle, **2FA zorunlu** (S1-127/128); otel rolü kendi içinde yönetici / kullanıcı ayrımına sahiptir; otel yöneticisi kendi personelini ekler (kontrat sahibine bildirim gider).

**2. Otelin yapabildikleri:**
- **Ürün:** fiyat, kontenjan, release, stop-sale, SPO / erken rezervasyon / teklif, kısıtlamalar, ekler ve konaklama vergisi (S4.16 madde 2–5) — kendi kontratlarının dönemleri içinde; bed4book takvimi (S1-349 / S1-351).
- **Rezervasyonlar:** yalnız kendi otelinin rezervasyonları: misafir adları, tarih, oda, pansiyon, kişi, özel istek ve **kendi kontratındaki net fiyat**. Satış fiyatı, marj, markup, acente adı (kontrat sahibi açmadıkça) ve diğer kontrat sahiplerinin rezervasyonları görünmez. Sor-sat onay / ret, otel konfirmasyon numarası girişi (S4.16 madde 11), isim listesi indirme.
- **Bekleyenler ve itiraz:** S1.38'de otel tarafına düşen süreler ve itirazlar; cevap ve kanıt buradan verilir.
- **Yazışma:** kontrat sahibiyle Posta yazışması (S1.37) ve işlem ağacında yalnız kendi dalları (S1.39).
- **İçerik:** otel fotoğrafı, adres, açıklama ve bildirim e-posta adresleri (S2 A10 madde 2) **öneri** olarak girilir; kontrat sahibi onaylar.

**3. Uygulama modu (kontrat sahibi seçer, owner kararı):** her kontrat sahibi kendi otelleri için (genel ayar, otel bazında değiştirilebilir) üç moddan birini seçer:
- **a) Stop-sale direkt:** stop-sale ve kontenjan düşüşü hemen uygulanır; fiyat, SPO / teklif, kontenjan artışı, kısıtlama, ek ve vergi kontrat sahibinin onayına düşer. **Varsayılan budur.**
- **b) Hepsi direkt:** her değişiklik hemen uygulanır; kontrat sahibi bildirim alır ve tek tıkla geri alır.
- **c) Hepsi onaylı:** her değişiklik öneri olur; kontrat sahibi onaylayınca uygulanır.
Mod değişikliği denetime yazılır. Onay bekleyen değişiklik kontrat sahibinin Ürün departmanında "Bekleyenler"e (S1.38 madde 5) düşer; onay süresi S1.38 kuralına tabidir. Uygulanan her değişiklikte kaynak "Otel Extranet — <kullanıcı>" olarak görünür.

**4. Kurallar:**
- Otel kontrat dönemi dışına, geçmiş tarihe ve kontratında olmayan oda / pansiyona değişiklik yapamaz; mevcut rezervasyonlar bozulmaz (stop-sale / kontenjan düşüşünde S2 A10 madde 7 uyarısı).
- Fiyat sıfır veya kontrat fiyatından tanımlı oranın üstünde düşük / yüksek girildiğinde mod ne olursa olsun onaya düşer (oran kontrat sahibinin ayarı).
- Kontrat sahibi otel kullanıcısının erişimini anında kapatabilir; kapalı kullanıcı API anahtarı dahil hiçbir yoldan giremez.
- Yapay zekâ: otel kullanıcısına V1'de yapay zekâ sunulmaz (AI modülü DMC'ye satılır, S2 ilke 1). Kontrat sahibinin ATLAS'ı ve Ürün yapay zekâsı otel değişikliklerini okur, özetler, onay bekleyenleri raporlar (A3a, A3b).
- Ekran: S1.34 kompakt standart, 4 dil + RTL, 390 px yatay kaydırma yok, liste ekranlarında Download (S1-115, yalnız kendi verisi).

**Test ID (her test görünen ve görünmemesi gereken veriyi birlikte doğrular; sıfır atlama):**
- **S1-420** davet ve giriş: kontrat sahibinin davet ettiği otel kullanıcısı 2FA ile girer; davetsiz veya kapatılmış kullanıcı (API anahtarı dahil) giremez.
- **S1-421** kapsam: otel kullanıcısı başka oteli, başka kontrat sahibinin kontratını / rezervasyonunu, satış fiyatını, marjı ve açılmamış acente adını göremez (ekran, API, arama, Download).
- **S1-422** mod (a): stop-sale ve kontenjan düşüşü hemen uygulanır; fiyat ve SPO onaya düşer, onaysız satışa yansımaz.
- **S1-423** mod (b): değişiklik hemen uygulanır, bildirim oluşur, geri alma eski hali döndürür.
- **S1-424** mod (c): hiçbir değişiklik onaysız uygulanmaz.
- **S1-425** sınır: fiyat sıfır / tanımlı oranın dışında değişiklik her modda onaya düşer; kontrat dönemi dışı, geçmiş tarih ve kontratta olmayan oda reddedilir.
- **S1-426** Extranet ve kanal yöneticisi API'sinden yapılan aynı değişiklik aynı veritabanı durumunu ve aynı denetim alanlarını üretir (kaynak hariç).
- **S1-427** sor-sat onayı ve konfirmasyon numarası otelden girilince rezervasyona işlenir, S1.38 süresi kapanır, işlem ağacında görünür.
- **S1-428** içerik ve bildirim adresi önerisi onaysız yürürlüğe girmez.
- **S1-429** ekran: 4 dil + RTL, 390 px, S1-320 / S1-321 / S1-323 / S1-349, Download yalnız kendi verisi.

**Mutasyonlar (görev açılırken M numarası ayrılır; hepsi YAKALANDI olmadan birleştirme yok):** otel kapsam filtresini kaldır → S1-421 kırmızı; mod (a)'da fiyatı direkt uygula → S1-422 kırmızı; sınır kontrolünü kaldır → S1-425 kırmızı; kapatılmış kullanıcı kontrolünü kaldır → S1-420 kırmızı.

## S1.41 Kontrat kontrolü — görünüm, sağlık kontrolü, karşılaştırma, onaylı yükleme hattı, sonradan gelen değişiklikler, non-refundable (owner kararı, 2 Aralık 2026; V1, Ürün aşaması)
**Karar:** Kontrat yükleme ve sonrası tek bir kontrollü modele bağlanır: okunan her değer kaynağıyla tutulur, sistem kendi hatasını kendisi bulur, **satışı artıran veya fiyatı değiştiren hiçbir şey insan onayı olmadan satışa girmez**. Kural her otel, kontrat, oda tipi ve pansiyon için geçerlidir; otele özel kod yazılmaz (S1.36). S4.16 madde 3 (kısıtlamalar) ve madde 4 (teklif türleri) bu bölümün 5. maddesiyle uygulanır; ayrı kural yazılmaz.

**1. Kontrat görünümü (kalıcı):** Otel → kontrat → pansiyon başına bir tablo: satırlar oda tipi ve kapasite ("max 3+1"), sütunlar dönemler, hücrelerde kontratın listelediği **her misafir kombinasyonunun** fiyatı (kişi başı / oda başı / unit, kontrattaki gibi). Yanında kontenjan ve türü, release, asgari / azami konaklama, giriş / çıkış kısıtları, stop-sale, ekler, EB / SPO / teklifler (kontrattaki sırayla), non-refundable katmanı, pazar kuralları, iptal koşulları, vergiler. Her değerin kaynağı görünür (dosya / sayfa / hücre, e-posta, otel teklifi veya elle değiştiren kullanıcı). Ürün departmanı okur; düzenleme 5. maddedeki yoldan yapılır. Operatör ve DMC panelinde aynı ekran (S1.34, 4 dil).

**2. Sağlık kontrolü (dosya gerekmez, bütün kontratlar için sürekli):** kontrat dönemi içinde 0,00 veya eksik fiyat; fiyatı olup kontenjanı 0 olan veya kontenjanı olup fiyatı olmayan geceler; varsayılan kapasitede (2/0) kalmış odalar ve kapasitesi listelenen kombinasyonlarla çelişen odalar; pansiyonu bilinmeyen ("Contract rate") planlar; dönem boşluğu veya çakışması; kontratta olup aramada satılamayan kombinasyon; kaynağı olmayan değer; süresi geçmiş ama satışta görünen teklif. Liste otel ve kontrat başına, kontrat görünümünde ve Ürün "Bekleyenler"inde (S1.38) görünür. S1.35 "kapasite eksik" listesi bunun parçasıdır.

**3. Dosyayla karşılaştırma (sağlama):** mevcut kontrat için otelin dosyası yüklenir; okuyucu **yazmadan** okur ve oda × pansiyon × dönem × kombinasyon başına fark raporu verir: fiyat farklı (sistem / dosya, hücreyle), dosyada var sistemde yok ve tersi, eksik oda / pansiyon / dönem / kombinasyon / yaş bandı, kapasite farkı, okunmayan hücreler. Satır satır "dosya değerini uygula" veya "reddet"; uygulanan satır 5. maddedeki onay kuralına tabidir ve denetime yazılır. Aynı dosyanın karşılaştırması boş rapor verir.

**4. Onaylı yükleme hattı (yeni kontrat, yeni sezon, revizyon):** satılabilir tablolara son adımdan önce hiçbir şey yazılmaz.
1. **Okuyucu** (S1.36) dosyayı olduğu gibi okur; her değer hücresiyle taslağa yazılır, okunmayanlar listelenir.
2. **İkinci okuma — kodla, farklı yöntemle** (owner kararı, 2 Aralık): sayfa tablo / metin olarak bağımsız bir algoritmayla okunur; okuyucunun kurallarını kullanmaz. Yapay zekâ ikinci okuma yapmaz; net fiyat yapay zekâya gitmez (S2 ilke 5).
3. **Çapraz kontrol:** 1 ve 2 hücre hücre karşılaştırılır; her uyuşmazlık bir satırdır (değer A, değer B, hücre).
4. **Kural kontrolleri:** kapasite ↔ kombinasyonlar; her dönemde her kombinasyonun fiyatı; 0 / yer tutucu fiyat yok; dönem boşluk / çakışma yok; pansiyon bilinir; para birimi kontratla aynı; çocuk yaş bantları çakışmaz; atıf yapılan EB / SPO oranı var; kontenjan / release / asgari konaklama girilmiş veya sorulmuş.
5. **Gidiş-dönüş:** taslak kontrat görünümünde çizilir ve kaynak hücrelerle karşılaştırılır: çizilen her fiyat bir hücreye, her fiyat hücresi bir çizime bağlanmalıdır.
6. **Rapor:** Ürün yapay zekâsı sade dille özet yazar: ne okundu, bölüm bazında güven, her uyuşmazlık / bulgu / okunmayan hücre ve "kontratta yok → sorulur" soruları (S1.36-4). Yapay zekâya tutar gönderilmez; yalnız hücre adresi, etiket ve bulgu türü gider. AI kapalıysa rapor kodla üretilir, "yapay zekâ özeti yok" yazar.
7. **İnsan onayı:** onaylayan (Ürün departmanı veya kontrat sahibi) taslağı kontrat görünümünde, sorunlu satırlar işaretli görür; soruları cevaplar, her satırı düzeltir veya kabul eder ve **Onayla**'ya basar. Kontrat ancak o zaman yazılır; denetimde onaylayanın adı ve kaynak hücreler bulunur. **Reddet** hiçbir şey yazmaz.
**Engelleme:** açık uyuşmazlık, engelleyici kural bulgusu, cevapsız soru veya okunmayan hücre varken Onayla basılamaz; onaylayan her birini çözer veya "bilgi / yüklenmeyecek" işaretler. Revizyonda 3. adım canlı kontrata karşı da fark çıkarır ve yalnız onaylanan satırlar değişir. **Mevcut kontratlar** 2–6. adımlardan bir kez, hiçbir şey yazmadan geçer ve sonuç sağlık listesine düşer.

**5. Kontrattan sonra gelen değişiklikler (aynı model, aynı görünüm):**
- **Kaynaklar:** kontrat görünümündeki form, otelin e-postası veya dosyası (S2 A10), Otel Extranet / kanal yöneticisi (S1.40, S4.16-6). Hepsi bir **değişiklik kaydı** olur ve aynı kontrollerden geçer; kaynağı (e-posta, hücre, kullanıcı) saklanır.
- **Uygulama kuralı (owner kararı, 2 Aralık):** satışı **azaltan** değişiklik — stop-sale, kontenjan düşüşü, giriş / çıkış kısıtı ekleme — **hemen** uygulanır (bildirim, denetim, tek tıkla geri alma). Satışı artıran veya fiyatı değiştiren her şey — fiyat, indirim / SPO / teklif, non-refundable, kontenjan artışı, kısıt kaldırma, ek — **Onayla**'dan önce aramaya yansımaz. Otel Extranet'te kontrat sahibinin seçtiği mod (S1.40-3) geçerlidir.
- **Stop-sale:** otel, oda, pansiyon, pazar ve fiyat planı düzeyinde; tarih aralığı; girişe / çıkışa kapalı gün (S4.16-3).
- **Teklifler:** hedefler — oda, pansiyon, pazar, fiyat planı (non-ref dahil), konaklama aralığı, satış aralığı, giriş öncesi gün sayısı, asgari / azami gece; değer — yüzde veya sabit tutar, ücretsiz gece (hangi gecenin ücretsiz olduğu kontrattan), ücretsiz çocuk, ücretsiz pansiyon yükseltme (S4.16-4); **birleşme** — tek başına / kümülatif / hangileriyle; **kontrattaki uygulama sırası** (S1.36-7); EB'de ödeme şartı varsa (ör. "X tarihine kadar ödeme") şart rezervasyona yazılır ve vadesinde takip edilir (S1.38).
- Teklif, satış / konaklama bitiş tarihinde kendiliğinden sona erer.

**6. Non-refundable (owner kararı, 2 Aralık):**
- İki kaynaktan girilir: (a) bir fiyat planından türetilmiş: −% veya −tutar; (b) **otel teklifi**: oda × pansiyon × tarih aralığı için otelin yazdığı **sabit fiyat**, kaynağı "otel teklifi" (e-posta / dosya ve tarihleri), kontrat satırı değildir.
- Hedefler 5. maddedeki gibi (oda, pansiyon, pazar, konaklama / satış aralığı).
- **Görünüm anahtarı:** "indirim olarak göster" (eski fiyat / indirim rozeti) veya "düz fiyat olarak göster" (yalnız "iade edilmez" etiketi, eski fiyat yok, indirim ekranında görünmez).
- Aramada iade edilebilir ve iade edilmez fiyat yan yana, açık etiketle görünür. Rezervasyon hangi fiyatın satıldığını, teklif kimliğini ve kaynağını saklar.
- **Koşul:** iptal ve değişiklik yoktur, ceza %100'dür. Ödeme zamanı acentenin kredi kurallarına (S1.4) göre işler; kontrat veya teklif ön ödeme şartı yazıyorsa o şart rezervasyona yazılır ve takip edilir.

**7. Kontrat modelinde bulunan diğer eksikler (owner kararı, 2 Aralık — V1'e alındı):**
- **Pansiyon farkları:** HB → FB → AI gibi pansiyon ekleri ve yükseltme fiyatları kontrattaki gibi (kişi / gece, yaş bandı).
- **Dönem ve oda bazında iptal koşulları:** yüksek sezon gibi dönemlere özel iptal / no-show koşulu; erken ayrılış kuralı (kontratta yazdığı gibi).
- **Kontenjan türü:** garantili (kullanılmasa da ödenir), serbest satış (kontenjansız, kapanana kadar satılır), sor-sat; tür kontrat görünümünde ve aramada doğru davranır.
- **Komisyonlu kontrat:** fiyatı net değil satış + komisyon yüzdesiyle veren kontratlarda net, kontrattaki kurala göre hesaplanır; görünümde kontrat değeri ve hesaplanan net birlikte, kaynağıyla görünür.
- **Onaylı rezervasyon korunur:** fiyat, teklif, iptal koşulu veya kontrat değişikliği onaylanmış rezervasyonun fiyatını ve koşulunu değiştirmez; değişiklik yürürlük tarihiyle kaydedilir ve geçmiş sürüm faturalar ve itirazlar için saklanır.

**Test ID (her test doğru sonucu ve başka hiçbir şeyin değişmediğini doğrular; sıfır atlama):**
- **S1-430** beş referans dosyanın kontrat görünümü her oda × pansiyon × dönem × kombinasyonu hücresiyle birebir gösterir.
- **S1-431** sağlık kontrolü staging'deki Crystal sorunlarını (2/0 kapasite, "Contract rate" pansiyon, sıfırlanmış plan, kaynaksız değer) listeler; sağlıklı kontrat boş liste verir.
- **S1-432** aynı dosyanın karşılaştırması boş rapor; tek hücresi değişmiş dosya tam bir "fiyat farklı" satırı verir; "uygula"ya basılmadan hiçbir şey yazılmaz.
- **S1-433** bir hücresi bilerek değiştirilmiş dosyada 3. adım tam o hücreyi bildirir; çözülene kadar Onayla engellidir.
- **S1-434** Reddet hiçbir şey yazmaz; Onayla kontratı kaynak hücreleri ve onaylayanla yazar.
- **S1-435** gidiş-dönüş: kaynağı olmayan çizim ve çizilmeyen fiyat hücresi bulgu olur.
- **S1-436** yapay zekâya giden istekte tutar ve S2 ilke 5 verisi yoktur; AI kapalıyken hat kural kontrolleriyle yine engeller.
- **S1-437** stop-sale (pansiyon / pazar / plan düzeyi) ve kontenjan düşüşü hemen uygulanır ve geri alınabilir; yalnız hedeflenen pansiyon kapanır, diğerleri satılır.
- **S1-438** fiyat, teklif, kontenjan artışı ve kısıt kaldırma Onayla'dan önce aramayı değiştirmez.
- **S1-439** birleşmeyen iki teklifte yalnız daha iyisi, kontrattaki sırayla uygulanır; kümülatif tekliflerde sıra kontrattaki gibidir.
- **S1-440** ücretsiz gece, ücretsiz çocuk ve pansiyon yükseltme teklifleri kontrattaki kurala göre fiyatlanır.
- **S1-441** non-ref −%10 (oda A, pansiyon AI, D tarihinden) → aramada D'den itibaren iki fiyat yan yana, öncesinde yok; rezervasyon "iade edilmez" ve koşulunu saklar; iptal %100 cezalıdır.
- **S1-442** otel teklifi sabit fiyatlı non-ref + "düz fiyat olarak göster" → indirim rozeti ve eski fiyat yok, yalnız "iade edilmez" etiketi; rezervasyon teklif kimliğini ve kaynağını saklar; teklif bitiş tarihinde kendiliğinden kapanır.
- **S1-443** "non-ref −%10" e-postası değişiklik kaydı olur, Onayla'ya kadar aramayı değiştirmez.
- **S1-444** pansiyon farkları ve yükseltme fiyatı kontrattaki gibi hesaplanır.
- **S1-445** dönem bazında iptal koşulu doğru döneme uygulanır; erken ayrılış kuralı kontrattaki gibi.
- **S1-446** garantili, serbest satış ve sor-sat kontenjan türleri aramada ve rezervasyonda doğru davranır.
- **S1-447** komisyonlu kontratta net, kontrat kuralına göre hesaplanır ve kaynağıyla görünür.
- **S1-448** kontrat / fiyat / teklif / iptal değişikliği onaylı rezervasyonun fiyatını ve koşulunu değiştirmez; geçmiş sürüm saklanır.
- **S1-449** ekranlar: 4 dil + RTL, 390 px yatay kaydırma yok, S1-320 / S1-321 / S1-323 / S1-349, Download S1-115.

**Mutasyonlar (görev açılırken M numarası ayrılır; hepsi YAKALANDI olmadan birleştirme yok):** çapraz kontrol engelini kaldır → S1-433 kırmızı; Onayla'dan önce yaz → S1-434 / S1-438 kırmızı; yapay zekâya tutar gönder → S1-436 kırmızı; stop-sale'i pansiyon yerine otele uygula → S1-437 kırmızı; birleşme kuralını kaldır → S1-439 kırmızı; non-ref iptal cezasını kaldır → S1-441 kırmızı; onaylı rezervasyonu yeniden fiyatla → S1-448 kırmızı.

**Uygulama sırası (owner onayı, 2 Aralık):** #1648 takvim düzeltmesi → sağlık kontrolü (2) → non-refundable (6) → okuyucu #1590 → kombinasyonla satış #1581 → kontrat görünümü (1) → onaylı yükleme hattı (4) → karşılaştırma (3) → değişiklikler (5) ve kontrat modeli eksikleri (7) → Crystal ve diğer kontratların yeni hattan yeniden yüklenmesi.
