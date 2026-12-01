# 2FA-CASES - zorunlu 2FA, e-posta OTP ve 72 saat cihaz guveni icin vaka tablosu (S1-127..S1-129)

Task: #1184 (SERHAT). Branch: `docs/2fa-cases`. Base: `claude/clever-thompson-awnwcc` @ `ae098cda`; ilk olcum `b449f2a4`.
Yalniz dokuman: bu PR `server/` ve `web/` davranisini degistirmez.
Base notu: tablo ilk `b449f2a4` uzerinde yazildi, `ae098cda` uzerinde yeniden dogrulandi. Arada
`server/app.ts` (+17 satir, stop-sale) ve `server/admin-routes.ts` degisti, `server/migrations`
58 -> 59 dosya oldu. TOTP/2FA satirlari kaymadi; yalniz login satiri `:112` -> `:113` oldu.
Ikinci kayma `83bcbe5e` (27 Kasim, #863 special-offer fiyat snapshot): `server/app.ts` basina
`app.get("/health", ...)` satiri `:102` olarak eklendi, yani `:102` ve sonrasi +1 kaydi. Bu dokumandaki
BASE satirlari guncellendi: login `:113` -> `:114`, `TOTP_ENFORCE` `:140` -> `:141`, `/ready` `:102` -> `:103`.
`server/totp-routes.ts`, `server/security.ts` ve `server/trusted-device.ts` degismedi (blob esit),
`#932` satirlari kendi PR head'ini gosterir, kaymaz.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` - §S1.12 basligi `:162`, zorunluluk ve
yontem cumlesi `:163`, kabul kriterleri `:165`, **e-posta OTP** paragrafi `:166`, **72 saat cihaz
guveni** paragrafi `:167`, test ID satiri `:168` (S1-127 e-posta OTP, S1-128 tum roller zorunlu,
S1-129 72 saat cihaz guveni).

## 0. Neye gore okunur

Kod base'de tam degil. Asagidaki PR'lar bu alanin tamamini tasiyor ve hicbiri base'e girmedi:

| Etiket | Anlami |
| --- | --- |
| `BASE` | `b449f2a4` uzerinde calisir |
| `#928` | PR #928 (`feature/otp-1-email` @ `db781b13`) gerekir: e-posta OTP ve yontem degistirme |
| `#932` | PR #932 (`feature/2fa-all-trusted-device` @ `87a28e21`) gerekir: tum roller + 72 saat cihaz |
| `#1158` | PR #1158 (`ui/claude-pc-otp-trial` @ `5f1b6018`) gerekir: ikinci adim ekrani |
| `YOK` | hicbir branch'te yok |

### 0.1 PR zinciri (dogrulandi)

- #928 base'i `claude/clever-thompson-awnwcc`, #932 base'i **`feature/otp-1-email`** (yani #932
  #928'in uzerine yigmali; `git merge-base --is-ancestor` #928 -> #932 = true).
- #1158 base'i `claude/clever-thompson-awnwcc` ve **#928'i icermiyor** (`is-ancestor` = false).
  Sonuc: e-posta OTP ekrani ile `PUT /api/auth/2fa/method` ayni anda canliya cikmazsa #1158'in
  "yontem degistir" akisi 404 alir. Siralama: **#928 -> #932**, UI #1158 en son (veya #928 uzerine
  rebase).
- #932 iki migration getiriyor: `147_trusted_devices.sql`, `148_email_otp.sql` (`148` #928'dan).
  Base'de 147/148 yok (base en yuksek: `154_platform_owner_ledger.sql`, 59 dosya).
- `GET /api/ai/...` benzeri bir `trusted-device` **list/delete rotasi yok**: #932'de
  `server/` icinde yalniz POST yollari var; `trusted_devices` tablosu okunur/silinir, ama istemciye
  acilmaz (bkz. G2).

## 1. Yontem ve zorunluluk matrisi (S1-128)

Spec `:168`: "her rol (operator, DMC, alt acente) icin 2FA zorunludur ve TOTP veya e-posta OTP ile
karsilanir; 2FA'siz giris reddedilir."

