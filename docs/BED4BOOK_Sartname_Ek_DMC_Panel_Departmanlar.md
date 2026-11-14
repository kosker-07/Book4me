# BED4BOOK — Şartname Eki S1: DMC Panelleri ve Departmanlar

**Durum:** Taslak; Claude incelemesine tabidir. **Kapsam:** Ürün ve güvenlik şartnamesi; uygulama değişikliği değildir.  
**Referans demo:** `src/domain/parties.js`, `src/domain/tenants.js`, `src/ui/v-hq.js`, `src/ui/v-common.js`, `src/ui/v-dmc.js`. Demo davranışı ile bu metin çelişirse **ürün sahibi kararları ve mevcut bağlayıcı BED4BOOK kuralları** geçerlidir.

## S1.1 Üç panel ve görünürlük sınırları
1. **Operator / BED4BOOK:** Bütün DMC, alt acente, rezervasyon, finans ve sistem kayıtlarını, görev bazlı yetkilerle yönetir.
2. **DMC:** Sadece kendi tüzel kişiliği, kendi envanteri/kontratları, kendi rezervasyon ve cari kayıtları ile kendi alt acentelerini görür. Diğer DMC'ler, tedarikçi kimlikleri, operatör paneli ve üst platform organizasyonu hiçbir DMC ekranı, API cevabı, dışa aktarımı, hata metni, bildirim veya denetim kaydında ifşa edilmez.
3. **Alt acente:** Yalnızca yetkilendirildiği ürünlerde arama, kendi rezervasyonları, voucher/proforma, kendi cari bakiyesi ve hesap bilgilerini görür. Satıcı/sağlayıcı her yerde **BED4BOOK** olarak gösterilir.
4. Hiyerarşi yukarıya görünmezdir: her seviye yalnızca kendi kapsamını ve altındaki yetkili hesapları bilir. Operatörün tüm sistemi görebilmesi alt seviyeye gösterilmez. DMC'lerin başka DMC'ye erişimi yoktur.
5. Her nesne okuma, listeleme, mutasyon, arama, dosya indirme, rapor ve olay akışında tenant + sahiplik + rol denetimi sunucu tarafında uygulanır. Yabancı ID ile bulunmayan ID **aynı HTTP 404, aynı güvenli gövde ve aynı gözlenebilir davranışı** verir; ID varlığını doğrulayan yan kanal bulunmaz. Kullanıcı arayüzünde menü gizlemek tek başına güvenlik değildir.

**Kabul kriterleri:** Üç panelin ayrı yetki matrisi; hiçbir üst seviye veya yabancı tenant verisi sızmaz; alt acente voucher ve proformasında BED4BOOK satıcıdır.
**Test ID:** S1-001 panel kapsamı; S1-002 yabancı/kayıp ID eşdeğer 404; S1-003 liste/arama/rapor tenant izolasyonu; S1-004 voucher/proforma marka ve satıcı; S1-005 API/dosya/bildirim izolasyonu.

## S1.2 Operatör departmanları ve menü
Operatör menüsü aşağıdaki departmanlar altında gruplanır; her ekranın görünürlüğü, eylemi ve veri kapsamı ayrı rol/izin denetimine tabidir:

| Departman | Alt modüller |
| --- | --- |
| **Product & Contracts** | Oteller, odalar, fiyat planları, kontratlar, allotment, sözleşme yönetimi |
| **Distribution & Pricing** | Pazar yeri dağıtımı, görünürlük kuralları, marjlar, para birimine göre fiyat zinciri |
| **Reservations** | Rezervasyonlar, Support, voucher, proforma, Rebooking |
| **Operations** | Uçuş saatleriyle transferler, turlar, rehberlik, misafir listeleri, hatırlatmalar |
| **Flight** | Net fare biletler; operatöre varsayılan açık, DMC'lere varsayılan kapalı |
| **Finance** | Ledger, bakiyeler, kredi limitleri ve onayları, faturalar, para birimleri ve FX |
| **Sales & Agencies** | DMC'ler, kullanıcılar, markup, CRM |
| **Integrations** | API, XML, kanal/tedarik bağlantıları, entegrasyon durumu |

**Departmanlar dışında:** **Reports** ve **Management** bağımsız üst düzey menülerdir.

