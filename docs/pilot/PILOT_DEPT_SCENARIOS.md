# PILOT-DEPT - departman giriş sayfası ve monitör kabul senaryoları (S1-190, S1-198, S1-199)

**Task:** #989 (SERHAT lane, docs only). **Branch:** `docs/pilot-dept-scenarios`.
**Base:** `claude/clever-thompson-awnwcc` @ `93b06085`.
**Spec:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` - rule 13 (line 315), S1-190 test ID (line 317), S1-198 / S1-199 test ID (line 318), S1.2 departman tablosu (lines 21-29).
**Senaryo numaraları:** S123-S133 (S109-S122 `PILOT_BOOK_SCENARIOS.md` dosyasında kullanıldı; S108 ve altı başka pilot dosyalarında dolu, bu yüzden seri S123'ten başlar).
**Beklenen tüketiciler:** giriş sayfaları #756, monitörler #986 / #987, metin anahtarları #988 (PR #991). Üçü de base'de yok.

Bu dosya kabul senaryolarıdır; kod, anahtar veya spec değiştirmez. "Base bugün" kolonu her senaryonun bugün ne durumda olduğunu söyler, böylece bir FAIL ile bir "henüz yapılmadı" karıştırılmaz.

## 1. Durum özeti

| Durum | Senaryo | Anlam |
|---|---|---|
| YOK | S123-S130 | Giriş sayfaları base'de yok (#756). Ekran gelmeden senaryo çalıştırılamaz. |
| YOK | S131-S132 | Monitörler base'de yok (#986 / #987). |
| KISMI | S133 | Menüde kapatma ve API'de 403/404 kuralı base'de var; giriş sayfası (#756) ve AR ilk boya yok. |

Toplam 11 senaryo: 0 PASS, 0 FAIL, 10 YOK, 1 KISMI. Sayılar base `93b06085` için geçerlidir. "YOK" bir ürün eksiğidir, test sonucu değildir; bölüm 4 bu ayrımı verir.

## 2. Base bugün - kanıt tablosu

| Ne | Base'deki durum |
|---|---|
| Operatör menü listesi | `web/app.js:127-140` `operatorDepartments` (12 öge; Flight `soon-flight`, HR `soon-hr`) |
| Menü kurulumu | `web/app.js:585-600` `departments()`; operatör kolu listeyi filtrelemez, DMC kolu `dmcModules` ile rota filtreler |
| Menü etiketi | `web/app.js:664` `navLabel`, çağrılar `:689`, `:695`, `:741`; `department.*` anahtarı sözlükte yok, bu yüzden TR/AR/RU menüde İngilizce literal görünür |
| system_admin ek menüde query-log | `web/app.js:586-589` |
| Backoffice rezervasyon listesi | `server/app.ts:1143`, filtreler `:1135` `bookingListFilters`, kapsam `:1145` `backofficeScope` |
| Sub-agency rezervasyon listesi | `server/app.ts:992` - son 500 kayıt, filtre parametresi yok |
| CRM kapalı cevabı | `server/crm/pipeline.ts:97` ve `:110` -> 403 `CRM_NOT_ENABLED`; yazma `:23` yalnız `master_agency` |
| Flight ve HR | Base'de rota yok -> 404 (Flight rotaları PR #668 / #551'de) |
| Modül kümeleri | `server/permissions.ts:7` `MODULES`, `:43` `TOGGLE_GATED` = flight, hr, benchmark, crm |
| AR yön | `web/i18n.js:1103` `setLanguage()` `dir` yazar; `web/index.html:2` ilk boya `lang="en"`, `dir` yok |
| Giriş sayfaları / monitörler | #756, #986, #987 açık; base'de rota ve ekran yok |
| `dept.*` string anahtarları | Base'de 0 (PR #991 öneriyor) |

## 3. Senaryolar

Kolonlar: ID, amaç, on koşul, adımlar, beklenen, spec, durum.

| ID | Amaç | Ön koşul | Adımlar | Beklenen | Spec | Durum |
|---|---|---|---|---|---|---|
| S123 | Product & Contracts giriş sayfası bütün alt modülleri listeler | #756 deploy; 1 otel + 1 kontrat kayıtlı; `system_admin` oturumu | Management > Product & Contracts; kartları say; Hotels'e tıkla; geri dön | 8 kart: Oteller, Odalar, Fiyat planları, Kontratlar (form + Excel yükleme, yükleme istisna kuyruğu), Allotment, Sözleşme yönetimi. Oteller gerçek otel listesini açar; hiçbir kart eksik değil | S1.2 l.21, S1-198 | YOK - #756 |
| S124 | Distribution & Pricing aynı kurala uyar | #756; en az 1 yayınlanmış ürün | Menüden Distribution & Pricing; kartları say; Marketplace distribution'a tıkla | 5 kart: Pazar yeri dağıtımı, Görünürlük kuralları, Marjlar, Para birimine göre fiyat zinciri, Fiyat benchmark. Tıklanan kart ilgili ekranı açar | S1.2 l.22, S1-198 | YOK - #756 |
| S125 | Reservations giriş sayfası yapılmamış modülleri sönük gösterir | #756; `sub_agency` rolünde 1 rezervasyon | Reservations'a gir; Voucher ve Proforma'yi aç; Rebooking ve RateRelay kartlarına tıklamayı dene | 6 kart listelenir: Rezervasyonlar, Support - vakalar ve SLA, Voucher, Proforma, Rebooking, RateRelay. Voucher ve Proforma açılır; Rebooking ve RateRelay sönük ve `dept.soon` rozetli, tıklanmaz. Kart hiç gizlenmez | S1.2 l.23, S1-198 | YOK - #756 |
| S126 | Operations yapılmamış modülleri gizlemez, sönük gösterir | #756; `system_admin` | Operations'a gir; Transfer ve Tur kartlarına tıkla | 7 kart: Uçuş saatleriyle transferler, Turlar, Rehberlik, Misafir listeleri, Servis tedarikçileri ve otomatik tedarikçi e-postaları, Hatırlatmalar. Transfer ve Tur bugün sönük; diğerleri de ekran yoksa sönük | S1.2 l.24, S1-198 | YOK - #756 |
| S127 | Flight kapalıyken menüde ve sayfada davranış | #756; operatör ajansında flight anahtarı kapalı | Ajans anahtarlarından flight'i kapat; operatör oturumunda menüyü ve Flight giriş sayfasını aç | Flight menüde görünmez. Doğrudan URL ile giriş sayfası açılırsa modül kapalı mesajı çıkar, kartlar tıklanmaz | S1.2 l.25, S1-190 | YOK - #756 |
| S128 | Finance giriş sayfası AI maliyetini yalnız operatör kapsamında gösterir | #756; bir ajanda açık bakiye ve vadesi geçen kayıt | Finance'a gir; kartları say; AI cost kartını aç | 7 kart: Ledger, Bakiyeler, Kredi limitleri ve onayları, Faturalar, Para birimleri ve FX, Giderler içinde AI maliyeti, İade / tazminat onayları. AI maliyeti kartında AI harcaması görünür; DMC oturumunda bu kart yok | S1.2 l.26, S1-198 | YOK - #756 |
| S129 | Commercial giriş sayfası CRM ve DMC bloklarını birlikte listeler | #756; en az 1 DMC ve 1 açık onboarding | Commercial'a gir; kartları say; CRM - customer 360'i aç | 11 kart: DMC Yönetimi, Lisanslar / paketler ve eklentiler, Sözleşmeler, Legal, CRM - müşteri 360, Satis hattı, Otomatik takip, İlişki zaman çizelgesi, Memnuniyet, Pazarlama / otel tanıtım anlaşmaları, Duyurular | S1.2 l.27, S1-198 | YOK - #756 |
| S130 | HR ve Integrations giriş sayfaları tam listelenir | #756; HR anahtarı açık bir ajansta `system_admin` oturumu | HR'a gir; sonra Integrations'a gir; kartları say | HR 4 kart: Personel, Maaş, Sosyal güvenlik, Prim. Integrations 7 kart: Tedarikçi bağlantıları, API müşterileri, Otel eşleştirme kuyruğu, Bağlantı izleme ve tedarikçi performansı, Önbellek kuralları, Sorgu kayıtları, Kanal / XML durumu. Ekranı yapılmamış kart sönük, gizli değil | S1.2 l.28-29, S1-198 | YOK - #756 |
| S131 | Reservations monitör sayıları filtrelenmiş listeyle aynı | #756 + #986; bugün 2 rezervasyon, 1 bekleyen, 1 kredi onayı bekleyen kayıt | Giriş sayfasındaki 3 sayıyı oku; her birine tıkla; listenin satır sayısı ile karşılaştır | Bugünkü rezervasyonlar = 2, Bekleyen = 1, Kredi onayı bekleyen = 1. Her sayı kendi filtrelenmiş listesini açar ve liste toplamı sayıya esit | rule 13 l.315, S1-199 | YOK - #986 |
| S132 | Finance, Operations ve Commercial monitörleri filtreli liste açar | #756 + #987; açık bakiyeli 1, vadesi geçen 1 taraf; bugün 1 giriş 1 çıkış; 1 açık DMC, 1 yaklaşan sözleşme | Her departmanın monitör kartlarına tıkla; liste toplamlarını karşılaştır | Açık bakiyeli taraflar = 1, Vadesi geçen = 1, Bugün giriş = 1, Bugün çıkış = 1, Açık DMC onboarding = 1, 30 gün içinde bitecek sözleşmeler = 1; her kart ilgili filtreli listeyi açar | rule 13 l.315, S1-199 | YOK - #987 |
| S133 | Kapsam, kapalı modül ve AR yönü birlikte | #756 + #986; 2 DMC (A ve B), her birinde ayrı rezervasyon; A'da CRM kapalı | A DMC oturumunda Reservations monitörünü oku; CRM'i menüden ve `/api/crm/opportunities` üzerinden dene; dili AR yap ve sayfayı yenile | A yalnız kendi sayılarını görür, B'nin kaydı görünmez. CRM menüde yok; API 403 `CRM_NOT_ENABLED`. AR'da `html dir="rtl"` ve sayfa sağdan sola akar | S1-190 l.317, S1-198/199 l.318 | KISMI - kural var, #756 yok |

## 4. Durum ayrıştırması - bir FAIL'i "yapılmadı"dan ayırmak

| Gözlem | Sınıf | Nereye yazılır |
|---|---|---|
| Giriş sayfası hiç açılmıyor (404 / menü ögesi yok) | Yapılmadı | YOK, #756 |
| Sayfa açılıyor ama bir alt modül eksik | Gerçek hata | FAIL, S1-198 |
| Yapılmamış modül sönük değil, tıklanabiliyor | Gerçek hata | FAIL, S1-198 |
| Spec'te olmayan bir kart var | Gerçek hata | FAIL, rule 13 son cümlesi |
| Monitör sayısı listeden farklı | Gerçek hata | FAIL, S1-199 |
| Kapalı modül menüde görünüyor veya API 200 dönüyor | Gerçek hata | FAIL, S1-190 |
| AR sayfa sola aklıyor / oklar ters | Gerçek hata | FAIL, S1-198 (AR kabulü) |
| Sayı doğru, liste filtresi eksik | Gerçek hata | FAIL, S1-199 |

## 5. Çalıştırma notları

- **Kullanıcı seti:** bir `system_admin`, bir `back_office`, iki `master_agency` (A ve B), her DMC altında birer `sub_agency`. DMC oturumunun menüsü paket + modül + departman izni olmadan boştur; seed için `docs/analysis/PERM-MATRIX.md` bolum 3 (PR #860, base'de yok) bölüm 3'e bak.
- **Sayı karşılaştırması:** base'de monitör sayacı için ayrı bir `/count` rotası yok. Sayıyı, tıklanan listenin kendi satır toplamı ile karşılaştır; `GET /api/backoffice/bookings` (`server/app.ts:1143`) filtre kabul eder, `GET /api/agency/bookings` (`:992`) etmez.
- **Kapalı modül testi:** operatör oturumunda `GET /api/crm/opportunities` 403 `CRM_NOT_ENABLED` döner (base'de böyle). Flight ve HR için base'de rota yok, 404 beklenir; ekran geldiğinde 403 beklenir.
- **AR kontrolü:** dil değiştirici ile AR seç, sayfayı yenile ve `document.documentElement.dir` değerini oku. Bugün ilk boya `lang="en"` olduğu için yenilemeden sonra bir kare LTR görünebilir; bunu ayrı bir bulgu olarak yaz (`web/index.html:2`, #853).
- **Ekran görüntüsü:** her senaryo için giriş sayfası ve açılan liste ayrı kare olarak alınır; `docs/qa/` altına konur, `ui-shots/` commit edilmez.

## 6. Spec ve test kanıtı

| İddia | Kanıt |
|---|---|
| Her S1.2 departmanının kendi giriş sayfası var (açıklama + bütün alt modüller + monitör) | spec line 315, rule 13 |
| Yapılmamış modül adıyla sönük "yakında" görünür; hiçbir modül gizlenmez | spec line 315 |
| Giriş sayfası bütün alt modülleri listeler | spec line 318, S1-198 |
| Monitör sayısı filtrelenmiş listeyi açar | spec line 318, S1-199 |
| Yetkisiz veya kapalı modül menüde ve API'de kapalı | spec line 317, S1-190 |
| Departman ve alt modül adları | spec lines 21-29 |
| Menü sırasını sabitleyen test | `tests/e2e/department-menu.e2e.mjs:20-24` (S1-010) |
| S1-190 / S1-198 / S1-199 için base'de test yok | `git grep "S1-190\|S1-198\|S1-199" origin/claude/clever-thompson-awnwcc -- tests/` -> 0 sonuç |
| String anahtarları | #988 / PR #991 (`docs/i18n/DEPT_LANDING.md`) |

## 7. Bu dosyanın kapatmadığı açıklar

- Ekranlar yok: 10 senaryo #756 / #986 / #987 merge edilene kadar çalıştırılamaz. Bu bir ürün eksiği, test eksiği değil.
- Sayaç rotası yok: monitör sayısı bugün ancak liste toplamı ile doğrulanabilir; ayrı bir sayaç ucu gelirse S131 ve S132 "sayı = sayaç" olarak güncellenir.
- AR ilk boya: `setLanguage()` çalıştıktan sonra yön doğru; ilk HTML `lang="en"` olduğu için yenileme anında bir kare LTR olabilir. Bu S1-196 kapsamında ayrı ele alınır.
