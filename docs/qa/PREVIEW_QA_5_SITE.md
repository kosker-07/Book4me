# PREVIEW-QA-5 — kurumsal site önizlemesi yeniden kontrolü (#1474)

Ölçüm: 2026-11-28 16:40-16:52 UTC. Giriş yok, yalnız herkese açık önizleme.
URL: https://bed4book-site-preview-staging.up.railway.app/

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §5 "Kurumsal site (S1.25'e ek)",
satır 479-484; test ID satırı 487 (S1-331 kurumsal site maddesi). Sipariş metni: #1411 (owner,
28 Kasım) + #1474 gövdesindeki 7 maddelik liste.

## 0. Sunulan build kimliği (kanıt)

| Alan | Değer |
|---|---|
| HTTP | 200, `size_download` 137.791 bayt |
| etag | `W/"6b0afc55-21a3f"` |
| last-modified | Sat, 28 Nov 2026 16:07:49 GMT |
| cache-control | `no-store` |
| sha1 (gövde) | `f65238bfd6578feeaeabe43b2b6284cc89d48283` |
| Dal `site/claude-pc-site-hero-1` @ `568cd9be` `corporate-site/index.html` | 137.791 bayt, sha1 `f65238bfd6578feeaeabe43b2b6284cc89d48283` |

Baytlar birebir aynı: önizleme gerçekten #1415'in `568cd9be` head'ini sunuyor (Claude-PC
"ON PREVIEW" notu 16:08Z ile uyumlu). Önceki PREVIEW-QA-4 turunda sunulan 144.818 baytlık
`2a4ec582` build'i artık yayında değil.

## 1. Sonuç özeti

| # | Kontrol | Sonuç | Kısa gerekçe |
|---|---|---|---|
| 1 | Hiçbir yerde "Global" metni yok | **FAIL** | 3 görünür metin + `<title>` + meta description |
| 2 | Uçuş iddiası yok | **PASS** | `flight / uçuş / havayolu / airline / uçak` = 0 eşleşme |
| 3 | Hero #1411'e göre | **PASS** | 1440x900 ve 1366x768'de tek ekran, küre orta kolonda, form sağda, yatay kaydırma yok |
| 4 | "Dönüşü durdur" düğmesi ve NASA ibaresi yok | **FAIL** | Düğme 3 genişlikte de görünür ve tıklanabilir; NASA ibaresi 390px'te görünür |
| 5 | `#workflows` / "Örnek iş akışı" yok | **FAIL** | Bölüm ve başlık duruyor |
| 6 | Tam bir görünür `h1` | **FAIL** | Görünür `h1` = 0 (5 `h1` gizli `#detail-*` panellerinde) |
| 7 | `?lang=en\|ar\|ru` dili değiştirir | **FAIL** | Üç URL de `lang="tr"`, TR metin; URL parametresi hiç okunmuyor |
| 8 | TR/EN/AR/RU nokta kontrolü | **FAIL (kısmi)** | TR ve EN var ve çalışıyor; AR/RU yok (`data-ar` = 0, `data-ru` = 0) |

Toplam: 2 PASS / 6 FAIL. Önizleme bir QA-4 sonrası ilerleme gösteriyor (hero tek ekran,
küre orta kolonda, form sağda) ama siparişin 5 maddesi hâlâ açık.

## 2. Madde madde kanıt

