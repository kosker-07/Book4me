# OTP-TRIAL-RUNBOOK — zorunlu 2FA'nın staging'de tek seferlik denenmesi

Issue: #1147 (SERHAT). Spec: **S1-127..129** (zorunlu iki adımlı doğrulama). Kardeş doküman:
`docs/pilot` senaryoları S33-S39 = **PR #949** (`#925`), henüz base'de değil; oradaki senaryo
numaralarıyla çakışmamak için bu doküman senaryo üretmez, yalnızca **bir kez** yapılacak deneme için
adım listesi verir.

Yazılma amacı: sahibin staging'de zorunlu 2FA'yı bir kez açıp denemesi, sonra tekrar kapatılması
(#753, 2026-11-26 21:51Z). Deneme **kod değişikliği gerektirmez**; base `a924b722`'de sunucu tarafı
hazırdır (aşağıdaki kanıtlar), UI tarafı #891 (UI-OTP-1) ile gelir.

---

## 1. Denemeden önce

Tüm dosya/satır referansları base `a924b722` içindir.

| Ne | Neden | Kanıt |
| --- | --- | --- |
| Telefonda bir authenticator uygulaması (Google Authenticator, Microsoft Authenticator, 1Password, Aegis) | Kod 6 hane, 30 saniyede bir yenilenir; TOTP standardı | `server/totp-routes.ts:16` (`totp()`), `:17` (`valid()` = ±1 adım) |
| Denemede kullanılacak hesap **`system_admin`**, `back_office` veya `master_agency` rolünde olmalı | Zorunluluk yalnızca bu üç rol için uygulanır; `sub_agency` etkilenmez | `server/app.ts:139` rol listesi |
| Sunucuda `TOTP_ENFORCE=true` ve `TOTP_ENCRYPTION_KEY` ayarlı olmalı | Anahtar 32 bayt hex değilse modül yüklenirken hata verir; giriş tamamen kırılır, ekranda anlamlı mesaj çıkmaz | `server/totp-routes.ts:9` (`TOTP_ENCRYPTION_KEY must be 32-byte hex`), `:10` (AES-256-GCM) |
| Saat dilimi / saat doğruluğu | Telefon saati 30 sn'den fazla kaymışsa geçerli kod reddedilir | `server/totp-routes.ts:17` (±1 adım = ±30 sn tolerans) |
| Kurtarma kodlarını yazacak bir yer (kayıt sırasında **tek kez** gösterilir, 8 adet) | Şifre + kod kaybolursa tek çıkış yolu budur | `server/totp-routes.ts:32` (8 kod üretimi), `:36` (`recoveryCodes` yalnız ilk doğrulamada döner) |
| Ekran görüntüsü planı | Aşağıdaki 5 kare yeterli: giriş formu, QR ekranı, kod girişi, hatalı kod, kurtarma kodu ekranı | — |

Denemeden **önce** yapılacak: `TOTP_ENFORCE` açıkken `sub_agency` kullanıcısıyla bir giriş denemesi.
`twoFactorRequired` dönmemeli. Bu tek kontrol, "yanlışlıkla bütün rollere zorunluluk" riskini kapatır.

## 2. İlk giriş — kayıt (enrolment)

1. `POST /api/auth/login` (`server/app.ts:112`) ile e-posta + şifre gönderilir. `TOTP_ENFORCE=true` ve rol uygunsa yanıt
   **token değil**, şu gövdedir: `{"twoFactorRequired":true,"enrolRequired":true,"challenge":"<imzalı>"}`
   (`server/app.ts:139-141`).
2. Ekran QR bekler. QR'ın arkasındaki çağrı `POST /api/auth/2fa/enrol` (`server/totp-routes.ts:31`),
   gövde `{"challenge":"<imzalı>"}`. Yanıt: `{"secret":"<base32>","otpauthUri":"otpauth://totp/BED4BOOK:<e-posta>?secret=...&issuer=BED4BOOK&algorithm=SHA1&digits=6&period=30"}`
   (`:31`). QR okunamazsa **secret** elle girilir; uygulamada "BED4BOOK" adıyla görünür.
3. Uygulama 6 haneli kodu gösterir. Kod `POST /api/auth/2fa/verify` ile gönderilir (`:32`).
   Başarılı yanıt: `{"token":...,"tokenType":"Bearer","expiresIn":28800,"recoveryCodes":[8 adet]}`
   (`:36`). **Kurtarma kodları yalnız bu yanıtta gelir.**
4. Ekranda ne görünmeli: kurtarma kodları listesi + "kodu kaydettim" onayı. Kodlar kaydedilmeden
   deneme ilerlememeli; kapatmak istemiyorsanız devam etmeyin, çünkü aynı hesap bir daha enroll
   edilemez (`409 2FA_ALREADY_ENABLED`, `:31`).
5. Denetim kaydı: `auth.2fa_enrol_started` (`:31`), `auth.2fa_enabled` (`:32`). İkisi de
   `GET /api/admin/audit` ile okunabilir.

## 3. İkinci giriş — kod ile

1. Çıkış yapılır (`POST /api/auth/logout`, `server/app.ts:152`; `token_version` artar, eski oturumlar düşer).
2. Tekrar `POST /api/auth/login`: yanıt `{"twoFactorRequired":true,"enrolRequired":false,"challenge":"<imzalı>"}`
   (`server/app.ts:139-141`). Bu kez QR yok, doğrudan 6 hane alanı.
3. `POST /api/auth/2fa/verify` gövdesi `{"challenge":"<imzalı>","code":"123456"}` (`server/totp-routes.ts:32`).
4. Beklenen: oturum token'ı döner ve ekran `/app/` panele girer. Aynı tarayıcıda oturum çerezi de
   yazılır; sayfa yenilendiğinde giriş korunur.
5. Denetim: `auth.login` (`:52` kurtarma yolu; normal kod yolu `:36` sonrası oturum).

## 4. Ters giden durumlar — ekranda ne yazar

Sunucunun döndürdüğü kodlar (`server/`) ve kullanıcıya görünen metnin nereden geldiği:

| Durum | HTTP + gövde | Nerede | Ekranda beklenen |
| --- | --- | --- | --- |
| Kod yanlış | `401 {"error":"INVALID_2FA_CODE"}` | `server/totp-routes.ts:32` | "Kod hatalı, tekrar deneyin" + alan temizlenir |
| 5 yanlış denemeden sonra | `429 {"error":"TOO_MANY_2FA_ATTEMPTS"}` | `server/totp-routes.ts:23` (`15 dakikada 5 başarısız`) | "Çok fazla deneme, 15 dakika bekleyin" |
| Challenge süresi doldu | `401 {"error":"INVALID_2FA_CHALLENGE"}` | `server/totp-routes.ts:19` (TTL **5 dakika**, `:18`) | "Oturum süresi doldu, tekrar giriş yapın" — şifre yeniden istenir |
| Challenge kurcalanmış / başka tarayıcı | aynı `401 INVALID_2FA_CHALLENGE` | `:19` (HMAC imza) | aynı mesaj |
| Arada şifre değişti (token_version arttı) | aynı `401 INVALID_2FA_CHALLENGE` | `:22` (`token_version` karşılaştırması) | aynı mesaj; beklenen davranış |
| Telefon saati kaymış | `401 INVALID_2FA_CODE` | `:17` (±1 adım) | aynı "kod hatalı"; çözüm telefonda otomatik saat |
| Kurtarma kodu yanlış | `401 {"error":"INVALID_RECOVERY_CODE"}` | `server/totp-routes.ts:51` | "Kurtarma kodu geçersiz"; **tek kullanımlık**, kullanılan kod tekrar çalışmaz (`:44-50`) |
| 2FA açık değilken kurtarma | `409 {"error":"2FA_NOT_ENABLED"}` | `server/totp-routes.ts:39` | beklenmez; deneme sırasında görülürse kayıt tamamlanmamıştır |
| `TOTP_ENCRYPTION_KEY` bozuk | Sunucu açılışta hata verir, giriş 500 döner | `server/totp-routes.ts:9` | ekranda anlamlı mesaj **yok**; bu bir sunucu ayarı hatasıdır, sahibin çözebileceği bir şey değildir |

Not: bu kodlar Türkçeye **UI tarafında** çevrilir (#891 / #1146 tarzı `mk.*` işaretleri ayrı iş).
Sunucu gövdesi her zaman `{ "error": "..." }` biçimindedir; ekran metni gövdedeki kodu eşleyerek üretir.

## 5. Kilitlenme — kim ne yapar

1. **Kod yok + kurtarma kodu yok**: sahip hiçbir şey yapamaz. Çözüm sunucu tarafındadır.
2. **`TOTP_ENFORCE=false`** yapıp servisi yeniden başlatmak **teknik liderin** işidir (#753), sahibin
   değil. Bu, zorunluluğu tüm kullanıcılar için kapatır.
3. Tek kullanıcı için sıfırlama: `POST /api/admin/users/:id/2fa/disable` — `system_admin` oturumu
   ister, `totp_enabled=false`, secret ve kurtarma kodları silinir, `token_version` artar (tüm
   oturumlar düşer), denetim kaydı `auth.2fa_disabled` (`server/totp-routes.ts:57`).
   Bu çağrı **2FA'sı açık bir `system_admin` oturumu** gerektirdiğinden, tek `system_admin` kilitlenirse
   geri dönüş yolu 2. maddedir (env değişikliği), 3. madde değil.
4. Deneme sonunda zorunluluk kapatılır: `TOTP_ENFORCE` kaldırılır/false yapılır, servis yeniden
   başlatılır, `system_admin` ile giriş yeniden şifre-only olur. Kullanıcı kayıtları (`totp_enabled`)
   olduğu gibi kalır; zorunluluk kapalıyken kod istenmez (`server/app.ts:139` koşulu).

## 6. Sahibin cevabı için 10 satırlık liste (evet / hayır)

1. `/api/auth/login` 2FA açıkken `twoFactorRequired: true` döndü mü?
2. İlk girişte `enrolRequired: true` geldi mi ve QR/secret ekranda göründü mü?
3. Authenticator uygulaması QR'ı okuttu, "BED4BOOK" adıyla kayıt oluştu mu?
4. 6 haneli kod ilk denemede kabul edildi mi (token döndü mü)?
5. 8 kurtarma kodu bir kez gösterildi mi ve kaydedildi mi?
6. Çıkış + yeniden giriş yapıldığında bu kez `enrolRequired: false` ve yalnız kod alanı geldi mi?
7. Yanlış kod denendiğinde ekran "kod hatalı" dedi mi (ham `INVALID_2FA_CODE` görünmedi mi)?
8. 5 yanlış denemeden sonra 429/bekleme mesajı çıktı mı?
9. Challenge 5 dakika sonra süresi doldu mesajı verdi mi (şifre yeniden istendi mi)?
10. `sub_agency` kullanıcısı 2FA açıkken şifre ile girebildi mi (zorunluluk ona uygulanmadı mı)?

Ek: 11. (opsiyonel) kurtarma kodu ile giriş çalıştı mı ve aynı kod ikinci kez reddedildi mi?

---

## English summary

A one-time trial of mandatory 2FA on staging, written for the owner. Enforcement is
`TOTP_ENFORCE=true` for `system_admin`, `back_office`, `master_agency` only (`server/app.ts:139-141`;
`sub_agency` is never gated). Flow: `POST /api/auth/login` returns a signed `challenge` instead of a
token; `POST /api/auth/2fa/enrol` returns the base32 secret and an `otpauth://` URI; `POST
/api/auth/2fa/verify` returns the session token plus **eight one-time recovery codes, shown once**
(`server/totp-routes.ts:31,32,36`). The challenge is HMAC-signed with a **5-minute TTL**
(`:18-19`); codes are accepted within one 30-second step either side (`:17`); five failures in 15
minutes give `429 TOO_MANY_2FA_ATTEMPTS` (`:23`); `POST /api/auth/2fa/recover` consumes a recovery
code (`:38-52`). Recovery from a lockout is either the lead turning `TOTP_ENFORCE` off (env +
restart, #753) or `POST /api/admin/users/:id/2fa/disable` by another `system_admin`
(`:57`) - which is why a locked-out sole `system_admin` needs the env route. A broken
`TOTP_ENCRYPTION_KEY` fails at module load (`:9`) and produces no user-facing message.
Section 6 is the ten-question yes/no checklist for the owner's answer. Scenario numbering is
deliberately avoided: S33-S39 already belong to PR #949 (#925).

## Evidence

| Claim | Proof (base `a924b722`) |
| --- | --- |
| Enforcement condition and the login payload | `server/app.ts:139-141` |
| Logout revokes sessions | `server/app.ts:152` |
| TOTP step, ±1 tolerance | `server/totp-routes.ts:16-17` |
| Challenge TTL 5 min, HMAC, token_version check | `server/totp-routes.ts:18-19`, `:22` |
| Enrol: 409 if already enabled, secret + otpauth URI | `server/totp-routes.ts:31` |
| Verify: 401 wrong code, 8 recovery codes on first success, expiresIn 28800 | `server/totp-routes.ts:32`, `:36` |
| Throttle: 5 failures / 15 min -> 429 | `server/totp-routes.ts:23` |
| Recovery code single use, 409 when 2FA off | `server/totp-routes.ts:39-52` |
| Admin disable/reset | `server/totp-routes.ts:57` |
| Key format hard failure | `server/totp-routes.ts:9-10` |
| Sibling pilot scenarios (not on base) | PR #949 (#925) |
