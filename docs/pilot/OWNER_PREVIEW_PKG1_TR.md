# OWNER PREVIEW PACKAGE 1 — numaralı inceleme sayfası (TR)

Nasıl cevaplanır: her maddenin sonundaki kutuya `n ✓` (onay) veya `n ✗ <eksik>` yaz.
Ekranlar henüz birleşmemiş dallarda; PR'ı aç, aşağıda adı verilen ekran dosyasına bak. Durum 2026-11-26 16:10 UTC, base `a39becf4`. Claude kararı sütunu 26 Kas 16:01 UTC'de PR yorumlarından yeniden doğrulandı; aşağıdaki tüm CI iddiaları head'lerde kontrol edildi.
Hazırlık ayrıntısı: #1018 `PKG1_READINESS.md`. Kapsam: kabuk, Commercial + CRM, arama + filtre, tablolar, dashboard, AI Center, DMC onboarding.

## 1. Uygulama kabuğu ve menü — PR #756
Ekran: `docs/ui-reference/shell-r2/after/op-d1440-dark-open.jpg` · web yeşil, server kırmızı (yalnız p95 perf adımı). Claude: ACCEPTED (koşullu: bu head'de yeşil CI).
Spec S1.2: "Operatör menüsü aşağıdaki departmanlar altında gruplanır"; Reports ve Management bağımsız üst menü. Test S1-010.
Bak: 11 departman doğru sırada mı, aç/kapa ve mobil çekmece çalışıyor mu, üst çubukta arama / zil / My Work var mı?
Cevap: 1 ✓ / 1 ✗ <neden>

## 2. Commercial + CRM — PR #871
Ekran: `docs/ui-reference/crm-ui-1/after/pipeline-d1440-light.jpg` · web yeşil, server kırmızı (yalnız p95 perf adımı: 500 ms sınırı). Claude: ACCEPTED @`a561998` (server işi yeşile dönmeli).
Spec S1.2: Commercial → "DMC Yönetimi …, **CRM — müşteri 360, satış hattı, otomatik takip, ilişki zaman çizelgesi, memnuniyet (S1.21)**". Test S1-011.
Bak: Commercial altında DMC Yönetimi + CRM görünüyor mu; satış hattı aşama taşıma ve müşteri 360 kartı doğru veriyi gösteriyor mu?
Cevap: 2 ✓ / 2 ✗ <neden>

## 3. Arama + filtre — PR #812
Ekran: `docs/ui-reference/search-filters-f2/after-today-data/d1440-light.jpg` · web ve server yeşil. Claude: ACCEPTED @`bb71464` (26 Kas 00:00 UTC); bugünkü head `fc158e1a` yalnız base birleştirmesi taşıyor.
Spec S1.2: "Üst çubuk (her ekranda): bildirim zili, tek global arama, My Work, kayıtlı filtreler (S1.11)". Test S1-011.
Bak: filtre paneli açılıp uygulanıyor mu, seçili filtreler çip olarak kalıyor mu, mobilde tam ekran oluyor mu, AR/RTL bozulmuyor mu?
Cevap: 3 ✓ / 3 ✗ <neden>

## 4. Tablolar ve satır eylemleri — PR #778
Ekran: `docs/ui-reference/list-tables-r3/after/d1440-light.jpg` · web yeşil, server kırmızı (adım: "CI policy contracts (tests/ci, no database)" — perf değil, politika kapısı). Claude: REJECTED @`23bb4511` — düzeltme bekliyor, onaydan önce reddin kapanması gerekir.
Spec S1.2: "her ekranın görünürlüğü, eylemi ve veri kapsamı ayrı rol/izin denetimine tabidir". Test S1-011.
Bak: sıralama, sayfalama ve satır eylemleri çalışıyor mu; yetkisi olmayan kullanıcıda eylem gizli mi?
Cevap: 4 ✓ / 4 ✗ <neden>

## 5. Dashboard — PR #894
Ekran: `docs/ui-reference/dashboard-r1/after/operator-1440-dark-en.jpg` · web yeşil (server koşmadı).
Spec S1.3: "**Dashboard:** Kendi KPI'ları ve drill-down". Test S1-023 (DMC kapsamı).
Bak: operatör ve DMC KPI kartları gerçek sayı gösteriyor mu, karta tıklayınca drill-down açılıyor mu?
Cevap: 5 ✓ / 5 ✗ <neden>

## 6. AI Center — PR #807
Ekran: `docs/ui-reference/ai-agents-r4/after/agents-d1440-light.jpg` · web kırmızı (düzeltme sürüyor). Claude: ACCEPTED @`311589f4` (26 Kas 10:00 UTC, koşullu: o head'de yeşil CI); bugünkü head `3673059a` hâlâ "ATLAS and department agent header E2E" adımında kırmızı.
Spec S1.2 Management: "**AI Merkezi** (agent'lar, onay kuyruğu, kişisel asistan atamaları ve kotaları, geliştirme talepleri / talep kutusu — S1.20 …)".
Bak: agent kartları ve onay kuyruğu okunuyor mu, sohbet cevabı açılıyor mu, veri yoksa "bağlı değil" mi diyor?
Cevap: 6 ✓ / 6 ✗ <neden>

## 7. DMC onboarding — PR #908
Ekran: `docs/ui-reference/onboarding-ui-1/after/list-tr-1440-dark.jpg` · web yeşil (server koşmadı).
Spec S1.2 Commercial → DMC Yönetimi: "açılış / onboarding, belgeler, iki imza, admin onayı, sözleşmeler ve versiyonları, panel askıya alma / geri açma … (S1.5, S1.21)".
Bak: başvuru listesi, detay ve belge adımları görünüyor mu; onay/ret eylemleri operatörde doğru mu?
Cevap: 7 ✓ / 7 ✗ <neden>

## Cevap biçimi
Tek satır yeterli. Örnek:
`1 ✓ · 2 ✗ Commercial menüsü yok · 3 ✓ · 4 ✗ satır eylemi rol denetlemiyor · 5 ✓ · 6 ✗ AI Center açılmıyor · 7 ✓`
Bir maddeyi karara bağlamadan önce ilgili PR'ın kırmızı işini (server / web) not et: kırmızı iş bitmeden ekran birleşmez.
