# Corporate site — AR and RU strings (#769)

Hedef: `corporate-site/` TR+EN yayına çıkarken Arapça ve Rusça metinler hazır olsun. Bu doküman
yalnız öneri tablosudur; `corporate-site/` içinde hiçbir dosya değiştirilmedi. Site TR/EN ile yayında
kaldığı sürece bu tablo bir PR ile iki dil bloğuna (`LABELS.ar`, `LABELS.ru`, `CATEGORIES.ar`,
`CATEGORIES.ru`, `PRODUCTS[].ar`, `PRODUCTS[].ru`) çevrilir.

Kaynaklar: `corporate-site/ai-first-solutions.html` (canlı EN/TR dizeleri, `LABELS` 13 anahtar,
`CATEGORIES` 5, `PRODUCTS` 15 ad), `corporate-site/AI_FIRST_MESSAGING_EN_TR.md` (#526 pozisyon metni),
`corporate-site/AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md` (izin verilen iddialar), #728 `docs/analysis/SITE-COPY.md`.

## 1. Kapsam ve yöntem

- **Bu turda çevrilen:** 13 arayüz etiketi + 5 kategori adı + 15 ürün adı = **33 dize**.
- **Bu turda çevrilmeyen:** 15 ürün sayfasının markdown gövdesi (`PRODUCTS[].content.en` / `.tr`).
  Her gövde 250-400 kelime; toplam ~4.500 kelime. İddia denetimi (§4) her cümleye uygulanacağı için
  ayrı bir tur ve ayrı PR gerekir. Gövdeler çevrilmeden AR/RU sayfa açılırsa ürün detayı EN'de kalır;
  bu bilinçli bir kısıttır, gözden kaçmış iş değildir.
- **Yöntem:** Kelime kelime çeviri değil, seyahat ticareti alıcısına hitap eden karşılık. Marka adları
  (BED4BOOK, DMC, B2B) çevrilmez. EN ve TR metinleri bugünkü siteden **birebir** alınmıştır, yani
  tablonun sol iki sütunu mevcut durumu gösterir, öneriyi değil.
- **Uzunluk işareti:** `AR` veya `RU` hücresi EN'e göre %30'dan fazla uzun ya da %30'dan fazla kısaysa
  satır işaretlenir (`AR 1,4×` gibi). İşaret, düzenin pay isteyeceği anlamına gelir.

## 2. Arayüz etiketleri (`LABELS`, 13 anahtar)

| key | EN | TR | AR | RU | Uzunluk |
|---|---|---|---|---|---|
| `home` | Home | Ana Sayfa | الرئيسية | Главная | eşit |
| `login` | B2B Login | B2B Giriş | تسجيل دخول B2B | Вход B2B | eşit |
| `contact` | Contact Us | İletişim | اتصل بنا | Связаться с нами | **RU 1,5×** |
| `eyebrow` | ALL-IN-ONE · AI-FIRST B2B TRAVEL COMMERCE | HEPSİ BİR ARADA · YAPAY ZEKÂ ODAKLI B2B SEYAHAT TİCARETİ | الكل في واحد · تجارة سفر B2B بالذكاء الاصطناعي | Всё в одном · B2B-тревел-коммерция на базе ИИ | **AR 1,3×, RU 1,1×**; tek satır sığmaz |
| `hero` | You Lead. AI Operates. | Siz Yönetin. Yapay Zekâ Operasyonu Yürütsün. | أنتم تقودون. الذكاء الاصطناعي ينفّذ. | Вы управляете. ИИ выполняет. | AR 1,2× |
| `copy` | One platform for hotel distribution, DMC commerce, flights, transfers, tours and travel packaging — built around a vision of AI-assisted operations and human control. | Otel dağıtımı, DMC ticareti, uçuş, transfer, tur ve seyahat paketleme çözümleri tek platformda. Operasyonel yükü azaltmayı hedefleyen yapay zekâ yaklaşımıyla, kontrol sizde. | منصة واحدة لتوزيع الفنادق وأعمال DMC والطيران والتحويلات والجولات وتجميع برامج السفر — برؤية للعمليات المدعومة بالذكاء الاصطناعي مع تحكّم بشري. | Одна платформа для дистрибуции отелей, бизнеса DMC, авиаперевозок, трансферов, туров и пакетирования путешествий — с опорой на ИИ-поддержку и человеческий контроль. | eşit; TR zaten EN'in birebir karşılığı değil |
| `notice` | Preview: AI features and integrations are subject to verification. No claim that every workflow is live. | Önizleme: AI özellikleri ve entegrasyonlar doğrulamaya tabidir. Tüm süreçlerin canlı olduğu iddia edilmez. | معاينة: ميزات الذكاء الاصطناعي والتكاملات خاضعة للتحقّق. لا ندّعي أن كل سير عمل يعمل فعلياً. | Предпросмотр: функции ИИ и интеграции подлежат проверке. Мы не утверждаем, что все процессы уже работают. | **AR 1,2×, RU 1,4×**; iki satır |
| `nav` | Explore Our Solutions | Çözümlerimizi Keşfedin | استكشفوا حلولنا | Смотрите наши решения | AR 1,1× |
| `overview` | One Platform. Every Travel Solution. | Tek Platform. Tüm Seyahat Çözümleri. | منصة واحدة. كل حلول السفر. | Одна платформа. Все решения для путешествий. | **RU 1,4×** |
| `back` | All solutions | Tüm çözümler | كل الحلول | Все решения | eşit |
| `status` | EDITORIAL PREVIEW · CAPABILITIES SUBJECT TO VERIFICATION | İÇERİK ÖNİZLEMESİ · ÖZELLİKLER DOĞRULANMALIDIR | معاينة تحريرية · القدرات خاضعة للتحقّق | РЕДАКЦИОННЫЙ ПРЕДПРОСМОТР · ВОЗМОЖНОСТИ ПОДЛЕЖАТ ПРОВЕРКЕ | **AR 1,1×, RU 1,5×**; büyük harf kuralı yalnız RU'da işler |
| `more` | Discuss a Partnership | İş Ortaklığını Görüşelim | لنتحدث عن شراكة | Обсудить партнёрство | eşit |
| `footer` | AI-first corporate preview · Human-led commercial decisions | AI-first kurumsal önizleme · İnsan kontrolünde ticari kararlar | معاينة مؤسسية بالذكاء الاصطناعي · قرارات تجارية بقيادة بشرية | Корпоративный предпросмотр · Коммерческие решения принимает человек | **RU 1,3×** |

## 3. Kategori ve ürün adları (5 + 15)

| key | EN | TR | AR | RU | Uzunluk |
|---|---|---|---|---|---|
| `cat.0` | Hotel Distribution & Contracting | Otel Dağıtımı ve Kontrat | توزيع الفنادق والتعاقدات | Дистрибуция отелей и контрактинг | eşit |
| `cat.1` | B2B Commerce & Distribution | B2B Ticaret ve Dağıtım | تجارة وتوزيع B2B | B2B-торговля и дистрибуция | eşit |
| `cat.2` | Travel Products & Packaging | Seyahat Ürünleri ve Paketleme | منتجات السفر وتجميع البرامج | Турпродукты и пакетирование | eşit |
| `cat.3` | AI & Travel Technology | Yapay Zekâ ve Seyahat Teknolojisi | الذكاء الاصطناعي وتقنيات السفر | ИИ и технологии путешествий | eşit |
| `cat.4` | Corporate & Partnerships | Kurumsal ve İş Ortaklıkları | مؤسسي وشراكات | Корпоративное и партнёрства | **AR 0,6×** (kısa) |
| `hotel-wholesale` | Hotel Wholesale | Otel Toptan Satışı | بيع الفنادق بالجملة | Оптовая продажа отелей | eşit |
| `hotel-contracting` | Hotel Contracting | Otel Kontrat Yönetimi | التعاقدات الفندقية | Контрактинг отелей | eşit |
| `dmc-management` | DMC Management | DMC Yönetimi | إدارة DMC | Управление DMC | eşit |
| `b2b-marketplace` | B2B Marketplace | B2B Pazaryeri | سوق B2B | B2B-маркетплейс | eşit |
| `global-distribution` | Global Distribution | Küresel Dağıtım | التوزيع العالمي | Глобальная дистрибуция | eşit |
| `flight-charter` | Flight & Charter | Uçuş ve Charter | الطيران والرحلات العارضة | Авиаперевозки и чартеры | **AR 1,4×** |
| `transfer-services` | Transfer Services | Transfer Hizmetleri | خدمات النقل | Трансферы | **RU 0,6×**, AR 0,8× |
| `tours-activities` | Tours & Activities | Turlar ve Aktiviteler | الجولات والأنشطة | Туры и активности | eşit |
| `static-packaging` | Static Packaging | Statik Paketleme | تجميع ثابت للبرامج | Статическое пакетирование | **RU 1,4×** |
| `dynamic-packaging` | Dynamic Packaging | Dinamik Paketleme | تجميع ديناميكي للبرامج | Динамическое пакетирование | **RU 1,5×** |
| `ai-automation` | AI & Automation | Yapay Zekâ ve Otomasyon | الذكاء الاصطناعي والأتمتة | ИИ и автоматизация | eşit |
| `technology-solutions` | Technology Solutions | Teknoloji Çözümleri | حلول تقنية | Технологические решения | **RU 1,3×** |
| `bed4book-vision` | BED4BOOK Vision | BED4BOOK Vizyonu | رؤية BED4BOOK | Видение BED4BOOK | eşit |
| `technology-licensing` | Technology Licensing | Teknoloji Lisanslama | ترخيص التقنية | Лицензирование технологий | **RU 1,4×** |
| `strategic-partnerships` | Strategic Partnerships | Stratejik İş Ortaklıkları | شراكات استراتيجية | Стратегические партнёрства | **RU 1,4×** |

## 4. İddia denetimi (AR/RU metin bu kurallara uyar)

`AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md` sekiz kısıt koyar; AR ve RU çevirisi bunları **gevşetemez**:

1. `notice` ve `status` dizeleri önizleme/doğrulama kaydını korur. AR'da "لا ندّعي" (iddia etmiyoruz),
   RU'da "Мы не утверждаем" bu kaydı taşır. Bu iki dize pazarlama dili için kısaltılamaz.
2. Hiçbir ürün adı "canlı", "hazır", "entegre" anlamı eklemez. AR `تجارة وتوزيع B2B` ve RU
   `B2B-торговля и дистрибуция` yalnız kategori adıdır, yetenek iddiası değildir.
3. Uçuş için `الطيران والرحلات العارضة` / `Авиаперевозки и чартеры` GDS, biletleme veya anlık
   fiyatlama ima etmez. Dinamik paketleme adı da `تجميع ديناميكي` / `Динамическое пакетирование`
   olarak kalır; "anlık yeniden fiyatlama" eklenmez.
4. `hero` çevirisi tam otomasyon vaat etmez: AR `الذكاء الاصطناعي ينفّذ` (yürütür), RU `ИИ выполняет`
   insan kontrolünü dışlamaz; `footer` bunu iki dilde de açıkça söyler ("قرارات تجارية بقيادة بشرية",
   "Коммерческие решения принимает человек").
5. Fiyat, komisyon, marj, bölgesel kapsam ve isimli ortak adları tabloda yok; eklenmeyecek.

## 5. Arapça için yazım ve düzen notları

- **Yön:** Sayfa `dir="rtl"` almalı. Bugünkü HTML `dir` ayarlamıyor; `document.documentElement.dir`
  dil değişiminde set edilmeli, aksi halde AR metin sola yaslanır ve noktalama yanlış yerde durur.
- **`back` oku:** Arayüz `←` karakterini sabit yazıyor. RTL'de geri oku sağa bakar; `back` etiketi
  ile birlikte ikon da çevrilmeli (`→`), yoksa kullanıcı ileri gittiğini sanır.
- **`status` büyük harf:** CSS `text-transform: uppercase` ve geniş `letter-spacing` AR'da etkisizdir
  (Arapçada büyük/küçük harf yok) ve bitişik harfleri bozar. AR bloğu için bu iki kural kapatılmalı.
- **Latin marka adları:** `B2B`, `DMC`, `BED4BOOK` RTL paragraf içinde yön kırar. Satır içi
  kullanımda sorun çıkmaz; başlık hâlinde (`إدارة DMC`) `dir` özniteliği ile sabitlenmesi güvenli olur.
- **Rakamlar:** Tabloda sayı yok; ileride "15 ürün" gibi bir dize eklenirse AR'da Doğu Arap rakamı
  kullanılmayacak (site bugün Batı rakamı kullanıyor), tutarlılık için aynı kalır.

## 6. Rusça için dilbilgisi notları

- **Çoğul çekimi:** "çözüm" kelimesi 1 `решение`, 2-4 `решения`, 5+ `решений`. Tablodaki üç dize
  çoğul tamlayan kullanır: `Все решения`, `Смотрите наши решения`, `Все решения для путешествий`.
  Ürün sayısı bir gün dinamik yazılırsa ("15 решений") kural korunmalı.
- **`nav` fiil kipi:** `Смотрите наши решения` (çoğul siz) seçildi; `Изучите` daha resmî, `Откройте`
  daha satış odaklı. B2B alıcısı için nötr olan birincisi tercih edildi.
- **`more`:** `Обсудить партнёрство` mastar kalıbı, düğme metni olarak kısa kalır (TR'deki
  "Görüşelim" birinci çoğul kişiyi tercih ediyor; RU'da mastar düğmede daha yaygın).
- **Uzunluk:** `dynamic-packaging` ve `status` RU'da EN'in 1,4-1,5 katı. Kart başlığı tek satıra
  sığmazsa iki satıra kırılmasına izin verilmeli; kırpma (`ellipsis`) yapılmamalı.

## 7. Uygulama notları (sonraki PR, `corporate-site/` sahibi)

1. `LABELS.ar` ve `LABELS.ru` nesneleri eklenir; anahtar kümesi `en` ile **birebir** eşleşmeli
   (13 anahtar). Eksik anahtar sessizce EN'e düşer — bu bugünkü `LABELS` davranışı.
2. `CATEGORIES.ar` / `.ru` beş dizeden oluşur ve sıra korunur (indeks `cat` alanıyla eşleşir).
3. `PRODUCTS[]` içine `ar` ve `ru` adları eklenir; `content.ar` / `content.ru` yoksa detay sayfası
   boş açılır, bu yüzden §1'deki gövde işi tamamlanana kadar dil düğmesi ürün sayfasında
   gizlenmeli ya da "EN içerik" notu gösterilmeli.
4. Dil düğmesi bugün iki seçenekli (`en`, `tr`). Dört seçeneğe çıkarken `aria-pressed` davranışı
   korunur; mobilde düğme grubu iki satıra kırılır.
5. `document.documentElement.lang` ve `.dir` her dil değişiminde birlikte set edilir.

## 8. Doğrulama

- Bu PR `corporate-site/` altında hiçbir dosya değiştirmez: `git diff --name-only 867d71c..HEAD`
  yalnız bu dosyayı gösterir.
- Sayım: `LABELS` 13 + `CATEGORIES` 5 + `PRODUCTS` 15 = 33 dize; tabloda 13 + 5 + 15 = 33 satır var.
- EN ve TR sütunları siteden birebir alındı; kaynak `corporate-site/ai-first-solutions.html` @
  `867d71c` içindeki `LABELS`, `CATEGORIES` ve `PRODUCTS` nesneleri. Karşılaştırma için dosyanın
  `LABELS` satırı ile bu tablo yan yana okunur.
- Yayına alma kararı sahibin: bu doküman metin önerir, deploy yapmaz (#769 adım 4).