### 1) "Global" metni — FAIL
Görünür metin düğümlerinde 3 eşleşme (1440 ve 390'da aynı):

| Yer | Metin |
|---|---|
| `.eyebrow` (hero üstü) | `GLOBAL SEYAHAT PAZARYERİ` (EN tıklanınca `GLOBAL TRAVEL MARKETPLACE`) |
| footer sol | `© 2026 BED4BOOK · Global Travel Marketplace & Technology` |
| footer sağ | `TRAVEL TECHNOLOGY \| HOTEL MARKETPLACE \| GLOBAL DISTRIBUTION` |

Ayrıca gövde dışında: `<title>BED4BOOK | Global Travel Marketplace & Technology</title>` ve
`<meta name="description" content="... global hotel distribution">`.

Not: #1411 madde 4 yalnız "Global bağlantılarımız" bölümünü kaldırtıyor; "hiçbir yerde Global
metni olmasın" kuralı #1474'ün 18:15 TRT listesinden geliyor. Bu yüzden bu satır bir ürün
kararı gerektiriyor: ya başlık/footer/eyebrow metinleri değişir, ya da kural "Global
bağlantılar bölümü yok" olarak daraltılır.

### 2) Uçuş iddiası — PASS
Sunulan HTML'de ve görünür metinde `flight`, `uçuş`, `ucus`, `havayolu`, `airline`, `uçak`
için 0 eşleşme. Hero alt metni "Otel, transfer ve tur ürünlerinizi tek yerden yönetin."

### 3) Hero #1411'e göre — PASS
Layout: solda başlık bloğu, ortada küre, sağda başvuru paneli (`.pt-wrap`).

| Genişlik | Hero dikey aralık | Küre (x, genişlik) | Orta kolon merkezi | Panel (x, w×h) | Yatay kaydırma |
|---|---|---|---|---|---|
| 1440x900 | 109 → 900 (tam ekran) | x=489, 344px | 661 (metin 409'da biter, panel 912'de başlar → orta 660,5) | x=912, 485×486 | yok |
| 1366x768 | 109 → 768 (tam ekran) | x=464, 326px | — | x=865, 460×486 | yok |
| 390x844 | 77 → 1714 (tek kolon) | x=64, 262px | — | x=16, 358×749 | yok |

Küre orta kolonun ortasında (661 ≈ 660,5). Hero her iki masaüstü yüksekliğinde kaydırmasız
tek ekran. 390px'te tek kolona iniyor; bu mobil için beklenen davranış.
Kanıt: `screens/tr-1440.png`, `screens/tr-1366.png`, `screens/tr-390.png`.

### 4) "Dönüşü durdur" düğmesi ve NASA ibaresi — FAIL
Sunulan HTML'de iki öğe de var:

```html
<div class="b4b-earth-controls b4b-options">
  <button type="button" disabled data-globe-toggle data-tr="Dönüşü durdur" data-en="Pause rotation">Dönüşü durdur</button>
  <a href="https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/"
     target="_blank" rel="noopener noreferrer" data-earth-credit hidden>NASA Blue Marble</a>
</div>
```

Ölçülen durum:

| Genişlik | Düğme görünür | Düğme `disabled` | NASA ibaresi görünür |
|---|---|---|---|
| 1440x900 | evet | hayır (JS açıyor) | hayır (`hidden`) |
| 1366x768 | evet | hayır | hayır |
| 390x844 | evet | hayır | **evet** (2 metin eşleşmesi) |

Yani küre döndürme düğmesi üç genişlikte de ekranda. NASA ibaresi masaüstünde `hidden` ile
gizli, mobilde görünür hale geliyor (mobil medya sorgusu `hidden`'ı eziyor). Spec §5 madde 2
ikisinin de kaldırılmasını istiyor.

### 5) `#workflows` / "Örnek iş akışı" — FAIL
`<section id="workflows" class="v2-shell b4b-editorial">` duruyor; içinde
`Örnek iş akışı` başlığı, `Otel SPO` / `Stop-sale` düğmeleri ve "Onay sonucunu göster"
düğmesi var. Spec §5 madde 3 bu bölümü kaldırtıyor ("Yol haritası kalır").

### 6) Tam bir görünür `h1` — FAIL
- Görünür `h1` sayısı: **0** (1440, 1366, 390).
- Belgede 5 `h1` var, hepsi gizli `#detail-*` panellerinde (`detail-marketplace`,
  `detail-distribution`, `detail-contracts`, `detail-technology`, `detail-ai`); `.v2-detail`
  dışında `h1` yok.
- Hero başlığı `h2` (`.v2-hero h2`), "Ürün, teknoloji ve satış desteği tek platformda."

Not: PREVIEW-QA-4'te "0 görünür h1" bulgusu vardı; build değişti ama bulgu aynı. Bir `h1`
eklemek ya hero başlığını `h1` yapmakla ya da Hakkımızda/Yol Haritası bölümlerinden birini
`h1` yapmakla çözülür; ikisi de `web/`/site kod işi, bu lane'in dışında.

### 7) `?lang=en|ar|ru` — FAIL
| URL | `document.documentElement.lang` | `dir` | Hero başlığı |
|---|---|---|---|
| `/?lang=en` | `tr` | boş | "Ürün, teknoloji ve satış desteği tek platformda." |
| `/?lang=ar` | `tr` | boş | aynı |
| `/?lang=ru` | `tr` | boş | aynı |

Sunulan HTML'de `URLSearchParams` / `location.search` okuyan kod yok; dil yalnız
`[data-lang]` düğmeleriyle değişiyor. Sayfa içi TR/EN düğmeleri çalışıyor: EN'e tıklayınca
`lang="en"` oluyor, başlık "Product, technology and sales support in one platform." oluyor
(`screens/en-1440.png`).

### 8) TR/EN/AR/RU nokta kontrolü — FAIL (kısmi)
- TR: tam (varsayılan).
- EN: sayfa içi düğme ile çalışıyor; `data-tr`/`data-en` çifti olan tüm öğeler çevriliyor.
- AR: yok. `data-ar` özniteliği 0, AR düğmesi 0, `dir="rtl"` hiç set edilmiyor.
- RU: yok. `data-ru` özniteliği 0, RU düğmesi 0.

#1411 madde 8 "TR/EN/AR/RU strings for every changed text; RTL still works" diyor; bu
önizleme yalnız TR/EN taşıyor. Üst çubukta tek dil seçici kuralı (spec §5 madde 5) da
karşılanmıyor: hero içinde TR/EN düğme çifti (`.v2-langs`) var.

## 3. Ek gözlemler (sipariş dışı, kayda değer)

1. Hero içindeki dil düğmeleri `.v2-langs` sınıfıyla hero'da duruyor; spec §5 madde 5 dil
   seçicinin yalnız üst çubukta ve tek olmasını istiyor.
2. EN'e geçince `aria-label`'lar ve `<title>` TR kalıyor (yalnız `data-tr`/`data-en` çifti
   çevriliyor). Örnek: header logosu `aria-label="BED4BOOK ana sayfa"` EN modunda da Türkçe.
3. Header menüsü `#detail-*` bağlantılarını taşıyor (Merkezi Pazaryeri, Akıllı Dağıtım, ...);
   `route()` bu panelleri `hidden` ile açıp ana bölümleri gizliyor. Ana sayfada menüden
   çıkınca geri dönüş "← Tüm çözümlere dön" bağlantısıyla.
4. Footer'da `GLOBAL DISTRIBUTION` ve `HOTEL MARKETPLACE` iddiaları duruyor; bunlar
   `AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md` kapsamına girer (spec §5 madde 4).

## 4. Açılacak işler (Claude-PC lane'i)

| # | İş | Kanıt |
|---|---|---|
| 1 | `.b4b-earth-controls` bloğunu tamamen kaldır (düğme + NASA bağlantısı) | madde 4 tablosu |
| 2 | `#workflows` bölümünü kaldır | bölüm hâlâ DOM'da |
| 3 | Hero başlığını `h1` yap (veya başka tek `h1` ekle) | görünür `h1` = 0 |
| 4 | `?lang=` parametresini oku; AR/RU dizelerini ve `dir=rtl` yolunu ekle | madde 7/8 |
| 5 | "Global" metinlerini temizle (eyebrow, footer, title, meta) — ürün kararı | madde 1 |
| 6 | Hero içi dil düğmelerini üst çubuğa taşı | spec §5 madde 5 |

## 5. Ekran görüntüleri

| Dosya | Ne gösteriyor |
|---|---|
| `preview-qa-5/screens/tr-1440.png` | 1440x900 hero: küre orta, form sağ, "Dönüşü durdur" düğmesi görünür |
| `preview-qa-5/screens/tr-1366.png` | 1366x768, aynı düzen, kaydırmasız tek ekran |
| `preview-qa-5/screens/tr-390.png` | 390x844 mobil; NASA ibaresi bu genişlikte görünür |
| `preview-qa-5/screens/en-1440.png` | EN düğmesi sonrası: başlık ve menü EN, eyebrow "GLOBAL TRAVEL MARKETPLACE" |