**Operations / Guiding:** Rehber listesi; rehberlerin turlara atanması; rehberlerin voucher üzerinden tur satışı; tur bazında voucher satışının Operations tarafından açılıp kapatılması. Kapalı turda yeni voucher satışı engellenir; önceki kayıtlar yetkili kullanıcıya izlenebilir kalır.

**Flight yetkisi:** Operator tek işlemle belirli DMC için Flight açıp kapatabilir; etkinleştirme sözleşmedeki Flight kapsamını ve diğer yetkileri aşamaz. Kapalıyken menü, işlem ve API erişimi kapalıdır; başka DMC etkilenmez.

**Kabul kriterleri:** Departmanlar ve bağımsız Reports/Management menüleri doğru; role göre ekran/eylem koruması; tur voucher satış anahtarı; Flight varsayılan kapalı ve DMC bazında açılabilir.
**Test ID:** S1-010 departman navigasyonu; S1-011 rol izinleri; S1-012 rehber ataması ve voucher satış kapısı; S1-013 Flight varsayılan/tek DMC aç-kapat.

## S1.3 DMC paneli
DMC ana menüsü:
- **My Products:** Kendi otellerini ve kontratlarını yükleme/yönetme; kendi ürünlerini BED4BOOK pazar yerine açma. Başka DMC'nin envanteri görünmez.
- **Reservations:** Kendi rezervasyonları ve yetkili işlem akışları.
- **Operations:** Kendi transfer/tur/rehber operasyonları; sözleşme ve paket kapsamında.
- **Finance:** Yalnızca kendi defteri/bakiyesi; kendi alt acentelerinin kredi limitleri, ödeme koşulları ve limit aşımı onayları.
- **My Sub-agencies:** Alt acente oluşturma, açma/kapatma, profil, her alt acentenin görebileceği ürünler, markup.
- **My Reports:** Yalnızca DMC kapsamındaki raporlar.
- **Flight:** Ancak operatör etkinleştirmişse ve sözleşme/paket/rol kapsamı uygunsa görünür ve çalışır.

DMC kendi alt acentelerini yönetir; alt acente başka DMC'ye bağlanamaz. Alt acentenin görünür ürünleri DMC'nin izinli kapsamının alt kümesidir. DMC kendi marka/domain/e-posta kaynaklarını kullanabilir; BED4BOOK posta kutularını kullanamaz.

**Kabul kriterleri:** Tüm DMC menüleri sahiplik/kontrat/paket/rol ile filtrelenir; kendi ürününü pazar yerine açma mümkündür; alt acente ürün ve markup yetkisi yalnızca kendi ebeveynindedir.
**Test ID:** S1-020 DMC menüsü; S1-021 My Products sahipliği; S1-022 alt acente ürün/markup izolasyonu; S1-023 DMC rapor/finans kapsamı; S1-024 Flight kapısı.

## S1.4 Kredi zinciri ve rezervasyon onayı
- **Operator → DMC:** Operatör DMC kredi limiti, kullanılabilir bakiye, para birimi ve ödeme vadesini belirler.
- **DMC → kendi alt acenteleri:** DMC yalnızca kendi alt acenteleri için limit, ödeme koşulları ve onay yetkisini yönetir.
- Limit içindeki rezervasyonlar diğer rezervasyon kurallarına tabidir; **limit aşımı hiçbir zaman otomatik onaylanmaz**. Limit aşan alt acente talebini DMC, limit aşan DMC talebini operatör onaylar veya reddeder.
- Onay bekleyen talep kesinleşmiş rezervasyon veya tahsil edilmiş işlem olarak gösterilemez; **onaydan önce ledger kaydı oluşturulmaz**. Ret halinde ledger etkisi sıfırdır. Onay sonrası muhasebe kaydı tekil/idempotent oluşturulur. Aynı onay iki kez işlenemez.
- Çoklu para biriminde limit karşılaştırması, geçerli FX kuru ve fiyat anlık görüntüsüyle deterministik yapılır; kur, zaman ve onaylayan audit'te saklanır. Limit kontrolü eşzamanlı taleplerde de aşılamaz.

