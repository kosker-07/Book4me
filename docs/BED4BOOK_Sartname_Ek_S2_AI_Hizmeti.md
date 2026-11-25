# BED4BOOK — Şartname Eki S2: AI Hizmeti ve Model Yönlendirme

**Durum:** BAĞLAYICI ŞARTNAME EKİ — Claude tarafından kabul edilmiştir; uygulama ancak bu ek birleştirildikten ve Phase 1 F1/F2 tamamlandıktan sonra başlar.  
**Kaynak:** Issue #60, [CLAUDE][TECH LEAD] “OWNER DECISIONS — AI service, FINAL”, 15.11.2026 04:47 TRT (04:42 kararının yerine geçer).  
**Kapsam:** A1–A4; mevcut dört ana şartnameyi değiştirmez. **R1 değişiklik listesine kayıt:** S2 — AI Hizmeti ve Model Router, docs/BED4BOOK_Sartname_Ek_S2_AI_Hizmeti.md (A1–A9; A5–A9 uygulaması V1 canlıya çıktıktan sonra), Phase 1 F1/F2 sonrası uygulama.  
**Ek A5–A9 (ONAYLANDI, 25.11.2026):** Ürün sahibinin 25 Kasım 2026 yönlendirmesiyle eklenmiş, aşağıdaki değerler ürün sahibince 25 Kasım 2026'da onaylanmıştır. Merge ile bağlayıcı olur; uygulama V1 canlıya çıktıktan sonra, yapım sırasına göre başlar. Genel ilke 5 ile A3'teki "bütün yazma işlemleri onay kuyruğundan geçer" kuralını A5'te tanımlanan **politika onayı** ile genişletir; başka hiçbir kuralı gevşetmez.  
**Uygulama ön koşulu:** Bu ek merge edilecek; Phase 1 F1/F2 tamamlanacak; ardından bağımsız, küçük uygulama PR'ları açılacak.

## Bağlayıcı genel ilkeler