| Rol | Base `TOTP_ENFORCE=true` | #932 sonrasi | Kanit |
| --- | --- | --- | --- |
| `system_admin` | ikinci adim istenir | istenir | `BASE:server/app.ts:141`; `#932:server/app.ts:142` |
| `back_office` | ikinci adim istenir | istenir | ayni |
| `master_agency` | ikinci adim istenir | istenir | ayni |
| `sub_agency` | **istenmez** (F4 kurali) | istenir | `BASE:server/totp-routes.ts:8` rol listesi; `#932:server/totp-routes.ts:11` `required=(role)=>!!role` |
| `TOTP_ENFORCE` kapali | kimse | kimse | `BASE:server/app.ts:141` kosulu `=== "true"` |

Zorunluluk **tek bir env bayragina** bagli: `TOTP_ENFORCE`. Spec "her kullanici icin zorunludur"
diyor; kodda varsayilan deger kapali. Bu bir uyum degil, **dagitim ayari** farkidir: bayrak acikken
S1-128 saglanir, kapaliyken hicbir rol ikinci adim gormez (vaka M08).

## 2. S1-127 - e-posta OTP kurallari (12 vaka)

Sunucu sabitleri (`#932:server/email-otp-routes.ts:16-19`): `CODE_TTL_MINUTES = 10`,
`MAX_ATTEMPTS = 5`, `RESEND_WINDOW_SECONDS = 60`, `HOURLY_LIMIT = 5`.

| ID | Durum | Beklenen | Nerede | Durum |
| --- | --- | --- | --- | --- |
| E01 | `POST /api/auth/2fa/email/send` gecerli `challenge` ile | 200 `{ok:true, expiresIn:600}`, 6 haneli kod mail ile gider | `#932:server/email-otp-routes.ts:62`, `:87` (`expiresIn: CODE_TTL_SECONDS`) | #928 |
| E02 | Kod veritabaninda | yalniz SHA-256 ozeti (`email_otp_challenges.code_hash`), duz kod yok | `#932:server/email-otp-routes.ts:80-82`; tablo `148_email_otp.sql` | #928 |
| E03 | Kod log'a veya API cevabina | yazilmaz; cevap yalniz `expiresIn` dondurur | `:87` | #928 |
| E04 | 10 dakika sonra dogrulama | 401 `INVALID_OTP_CODE` (suresi gecmis kod) | `#932:server/email-otp-routes.ts:91` + TTL `:16` | #928 |
| E05 | Ayni kodu ikinci kez kullanma | 401; kod `used_at` ile tek kullanimlik | `:91-113` (`UPDATE ... WHERE used_at IS NULL`) | #928 |
| E06 | Yeni kod isteme, 60 sn icinde | 429 `OTP_RESEND_TOO_SOON` | `:70-71` (`email_otp_send_claims` upsert) | #928 |
| E07 | Bir saatte 6. kod istegi | 429 `OTP_HOURLY_LIMIT` | `:73-76` | #928 |
| E08 | 5 yanlis denemeden sonra dogru kod | 401/429 - limit sonrasi dogru kod da reddedilir | `:97-100` (`c.attempts >= MAX_ATTEMPTS`), `:138-141` | #928 |
| E09 | Yeni kod istendi, eski kod hala elimde | eski kod gecersiz (yalniz en yeni mail kullanilir) | `:78-79` (`SET used_at=now() WHERE used_at IS NULL`) | #928 |
| E10 | Kullanicinin `users.language` = tr/ar/ru | mail o dilde; AR govdesi `dir=rtl`; bilinmeyen dil -> EN | `#932:server/mail/templates.ts:50-66`; `users.language` `BASE:server/migrations/061_user_language.sql:2` | #928 |
| E11 | Iki esanli `send` istegi | ikisi de limiti gecmez; biri 200, digeri 429 | `:62-71` (upsert kilidi, yarida commit) | #928 |
| E12 | Baska tenant kullanicisinin kodu | kullanilamaz; kod log'a dusmez | `148_email_otp.sql` + `:75` (kullaniciya gore filtre) | #928 |

**G1 - spec ile kod celisiyor.** Spec `:166` "DMC kullanicisi icin DMC'nin kendi posta ayari
kullanilir (S1.21 kuraliyla)" diyor. Kod tam tersini yapiyor:
`enqueueMail(db, { tenantId: null, ... })` ve yorumu "Platform auth mail: it must never depend on a
DMC's mail settings being configured" (`#932:server/email-otp-routes.ts:84-85`). Karar teknik
liderin: ya spec cumlesi duzeltilir, ya kod DMC SMTP'sine baglanir. Bu vaka tablosunda **FAIL**
degil, **celiski** olarak isaretlendi (E10 alt maddesi).

