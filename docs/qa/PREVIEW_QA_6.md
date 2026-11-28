# PREVIEW-QA-6 — B2B arayüz + kurumsal site önizlemeleri (#1486)

Ölçüm: 2026-11-28 17:29-17:40 UTC. Giriş yok; yalnız herkese açık önizlemeler.
Playwright (Chromium), 1440x900 / 1366x768 / 390x844.

Kapsam (#1486): M3 UI/docs-only QA. B2B UI önizlemesi (#1418 kompakt ekranlar + #1456 giriş
öncesi dil) ve kurumsal site önizlemesinde #1478'de açık kalan maddeler. Sunucu, veritabanı,
hesap veya panele dokunulmadı.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §5 "Kurumsal site (S1.25'e ek)",
satır 479-484; test ID satırı 487 (S1-331). Sipariş metni: #1411 (owner, 28 Kasım) ve
#1478 gövdesindeki açık madde listesi.

## 0. Sunulan build kimliği (kanıt)

İki host iki farklı build sunuyor. UI önizlemesi #1418'in head'ini DEĞİL, 11:48'deki ara
commit'ini sunuyor; #1456 build'de hiç yok.

| Host / dosya | etag | last-modified | bayt | sha1 / git blob | Eşleşen kaynak |
|---|---|---|---|---|---|
| UI `/app/` (`index.html`) | `"dn6tjqokwfeo59n"` | 2026-11-28T11:48:33Z | 6.827 | sha1 `90b5233c…` | `web/index.html` @ `5b5fe206` (ayrıca @ #1418 head `223e5173` aynı; dosya 27 Kasım'dan beri değişmemiş) |
| UI `/app/app.js` | — | — | 163.666 | blob `137fd5f5…` | `web/app.js` @ `5b5fe206` — head `223e5173` (163.893) ve ara commit `4bbf352f` (163.925) DEĞİL |
| Site `/` (`index.html`) | `W/"6b0afc55-21a3f"` | 2026-11-28T16:07:49Z | 137.791 | sha1 `f65238bf…` | `corporate-site/index.html` @ `568cd9be` — birebir aynı |

Sonuç: UI önizleme = `ui/claude-pc-toursearch` @ `5b5fe206` ("UI (#1412): compact B2B screens",
28 Kasım 11:48:33Z). #1418 head'inin iki `web/app.js` commit'i yayında değil (`4bbf352f`
16:25:31Z, `223e5173` 17:07:52Z). #1456 (`8a0f2f74`, `index.html` 7.437 bayt) yayında değil.
Site önizleme = `site/claude-pc-site-hero-1` @ `568cd9be` (PR #1415 açık).

Yani "giriş öncesi dil" maddesi bir **redeploy** olmadan ölçülemez: aşağıdaki C1/C2
FAIL'leri kod eksikliği değil, build yaşıdır (kanıt: deployed `index.html` 6.827 bayt,
#1456 head'i 7.437 bayt).

## 1. Sonuç özeti

| Grup | PASS | FAIL | Not |
|---|---|---|---|
| B2B UI (4 kontrol) | 2 | 2 | ikisi de "#1456 yayında değil" |
| Kurumsal site (7 kontrol) | 3 | 4 | dördü de kaynakta düzeltilecek metin/markup |

Toplam 11 kontrol: 5 PASS / 6 FAIL. Hiçbiri giriş gerektirmedi.

## 2. B2B UI önizlemesi (`/app/`, build `5b5fe206`)

| # | Kontrol (kabul) | 1440 | 1366 | 390 | Verdict | Kanıt |
|---|---|---|---|---|---|---|
| C1 | Giriş öncesi dil anahtarı TR/EN/AR/RU görünür; her biri >=30x28, `aria-pressed` doğru | FAIL | FAIL | FAIL | FAIL — build'de yok | `document.querySelectorAll("[data-testid^='login-lang-']").length` = **0**. Sayfada 8 `[data-language]` düğümü var, **görünür olan 0** (hepsi `#headerNav.b4b-nav.hidden` içinde, `display:none`). Giriş kartındaki odaklanabilir öğeler yalnız: `login-email`, `login-password`, `login-remember`, `login-forgot`, `login-submit`, `login-apply`. #1456 e2e'si `login-lang-*` düğümlerini bekliyor. |
| C2 | `?lang=tr\|en\|ar\|ru` yüklerken onurlandırılır; AR'da `dir="rtl"` | FAIL | — | — | FAIL — build'de yok | Dört değer de aynı sonucu verdi: `html lang="en" dir="ltr"`, `#login h1` = "Partner sign in", `localStorage` boş. |
| C3 | 390 px'te yatay kaydırma yok | PASS | PASS | PASS | PASS | `scrollWidth == clientWidth` (1440/1440, 1366/1366, 390/390). |
| C4 | Bir görünür `h1` | PASS | PASS | PASS | PASS | `h1` toplam 2, görünür 1 ("Partner sign in"). İkincisi `#pageTitle` = "Panel", `#app.layout.hidden` içinde (`display:none`, rect 0x0). |

Ek gözlem (PASS bağlamı): kompakt giriş tek ekrana sığıyor (`#login` 1440x756 @1440,
390x760 @390), yatay kaydırma yok, apply bağlantısı `https://bed4book.com/#apply`.
#1418'in kompakt giriş tarafı sağlıklı; sınanamayan tek şey 11:48'den sonraki iki
`app.js` commit'i (AI ajan listesi rol düzeltmesi) ve #1456.

## 3. Kurumsal site önizlemesi (`/`, build `568cd9be`)

| # | Kontrol (S1.25 §5 / #1478 açık maddeler) | 1440 | 1366 | 390 | Verdict | Kanıt |
|---|---|---|---|---|---|---|
| S1 | "Dönüşü durdur" düğmesi kaldırıldı (§5.2) | FAIL | FAIL | FAIL | FAIL | `button[data-globe-toggle]` markup'ta duruyor. `.b4b-earth-controls:has([data-globe-toggle]:disabled){visibility:hidden}` (L91) kuralı yüzünden hareketsiz halde görünmüyor; fare üzerine gelince 106x33 kutu (607,715) @1440 görünür oluyor ve klavye `Tab`'ı ile odaklanabiliyor. Ekran görüntüsünde yok görünmesi "kaldırıldı" demek değil. |
| S2 | NASA Blue Marble kredisi kaldırıldı (§5.2) | FAIL | FAIL | FAIL | FAIL | `a[data-earth-credit][hidden]` (L333:4015) DOM'da; `hidden` attribute + JS (L884) hover/odakta açıyor. `Tab` sonrası 99x17 @ (668,723). |
| S3 | "Örnek iş akışı" bölümü kaldırıldı (§5.3) | FAIL | FAIL | FAIL | FAIL | `section#workflows` (L335:23663) duruyor, yükseklik 712 px (y 2064 @1440, 1932 @1366, 4160 @390), başlık "Rutin işler için örnek akış". `id="global-network"` artık yok, yani §5.3'ün o yarısı tamam. |
| S4 | Bir görünür `h1` (§5.4) | FAIL | FAIL | FAIL | FAIL | 5 `h1`, hepsi `#detail-*` panellerinde `hidden` (L335 kolon 661 / 5078 / 9745 / 14538 / 19212), görünür **0**. Hero başlığı `h2` (L333:2655, "Ürün, teknoloji ve satış desteği tek platformda."). |
| S5 | `?lang=en\|ar\|ru` onurlandırılır | FAIL | — | — | FAIL | Üçü de `html lang="tr"`, `dir` yok; gövde bayt bayt aynı. Sayfa içi partner paneli anahtarı çalışıyor, URL parametresi çalışmıyor. |
| S6 | "Global" ifadesi metinden kaldırıldı (#1478 md.10) | FAIL | FAIL | FAIL | FAIL | 3 yerde duruyor: eyebrow "GLOBAL SEYAHAT PAZARYERİ" (L333:2331, `data-en` "GLOBAL TRAVEL MARKETPLACE"), footer "© 2026 BED4BOOK · Global Travel Marketplace & Technology" (L335:31313), footer etiket satiri "GLOBAL DISTRIBUTION" (L335:31404). |
| S7 | 390/1366/1440'te yatay kaydırma yok; partner paneli dil anahtarı çalışır | PASS | PASS | PASS | PASS | `scrollWidth == clientWidth` (390/390, 1366/1366, 1440/1440); 4 `.pt-langbtn` görünür ve AR'da panel `dir="rtl"` olup Arapça, RU'da Kiril basıyor. |

PASS bağlamı: bölüm sırası marketplace -> v2-solutions -> workflows -> roadmap -> contact ->
about; `#about` gerçekten en sonda (§5.4 sıra kuralı tutuyor) ve `#global-network` kaldırılmış.
Üst çubuktaki site dili yalnız TR/EN (`data-lang` iki düğme) — bu #1411 ekine göre tasarım,
kusur değil; dört dilli anahtar partner panelinde.

## 4. FAIL -> Claude-PC satırları

- C1/C2: `web/index.html` + `web/i18n.js` + `web/app.js` — #1456 (`8a0f2f74`) merge + **redeploy**.
  Önizleme `5b5fe206`'da kaldığı sürece bu iki kontrol ölçülemez.
- S1/S2: `corporate-site/index.html` — `data-globe-toggle` düğümü, L91 gizleme kuralı,
  L884 JS açığa çıkarma, L333:4015 `data-earth-credit`. Düğümleri kaldır; yalnız CSS ile
  gizlemek yetmiyor (hover + Tab açıyor).
- S3: aynı dosya, `section#workflows` L335:23663 — bölümü kaldır.
- S4: hero `h2` (L333:2655) `h1` olmalı; `#detail-*` içindeki 5 `h1` (L335:661…) `h2`/`p` olmalı.
- S5: site `data-lang` yalnız tr/en; URL `?lang=` okunmuyor.
- S6: üç literal yukarıdaki satırlarda (L333:2331, L335:31313, L335:31404).

## 5. Yöntem ve sınırlar

- Playwright Chromium, 3 viewport. Her ölçümden önce `document.styleSheets.length > 0` ve
  900 ms bekleme; görünürlük `checkVisibility({checkOpacity, checkVisibilityCSS})` **ve**
  gerçek `getBoundingClientRect` (0x0 = görünmez) ile.
- Hover/Tab probu: `.b4b-earth-controls` hareketsiz halde `:has([data-globe-toggle]:disabled)`
  kuralıyla gizli; `page.mouse.move` + `page.keyboard.press("Tab")` ile S1/S2 öğeleri açığa çıktı.
  Bu yüzden "görünmüyor" tek başına PASS sayılmadı.
- İlk iki turda C4 ve S1 için çelişkili sonuç alındı (CSS uygulanmadan ölçüm); tablodaki
  değerler yerleşik üçüncü turdan. Ölçüm betikleri `/tmp/qa1486{d,e,f}.mjs`.
- Giriş yapılmadı, özel ekran görüntüsü eklenmedi (istenmedi); tüm kanıt sayıları ölçüm
  çıktısından alındı.