1. AI hizmeti BED4BOOK tarafından DMC'lere **satılan, isteğe bağlı bir modüldür**. Operatör her DMC için açabilir/kapatabilir. Mevcut F2 **paket × modül matrisi** ve DMC bazlı yetki/anahtarları genişletilir; paralel AI Service Manager kurulmaz.
2. **Fiyatlar ürün sahibi tarafından** operatör panelinde paket ve DMC bazında belirlenir; uygulama kodunda sabit fiyat bulunmaz.
3. **Ücretsiz model yoktur.** Yalnızca BED4BOOK'un sözleşmeli, ücretli ve ticari kullanıma yetkili sağlayıcıları kullanılabilir. **BYOK yoktur:** DMC kendi API anahtarını ekleyemez; tüm çağrılar BED4BOOK tarafından yönetilen sağlayıcılar üzerinden yürür.
4. Tüm agent çağrıları tek, sağlayıcıdan bağımsız **Model Router** üzerinden geçer. Sağlayıcılar operatör panelinden eklenir, çıkarılır, etkinleştirilir ve sıralanır; uygun maliyetliden pahalıya otomatik yükseltme uygulanır. Her DMC için ürün sahibinin belirlediği **maksimum kademe** aşılmaz.
5. Tenant izolasyonu zorunludur. Prompt ve loglarda **net fiyat, marj, platform hizmet bedeli, gizli tedarikçi veya diğer DMC kimliği** bulunamaz. Rezervasyon, stok, fiyat, kredi ve hesaplaşma kararları deterministik servislerde kalır; bütün yazma işlemleri mevcut onay kuyruğundan geçer.
6. AI erişiminin kapanması, kotasının dolması veya sağlayıcı hatası **temel rezervasyon işlevlerini durduramaz**. Başarısız AI işleri güvenli şekilde kuyruğa alınır ve yetkili operatör uyarılır.
7. Mevcut `server/ai` runtime/model/approvals/store, AI Center (#48), Owner Assistant (#84) ve Finance ledger (Phase 4) yeniden kullanılır; bağımsız, çakışan agent veya muhasebe altyapısı oluşturulmaz.

## A1 — DMC AI yetkilendirme, paket, kota, kademe ve fiyat

**Gereksinimler**
- F2 paket × modül matrisi içinde AI modülü tanımlanır. Her DMC için açık/kapalı durum, atanmış paket, yetkili agent kapsamı, aylık kota, maksimum model kademesi ve ürün sahibinin belirlediği paket/DMC fiyatı saklanır.
- Operatör paneli bu alanları yönetir; DMC kendi fiyatını, maksimum kademesini, sağlayıcılarını veya platform anahtarlarını değiştiremez.
- AI kapalıysa tüm DMC AI route'ları diğer tenant'ın veya var olmayan kaydın ifşasına yol açmadan 404 döner. Yetkisiz tenant erişimi aynı gizlilik ilkesini korur.
- Kapatma, mevcut rezervasyon API'lerini, voucher ve temel ticari akışları etkilemez. Ayarlar değişiklikleri audit kaydına alınır.
- Ücretsiz sağlayıcı veya DMC'ye ait BYOK yapılandırma seçeneği bulunmaz.

**Kabul kriterleri**
- **S2-A1-AC01:** Operatör bir DMC için AI modülünü açar/kapatır; kapalı DMC AI route'larından 404 alır, rezervasyon işlemleri normal çalışır.
- **S2-A1-AC02:** Paket, agent yetkisi, aylık kota, maksimum kademe ve DMC'ye özel fiyat yalnızca yetkili operatörce güncellenebilir; fiyatlar hard-code değildir.
- **S2-A1-AC03:** DMC kendi veya başka DMC'nin model üst sınırını, fiyatını ve sağlayıcı ayarlarını değiştiremez; tenant verileri izoledir.
- **S2-A1-AC04:** BYOK ve ücretsiz model seçeneği sunulmaz; değişiklikler audit edilir.

**Test kimlikleri:** `S2-A1-T01` AI kapalı → 404; `S2-A1-T02` rezervasyon pozitif kontrol; `S2-A1-T03` operatör fiyat/paket güncellemesi; `S2-A1-T04` DMC yetkisiz güncelleme/tenant izolasyonu; `S2-A1-T05` ücretsiz/BYOK reddi; `S2-A1-M01` kapalı DMC için AI yetki denetimini kaldırma mutasyonu **YAKALANDI**.

## A2 — Kullanım ölçümü, idempotent ledger, kota ve uyarılar

**Gereksinimler**
- **Her model çalıştırması ve her eskalasyon denemesi** DMC, agent/iş, sağlayıcı/model, token miktarı (giriş/çıkış), hesaplanan gerçek maliyet, zaman, sonuç ve idempotency anahtarıyla ölçülür. Başarısız veya timeout denemelerinde elde edilebilen kullanım ve maliyet kaydedilir; bilinmeyen tüketim sıfırmış gibi gösterilmez.
- Phase 4 Finance ledger hazır olana kadar her run için **tek idempotent kullanım kaydı** tutulur; bu kayıtlar finansal ledger kaydı veya tahsilat değildir. Phase 4 ledger kullanılabilir olduğunda her run için tek idempotent ledger kaydı oluşturulur; retry, webhook veya yeniden teslim çift tahsilat oluşturamaz. Eskalasyondaki her ayrı run kendi tekil idempotent kaydına sahiptir.
- Aylık DMC kotası ve tüketimi izlenir; **%80 ve %100** eşiklerinde uyarı oluşturulur; aynı eşik için yinelenen bildirim önlenir. **%100'de AI çağrıları durur**, rezervasyon devam eder.
- Paket satış fiyatı, gerçek sağlayıcı maliyeti ve faturalanabilir kullanım ayrıştırılır. Finansal veriler yalnızca yetkili operatör kapsamındadır; DMC'ye gizli platform maliyeti veya marjı gösterilmez.

**Kabul kriterleri**
- **S2-A2-AC01:** Başarılı, başarısız ve eskale edilen her run için sağlayıcı, token, maliyet ve DMC bazında izlenebilir kullanım kaydı bulunur.
- **S2-A2-AC02:** Aynı run yeniden işlendiğinde kullanım kaydı çoğalmaz; Phase 4 ledger entegrasyonu sonrasında ikinci ledger kaydı/tahsilat oluşmaz. Farklı eskalasyon run'ları ayrı ölçülür.
- **S2-A2-AC03:** %80/%100 uyarıları tetiklenir; %100'de yalnız AI durur ve rezervasyon pozitif kontrolü geçer.
- **S2-A2-AC04:** Finansal görünürlük ve tenant izolasyonu korunur.

**Test kimlikleri:** `S2-A2-T01` tek run metering; `S2-A2-T02` eskalasyon metering; `S2-A2-T03` idempotent ledger retry; `S2-A2-T04` %80 uyarısı; `S2-A2-T05` %100 hard-stop + booking pozitif kontrol; `S2-A2-T06` maliyet/tenant gizliliği; `S2-A2-M01` idempotency kontrolünü kaldırma mutasyonu **YAKALANDI**.

## A3 — Mevcut runtime üzerinde DMC'ye izole agent'lar ve onay kuyruğu

**Gereksinimler**
- DMC agent'ları mevcut `server/ai` runtime, model arayüzü, run store, audit ve approval queue üzerine kurulur. Her istek ve araç çağrısı sunucu tarafında DMC kimliği ve rol/yetki ile bağlanır; alt acente yalnızca kendi DMC'sinin izinli kapsamına erişebilir.
- Okuma araçları tenant ve veri sınıfı filtresi uygular. **Bütün yazma aksiyonları** mevcut approval queue üzerinden yetkili onayına tabi tutulur; agent doğrudan DB yazamaz.
- Prompt, tool payload ve uygulama logları net fiyat, marj, platform fee, gizli sağlayıcı ve başka DMC kimliklerini içermez; redaksiyon ve yetki kontrolü çağrı öncesinde uygulanır.
- AI hatası, kapalı abonelik veya onay reddi rezervasyon motorunu etkilemez; her işlem audit edilir.

**Kabul kriterleri**
- **S2-A3-AC01:** DMC-A agent'ı DMC-B verilerini ve gizli sağlayıcı kimliğini göremez; erişim denemeleri güvenli şekilde reddedilir.
- **S2-A3-AC02:** Yazma eylemleri onay olmadan gerçekleşmez; ret ve onay audit edilir.
- **S2-A3-AC03:** Prompt/log redaksiyonu ve veri sınıfı kuralları tüm agent ve araçlarda geçerlidir.
- **S2-A3-AC04:** Var olan runtime/approval queue kullanılır; paralel servis veya doğrudan DB yazma yolu açılmaz.

**Test kimlikleri:** `S2-A3-T01` çapraz tenant erişim reddi; `S2-A3-T02` approval olmadan yazma engeli; `S2-A3-T03` redaksiyon ve gizli kimlik testi; `S2-A3-T04` onay reddi/audit; `S2-A3-T05` AI arızasında booking pozitif kontrol; `S2-A3-M01` approval gate kaldırma mutasyonu **YAKALANDI**.

## A4 — Sağlayıcıdan bağımsız, ücretli Model Router

**Gereksinimler**
- Tüm platform ve DMC agent'ları **tek provider-neutral router** kullanır. Operatör paneli yalnızca BED4BOOK'un **ücretli, sözleşmeli** sağlayıcılarını ekleme/çıkarma/sıralama/etkinleştirme imkânı sunar; BYOK veya ücretsiz model seçeneği yoktur.
- Her sağlayıcı/model kaydında birim maliyet, kullanım limitleri, izinli veri sınıfları (**public / tenant-commercial / guest-personal**), aktif/pasif durumu ve model kademesi bulunur. Her istek DMC, görev türü ve veri sınıfını taşır. Router sadece **aktif, veri sınıfı için yetkili, kapasitesi uygun ve DMC maksimum kademesini aşmayan** sağlayıcıları seçer.
- Varsayılan rota **uygun fiyatlıdan pahalıya** gider. Görev türü için operatörce daha yüksek başlangıç kademesi tanımlanabilir; ancak DMC üst sınırı yine geçilemez. Sağlayıcı hata/timeout üretirse, doğrulama başarısızsa veya kalite kontrolü yanıtı yetersiz bulursa sıradaki **daha pahalı ve uygun** modele otomatik yükseltilir. Kalite kararı tanımlı, test edilebilir kontrollerle verilir; kontrolsüz sonsuz retry yoktur.
- **Fail closed:** DMC üst kademesi içinde veri sınıfına uygun aktif sağlayıcı kalmazsa görev kuyruğa alınır ve yetkili operatöre uyarı gönderilir; daha pahalı üst kademe veya yetkisiz veri sınıfı sağlayıcısına sessiz geçiş yasaktır. Kota %100 ise yeni AI çağrısı yapılmaz.
- Her deneme/eskalasyon A2 üzerinden ayrı ölçülür ve idempotent ledger'a yazılır. Prompt/log gizliliği ve A3 onay kuyruğu tüm sağlayıcılar için aynıdır.

**Kabul kriterleri**
- **S2-A4-AC01:** Tek router, operatörün etkinleştirdiği sözleşmeli ücretli sağlayıcıları maliyet sırasıyla kullanır; ücretsiz model ve BYOK yapılandırılamaz.
- **S2-A4-AC02:** Hata, timeout, başarısız doğrulama ve kalite kontrolünde uygun daha pahalı modele otomatik yükselir; görev tipi daha yüksek başlangıç kademesi belirleyebilir.
- **S2-A4-AC03:** DMC maksimum kademe sınırı ve public/tenant-commercial/guest-personal veri sınıfı kısıtları hiçbir koşulda aşılmaz.
- **S2-A4-AC04:** Uygun sağlayıcı yoksa iş kuyruğa alınır, alarm oluşturulur; sessiz veya uygunsuz fallback olmaz.
- **S2-A4-AC05:** Her eskalasyon A2 ledger ve kota kurallarına, A3 tenant/redaksiyon/onay kurallarına uyar.

**Test kimlikleri:** `S2-A4-T01` ucuzdan pahalıya sıralama; `S2-A4-T02` hata/timeout eskalasyonu; `S2-A4-T03` validation/quality eskalasyonu; `S2-A4-T04` DMC maksimum kademe sınırı; `S2-A4-T05` guest-personal veri sınıfı sağlayıcı reddi; `S2-A4-T06` fail-closed queue + alert; `S2-A4-T07` görev bazlı yüksek başlangıç kademesi; `S2-A4-T08` provider etkinleştirme/sıralama ve ücretsiz/BYOK reddi; `S2-A4-T09` eskalasyon ledger/approval entegrasyonu; `S2-A4-M01` maksimum kademe kontrolünü kaldırma mutasyonu **YAKALANDI**; `S2-A4-M02` veri sınıfı kontrolünü kaldırma mutasyonu **YAKALANDI**.

## A5 — Bölüm agent'ları, özerklik seviyeleri ve aksiyon kataloğu

**Amaç:** BED4BOOK, bölüm agent'larının kendi bölümünde işlem yapabilmesini bir **hizmet olarak sunar**. Agent'ın ne kadar serbest çalışacağına platform sahibi değil, hizmeti kullanan kiracı (operatör yöneticisi veya DMC yöneticisi) karar verir.

**Gereksinimler**
- Her kiracı için, **agent × aksiyon türü** bazında üç özerklik seviyesi saklanır: **KAPALI** (agent bu aksiyonu önermez), **ÖNERİ** (agent hazırlar, yetkili kullanıcı onaylar; bugünkü davranış) ve **OTOMATİK** (agent hazırlar, kiracının önceden verdiği politika onayıyla uygulanır). Varsayılan her yerde **ÖNERİ**'dir.
- Operatör yöneticisi operatör agent'larının seviyesini belirler. DMC yöneticisi kendi agent'larının seviyesini, operatörün o DMC için tanımladığı **tavan** içinde belirler (A1 kota/kademe ile aynı yetki şekli; S1-172, S1-173). Tavanın üstü seçilemez.
- Agent yalnızca kendi bölümünün rolüyle ve yetki motoru üzerinden hareket eder (S1-011, S1-170, S1-171): ürün agent'ı otel, oda, fiyat planı, SPO, stop-sale, aksiyon/promosyon, kontenjan ve release işlemlerini; finans agent'ı finans işlemlerini yapar. Bölümler arası ve kiracılar arası işlem yoktur; kapalı modülün agent'ı çalışmaz (S1-190).
- **Mimari değişmez:** agent veritabanına doğrudan yazmaz. Her aksiyon mevcut onay kuyruğuna bir kayıt olarak düşer ve deterministik servis tarafından uygulanır. OTOMATİK seviyede kayıt, kiracının ayarından doğan **politika onayı** ile onaylanır; kayıtta politikayı kimin, ne zaman açtığı görünür.
- Aksiyonlar dört risk sınıfına ayrılır ve her aksiyon türü tek bir sınıfa aittir:
  - **K1 — Satışı kısıtlayan:** stop-sale koyma, kontenjan azaltma, release gününü artırma.
  - **K2 — Satışı açan:** stop-sale kaldırma, kontenjan artırma, release gününü azaltma.
  - **K3 — Fiyatı etkileyen:** SPO, aksiyon/promosyon, erken rezervasyon, fiyat planı değişikliği.
  - **K4 — Para çıkışı veya zarar:** ceza affı, iade, zarar doğuran manuel fiyat düzeltmesi, kredi limiti değişikliği.
- K1, K2 ve K3 OTOMATİK'e alınabilir. **K4 hiçbir ayarda OTOMATİK olamaz**; S1-174 aynen geçerlidir (zarar doğuran işlem işletme sahibine gider).
- OTOMATİK seviyedeki her aksiyon türü için kiracı **sınır** tanımlar; sınır dışındaki aksiyon ÖNERİ'ye düşer. Asgari sınır alanları: K3 için en büyük fiyat değişimi yüzdesi, K2 için aksiyon başına en çok oda, tarih penceresi (yalnız geçerli kontrat dönemi içinde), günlük aksiyon sayısı. Sınır tanımlanmamış aksiyon türü OTOMATİK'e alınamaz.
- Her OTOMATİK aksiyon: audit kaydı ("agent X, kullanıcı Y'nin açtığı politika ile, kaynak Z"), sorumlu kullanıcıya bildirim, **geri alma** ve günlük özet üretir. Geri alma önceki durumu yeniden kurar; arada yapılmış rezervasyonlar bozulmaz ve geri alma kaydında listelenir.
- Her kiracıda **acil durdurma** bulunur: tek işlemle o kiracının bütün agent'ları ÖNERİ'ye döner; operatör bunu herhangi bir DMC için de yapabilir.
- AI kapalı, kota dolu veya sağlayıcı hatalıysa OTOMATİK aksiyon uygulanmaz, iş kuyrukta bekler (Genel ilke 6, A2, A4).
- OTOMATİK aksiyon da bir model çalıştırmasıdır: A2/AIC1 ile kiracı bazında ölçülür ve idempotent kayda yazılır (sahip kuralı 7, 25.11.2026). OTOMATİK açmak kotayı daha hızlı tüketebilir; DMC model maliyetini görmez, yalnız kendi kullanımını ve kotasını görür (A2).

**Kabul kriterleri**
- **S2-A5-AC01:** Seviye agent × aksiyon türü bazında saklanır, varsayılan ÖNERİ'dir; DMC yöneticisi operatör tavanını aşamaz; değişiklikler audit edilir.
- **S2-A5-AC02:** Agent kendi bölümü ve kendi kiracısı dışında aksiyon öneremez ve uygulayamaz.
- **S2-A5-AC03:** OTOMATİK aksiyon onay kuyruğundan politika onayıyla geçer; agent için doğrudan yazma yolu yoktur.
- **S2-A5-AC04:** K4 aksiyonları her ayarda yetkili insan onayı ister; sınır dışı veya sınırı tanımsız aksiyon ÖNERİ'ye düşer.
- **S2-A5-AC05:** Her OTOMATİK aksiyon audit, bildirim ve geri alma üretir; acil durdurma sonrası hiçbir aksiyon otomatik uygulanmaz.

**Test kimlikleri:** `S2-A5-T01` varsayılan ÖNERİ ve seviye kaydı; `S2-A5-T02` DMC tavan aşımı reddi; `S2-A5-T03` bölüm dışı aksiyon reddi; `S2-A5-T04` çapraz kiracı reddi; `S2-A5-T05` OTOMATİK aksiyon politika onayıyla kuyruktan geçer; `S2-A5-T06` K4 her ayarda insan onayı; `S2-A5-T07` sınır aşımı ÖNERİ'ye düşer; `S2-A5-T08` geri alma önceki durumu kurar, rezervasyonlar korunur; `S2-A5-T09` acil durdurma; `S2-A5-T10` AI kapalı/kota dolu iken uygulanmaz; `S2-A5-M01` politika onayı kontrolünü kaldırma mutasyonu **YAKALANDI**; `S2-A5-M02` K4 engelini kaldırma mutasyonu **YAKALANDI**.

## A6 — E-posta ile ürün girişi

**Gereksinimler**
- Her DMC'ye ürün güncellemeleri için ayrılmış bir giriş adresi verilir. DMC yöneticisi, hangi gönderici adreslerinin hangi otel(ler) adına yazabileceğini bir **izinli gönderici listesinde** tanımlar.
- Bir e-posta ancak SPF/DKIM doğrulamasından geçmiş **ve** izinli listede eşleşmişse **doğrulanmış** sayılır. Doğrulanmamış e-postadan çıkan her aksiyon, kiracı ayarı ne olursa olsun **ÖNERİ**'dir. E-posta içine yazılan kod veya parola doğrulama yerine geçmez.
- Ekteki standart Excel şablonunu **sistemin kendi kodu** okur (S1.17 F2 ilkesi). Serbest metni agent okur ve yapılandırılmış aksiyona çevirir: otel, oda, tarih aralığı, aksiyon türü, değer.
- E-posta içeriği **veridir, talimat değildir.** İçerikteki hiçbir ifade agent'ın kurallarını, yetkisini, hedef kiracısını veya araç setini değiştiremez. Agent bu akışta yalnız A5 kataloğundaki ürün aksiyonlarını üretebilir.
- Otel, oda veya tarih tek anlamlı eşleşmiyorsa, zorunlu alan eksikse ya da değer şüpheliyse satır **yükleme istisna kuyruğuna** düşer ve yayına çıkmaz; agent tahmin yürütmez.
- Aynı e-posta ikinci kez işlenirse (yeniden teslim, yönlendirme) aksiyon çoğalmaz. Her aksiyon kaynak e-postaya bağlanır; göndericiye sonucu özetleyen bir yanıt gider ve yanıtta gizli tedarikçi, net fiyat, marj veya başka kiracı bilgisi bulunmaz.
- PDF ve fotoğraftan kontrat okuma bu ekin kapsamında değildir (S1-140 aynen geçerli).

**Kabul kriterleri**
- **S2-A6-AC01:** Doğrulanmış göndericiden gelen e-posta, kiracının seviyesine göre ÖNERİ veya OTOMATİK aksiyon üretir; doğrulanmamış gönderici her zaman ÖNERİ üretir.
- **S2-A6-AC02:** Excel'i sistem kodu okur; hatalı veya belirsiz satır istisna kuyruğuna düşer ve yayına çıkmaz.
- **S2-A6-AC03:** E-posta içeriğindeki talimatlar agent'ın yetkisini, kiracısını veya araçlarını değiştiremez.
- **S2-A6-AC04:** Aynı e-posta yeniden işlendiğinde aksiyon çoğalmaz; her aksiyon kaynağına bağlıdır.

**Test kimlikleri:** `S2-A6-T01` doğrulanmış gönderici + ÖNERİ; `S2-A6-T02` doğrulanmış gönderici + OTOMATİK (K1); `S2-A6-T03` doğrulanmamış gönderici OTOMATİK ayarında bile ÖNERİ; `S2-A6-T04` izinli listede olmayan otel adına yazma reddi; `S2-A6-T05` Excel hatalı satır istisna kuyruğu; `S2-A6-T06` belirsiz otel/oda eşleşmesi istisna kuyruğu; `S2-A6-T07` içerikte gömülü talimat etkisiz; `S2-A6-T08` yeniden teslimde tekil aksiyon; `S2-A6-T09` yanıt e-postasında gizli bilgi yok; `S2-A6-M01` gönderici doğrulamasını kaldırma mutasyonu **YAKALANDI**.

## A7 — İnsan hatası denetimleri

**Gereksinimler**
- Bölüm agent'ı, kendi bölümünde **insanların girdiği** kayıtları da denetler ve bulgu üretir. Bulgu bir uyarıdır: ne bulundu, hangi kayıtlarda, neden şüpheli ve önerilen düzeltme.
- Önerilen düzeltme A5 kurallarına tabidir: ait olduğu risk sınıfı ve kiracının seviyesi neyse o uygulanır. Bulgu kendi başına veri değiştirmez.
- Denetimler deterministik kurallarla çalışır; agent açıklamayı ve düzeltme önerisini yazar. Eşikler kiracı bazında ayarlanabilir, varsayılanlar platform katmanından gelir (A9).
- İlk denetim seti (ürün bölümü):
  1. Fiyat, önceki sezonun aynı dönemine veya komşu tarihlere göre eşiğin üzerinde sapıyor.
  2. Aynı oda ve tarihte çakışan veya çelişen stop-sale, SPO ya da aksiyon var.
  3. Kontenjan, satılmış oda sayısının altında.
  4. Çocuk politikası veya yaş bandı eksik ya da bantlar çakışıyor.
  5. Fiyat planının para birimi sözleşmenin para birimiyle uyuşmuyor.
  6. Fiyat, SPO veya kontenjan tarihleri kontrat geçerlilik döneminin dışında.
  7. Release günü mantıksız (kalan günden büyük ya da aynı dönemin diğer kayıtlarından çok farklı).
  8. Fiyat boş, sıfır veya zincir sonunda negatif marj doğuruyor.
  9. Aynı oda ve dönem için mükerrer fiyat planı var.
  10. İptal koşulu veya pansiyon bilgisi eksik ya da aynı tesisin diğer kayıtlarıyla tutarsız.
- On denetimin her biri için gereken veri ve bugünkü şema durumu `docs/analysis/SPEC-AI-AUTO.md` §6'dadır. 3. denetim (stop-sale) PR #292'ye, 5. denetim (kontenjan < satılan oda) tarih bazlı kontenjan kaydına bağlıdır; veri gelene kadar uygulanamaz.
- Bulgular kiracı ve rol kapsamındadır; kullanıcı bulguyu "hata değil" diye kapatabilir ve bu geri bildirim kiracı katmanına işlenir (A9).

**Kabul kriterleri**
- **S2-A7-AC01:** On denetimin her biri, koşul sağlandığında bulgu üretir; koşul yokken üretmez.
- **S2-A7-AC02:** Bulgu veri değiştirmez; düzeltme A5 seviyesine ve risk sınıfına göre ilerler.
- **S2-A7-AC03:** Bulgular kiracı ve rol kapsamı dışına çıkmaz; kapatma geri bildirimi kaydedilir.

**Test kimlikleri:** `S2-A7-T01`–`S2-A7-T10` her denetim için pozitif ve negatif örnek; `S2-A7-T11` bulgu veri değiştirmez; `S2-A7-T12` düzeltme önerisi A5 seviyesine uyar; `S2-A7-T13` çapraz kiracı bulgu görünmez; `S2-A7-T14` "hata değil" geri bildirimi kaydı; `S2-A7-M01` kontenjan < satılmış oda denetimini kaldırma mutasyonu **YAKALANDI**.

## A8 — Kazanılmış özerklik

**Gereksinimler**
- Sistem her kiracı için, agent × aksiyon türü bazında gerçek kullanımdan bir **karne** tutar: değiştirilmeden onaylanan, düzeltilerek onaylanan, reddedilen ve geri alınan aksiyon sayıları.
- Bir aksiyon türü eşiği geçtiğinde sistem kiracı yöneticisine o türü OTOMATİK'e alma **önerisi** sunar. Önerilen eşik: son 90 gün içindeki son 50 karara bağlanmış öneride en az **%98 değiştirilmeden onay** ve **sıfır geri alma**.
- Seviye değişikliğini sistem kendiliğinden yapmaz; kiracı yöneticisi onaylar ve A5 sınırlarını tanımlar. Operatör tavanı geçerlidir.
- OTOMATİK'teki bir aksiyon türünde doğruluk kayan pencerede **%95'in altına** düşerse veya bir OTOMATİK aksiyon geri alınırsa, o tür kendiliğinden **ÖNERİ**'ye döner ve yöneticiye bildirilir. Yeniden OTOMATİK'e geçiş için eşik baştan sağlanmalıdır.
- Karne ve geçmişi kiracı yöneticisine görünür; operatör bütün DMC'lerin karnesini görür. Karne yeni DMC'de sıfırdan başlar (A9).

**Kabul kriterleri**
- **S2-A8-AC01:** Karne dört sonucu aksiyon türü bazında doğru sayar.
- **S2-A8-AC02:** Eşik sağlanınca yalnız öneri oluşur; yönetici onayı olmadan seviye değişmez.
- **S2-A8-AC03:** Doğruluk düşüşü veya geri alma, aksiyon türünü ÖNERİ'ye döndürür ve bildirim üretir.

**Test kimlikleri:** `S2-A8-T01` karne sayımı; `S2-A8-T02` eşik altında öneri yok; `S2-A8-T03` eşikte öneri var, seviye değişmez; `S2-A8-T04` yönetici onayıyla OTOMATİK; `S2-A8-T05` geri alma sonrası ÖNERİ'ye dönüş; `S2-A8-T06` doğruluk düşüşünde ÖNERİ'ye dönüş; `S2-A8-T07` karne kiracı izolasyonu; `S2-A8-M01` otomatik seviye yükseltmeyi mümkün kılan mutasyon **YAKALANDI**.

## A9 — Öğrenme katmanları ve yeni DMC başlangıcı

**Gereksinimler**
- "Eğitim", mevcut agent runtime'ının bilgi bankası ve geri bildirim kaydıdır; model yeniden eğitimi (fine-tuning) kapsam dışıdır.
- **Kiracı katmanı:** o kiracının kendi düzeltmeleri, e-posta ve Excel alışkanlıkları, otele özel kuralları ve denetim eşikleri. Kiracının dışına çıkmaz.
- **Platform katmanı (ortak kılavuz):** yalnız genelleştirilmiş kalıplar: gönderici türüne göre e-posta ve Excel düzenleri, alan eşleştirmeleri, doğrulama kuralları, A7 denetimleri ve varsayılan eşikleri, TR/EN/AR/RU tipik talep ifadeleri.
- **Kesin sınır:** bir kiracının fiyatı, kontenjanı, müşterisi, misafiri, tedarikçi kimliği, kontrat metni veya adı platform katmanına ya da başka bir kiracıya geçemez (S1-001..003, S1-070, S1-176; Genel ilke 5).
- Bir kalıbın kiracı katmanından platform katmanına alınması **operatör işlemidir**: sistem kalıbı kiracı verisinden arındırır, arındırma denetimi kiracıya ait tanımlayıcı bulursa işlemi reddeder, operatör son hali görüp onaylar ve işlem audit edilir.
- Yeni açılan DMC platform katmanıyla başlar; kiracı katmanı ve karnesi boştur. Özerklik seviyeleri varsayılan ÖNERİ'dir.
- İyileşme ölçülür: her yeni DMC için ilk 30 gündeki istisna kuyruğu oranı, düzeltilerek onaylanan öneri oranı ve ilk OTOMATİK önerisine kadar geçen süre önceki DMC'lerle karşılaştırılır; rapor yalnız operatöre görünür.

**Kabul kriterleri**
- **S2-A9-AC01:** Kiracı katmanı başka kiracıdan okunamaz; agent yanıtları başka kiracının verisini içermez.
- **S2-A9-AC02:** Platform katmanına alınan kalıpta kiracıya ait tanımlayıcı bulunmaz; bulunursa işlem reddedilir; operatör onayı ve audit zorunludur.
- **S2-A9-AC03:** Yeni DMC platform katmanını kullanır; karnesi ve kiracı katmanı boş başlar.

**Test kimlikleri:** `S2-A9-T01` kiracı katmanı izolasyonu; `S2-A9-T02` arındırma denetimi fiyat/isim/tedarikçi içeren kalıbı reddeder; `S2-A9-T03` operatör onayı olmadan platform katmanına yazılamaz; `S2-A9-T04` yeni DMC platform kalıbını kullanır; `S2-A9-T05` yeni DMC karnesi sıfır; `S2-A9-T06` karşılaştırma raporu yalnız operatöre; `S2-A9-M01` arındırma denetimini kaldırma mutasyonu **YAKALANDI**.

## A5–A9 onaylı değerler ve yapım sırası

**Onaylı değerler** (ürün sahibi, 25.11.2026):
1. Karne eşiği: son 90 günde son 50 öneri, en az %98 değiştirilmeden onay, sıfır geri alma (A8).
2. Geri düşme eşiği: %95 (A8).
3. Varsayılan sınırlar: K3 için en çok %15 fiyat değişimi; K2 için aksiyon başına en çok 20 oda; günlük en çok 50 aksiyon (A5). Kiracı bu değerleri operatör tavanı içinde değiştirir.
4. Geri alma penceresi: 24 saat (A5).
5. Operatörün DMC'ye tanıyabileceği en yüksek tavan: K1, K2 ve K3 OTOMATİK (A5).
6. Ürün seviyesi test kimlikleri: **S1-228..S1-239** (ayrıntı: `docs/analysis/SPEC-AI-AUTO.md` §9). #722 merge olursa `S1-220..S1-227`'yi o kullanır; çakışma olmasın diye A5–A9 bu aralığı rezerve eder.

**Yapım sırası** (her dilim ayrı, küçük PR; bir önceki dilim canlı kullanımda ölçülmeden sonraki açılmaz):
1. A5 ayarları, aksiyon kataloğu, politika onayı ve acil durdurma; bütün seviyeler ÖNERİ.
2. A6 e-posta girişi, yalnız ÖNERİ.
3. A8 karne (ölçüm başlar).
4. A5 OTOMATİK, yalnız K1.
5. A7 insan hatası denetimleri.
6. A9 katmanlar ve platform kılavuzu.
7. A5 OTOMATİK, K2 ve K3.

## Uygulama sırası ve değişiklik kontrolü

1. Bu **S2 docs-only draft PR** Claude tarafından incelenir; gerekli düzeltmeler aynı belge üzerinde yapılır. Ana şartnameler değişmez.
2. S2 eki **merge edilmeden** kod, migration, API, UI veya test uygulaması yapılmaz.
3. **Phase 1 F1/F2 tamamlandıktan sonra** A1–A4 küçük ve bağımsız PR'larla uygulanır; F2 modül matrisi, mevcut AI runtime ve Phase 4 Finance ledger entegrasyonu korunur.
4. Her uygulama PR'ında ilgili `S2-A*-T*` kabul testleri ve `S2-A*-M*` mutation doğrulamaları CI'da çalışır. Mutation sonuçları **YAKALANDI**, testler yeşil ve atlanan kontrol sıfır olmadan merge yoktur. Kod ve production deploy ayrıca yetkili onaya tabidir.

**Değişiklik yetkisi:** Ürün sahibi fiyat/paket/üst kademe kararlarını verir; Claude teknik lider bu ekin uygunluğunu değerlendirir. Bu belge tek başına uygulama veya canlıya alma onayı değildir.