**G6 - varsayilan yontem spec'e uymuyor.** Spec: "yontem secmemis kullanici ilk girisinde
varsayilan olarak **e-posta OTP** ile dogrulanir". Kod: `148_email_otp.sql:3`
`second_factor text NOT NULL DEFAULT 'totp'`, yani varsayilan **TOTP**. Bu, mail sunucusu hazir
olmayan bir DMC kullanicisini "authenticator kur" ekranina dusurur. Duzeltme tek satir: default
`'email'` veya `NULL` + giris ekraninda secim.

## 3. S1-128 - tum roller, iki yontem (8 vaka)

| ID | Durum | Beklenen | Nerede | Durum |
| --- | --- | --- | --- | --- |
| M01 | `sub_agency` sifre ile giris, 2FA yok | 200 `{twoFactorRequired:true}`; **token ve oturum cerezi yok** | `#932:server/app.ts:142-147`; test `S1-128a` `tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts:86` | #932 |
| M02 | `sub_agency` TOTP enrol + verify, sonra tekrar giris | ilk giris yine ikinci adim ister (cihaz guveni yoksa) | test `S1-128b` `:97` | #932 |
| M03 | dort rol de (`system_admin`, `back_office`, `master_agency`, `sub_agency`) | hepsi `twoFactorRequired:true`, hicbirinde `token` yok | test `S1-128c` `:109` | #932 |
| M04 | DMC admin e-posta OTP ile | TOTP yerine mail kodu; dogrulama oturum acar | test `S1-128` `tests/server/email-otp.integration.test.ts:176` | #928 |
| M05 | `PUT /api/auth/2fa/method` mevcut 2FA ile | 200 `{ok:true, secondFactor}`; yontem degisir | `#932:server/email-otp-routes.ts:118`, `:151-153` | #928 |
| M06 | Yontem degistirme, kod yok/yanlis | 401 `INVALID_2FA_CODE`; degisiklik olmaz | `:121-123`, `:143-145` | #928 |
| M07 | Yontem degistirme, 5 yanlis sonrasi | 429 `TOO_MANY_2FA_ATTEMPTS`, dogru kodla da reddedilir | `:125-127`; test `:203` | #928 |
| M08 | `TOTP_ENFORCE` kapali | ikinci adim istenmez; S1-128 saglanmaz | `BASE:server/app.ts:141`; test `f4-totp` "enforcement OFF" `tests/server/f4-totp.integration.test.ts:37` | BASE |

Kanit: `#1158` ekrani `methods` dizisini sunucudan alir (`web/app.js:885`
`runSecondStep({...challenge})`), yani hangi yontemin aktif oldugunu UI tahmin etmez.

## 4. S1-129 - 72 saat cihaz guveni (20 vaka)