**Kabul kriterleri:** İki seviyeli kredi sahipliği; limit aşımında doğru ebeveynin manuel onayı; onay öncesi ledger yok; ret ve tekrar denemeler güvenli.
**Test ID:** S1-030 operator→DMC limit; S1-031 DMC→alt acente limit; S1-032 aşımda manuel onay; S1-033 onay öncesi ledger sıfır; S1-034 ret/idempotency; S1-035 FX ve eşzamanlılık.

## S1.5 DMC onboarding ve sözleşme yaşam döngüsü
1. Operatör DMC'yi **firma adı, yönetici e-postası, paket** ile oluşturur; standart adres `firma.bed4book.com` olur. Hesap oluşturulması panel erişimi vermez.
2. Sözleşme: başlangıç/bitiş süresi, hizmet kapsamı (**Hotel / Transfer / Flight / Tour**), izinli para birimleri, ek şartlar ve kredi zinciriyle uyumlu ödeme hükümleri.
3. İki imza: BED4BOOK yetkilisi imzalar; DMC yetkilisi sözleşmeyi **kendi seçtiği dilde okuyup kabul kutusunu işaretleyerek** imzalar. İmzacı, zaman ve kabul edilen sözleşme sürümü denetlenebilir.
4. Dört belge: **imzalı sözleşme, şirket bilgileri, vergi levhası, banka bilgileri**. Operatör her belgeyi ayrı ayrı onaylar veya **gerekçeyle** reddeder. Ret halinde yeniden yükleme ve yeniden değerlendirme gerekir.
5. Son operatör admin onayı gerekir. Panel **iki imza + dört onaylı belge + admin onayı** tamamlanana kadar **KAPALI** kalır. Başlangıç/bitiş tarihi, askı ve ebeveyn durumu ayrıca erişim kapısıdır.
6. Onay sonrası kapsam, para birimi ve süre yetkili operatörce **yeniden imza istemeden** güncellenebilir; değişiklikler operatör audit'inde izlenir. Sözleşme dışındaki hizmet ekranları açık olamaz.
7. **Tek tık suspend** DMC panelini ve tüm DMC adreslerini kapatır; çocuk hesaplara erişim de kapanır. Yeniden açma, diğer etkinlik/onay şartlarını baypas etmez.
8. Aynı akış **DMC → kendi alt hesapları** için geçerlidir: ebeveyn taraf imzası, alt hesap imzası, dört belge onayı, ebeveyn admin onayı. Alt hesabın hizmetleri/para birimleri ebeveynin kapsamını aşamaz; ebeveyn kapanırsa alt hesap da kapanır.

**Kabul kriterleri:** Hiçbir eksik kapı ile panel açılmaz; belge reddi gerekçelidir; onay sonrası değişiklik yeniden imza gerektirmez; askı tüm adresleri/çocukları kapatır.
**Test ID:** S1-040 DMC oluşturma ve kapalı başlangıç; S1-041 sözleşme kapsam/dil/kabul; S1-042 iki imza; S1-043 dört belge ayrı onay/ret; S1-044 son admin kapısı; S1-045 onay sonrası güncelleme; S1-046 askı ve adresler; S1-047 alt hesap zinciri.

## S1.6 Paket × modül matrisi
Operatör Management ekranında **satırlar modül, sütunlar paket, hücreler checkbox** olacak şekilde paket yetkilerini yönetir. Bir paketteki checkbox değişikliği **o pakete bağlı tüm DMC'lerde derhal** etkili olur; oturum yenilemesi veya yeniden imza beklenmez. Her ekran/endpoint için etkili izin = aktif sözleşme hizmeti ∩ paket modülü ∩ kullanıcı rol izni ∩ varsa operatörün DMC bazlı özel açma izni. Paket açılması sözleşme dışı hizmeti açamaz; paket kapatılması aktif oturumlarda da erişimi engeller. Flight özel açma varsayılan kapalıdır.

**Kabul kriterleri:** Paket matrisi yönetilebilir; değişiklik bütün ilgili DMC'lere anında yayılır; mevcut oturumlarda yetki yeniden değerlendirilir; sözleşme ve rol sınırı korunur.
**Test ID:** S1-050 matris CRUD; S1-051 paket çapında anlık etki; S1-052 kesişim yetkisi; S1-053 aktif oturum yetki iptali.

