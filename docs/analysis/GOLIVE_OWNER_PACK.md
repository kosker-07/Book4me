# GL11 — Go-Live Sahip Paketi (production ortamı + DNS cutover + onay listesi)

**Durum:** Analiz dokümanı. **Bu doküman hiçbir ortam, DNS, env veya deploy işlemini yetkilendirmez.** Yalnızca sahibin karar vermesi gereken maddeleri ve cutover gününün sırasını tek yerde toplar.
**Kaynak:** `docs/PRODUCTION_READINESS.md` §1, §5, §6; canlı staging gözlemi 23 Kasım 2026.
**Spec:** J24 §1/§5/§6, GL11 (#526). **Test ID:** Bu doküman kod değiştirmediği için yeni test eklemez; dayandığı mevcut kabul kanıtları şunlardır: `tests/ci/gl6-readiness-gates.test.mjs` (§6 durum jetonları ve tarih damgası sözleşmesi), `tests/ci/ci7-restore-drill.test.mjs` (yedek → geri yükleme provası), `tests/server/phase1-api.integration.test.ts` (J11a), `tests/server/tenant-404-sweep.integration.test.ts` + `tenant-404-booking.integration.test.ts` + `tenant-404-admin-j16c.integration.test.ts` (J16), `tests/server/finance-tenant.integration.test.ts` (J8a), `tests/server/j24-proforma-issuer.integration.test.ts` + `tests/server/gl4-proforma-issuer-config.integration.test.ts` (GL4 / J24) ve `tests/ci/ci3-baseline.json` içindeki M37/M38/M40 mutation kayıtları.
**Kural hatırlatması:** R2 (spec + test ID), R10 (tek run = tek görev), R12 (döngü), F1–F5 (PR akışı). Production, env, DB ve DNS değişikliği **yalnız sahip onayıyla** yapılır. Sır değerleri bu dokümanda **sadece ad olarak** geçer.

---

## 0. Bugünkü gerçek durum (23 Kas 2026, salt okunur)

> **Zaman damgası notu:** Bu bölümdeki gözlemler 23 Kasım 2026'da yapılmış **anlık (point-in-time)** salt okunur kontrollerdir. Güncel deployment'ın doğrulaması değildir; her satır yayın gününde yeniden ölçülmelidir (özellikle `/ready`, DNS/TLS, açık P0 sayısı ve migration sayısı).

| Öğe | Durum | Kanıt |
|---|---|---|
| Production ortamı | **Yok.** Railway'de yalnız `staging` var. | PRODUCTION_READINESS §1, §8 |
| Staging servis | `BED4BOOK / staging / bed4book-api` + `Postgres` (PG16, 5 GB volume, ~0,18 GB dolu) | §8 |
| Alan adı | `agent.bed4book.com` → `153.52.255.107`, Let's Encrypt sertifikası 10 Kas 2026 → 8 Şub 2027 | canlı DNS + TLS kontrolü |
| Sağlık ucu | `GET /ready` → `200 {"ok":true,"database":"up"}`; `/app/` → 200; `/` → 404; `/api/health` **yok** | canlı curl 23 Kas 2026 |
| `/ready` kapsamı | Yalnız DB `SELECT 1`; env doğrulaması henüz yok | `server/app.ts:101`, GL1 #411 açık |
| Migration sayısı | Base `39ea41e` üzerinde 56 dosya, en yüksek numara `112` | `server/migrations/` |
| Açık P0 | 3 başlık (`#59`, `#60`, `#196`) | canlı issue taraması |
| Pre-live gate özeti | 2 GREEN, 1 AMBER, 3 BLOCKED, 1 PENDING (22 Kas itibarıyla) | §6 |
| Yedekleme otomasyonu | Drill kanıtlı; haftalık otomasyon PR'ı açık (#491 / GL2b), GL2 #412 açık | §6, açık PR listesi |

**Sonuç:** Teknik olarak staging çalışıyor, production ise sıfırdan kurulacak. Aşağıdaki 3 bölüm bu kurulumun sırasını ve sahibin onayına bağlı maddeleri tanımlar.

---

## 1. Production'dan önce var olması gerekenler (kim yapar)

Her satır tamamlanmadan cutover günü başlamaz. "Sahip" = owner, "Jarvis-D/L" = product code worker, "Jarvis-L2/G" = CI/altyapı worker, "ChatGPT" = CI/VERIFY, "Claude" = tech lead.

| # | Gereken | Neden | Kim yapar | Kabul kanıtı |
|---|---|---|---|---|
| 1.1 | **Ayrı Railway `production` ortamı** (staging'den bağımsız) | Staging verisi ve sırları production'a sızmamalı (§1) | **Sahip** (ortam açma yetkisi) | Railway ekran görüntüsü + ortam kimliği |
| 1.2 | **Ayrı PostgreSQL instance + ayrı volume** | Staging DB'si asla paylaşılmaz (§1) | **Sahip** açar, Jarvis-D migration çalıştırır | Yeni DB adı, PG sürümü 16, volume boyu |
| 1.3 | **Env değişkenleri — yalnız ADLARI** | Eksik değişken sessiz bozulma yapar (§2) | Sahip değerleri girer, Jarvis-L doğrular | Aşağıdaki ad listesi + `GL1` env kontrolü yeşil |
| 1.4 | **`SESSION_SECRET` production'a özel** | Staging ile paylaşılırsa oturumlar taşınır (§1) | Sahip üretir, kimseye göstermez | Uzunluk ≥ 32 rastgele karakter |
| 1.5 | **`TOTP_ENFORCE` = OFF kalır** | Ekip güvenlik kuralı; açma kararı sahibin | Sahip / değiştirilmez | Değer OFF, dokümanda kayıt |
| 1.6 | **`TOTP_ENCRYPTION_KEY`** (32 bayt hex) | 2FA kayıtları bu anahtarla şifreli; yanlış anahtar hata verir | Sahip üretir | `server/totp-routes.ts` format kontrolü geçer |
| 1.7 | **`SEARCH_PROFILE` production'da set edilmemiş** | Debug profili yalnız staging'de (§2) | Sahip kontrol eder | Değişken yok |
| 1.8 | **Domain + TLS** `agent.bed4book.com` production'a ancak onayla yönlenir | Erken yönlendirme canlı trafiği kırar (§5.5) | **Sahip** (DNS) | Production URL ve sertifika önce doğrulanır |
| 1.9 | **Giden e-posta yapılandırması** (`MAIL_*`, `RESEND_*`) | Voucher/proforma ve hatırlatma postaları | Sahip anahtarları verir, Jarvis-D doğrular | Test postası + inbound webhook imzası |
| 1.10 | **Yedekleme + saklama** | RPO ≤ 24 saat (§9.4) | Sahip saklama kararı, Jarvis-L2 otomasyon | Günlük yedek + haftalık drill kaydı |
| 1.11 | **Geri yükleme provası** (production boyutunda) | Uygulama rollback'i şemayı geri almaz (§5.4) | Jarvis-L2/G çalıştırır, sahip onaylar | Dolu drill log (§9.5) |
| 1.12 | **Tüm gate'ler yeşil veya sahip kabulü yazılı** | §6'daki BLOCKED/PENDING satırlar kapanmalı | Claude + ChatGPT + sahip | §6 satırlarında tarih damgalı kanıt |
| 1.13 | **Migration gözden geçirmesi** | `112`'ye kadar şema; geri dönüşü olmayan migration riski | Claude + Jarvis-D | Migration listesi ve sırası onaylı |
| 1.14 | **Net SHA + tam CI (server, web, mutation, 0 skip)** | Release kimliği tek SHA olmalı (§5.1) | ChatGPT | CI koşu numarası + SHA |
| 1.15 | **`/ready` + başlangıç kontrolleri** | Şu an yalnız DB probe; env doğrulaması GL1'de | Jarvis-L (#411) | `GL1` PR merge, `/ready` env raporu |

### 1.3a Production'da bulunması gereken değişken ADLARI (değer yok)

`DATABASE_URL`, `DATABASE_SSL`, `PGPOOL_MAX`, `SESSION_SECRET`, `NODE_ENV=production`, `PORT`, `TRUST_PROXY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `MAIL_SECRET_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `MAIL_FROM_ADDRESS`, `MAIL_WORKER`, `PUBLIC_BASE_URL`, `REMINDER_WORKER`, `CRM_REMINDER_WORKER`, `CRM_STALL_WORKER`, `FX_MAX_AGE_HOURS`, `AI_WORKER`, `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `OWNER_EMAIL`, `AI_CENTER_URL`, `TOTP_ENCRYPTION_KEY`, `TOTP_ENFORCE`, `HOTELBEDS_API_KEY`, `HOTELBEDS_SECRET`, `HOTELBEDS_TEST_BOOKING_WORKER`, `PROFORMA_ISSUER_LEGAL_NAME`, `PROFORMA_ISSUER_ADDRESS`, `PROFORMA_ISSUER_TAX_OFFICE`, `PROFORMA_ISSUER_TAX_NUMBER`, `PROFORMA_ISSUER_PHONE`, `PROFORMA_ISSUER_EMAIL`.

**Set EDİLMEYECEKLER:** `SEARCH_PROFILE` (debug), `CI` (test anahtarı), `DB_POOL_MAX` (`PGPOOL_MAX` onu geçersiz kılıyor, §2).

**AI bütçe notu:** GL5 (#415) merge oldu; `platform_settings.ai_daily_token_ceiling` ve `ai_daily_eur_cap` (migration `112`) dolu değilse platform tavanı açıktır ve yalnız agent başına bütçe çalışır. Production'da bu iki alan **dolu olmalı**; aksi halde §4 bütçe kapısı fiilen kapalı kalır.

---

## 2. Sahip onay listesi (her biri: soru + varsayılan öneri)

Aşağıdakilerin hiçbiri ekip tarafından tek başına yapılamaz. Cevap yoksa öneri uygulanmaz, madde bekler.

| # | Karar / aksiyon | Sorulacak net soru | Varsayılan öneri (onay yoksa yapılmaz) |
|---|---|---|---|
| 2.1 | **Production ortamı açma** | "Railway'de ayrı `production` ortamını ve ayrı Postgres'i şimdi açalım mı?" | Evet, ama yalnız §1'deki 1.1–1.7 hazır olduğunda; staging'e dokunmadan |
| 2.2 | **DNS cutover** `agent.bed4book.com` | "Alan adını production'a tam olarak hangi gün ve saatte çeviriyoruz?" | Production URL + TLS doğrulanmadan çevrilmez; TTL önceden düşürülür; geri dönüş hedefi yazılı olur |
| 2.3 | **Yedek saklama** | "30 günlük + 12 aylık saklama yeterli mi, yoksa daha uzun mu?" | 30 günlük + 12 aylık (§3), şifreli ve ayrı depolama |
| 2.4 | **RTO / RPO hedefi** | "RPO ≤ 24 saat ve RTO ≤ 2 saat kabul mü?" | Kabul; drill bu hedefe göre ölçülür (§9.4) |
| 2.5 | **AI bütçesi** | "Günlük token tavanı ve EUR tavanı kaç olsun? Kim onaylayacak?" | Ölçülü başlangıç tavanı, %70/%90/%100 uyarıları açık, tavanda yeni zorunlu olmayan koşular durur |
| 2.6 | **AI sağlayıcı + anahtar** | "Production'da Anthropic mi DeepSeek mi? `ANTHROPIC_API_KEY` bütçesi onaylı mı?" | `AI_PROVIDER` açıkça set edilir, tek sağlayıcı; anahtar yoksa çekirdek akış çalışır, AI açık hata döner |
| 2.7 | **Şirket / fatura kesen kimlik** | "Proforma üzerinde görünecek yasal unvan, adres, vergi dairesi ve vergi no nedir?" | GL4 alanları `PROFORMA_ISSUER_*` ile doldurulur; eksikse proforma `409 PROFORMA_ISSUER_INCOMPLETE` döner ve numara tüketilmez |
| 2.8 | **Giden e-posta gönderen adresi** | "`MAIL_FROM_ADDRESS` hangi alan adı ve adres olsun? DKIM/SPF hazır mı?" | Şirketin kendi alan adı; `agent.bed4book.com` gönderen olarak kullanılmaz |
| 2.9 | **Hotelbeds canlı geçiş** | "Hotelbeds LIVE hesabına geçiş onayı var mı, yoksa TEST'te mi kalıyoruz?" | TEST'te kalınır; LIVE yalnız sertifikasyon (#499) tamamlanınca ve yazılı onayla |
| 2.10 | **P0 kapanışı / P1 istisna kabulü** | "Açık P0'lar kapanacak mı, yoksa P1 istisnalarını yazılı kabul ediyor musunuz?" | Hiçbir P0 açıkken cutover yapılmaz; istisna kabul edilirse issue'ya yazılır |
| 2.11 | **Bakım penceresi** | "Cutover hangi saat aralığında olsun? Rezervasyon dondurulacak mı?" | Düşük trafikli akşam penceresi; şema değişiyorsa kısa yazma dondurma |
| 2.12 | **Rollback yetkisi** | "Cutover günü rollback'i kimin tek sözüyle yapıyoruz?" | Tek isim + tek telefon; karar 10 dakikada verilir |
| 2.13 | **TOTP zorunluluğu** | "Production'da 2FA zorunlu olacak mı, yoksa OFF mu kalıyor?" | Bu turda OFF; açma ayrı ve planlı bir iş |

---

## 3. Cutover + rollback günü planı

Amaç: geri dönüşü her an mümkün, tek SHA'ya bağlı, 10 dakikada karar verilebilir bir gün. Saatler örnektir; kesin saat 2.11 ile sahibin verdiği pencereye göre kayar.

| Saat | Adım | Kontrol | Kim izler |
|---|---|---|---|
| T-1 gün | Son provas: production boyutunda yedekten geri yükleme, `9.3` smoke | Drill log dolu, parmak izi eşleşiyor | Jarvis-L2, sahip onayı |
| T-1 gün | DNS TTL düşürülür (örn. 300 sn), değer kaydedilir | TTL kaydı dokümanda | Sahip |
| T-0 09:00 | Değişiklik kaydı açılır: SHA, migration numarası, deploy kimliği, izleyenler | Tek SHA yazılı | ChatGPT |
| T-0 09:15 | Production'a fresh yedek noktası alınır ve doğrulanır | Yedek boyu + sha256 kayıtlı | Jarvis-L2 |
| T-0 09:30 | Migration'lar production DB'ye uygulanır (staging'de denenmiş sırayla) | Migration çıktısı hatasız, sürüm `112` | Jarvis-D |
| T-0 09:50 | Uygulama deploy edilir (production servis, son yeşil SHA) | Başlangıç logu temiz, restart yok | Jarvis-D |
| T-0 10:00 | Sağlık: `GET /ready` 200 + `database:"up"`; `/app/` 200 | 5 dakika kesintisiz gözlem (§5.3) | ChatGPT |
| T-0 10:10 | Smoke: giriş, arama, teklif, rezervasyon, voucher (`%PDF-`), proforma, iptal, finans kaydı | Her adım tek tek işaretlenir | Jarvis-D + ChatGPT |
| T-0 10:30 | `/ready` dışı kontroller: oversell sorgusu boş, ledger dengeli, tenant 404 | Sorgular dokümante (§9.3) | ChatGPT |
| T-0 11:00 | **DNS cutover** — yalnız 2.2 onayı varsa: `agent.bed4book.com` → production hedefi | Production URL + TLS önce doğrulanmış olmalı | Sahip (uygular), ChatGPT (doğrular) |
| T-0 11:15 | Yayılım izlenir; eski ve yeni hedef aynı anda yanıt verir | TTL süresince iki uç da sağlıklı | ChatGPT |
| T-0 11:30 | İlk gerçek kullanıcı işlemi (gölge test rezervasyonu) | Rezervasyon + voucher tamam | Sahip / operatör |
| T-0 12:00 | Kapanış kaydı: SHA, deploy kimliği, migration, `/ready`, smoke, DNS saati, onay | Tek kayıt, issue'ya yorum | Claude |

### Rollback kararı (tek sayfa)

| Tetik | Aksiyon | Süre hedefi |
|---|---|---|
| Deploy sonrası crash/restart döngüsü, `/ready` 200 değil | Trafik cutover'ı durdur; Railway'de son başarılı deployment'a dön | ≤ 15 dk |
| Migration uyumsuz / veri bozuk | Uygulama rollback'i yetmez: test edilmiş geri yükleme veya ileri düzeltme (§5.4) | RTO ≤ 2 saat |
| Smoke'ta para/ledger/voucher hatası | Cutover iptal, staging'de kalınır, olay kaydı açılır | Anında |
| DNS sonrası TLS veya 5xx | DNS bilinen iyi hedefe geri alınır; kurumsal DNS'e dokunulmaz | ≤ 10 dk |
| Karar sahibi | 2.12'de adı geçen tek kişi; ekip öneri sunar, karar vermez | — |

**Asla yapılmayacaklar (cutover günü dâhil):** staging DB'sine yıkıcı test, kurumsal site DNS'ine dokunma, `SEARCH_PROFILE` açma, `TOTP_ENFORCE` değiştirme, sır değerlerini loglama veya ekrana yazma, onaysız merge.
