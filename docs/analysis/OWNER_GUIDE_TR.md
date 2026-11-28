# Sahip Kılavuzu (Türkçe) — Production Ortamı, Yedekleme ve Cutover

Hedef: V1 kilometre taşı **M4a — 2 Aralık 2026 (Çarşamba)**. Bu kılavuz, #754 adımlarını ve
#526 sahip paketini tek bir sıraya koyar. Her aksiyon için şunlar yazılıdır: ne yapılır, neden
gerekir, hangi ekranda nasıl yapılır, yapıldığını nasıl anlarız, hangi pre-live gate'i kapatır.

Bu doküman yalnız yol gösterir. Railway, DNS veya env üzerinde hiçbir değişiklik yapılmadı.
**Hiçbir gizli değer bu dokümanda yok ve istenmeyecek.** Yalnız değişken ADLARI yazılıdır; değerleri
sahip kendisi girer.

Kaynaklar: `docs/PRODUCTION_READINESS.md` §1-§6 ve §9, `docs/analysis/GOLIVE_OWNER_PACK.md`
(#526 / PR #531), `docs/analysis/GATE-MAP.md` (#761), issue #754.

## 0. Nasıl kullanılır

- Aksiyonlar **A1 … A14** olarak numaralıdır ve bu sırayla yapılır. Sıra karışırsa A5 (yedekleme)
  ve A6 (geri yükleme provası) atlanır; cutover yapılmaz.
- "paralel" işaretli aksiyonlar, kendisinden önceki aksiyon bitince aynı gün yapılabilir.
- Her aksiyonun sonunda **Kanıt** satırı vardır. O kanıt yoksa aksiyon "yapıldı" sayılmaz.
- Değer girmeniz gereken her yerde yalnız değişken **adı** yazar. Değerleri Railway'in kendi
  ekranında girin; ekran görüntüsünde değer görünmesin.
- Kim yapar sütunu: **Sahip** = siz, **Claude** = tıklama rehberi + salt-okunur kontrol,
  **Jarvis/Codex** = kod işi, **ChatGPT** = bağımsız doğrulama (#753).

## 1. Sıra ve özet

| # | Aksiyon | Kim | Süre | Kapattığı gate | Kanıt |
|---|---|---|---|---|---|
| A1 | `production` ortamını **boş** aç | Sahip | 10 dk | G7 | Railway ekranı: env kimliği |
| A2 | Production'a ayrı Postgres ekle (public TCP yok) | Sahip | 15 dk | G7 | DB adı, PG16, volume boyu |
| A3 | `bed4book-api` servisini production'a ekle, **auto-deploy KAPALI** | Sahip | 10 dk | G7 | Servis ayarı: auto-deploy off |
| A4 | Env değişkenlerini gir (liste A4'te, değerler yeni) | Sahip | 45 dk | G7 | Değişken adı listesi tamam |
| A5 | Backups: günlük/haftalık/aylık + PITR | Sahip | 10 dk | G6 | Backups sekmesi: 3 zamanlama açık |
| A6 | Migration'ları production DB'ye uygula | Jarvis/Claude | 20 dk | G1 altyapısı | Migration çıktısı hatasız |
| A7 | Geri yükleme provası (yeni volume) + kayıt | Sahip + Jarvis | 60 dk | G6 | Drill log: saat, süre, 3 tablo satır sayısı |
| A8 | Smoke kontrolü (9.3 listesi) | Sahip + ChatGPT | 20 dk | G6, G7 | 5 kontrol tek tek işaretli |
| A9 | AI bütçe tavanlarını gir | Sahip | 10 dk | G7 | İki alan dolu, %70/90/100 uyarı açık |
| A10 | Giden e-posta: DKIM/SPF + test postası | Sahip | 30 dk | G7 | Test postası geldi, webhook imzası geçti |
| A11 | TOTP kararı ve anahtarı | Sahip | 10 dk | G7 | `TOTP_ENFORCE=OFF`, anahtar girildi |
| A12 | P0 / P1 istisna kararını yaz | Sahip | 10 dk | G2 | Issue'ya yazılı karar |
| A13 | 12 aylık arşiv (Railway saklaması 89 gün) | Codex-L | 28 Ara | G6 | Script + runbook + zamanlama |
| A14 | DNS cutover (en son, onayla) | Sahip | 20 dk | G7 | TTL düşürüldü, cutover kaydı |

Kritik yol: **A1 → A2 → A3 → A4 → A5 → A6 → A7 → A8**. A9-A12 bu sırada paralel yapılabilir.
A14, A7 ve A8 bitmeden yapılmaz.

## 2. Ayrıntılı aksiyonlar

### A1 — Boş `production` ortamı aç

- **Ne:** Railway projesi `BED4BOOK` içinde yeni bir `production` environment.
- **Neden:** Staging verisi ve sırları production'a sızmamalı (§1). Staging'e dokunulmaz.
- **Nasıl:** Railway → proje `BED4BOOK` → sağ üstte environment seçici → **New Environment** →
  `production` adı. **Duplicate / kopyalama seçeneğini kullanmayın.** Boş açılır.
- **Kanıt:** Environment listesinde `production` görünür; içinde henüz servis yoktur.
- **Gate:** G7 (ayrı production DB ile birlikte).

### A2 — Production'a ayrı PostgreSQL ekle

- **Ne:** `production` ortamına yeni bir Postgres servisi ve yeni volume.
- **Neden:** Staging DB'si asla paylaşılmaz (§1). Public TCP proxy açılmaz; DB yalnız özel ağdan
  erişilir.
- **Nasıl:** `production` ortamında **New → Database → PostgreSQL**. Ayarlarda **public networking /
  TCP proxy kapalı** kalsın. Servis adını kaydedin (migration komutlarında gerekecek).
- **Kanıt:** Servis adı, PG sürümü (16 olmalı), volume boyu yazılı.
- **Gate:** G7.

### A3 — `bed4book-api` servisini production'a ekle

- **Ne:** Uygulama servisi; production ortamında, ayrı bir servis olarak.
- **Neden:** Staging servisi production trafiğini taşımaz (§1, §5.3).
- **Nasıl:** `production` ortamı → **New → GitHub Repo** → aynı depo, base dal. Ayarlarda:
  - **Auto-deploy: KAPALI.** Production yalnız Claude'un #753'te işaretlediği release ile, elle deploy edilir.
  - **Custom domain: yok.** Alan adı A14'te bağlanır.
- **Kanıt:** Servis ayar ekranında auto-deploy kapalı; servis henüz deploy edilmemiş.
- **Gate:** G7.

### A4 — Env değişkenleri (değerler yeni, staging'den kopyalanmaz)

- **Ne:** Aşağıdaki adların tamamı production servisine girilir. Her sırrın **yeni** değeri üretilir.
- **Neden:** Eksik değişken sessiz bozulma yapar (§2); staging sırrı production'da kullanılamaz (§1).
- **Girilecek adlar (yalnız adlar):**
  - Zorunlu çekirdek: `DATABASE_URL`, `DATABASE_SSL`, `PGPOOL_MAX`, `SESSION_SECRET`,
    `NODE_ENV=production`, `PORT`, `TRUST_PROXY`
  - İlk yönetici: `ADMIN_EMAIL`, `ADMIN_PASSWORD`
  - Posta: `MAIL_SECRET_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `MAIL_FROM_ADDRESS`,
    `MAIL_WORKER`, `PUBLIC_BASE_URL`
  - Sahip bildirimi: `OWNER_EMAIL`, `AI_CENTER_URL`
  - AI: `AI_PROVIDER=deepseek`; **`AI_MODEL` boş bırakılır**; `ANTHROPIC_API_KEY` yalnız AI açılacaksa;
    `AI_WORKER` budget onayından sonra
  - 2FA: `TOTP_ENCRYPTION_KEY`, `TOTP_ENFORCE=OFF`
  - Proforma kimliği (bootstrap): `PROFORMA_ISSUER_LEGAL_NAME`, `PROFORMA_ISSUER_ADDRESS`,
    `PROFORMA_ISSUER_TAX_OFFICE`, `PROFORMA_ISSUER_TAX_NUMBER` (isteğe bağlı: `_PHONE`, `_EMAIL`)
  - İşleyiciler: `FX_MAX_AGE_HOURS`, `REMINDER_WORKER`
- **Girilmeyecekler:** `SEARCH_PROFILE` (debug), `CI` (test anahtarı), `DB_POOL_MAX` (`PGPOOL_MAX`
  onu geçersiz kılar).
- **Nasıl:** Servis → **Variables** → her adı tek tek ekleyin. `SESSION_SECRET` en az 32 rastgele
  karakter olmalı; hiçbir yere yazmayın.
- **Kanıt:** Değişken listesi buradaki adlarla birebir eşleşir; `SEARCH_PROFILE` yoktur.
  GL1 (#411 / PR #435) merge olduğunda `/ready` env raporu bunu doğrular.
- **Gate:** G7.

### A5 — Yedekleme zamanlaması

- **Ne:** Günlük, haftalık, aylık yedek + (plan izin veriyorsa) PITR.
- **Neden:** Geri yükleme provası ancak yedek varsa anlamlıdır; RPO ≤ 24 saat hedefi (§9.4).
- **Nasıl:** Postgres servisi → **Backups** sekmesi → günlük, haftalık, aylık zamanlamaları açın.
  Railway saklama süreleri: 6 / 27 / 89 gün. PITR seçeneği varsa açın (yaklaşık 4 hafta geri gider).
  12 aylık saklama Railway'de yok; onu A13 tamamlar.
- **Kanıt:** Backups sekmesinde üç zamanlama "on"; ilk yedeğin saati not edildi.
- **Gate:** G6.

### A6 — Migration'ları production DB'ye uygula

- **Ne:** `npm run db:migrate` production `DATABASE_URL` ile, staging'de denenmiş sırayla.
- **Neden:** Boş DB üzerinde uygulama açılmaz; şema sürümü tek olmalı (§5.1).
- **Nasıl:** Bu adımı Jarvis/Claude yürütür; siz yalnız production `DATABASE_URL` değerini Railway
  ekranında bırakırsınız. Komut çıktısı #753'e yorum olarak eklenir.
- **Kanıt:** Migration çıktısında hata yok; en yüksek migration numarası yazılı (`112` bugünkü base).
- **Gate:** G7 altyapısı, G1'in teknik zemini.

### A7 — Geri yükleme provası (cutover'ın şartı)

- **Ne:** En son yedeği **yeni** bir volume'a geri yükle; ölç; provayı sil.
- **Neden:** Uygulama rollback'i şemayı geri almaz (§5.4). Kanıtlanmamış geri yükleme, yedek yok sayılır.
- **Nasıl:**
  1. Postgres → Backups → en son yedeği seç → **Restore** → **yeni** servis/volume (production'ın
     üzerine yazmayın).
  2. Kaydet: yedek zaman damgası, geri yükleme başlangıç/bitiş saati, toplam süre.
  3. Üç çekirdek tablonun satır sayısını yaz: `agencies`, `hotels`, `bookings` (öncesi/sonrası).
  4. Provayı **sil** (drill volume).
- **Kanıt:** Drill log: zaman damgası, süre, üç tablo satır sayısı. Claude salt-okunur doğrular,
  ChatGPT #753'te VERIFY eder.
- **Gate:** G6 (ve A14'ün ön koşulu).

### A8 — Smoke kontrolü (geri yüklenen DB üzerinde)

- **Ne:** Beş salt-okunur kontrol.
- **Nasıl ve beklenen sonuç:**
  1. `GET /ready` → `{"ok":true,"database":"up"}`
  2. `SELECT count(*) FROM agencies; hotels; bookings;` → üç sayı, sıfırdan büyük
  3. En son rezervasyon var ve durumu `draft | pending | approved | cancelled` içinde
  4. Onaylı rezervasyon için voucher → yanıt `%PDF-` ile başlar
  5. Oversell sorgusu **sıfır satır** döner
     (`inventory_daily` gruplanmış toplam > `max(allotment)` koşulu)
- **Kanıt:** Beş kontrol tek tek işaretli; sorgu çıktıları #753'e yorum.
- **Gate:** G6, G7.

### A9 — AI bütçe tavanları (boş bırakılırsa tavan yok)

- **Ne:** `platform_settings` içinde `ai_daily_token_ceiling` ve `ai_daily_eur_cap` dolu olmalı.
- **Neden:** Migration `112` bu iki alanı NULL bırakır ve NULL "yapılandırılmadı" demektir; platform
  tavanı açık kalır, yalnız agent başına bütçe çalışır (§4, GL5 #415).
- **Nasıl:** Back office → platform ayarları (veya sizin onayınızla Claude'un çalıştırdığı tek
  `UPDATE`). Uyarı seviyeleri %70 / %90 / %100; tavanda zorunlu olmayan yeni AI koşuları durur.
- **Kanıt:** İki alan dolu; bir `ai_budget_events` satırı testte üretildi.
- **Gate:** G7.

### A10 — Giden e-posta

- **Ne:** Resend hesabı, gönderen alan adı, DKIM/SPF, test postası.
- **Neden:** Voucher, proforma ve hatırlatma postaları buradan çıkar (§2, #526 §2.8).
- **Nasıl:**
  1. Resend → Domains → şirketin **kendi** alan adını ekleyin (gönderen olarak
     `agent.bed4book.com` kullanılmaz).
  2. DKIM/SPF kayıtlarını DNS sağlayıcısında yayınlayın.
  3. Railway'de `MAIL_FROM_ADDRESS`, `RESEND_API_KEY`, `MAIL_SECRET_KEY`,
     `RESEND_WEBHOOK_SECRET`, `PUBLIC_BASE_URL` adlarını doldurun (A4'te girildiyse kontrol edin).
  4. Kendi adresinize test postası gönderin.
- **Kanıt:** Test postası geldi; inbound webhook imza testi geçti.
- **Gate:** G7.

### A11 — 2FA kararı ve anahtarı

- **Ne:** `TOTP_ENFORCE=OFF` kalır; `TOTP_ENCRYPTION_KEY` girilir (32 bayt hex).
- **Neden:** 2FA kayıtları bu anahtarla şifrelenir; yanlış anahtar hata verir (#526 §1.6). Zorunluluk
  bu turda açılmıyor (#526 §2.13).
- **Nasıl:** Servis → Variables → `TOTP_ENCRYPTION_KEY` değerini girin; `TOTP_ENFORCE` değerini
  `OFF` yapın. Anahtarı yazmayın, ekran görüntüsü almayın.
- **Kanıt:** İki değişken doğru; 2FA kaydı açılıp kapatılabiliyor (test kullanıcısı ile).
- **Gate:** G7.

### A12 — P0 / P1 istisna kararı (yazılı)

- **Ne:** 8 açık P0 ya kapanır ya da istisnalar yazılı kabul edilir.
- **Neden:** Gate 2 "sıfır açık P0 + yazılı P1 kabulü" ister (§6). Sözlü karar sayılmaz.
- **Nasıl:** #754 veya #753'e tek paragraf: hangi P0'lar açık kalacak, neden, kim onayladı, hangi
  tarihe kadar kapanacak. Bugünkü liste: #14, #16, #17, #18, #59, #60, #191, #196.
- **Kanıt:** Issue'da tarih damgalı yorum; `docs/PRODUCTION_READINESS.md` §6 satırı güncellenir.
- **Gate:** G2.

### A13 — 12 aylık arşiv (Railway saklaması yetmez)

- **Ne:** Aylık `pg_dump` → Railway storage bucket; 12 aydan eski dosyalar silinir.
- **Neden:** Railway en fazla 89 gün saklar; sözleşme 12 ay istiyor (#754 adım 6).
- **Nasıl:** Codex-L kod PR'ı + runbook + zamanlama. Production'a dokunmaz, yalnız okur.
- **Kanıt:** Script ve runbook depoda; ilk arşiv dosyası bucket'ta.
- **Gate:** G6 (uzun süreli saklama ayağı).

### A14 — DNS cutover (en son adım)

- **Ne:** `agent.bed4book.com` adresini production'a çevirmek.
- **Neden:** Erken çevirme canlı trafiği kırar (§5.5). Bugün adres staging'i gösteriyor
  (`153.52.255.107`, sertifika 10 Kas 2026 → 8 Şub 2027).
- **Nasıl:**
  1. **T-1 gün:** TTL'i 300 saniyeye düşürün ve eski değeri kaydedin.
  2. Production URL'i ve TLS'i doğrulayın (A7, A8 geçmiş olmalı).
  3. Claude'un #753'te verdiği CNAME hedefini girin (#754 adım 7).
  4. Yayılımı izleyin; eski ve yeni hedef bir süre birlikte yanıt verir.
  5. Kurumsal site DNS'ine **dokunmayın**.
- **Kanıt:** `GET /ready` production URL'de 200; TLS sertifikası geçerli; cutover saati kayıtlı.
- **Gate:** G7 (domain ayağı).

## 3. Paralel yapılabilecekler

- **Blok 1 (sıralı):** A1 → A2 → A3 → A4.
- **Blok 2 (A5'ten sonra paralel):** A6, A9, A10, A11, A12 aynı gün yürüyebilir.
- **Blok 3 (A6 bitince):** A7 → A8. A7/A8 geçmeden A14 yok.
- **A13** takvimi ayrı (28 Aralık, M6) ve M4a'yı bloke etmez.

## 4. Yapılmayacaklar

- Staging DB'sine yıkıcı test, staging değişkenlerini production'a kopyalamak.
- Production DB'sine public TCP proxy açmak.
- Sır değerini ekrana yazmak, ekran görüntüsü almak, issue/PR'a yapıştırmak.
- `SEARCH_PROFILE` açmak, `TOTP_ENFORCE` değiştirmek, `AI_MODEL` set etmek.
- A7/A8 bitmeden DNS çevirmek; kurumsal site DNS'ine dokunmak.
- Production'da auto-deploy açık bırakmak.

## 5. Gate eşlemesi (özet)

| Gate | Bu kılavuzdaki aksiyonlar |
|---|---|
| G2 — sıfır P0 + yazılı P1 kabulü | A12 |
| G6 — yedek + geri yükleme + rotasyon | A5, A7, A8, A13 |
| G7 — ayrı prod DB, posta, AI bütçesi, sağlık, alan adı | A1, A2, A3, A4, A9, A10, A11, A14 |

G1, G3, G4, G5 kod tarafındadır ve bu kılavuzdan etkilenmez; kanıtları
`docs/analysis/GATE-MAP.md` (#761) içinde.

## 6. Kayıt defteri (sahip doldurur)

| # | Tarih-saat (UTC) | Yapan | Sonuç | Kanıt nerede |
|---|---|---|---|---|
| A1 | | | | |
| A2 | | | | |
| A3 | | | | |
| A4 | | | | |
| A5 | | | | |
| A6 | | | | |
| A7 | | | | |
| A8 | | | | |
| A9 | | | | |
| A10 | | | | |
| A11 | | | | |
| A12 | | | | |
| A14 | | | | |

## 7. Doğrulama ve kim ne yapar

- **Claude:** her adımdan sonra Railway bağlantısı üzerinden salt-okunur kontrol; #753'te ilerleme.
- **ChatGPT:** A7 (geri yükleme) sonrası bağımsız VERIFY, yorum #753'e.
- **Codex-L:** A13 arşiv kodu; production'a dokunmaz.
- **Jarvis:** A6 migration uygulaması; çıktıyı #753'e yazar.
- **Sahip:** sır değerleri, A1-A5, A9-A12, A14 onayı ve uygulaması.