## S1.7 Demo düzeltmeleri ve destek modu
- **Marka:** Bütün kullanıcıya görünen metinlerde ve yeni adreslerde `book4me-ai.com` yerine `bed4book.com`. Standart DMC adresi `firma.bed4book.com`; çakışmalarda benzersiz slug. DMC'nin kendi domaini ve **kendi e-posta adresleri/sağlayıcısı** kullanılır; BED4BOOK mailbox, sender identity veya mail hesabı DMC'ye tahsis edilmez. Domain DNS/SSL ve askı kuralları bütün adresleri kapsar.
- **Kredi sözleşmesi:** Demo içindeki **“Platform kredi ile çalışmaz”** ve alt hesaplar için genel kredi yasağı metinleri kaldırılacak; sözleşme dili S1.4'teki operator→DMC→alt acente kredi/onay zincirini yansıtacak.
- **Support mode:** Operatörün DMC paneline destek amaçlı erişimi **yalnızca operatör audit'inde** tutulur. DMC ekranı, kendi audit'i, support log'u, bildirimleri, dışa aktarımları ve API cevaplarında destek oturumu veya operatör kimliği **hiçbir şekilde görünmez**. Operatörün destek yetkisi operatör tarafında denetlenir; destek erişimi tenant izolasyonunu gevşetmez.
- **Demo ile fark:** Demo dosyalarındaki eski marka, kredi yasağı, DMC tarafında supportLog görünümü veya platform posta adresine fallback bu şartnameye uygun değildir; bu PR bunları kodda değiştirmez.

**Kabul kriterleri:** Eski domain kullanıcıya gösterilmez; DMC maili bağımsızdır; kredi sözleşmesi tutarlıdır; support erişimi sadece operatör audit'inde görünür.
**Test ID:** S1-060 marka/domain; S1-061 DMC e-posta izolasyonu; S1-062 kredi sözleşmesi; S1-063 support audit görünmezliği; S1-064 askıda bütün domainler kapalı.

## S1.8 Değişmez ürün sahibi kuralları ve dil
BED4BOOK yalnızca DMC master firmalarıyla ticari ilişki kurar. DMC hem satıcı hem alıcı olabilir. Pazar yeri envanteri BED4BOOK'a aittir; dağıtımı, görünürlük kurallarını ve marjı operatör belirler. Alıcı DMC veya alt acente **başka DMC'nin/tedarikçinin kimliğini, net maliyetini, marjını ya da platform ücretini** öğrenemez. Alıcıya görünen sağlayıcı ve **proforma satıcısı BED4BOOK**'tur. DMC alt acentelerini kendisi açar ve yönetir; her alt acente yalnızca izinli ürünleri görür. Sistem içi adlar, tablo/kolonlar, API, audit olayları ve şablonlar **İngilizce**; arayüz varsayılan **İngilizce**, seçilebilir **TR/EN/AR/RU**. Sözleşme kullanıcının seçtiği dilde okunur. Bu ek, önceki bağlayıcı iş kurallarını yürürlükten kaldırmaz; çelişki uygulamadan önce ürün sahibi ve Claude incelemesinde çözülür.

**Kabul kriterleri:** Gizli kimlikler tüm yüzeylerde gizli; BED4BOOK satıcı kimliği sabit; İngilizce sistem dili ve dört UI dili korunur; önceki kurallar bozulmaz.
**Test ID:** S1-070 marketplace gizlilik; S1-071 proforma BED4BOOK; S1-072 dil ve sözleşme; S1-073 regresyon.

## S1.9 Doğrulama ve teslim sınırı
Bu görev **yalnızca bu yeni Markdown dosyasını** ekler; kod, migration, test, CI workflow, konfigürasyon veya canlı ortam değişmez. S1-001…S1-073 kimlikleri, sonraki implementasyon PR'larında otomatik test/manuel kabul senaryolarına bağlanacak gereksinim ID'leridir; bu doküman PR'ında çalıştırılmış test iddiası değildir. Claude, demo ile farkları, mevcut şartname uyumunu ve tenant/credit/onboarding köşe durumlarını inceleyip yorumlayacaktır. PR **draft** kalır; merge ve deploy yapılmaz.

**Kabul kriterleri:** Tek yeni dosya; taslak PR; Claude incelemesi; Issue #60 üzerinde `VERIFY S1 | PR=...` bildirimi.
**Test ID:** S1-080 docs-only diff; S1-081 draft PR; S1-082 Issue #60 doğrulama bildirimi.