Model (`#932:server/trusted-device.ts`): imzali `HttpOnly` cerez (`:13` `Path=/; HttpOnly;
SameSite=Strict` + HTTPS'te `Secure`), token sunucuda yalniz SHA-256 ozeti olarak
(`147_trusted_devices.sql:2-7`, `device_hash` birincil anahtar), omur
`TRUSTED_DEVICE_TTL_SECONDS = 72*60*60` (`:9`), cerez yukunde `{u:userId, v:token_version, n:nonce}`.

| ID | Durum | Beklenen | Nerede | Durum |
| --- | --- | --- | --- | --- |
| T01 | `verify` basarili | 72 saatlik `HttpOnly`/`SameSite=Strict` cihaz cerezi; DB'de yalniz hash | `#932:server/totp-routes.ts:41`; `trusted-device.ts:16-23`; test `S1-129a` `:123` | #932 |
| T02 | Ayni tarayici, 72 saat icinde yeni giris | ikinci adim istenmez, oturum acilir | `#932:server/app.ts:143-150`; test `S1-129b` `:152` | #932 |
| T03 | Guvenli cihaz kullanildi | denetim kaydi `auth.trusted_device_used` | `#932:server/app.ts:149` | #932 |
| T04 | 72 saat gecti | yeniden ikinci adim; DB satiri suresi gecmis sayilir | `trusted-device.ts:42` (`expires_at>now()`); test `S1-129c` `:165` | #932 |
| T05 | Cerez kurcalanmis / imza yanlis | ikinci adim istenir; hata yok, sessiz red | `trusted-device.ts:36-38` (`timingSafeEqual`); test `S1-129d` `:175` | #932 |
| T06 | Cerez baska kullaniciya kopyalanmis | istenmez degil: ikinci adim istenir (`parsed.u !== user.id`) | `trusted-device.ts:41`; test `S1-129l` `:280` | #932 |
| T07 | Sifre degistirme | tum cihaz guvenleri iptal | `#932:server/app.ts:189` (`revokeTrustedDevices(db, ...)`); test `S1-129e` `:185` | #932 |
| T08 | `POST /api/auth/logout` | cihaz guveni de iptal | `#932:server/app.ts:163`; test `S1-129f` `:198` | #932 |
| T09 | Admin sifre sifirlama | cihaz guvenleri iptal | `#932:server/password-reset-routes.ts:23`; test `S1-129g` `:209` | #932 |
| T10 | 2FA yontemi degistirme | iptal; yontem degisikligi + iptal **ayni transaction** | `#932:server/email-otp-routes.ts:147-152`; test `S1-129h` `:222` | #932 |
| T11 | E-posta OTP ile verify | o da cihaz guveni verir | `#932:server/email-otp-routes.ts:147` bolgesi + `issueTrustedDevice` importu `:7`; test `S1-129i` `:236` | #932 |
| T12 | Kullanici pasiflestirildi | cihaz guvenleri iptal | `#932:server/admin-routes.ts:1052` (`if (!b.active) revokeTrustedDevices`); test `S1-129k` `:253` | #932 |
| T13 | Acente askiya alindi | acentenin tum kullanicilarinin cihaz guvenleri iptal | `#932:server/admin-routes.ts:976` (`revokeAgencyTrustedDevices`); test `S1-129k` `:253` | #932 |
| T14 | Admin `POST /api/admin/users/:id/2fa/disable` | cihaz guveni iptal + `token_version` artar | `#932:server/totp-routes.ts:66`; test `S1-129m` `:291` | #932 |
| T15 | `token_version` degisti (baska oturum iptali) | cerez gecersiz (`parsed.v !== user.token_version`) | `trusted-device.ts:41` | #932 |
| T16 | Cihaz token'i log'a / cevap govdesine | yazilmaz | `trusted-device.ts:16-23` (yalniz `device_hash`); test `S1-129j` `:306` | #932 |
| T17 | 72 saat icinde hareketsizlik 1 saat | oturum yine kapanir: cihaz guveni **idle kuralini kaldirmaz** | Idle `BASE:server/security.ts:5` `IDLE_TTL_SECONDS = 3600`; cihaz yolu yalniz ikinci adimi atlar, `BASE:server/app.ts:114` login + `security.ts:43` oturum omru | BASE |
| T18 | Ayni cihaz, farkli tarayici profili | yeni cihaz sayilir, ikinci adim istenir (cerez yok) | `trusted-device.ts:26-31` (cerez arama) | #932 |
| T19 | Kullanici guvenilen cihazlari gorur | **YOK** - liste rotasi yok | `#932:server/` icinde `trusted_devices` icin GET/DELETE rota yok | YOK |
| T20 | Kullanici bir cihazi kaldirir | **YOK** - silme rotasi yok; yalniz toplu iptal fonksiyonlari var | `trusted-device.ts:46` `revokeTrustedDevices`, `:51` `revokeAgencyTrustedDevices` (rota cagirmiyor) | YOK |

### 4.1 Uc gercek bosluk (S1-129)

- **G2 - "Hesap -> Guvenlik ekraninda guvenilen cihazlari gorur ve kaldirabilir"** (spec `:167`)
  karsilanmiyor. Ne rota var (T19) ne `web/` ekrani var: `#932`, `#1158` ve base'de
  `web/` icinde `trusted`/`device` kelimesi gecen bir hesap ekrani yok.
- **G3 - "Guven verme ve kaldirma audit'e yazilir"** (spec `:167`) yarim: yalniz *kullanma*
  (`auth.trusted_device_used`, `#932:server/app.ts:149`) yaziliyor. `issueTrustedDevice`
  (`trusted-device.ts:16`) ve `revokeTrustedDevices` (`:46`) denetim kaydi uretmiyor.
- **G4 - "yontem degisikligi ve dogrulamalar audit'e yazilir"** saglanmis:
  `auth.2fa_method_changed` (`#932:server/email-otp-routes.ts:151`), `auth.otp_sent` / `:113`
  `auth.otp_verified` / `auth.otp_failed`, `auth.2fa_enrolled`/`_disabled`. Bu madde kapali.

## 5. Ekran (UI) vaka notlari - #1158

| ID | Durum | Beklenen | Nerede |
| --- | --- | --- | --- |
| U01 | Icinde 2FA olan kullanici sifre ile girer | ekran 6 kutu kod alani gosterir, sifre tekrar istenmez | `#1158:web/app.js:885`, `web/second-factor.js:46` |
| U02 | `enrolRequired:true` | QR + elle girilebilir secret | `#1158:web/second-factor.js:46-70`, `web/vendor/qrcode-generator.js` |
| U03 | `methods` e-posta iceriyor | "E-posta kodu gonder" secenegi gorunur | `second-factor.js:48` (`methods.includes("email")`) |
| U04 | Hata `INVALID_OTP_CODE` | ceviri anahtari var: "Kod yanlis veya suresi doldu" | `#1158:web/i18n.js:330` (en), TR/AR/RU ayni dosyada |
| U05 | Hata `OTP_RESEND_TOO_SOON` / `OTP_HOURLY_LIMIT` | ceviri anahtarlari var | `#1158:web/i18n.js:331-332` |
| U06 | Yontem degistirme ekrani | **YOK**: `PUT /api/auth/2fa/method` icin `web/` cagrisi yok | `#1158` + `#932` `web/` grep = 0 |
| U07 | Guvenilen cihaz listesi | **YOK** (T19/G2) | - |

`otp.error.generic` (`#1158:web/i18n.js:314`) bilinmeyen sunucu kodlari icin yedek; `INVALID_2FA_CODE`
gibi base kodlari da eslenmis (`:315-320`).

## 6. Ozet

| Sinif | Adet | Not |
| --- | --- | --- |
| Base'de gecer | 2 | M08 (zorunluluk kapali), T17 (idle 1 saat) |
| #928 ile gecer | 12 (E01-E12) + M04-M07 | e-posta OTP ve yontem degistirme |
| #932 ile gecer | M01-M03 + T01-T16, T18 | tum roller, 72 saat cihaz |
| YOK | T19, T20, U06, U07 | ekran/rota eksik |
| Celiski (karar gerekir) | 2 | G1 (DMC SMTP'si), G6 (varsayilan yontem `totp`) |

Saglanan spec maddeleri: S1-127 tam (10 dk, tek kullanim, 5 deneme, gonderim siniri, yalniz hash),
S1-128 tam **yalniz `TOTP_ENFORCE=true` ve #932 ile**, S1-129 sunucu tarafi tam sayilir - cihaz
listesi/kaldirma (G2) ve guven audit'i (G3) haric.

## 7. Kanit tablosu

| Iddia | Kanit |
| --- | --- |
| Zorunluluk 3 rolde, base | `BASE:server/app.ts:141`; `BASE:server/totp-routes.ts:8` |
| Zorunluluk tum roller, #932 | `#932:server/app.ts:142`; `#932:server/totp-routes.ts:11` |
| Cihaz guveni ikinci adimi atlar | `#932:server/app.ts:143-150` |
| 72 saat sabiti | `#932:server/trusted-device.ts:9` |
| Cerez ozellikleri | `#932:server/trusted-device.ts:13`, `:23` |
| Yalniz hash saklanir | `#932:server/migrations/147_trusted_devices.sql:2-7` |
| Iptal noktalari | `#932:server/app.ts:163`, `:189`; `password-reset-routes.ts:23`; `admin-routes.ts:976`, `:1052`; `totp-routes.ts:66`; `email-otp-routes.ts:147` |
| E-posta OTP sabitleri | `#932:server/email-otp-routes.ts:16-19` |
| Mail dili ve RTL | `#932:server/mail/templates.ts:50-66` |
| Varsayilan yontem `totp` | `#932:server/migrations/148_email_otp.sql:3` |
| Idle 1 saat | `BASE:server/security.ts:5` |
| Testler | `#932:tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts` (S1-128a-c, S1-129a-m), `#932:tests/server/email-otp.integration.test.ts` (14 test), `BASE:tests/server/f4-totp.integration.test.ts` (6 test), `#1158:tests/e2e/otp-trial.e2e.mjs` |

Onceki dokumanla iliski: `docs/analysis/OTP_TRIAL_RUNBOOK.md` (PR #1151, acik) tek seferlik staging
denemesini anlatir ve orada zorunluluk "3 rol" olarak yazilmistir; o dokuman base `a924b722`
uzerinde olculdu ve **sub_agency** icin "uygulanmaz" der. Bu dokuman S1-128'in sahibi karariyla
**tum roller** oldugunu ve bunun yalniz #932 ile saglandigini kaydeder. Ikisi celismiyor: runbook
bugunku base davranisini, bu tablo spec'in hedefini anlatir.

## 8. #1147 runbook ile karsilastirma (adim 3)

`docs/analysis/OTP_TRIAL_RUNBOOK.md` (PR #1151 @ `1d184b65`, base `a924b722`) sahibin staging'de
yapacagi tek seferlik denemeyi anlatir. Iki dokuman celismiyor: runbook **bugunku base davranisini**,
bu tablo **spec'in hedefini** yazar. Ama runbook S1-127/S1-129'un yalniz bir bolumunu kapsiyor.

| # | Runbook ne diyor | Vaka tablosu ne diyor | Bosluk |
| --- | --- | --- | --- |
| R1 | Zorunluluk "3 rol"; on kontrol: `sub_agency` girisinde `twoFactorRequired` **donmemeli** | S1-128: dort rol de ikinci adim ister (`#932`) | Runbook'un on kontrolu #932 merge oldugu gun yanlis alarm verir; kosul eklenmeli: "yalniz #932 oncesi base" |
| R2 | Yalniz TOTP akisi (QR, 6 hane, kurtarma kodu) | S1-127: e-posta OTP de zorunlu ikinci yontem | Runbook'ta e-posta OTP adimi yok; E01-E12'nin hicbiri denenmiyor |
| R3 | "Ikinci giris" bolumu kodu yeniden ister | S1-129: 72 saat icinde ayni cihazda ikinci adim istenmez | Runbook 72 saat cihaz guvenini hic denemiyor (T01-T04) |
| R4 | Hata tablosu: `INVALID_2FA_CODE`, `TOO_MANY_2FA_ATTEMPTS`, `INVALID_2FA_CHALLENGE`, `INVALID_RECOVERY_CODE`, `2FA_NOT_ENABLED` | Ek olarak `INVALID_OTP_CODE`, `OTP_RESEND_TOO_SOON`, `OTP_HOURLY_LIMIT`; yontem degisikliginde de `TOO_MANY_2FA_ATTEMPTS` | Runbook'un hata tablosunda e-posta OTP ve yontem degistirme kodlari yok |
| R5 | Denetim: `auth.2fa_enrol_started`, `auth.2fa_enabled`, `auth.login` | Ayrica `auth.trusted_device_used`; verme/kaldirma audit'e **yazmiyor** (G3) | Runbook audit listesi eksik ve G3'u "beklenen" gibi gostermemeli |
| R6 | Satir referanslari base `a924b722`: login `server/app.ts:112`, kapi `:139-141` | Bu tablo base `ae098cda` uzerinde: login `:113`, kapi `:140-142` | Iki dokuman farkli stamp tasiyor; runbook bir sonraki duzenlemesinde hizalanmali |

Sonuc: sahip denemeyi #928 + #932 merge olduktan sonra yaparsa runbook tek basina yetmez; E01-E12 ve
T01-T16 satirlari deneme listesine eklenmelidir. Deneme bugunku base'de yapilirsa runbook yeterli,
ama S1-127 (e-posta OTP) ve S1-129 (72 saat cihaz) kapsanmamis kalir - bu iki madde V1 kabulunde
test ID'si olan zorunlu maddelerdir.
