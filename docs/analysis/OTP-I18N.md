# OTP-I18N - TR / EN / AR / RU strings for the login second step, 2FA settings and the e-mail OTP mail

**Task:** #900 (SERHAT lane, docs only). **Branch:** `docs/otp-i18n`.
**Base:** `claude/clever-thompson-awnwcc` @ `40e3fecb` (2026-11-26).
**Feeds:** Claude-PC #891 UI-OTP-1 (login second step + 2FA settings screens), Jarvis-L2 #890 OTP-1
(the OTP mail text and its API contract, PR #928).

**Spec:** S1.12 security, privacy and production, in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
on base `40e3fecb`:

| line | clause | what it fixes |
| --- | --- | --- |
| 162 | S1.12 heading | security, privacy, production |
| 168 | S1-122 | TOTP as the second factor |
| 168 | S1-127 | e-mail OTP: 10 minutes, single use, 5 attempts, resend limit, code stored only as a hash |
| 168 | S1-128 | 2FA is mandatory for **every** role (operator, DMC, sub-agency), met by TOTP **or** e-mail OTP; a login without 2FA is refused |
| 168 | S1-129 | after the second step the same device is not asked for 72 hours; the step returns at 72 hours, on password or method change, on logout everywhere, on admin reset and on suspension; trust never moves to another device or user; method changes and verifications are written to the audit log |

**Scope:** a key table only. This PR does not touch `web/i18n.js`, `server/` or any spec file;
Claude-PC adds the keys with the screens and Jarvis-L2 keeps the mail text on the server.

---

## 1. What exists today (checked at `40e3fecb`)

### 1.1 Dictionary

`web/i18n.js` has **285 keys in each of en / tr / ar / ru** and the four key sets are identical.
`export const dictionaries` is at `:2`; `t()` at `:1140`; `setLanguage()` at `:1103`.

The only login family is `login.*`, 6 keys, which belong to the **password** step:

| key | EN value |
| --- | --- |
| `login.eyebrow` | SECURE B2B ACCESS |
| `login.title` | Partner sign in |
| `login.subtitle` | BED4BOOK hotel wholesale platform |
| `login.email` | Email |
| `login.password` | Password |
| `login.submit` | Sign in |

**There is no `otp.*`, `totp.*`, `2fa.*` or `trustedDevice*` key anywhere.** A grep over the whole
dictionary returns 0 matches for `otp`, `totp` and `2fa`, so every row in this document is a new key.

Generic keys that already exist and must **not** be duplicated:

- `ai.close` (Close)
- `booking.notes.cancel` (Cancel)
- `dmc.subagencies.save` (Save)
- `dmcContract.retry` (Try again)
- `globalSearch.loading` (Searching...), `globalSearch.error` (Search failed. Try again.)
- `login.email` (Email) - reuse for the "code was sent to" line, do not add `otp.email`

### 1.2 Web UI

`web/` has **no second-step screen at all** at this base. `git grep -iE "totp|2fa|secondFactor|challenge"
-- 'web/*.js' 'web/index.html'` returns 0 hits. `web/index.html:4` carries the password form only
(`#loginForm`, `data-testid=login-email|login-password|login-submit`), and `web/app.js:869` submits it
straight to `signIn()` and then to `showAuthenticatedApp()`.

So the whole `otp.*` and `otp.setup.*` families below are new screens, not a re-labelling.

### 1.3 Server

| piece | state at base / on the PR | reference |
| --- | --- | --- |
| 2FA gate on login | base: `server/app.ts:139`, only when `TOTP_ENFORCE === "true"` **and** the role is in `system_admin`, `back_office`, `master_agency` | `:141` returns `{ twoFactorRequired, enrolRequired, challenge }` |
| TOTP challenge, enrol, verify, recover | base | `server/totp-routes.ts` (`totpRouter` `:7`, `totp()` `:15`, `issueTotpChallenge` `:20`) |
| TOTP tables, lockout | base | `server/migrations/072_totp_2fa.sql` (`totp_attempts`) |
| e-mail OTP send / verify / method / challenge | **PR #928** (`feature/otp-1-email`), not on base | `server/email-otp-routes.ts:60,89,115,147` |
| e-mail OTP tables | **PR #928** | `server/migrations/148_email_otp.sql` (`email_otp_challenges`, `email_otp_send_claims`, `users.second_factor`) |
| OTP mail text | **PR #928** | `server/mail/templates.ts:48-67` (`OTP_COPY` at `:50`, `emailOtpCode()` at `:61`) |
| trusted device (S1-129) | **not implemented anywhere** | 0 hits for `trusted_dev`, `trusted_device`, `device_fingerprint` in `server/` on base and on PR #928 |

Two consequences for the copy:

1. **The 72-hour trusted-device block is a screen without a backend.** `otp.trust.*` and
   `otp.setup.devices.*` are written now so the screen can be built, but nothing stores the trust
   until a migration and a route exist. Say "72 hours" in the copy only when the backend ships;
   until then the hint must not promise a behaviour the server does not have.
2. **S1-128 says every role; base gates three roles.** `server/app.ts:139` lists `system_admin`,
   `back_office`, `master_agency` and leaves `sub_agency` out, so a sub-agency login at base skips
   the second step. That is a server gap for #890, not a copy gap, but the forced-setup screen
   (`otp.forced.*`) must not be shown to a role the server does not challenge.

### 1.4 Error codes the screens must be able to show

Read from the two route files, never invented:

| code | HTTP | source |
| --- | --- | --- |
| `INVALID_2FA_CHALLENGE` | 401 | `totp-routes.ts:19` `pending()`, `email-otp-routes.ts:30` |
| `INVALID_2FA_CODE` | 401 | `totp-routes.ts:32`, `email-otp-routes.ts:120,137` |
| `TOO_MANY_2FA_ATTEMPTS` | 429 | `totp-routes.ts:23` `throttle()`, `email-otp-routes.ts:124` (5 wrong in 15 min) |
| `INVALID_RECOVERY_CODE` | 401 | `totp-routes.ts:51` |
| `2FA_NOT_ENABLED` | 409 | `totp-routes.ts:39`, `email-otp-routes.ts:139` |
| `2FA_ALREADY_ENABLED` | 409 | `totp-routes.ts:31` |
| `INVALID_OTP_CODE` | 401 | `email-otp-routes.ts:98,103` |
| `OTP_RESEND_TOO_SOON` | 429 | `email-otp-routes.ts:70` (60 s window) |
| `OTP_HOURLY_LIMIT` | 429 | `email-otp-routes.ts:74` (5 per hour) |
| `INVALID_2FA_METHOD` | 400 | `email-otp-routes.ts:118` |

`#819 ERRTEXT-I18N` (PR #823) owns the shared error catalogue. The rows in section 4 below match its
tone; when both land, use the ERRTEXT wording for a code and delete the duplicate row here.

---

## 2. Proposal rules

1. **Two named families.** `otp.*` for the login second step, `otp.setup.*` for the 2FA settings screen.
   The mail keeps its own prefix `otp.mail.*` so a reader can see immediately that it is server text.
2. **Flat keys.** `t()` (`web/i18n.js:1140`) is a flat map read with an English fallback; a nested
   object would fall back silently. Keep the dotted prefix in the key name.
3. **No interpolation helper.** `t()` does not substitute `{email}`, `{seconds}` or `{n}`. Every row
   below that carries a placeholder needs either a caller-side replace or a new `fmt(key, vars)`.
   The rows are written so a plain concatenation still reads correctly, but the placeholder is named
   in the key text on purpose: it tells Claude-PC which values the screen must supply.
4. **No live plural counts.** Where a count appears (`otp.setup.recovery.left`), the RU value uses the
   genitive plural, which is right for a fixed set and for 5+ / 11-14. A live counter needs the
   three-form helper; until then the screen should show the number and the fixed word.
5. **Arabic.** `setLanguage()` (`:1103`) already sets `dir="rtl"` and `lang`. The AR column is Arabic
   script, not transliteration. Latin tokens (`BED4BOOK`, `TOTP`, `OTP`, `QR`, `2FA`) stay Latin
   inside AR and RU strings; the numerals in the AR column are written as Arabic-Indic digits only
   where they read as prose ("٧٢ ساعة"), and as Latin digits inside a placeholder.
6. **Turkish screen names stay Turkish** in the AR and RU columns where they name a real screen the
   user will see, as in #817 and #825. This table has no such name: the second step is a new screen,
   so all four columns are translated.
7. **No English in the TR, AR or RU column.** The only allowed exception is a Latin product or
   protocol token from point 5.

---

## 3. Table A - login second step, `otp.*` (UI-OTP-1, #891)

Legend: **NEW** = add the key; **reuse X** = use the existing key and add nothing.

### 3.1 Screen frame

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `otp.title` | İki adımlı doğrulama | Two-step verification | التحقق بخطوتين | Двухэтапная проверка | NEW |
| screen | `otp.subtitle` | Hesabınızı korumak için ikinci adımı tamamlayın | Complete the second step to protect your account | أكمل الخطوة الثانية لحماية حسابك | Завершите второй шаг для защиты аккаунта | NEW |
| screen | `otp.account` | Giriş yapılan hesap | Signing in as | تسجيل الدخول باسم | Вход выполняется как | NEW |
| screen | `otp.back` | Şifre adımına dön | Back to the password step | العودة إلى خطوة كلمة المرور | Вернуться к шагу пароля | NEW |
| screen | `otp.success` | Giriş tamamlandı | You are signed in | تم تسجيل الدخول | Вход выполнен | NEW |

### 3.2 Method choice

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| method | `otp.method.title` | Doğrulama yöntemi | Verification method | طريقة التحقق | Способ проверки | NEW |
| method | `otp.method.totp` | Kimlik doğrulama uygulaması | Authenticator app | تطبيق المصادقة | Приложение-аутентификатор | NEW |
| method | `otp.method.totp.hint` | Uygulamadaki 6 haneli kodu girin | Enter the 6-digit code from your app | أدخل الرمز المكوّن من 6 أرقام من التطبيق | Введите 6-значный код из приложения | NEW |
| method | `otp.method.email` | E-posta kodu | E-mail code | رمز عبر البريد الإلكتروني | Код по эл. почте | NEW |
| method | `otp.method.email.hint` | Kod {email} adresine gönderilir | The code is sent to {email} | يُرسَل الرمز إلى {email} | Код отправляется на {email} | NEW |
| method | `login.email` | E-posta | Email | البريد الإلكتروني | Эл. почта | reuse (exists) |
| method | `otp.switchToEmail` | E-posta kodu ile devam et | Continue with an e-mail code | المتابعة برمز عبر البريد الإلكتروني | Продолжить с кодом по эл. почте | NEW |
| method | `otp.switchToTotp` | Uygulama kodu ile devam et | Continue with an app code | المتابعة برمز التطبيق | Продолжить с кодом приложения | NEW |

### 3.3 Code entry

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| entry | `otp.code.label` | Doğrulama kodu | Verification code | رمز التحقق | Код подтверждения | NEW |
| entry | `otp.code.placeholder` | 6 haneli kod | 6-digit code | رمز من 6 أرقام | 6-значный код | NEW |
| entry | `otp.code.hint` | Kod 6 hanelidir | The code has 6 digits | يتكوّن الرمز من 6 أرقام | Код состоит из 6 цифр | NEW |
| entry | `otp.code.expires` | Kod 10 dakika geçerlidir | The code is valid for 10 minutes | الرمز صالح لمدة 10 دقائق | Код действует 10 минут | NEW |
| entry | `otp.verify` | Doğrula | Verify | تحقق | Подтвердить | NEW |
| entry | `otp.send` | Kod gönder | Send code | إرسال الرمز | Отправить код | NEW |
| entry | `otp.resend` | Kodu yeniden gönder | Resend code | إعادة إرسال الرمز | Отправить код повторно | NEW |
| entry | `otp.resend.wait` | Yeniden göndermek için {seconds} saniye bekleyin | Wait {seconds} seconds to resend | انتظر {seconds} ثانية لإعادة الإرسال | Подождите {seconds} с до повторной отправки | NEW |
| entry | `otp.sent` | Kod e-posta ile gönderildi | The code was sent by e-mail | تم إرسال الرمز بالبريد الإلكتروني | Код отправлен по эл. почте | NEW |
| entry | `otp.sent.again` | Yeni kod gönderildi; önceki kod geçersiz | A new code was sent; the earlier code no longer works | تم إرسال رمز جديد؛ الرمز السابق لم يعد صالحًا | Отправлен новый код; прежний больше не действует | NEW |

The last row matters for behaviour: `email-otp-routes.ts:76` marks every earlier unused challenge as
used before it inserts a new one, so a resend really does invalidate the previous mail.

### 3.4 Trusted device - 72 hours (S1-129)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| trust | `otp.trust.label` | Bu cihaza 72 saat güven | Trust this device for 72 hours | الوثوق بهذا الجهاز لمدة 72 ساعة | Доверять этому устройству 72 часа | NEW |
| trust | `otp.trust.hint` | Aynı cihazda 72 saat ikinci adım istenmez | No second step is asked on this device for 72 hours | لن تُطلب الخطوة الثانية على هذا الجهاز خلال 72 ساعة | Второй шаг не запрашивается на этом устройстве 72 часа | NEW |
| trust | `otp.trust.limit` | Güven başka cihaza veya kullanıcıya geçmez | Trust does not move to another device or user | لا تنتقل الثقة إلى جهاز أو مستخدم آخر | Доверие не переносится на другое устройство или пользователя | NEW |
| trust | `otp.trust.again` | Güven süresi doldu; ikinci adım yeniden istendi | The trust period ended; the second step is asked again | انتهت مدة الثقة؛ طُلبت الخطوة الثانية مجددًا | Срок доверия истёк; второй шаг запрошен снова | NEW |

Per section 1.3 these four rows describe S1-129, which has no backend yet. Ship the copy with the
backend, not before.

### 3.5 Recovery code and forced setup

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| recovery | `otp.recovery.title` | Kurtarma kodu | Recovery code | رمز الاسترداد | Код восстановления | NEW |
| recovery | `otp.recovery.use` | Kurtarma kodunu kullan | Use a recovery code | استخدم رمز الاسترداد | Использовать код восстановления | NEW |
| recovery | `otp.recovery.hint` | Her kod yalnız bir kez kullanılır | Each code works only once | كل رمز يُستخدم مرة واحدة فقط | Каждый код используется только один раз | NEW |
| forced | `otp.forced.title` | İki adımlı doğrulama zorunlu | Two-step verification is required | التحقق بخطوتين إلزامي | Двухэтапная проверка обязательна | NEW |
| forced | `otp.forced.body` | Her kullanıcı için 2FA zorunludur; kurulumu tamamlayın | 2FA is mandatory for every user; finish the setup | التحقق بخطوتين إلزامي لكل مستخدم؛ أكمل الإعداد | 2FA обязательна для каждого пользователя; завершите настройку | NEW |
| forced | `otp.forced.reason` | 2FA'sız giriş reddedilir | A login without 2FA is refused | يُرفض تسجيل الدخول بدون التحقق بخطوتين | Вход без 2FA отклоняется | NEW |

### 3.6 Errors

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| error | `otp.error.invalidCode` | Kod geçersiz veya süresi dolmuş | The code is invalid or has expired | الرمز غير صالح أو منتهي الصلاحية | Код неверный или истёк | NEW |
| error | `otp.error.tooMany` | Çok fazla hatalı deneme; yeni kod isteyin | Too many wrong attempts; request a new code | محاولات خاطئة كثيرة؛ اطلب رمزًا جديدًا | Слишком много неверных попыток; запросите новый код | NEW |
| error | `otp.error.resendTooSoon` | Yeni kod için henüz erken | Too soon to send a new code | لا يمكن إرسال رمز جديد الآن | Новый код можно отправить позже | NEW |
| error | `otp.error.hourlyLimit` | Saatlik kod sınırına ulaşıldı; daha sonra deneyin | Hourly code limit reached; try later | تم بلوغ الحد الساعي للرموز؛ حاول لاحقًا | Достигнут часовой лимит кодов; попробуйте позже | NEW |
| error | `otp.error.challengeExpired` | Oturum adımının süresi doldu; tekrar giriş yapın | The sign-in step expired; sign in again | انتهت مهلة خطوة الدخول؛ سجّل الدخول مرة أخرى | Время шага входа истекло; войдите снова | NEW |
| error | `otp.error.notEnabled` | Bu yöntem etkin değil | This method is not enabled | هذه الطريقة غير مُفعّلة | Этот способ не включён | NEW |
| error | `otp.error.alreadyEnabled` | 2FA bu hesapta zaten etkin | 2FA is already on for this account | التحقق بخطوتين مُفعّل بالفعل لهذا الحساب | 2FA уже включена для этого аккаунта | NEW |
| error | `otp.error.invalidRecovery` | Kurtarma kodu geçersiz | The recovery code is invalid | رمز الاسترداد غير صالح | Код восстановления неверный | NEW |
| error | `otp.error.invalidMethod` | Geçersiz doğrulama yöntemi | Invalid verification method | طريقة تحقق غير صالحة | Неверный способ проверки | NEW |
| error | `otp.error.network` | Bağlantı hatası; tekrar deneyin | Connection failed; try again | فشل الاتصال؛ حاول مرة أخرى | Ошибка соединения; повторите попытку | NEW |

---

## 4. Table B - 2FA settings screen, `otp.setup.*` (UI-OTP-1, #891)

### 4.1 Screen and status

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| screen | `otp.setup.title` | İki adımlı doğrulama ayarları | Two-step verification settings | إعدادات التحقق بخطوتين | Настройки двухэтапной проверки | NEW |
| screen | `otp.setup.status` | Durum | Status | الحالة | Состояние | NEW |
| screen | `otp.setup.status.on` | Açık | On | مُفعّل | Включено | NEW |
| screen | `otp.setup.status.off` | Kapalı | Off | غير مُفعّل | Выключено | NEW |
| screen | `otp.setup.status.required` | Zorunlu | Required | إلزامي | Обязательно | NEW |
| screen | `otp.setup.saved` | Ayar kaydedildi | Setting saved | تم حفظ الإعداد | Настройка сохранена | NEW |

### 4.2 Authenticator app setup

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| totp | `otp.setup.totp.title` | Kimlik doğrulama uygulaması | Authenticator app | تطبيق المصادقة | Приложение-аутентификатор | NEW |
| totp | `otp.setup.totp.start` | Kurulumu başlat | Start setup | بدء الإعداد | Начать настройку | NEW |
| totp | `otp.setup.totp.qr` | QR kodu okutun | Scan the QR code | امسح رمز QR | Отсканируйте QR-код | NEW |
| totp | `otp.setup.totp.manual` | QR okutamıyorsanız bu anahtarı girin | If you cannot scan, enter this key | إذا تعذّر المسح، أدخل هذا المفتاح | Если не удаётся отсканировать, введите этот ключ | NEW |
| totp | `otp.setup.totp.key` | Gizli anahtar | Secret key | المفتاح السرّي | Секретный ключ | NEW |
| totp | `otp.setup.totp.confirm` | Uygulamadaki kodu girin ve etkinleştirin | Enter the app code to enable | أدخل رمز التطبيق للتفعيل | Введите код из приложения для включения | NEW |
| totp | `otp.setup.totp.enabled` | Uygulama ile 2FA etkin | 2FA with the app is on | التحقق بخطوتين عبر التطبيق مُفعّل | 2FA через приложение включена | NEW |
| totp | `otp.setup.totp.hint` | Uygulama 30 saniyede yeni kod üretir | The app makes a new code every 30 seconds | يُنشئ التطبيق رمزًا جديدًا كل 30 ثانية | Приложение создаёт новый код каждые 30 секунд | NEW |

The 30-second period is real: `server/totp-routes.ts:15` uses `step = now / 30000`.

### 4.3 Method switch

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| switch | `otp.setup.switchToEmail` | E-posta koduna geç | Switch to e-mail code | التبديل إلى رمز البريد | Перейти на код по эл. почте | NEW |
| switch | `otp.setup.switchToTotp` | Uygulama koduna geç | Switch to app code | التبديل إلى رمز التطبيق | Перейти на код приложения | NEW |
| switch | `otp.setup.switch.hint` | Yöntem değişikliği taze kod ister ve audit'e yazılır | A method change needs a fresh code and is written to the audit log | تغيير الطريقة يتطلب رمزًا جديدًا ويُسجَّل في سجل التدقيق | Смена способа требует свежего кода и пишется в журнал аудита | NEW |
| switch | `otp.setup.switched` | Doğrulama yöntemi güncellendi | Verification method updated | تم تحديث طريقة التحقق | Способ проверки обновлён | NEW |

`email-otp-routes.ts:115` is the source: `PUT /api/auth/2fa/method` refuses a password-only change and
audits `auth.2fa_method_changed`.

### 4.4 Recovery codes

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| recovery | `otp.setup.recovery.title` | Kurtarma kodları | Recovery codes | رموز الاسترداد | Коды восстановления | NEW |
| recovery | `otp.setup.recovery.hint` | 8 tek kullanımlık kod; güvenli bir yerde saklayın | 8 single-use codes; keep them somewhere safe | 8 رموز تُستخدم مرة واحدة؛ احفظها في مكان آمن | 8 одноразовых кодов; храните их в надёжном месте | NEW |
| recovery | `otp.setup.recovery.copy` | Kodları kopyala | Copy the codes | نسخ الرموز | Скопировать коды | NEW |
| recovery | `otp.setup.recovery.left` | Kalan kod: {n} | Codes left: {n} | الرموز المتبقية: {n} | Осталось кодов: {n} | NEW |
| recovery | `otp.setup.recovery.none` | Kurtarma kodu kalmadı; yöneticiden sıfırlama isteyin | No recovery code is left; ask an administrator for a reset | لا توجد رموز استرداد متبقية؛ اطلب من المسؤول إعادة التعيين | Коды восстановления закончились; попросите администратора о сбросе | NEW |

8 codes and single use are real: `totp-routes.ts:32` issues `Array.from({length:8}, ...)` and
recover removes the used hash inside the same `UPDATE`.

### 4.5 Trusted devices (S1-129, backend not built yet)

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| devices | `otp.setup.devices.title` | Güvenilen cihazlar | Trusted devices | الأجهزة الموثوقة | Доверенные устройства | NEW |
| devices | `otp.setup.devices.empty` | Güvenilen cihaz yok | No trusted devices | لا توجد أجهزة موثوقة | Нет доверенных устройств | NEW |
| devices | `otp.setup.devices.since` | Güven başlangıcı | Trusted since | موثوق منذ | Доверие с | NEW |
| devices | `otp.setup.devices.expires` | Güven bitişi | Trust ends | انتهاء الثقة | Доверие до | NEW |
| devices | `otp.setup.devices.lastSeen` | Son kullanım | Last used | آخر استخدام | Последнее использование | NEW |
| devices | `otp.setup.devices.revoke` | Güveni kaldır | Remove trust | إزالة الثقة | Снять доверие | NEW |
| devices | `otp.setup.devices.revoked` | Cihaz güveni kaldırıldı | Device trust removed | تمت إزالة ثقة الجهاز | Доверие устройства снято | NEW |
| devices | `otp.setup.devices.revokeAll` | Tüm cihazların güvenini kaldır | Remove trust from all devices | إزالة الثقة بكل الأجهزة | Снять доверие со всех устройств | NEW |
| devices | `otp.setup.devices.hint` | Güven 72 saat sürer ve başka cihaza geçmez | Trust lasts 72 hours and does not move to another device | تستمر الثقة 72 ساعة ولا تنتقل إلى جهاز آخر | Доверие длится 72 часа и не переносится на другое устройство | NEW |

### 4.6 Admin reset

| area | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| reset | `otp.setup.reset.hint` | 2FA sıfırlamasını yalnız operatör yöneticisi yapar | Only an operator administrator can reset 2FA | يمكن لمسؤول المنصة فقط إعادة تعيين التحقق بخطوتين | Только администратор платформы может сбросить 2FA | NEW |
| reset | `otp.setup.reset.done` | 2FA sıfırlandı; kullanıcı yeniden kurulum yapar | 2FA was reset; the user sets it up again | تمت إعادة تعيين التحقق؛ سيقوم المستخدم بالإعداد من جديد | 2FA сброшена; пользователь настроит её заново | NEW |
| reset | `otp.setup.reset.sessions` | Tüm oturumlar kapatıldı | All sessions were signed out | تم إنهاء جميع الجلسات | Все сессии завершены | NEW |

`POST /api/admin/users/:id/2fa/disable` (`totp-routes.ts:57`) is `system_admin` only and bumps
`token_version`, so "all sessions were signed out" is true, not a promise.

---

## 5. Table C - the e-mail OTP mail, `otp.mail.*`

**This is not a `web/i18n.js` key.** The mail text lives on the server, in `OTP_COPY` at
`server/mail/templates.ts:50-59` (PR #928), and `emailOtpCode()` picks the block from `users.language`
with an English fallback (`:63-65`). The rows below are the shipping text, so Jarvis-L2 and Claude-PC
read one table instead of two, plus the one row the mail is missing.

| part | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| subject | `otp.mail.subject` | BED4BOOK doğrulama kodunuz | Your BED4BOOK verification code | رمز التحقق من BED4BOOK | Ваш код подтверждения BED4BOOK | on PR #928 |
| title | `otp.mail.title` | Doğrulama kodu | Verification code | رمز التحقق | Код подтверждения | on PR #928 |
| intro | `otp.mail.intro` | Tek kullanımlık doğrulama kodunuz {minutes} dakika geçerlidir: | Your one-time verification code is valid for {minutes} minutes: | رمز التحقق لمرة واحدة صالح لمدة {minutes} دقائق: | Ваш одноразовый код подтверждения действует {minutes} минут: | on PR #928 |
| code | `otp.mail.code` | {code} | {code} | {code} | {code} | on PR #928 (plain code line) |
| ignore | `otp.mail.ignore` | Giriş denemesi size ait değilse parolanızı değiştirin. | If you did not try to sign in, change your password. | إذا لم تحاول تسجيل الدخول، فغيّر كلمة المرور. | Если вы не пытались войти, смените пароль. | on PR #928 |
| footer | `otp.mail.footer` | BED4BOOK | BED4BOOK | BED4BOOK | BED4BOOK | on PR #928 (`wrap()`, `templates.ts:16-19`) |

Placeholders: `{minutes}` is the validity window and is `10` today (`CODE_TTL_MINUTES`,
`email-otp-routes.ts:15`); `{code}` is the 6-digit code the server generates at `:77`.

Three notes on the shipping text:

1. **The mail is written for the reader's language, not the UI language.** It follows `users.language`,
   which S1-072 fixes as the user's own choice, so a TR user with an EN screen still gets the TR mail.
   That is correct and should not be "aligned" to the session language.
2. **`{minutes}` is safe in all four languages today only because the value is 10.** The RU string
   "действует 10 минут" is right; "1 минут" would be wrong. If the TTL ever changes, RU needs the
   three-form rule and TR needs the singular/plural pair.
3. **One row is missing: the "this code is only for the sign-in step" line.** S1-127 says the code is
   single use; the mail says the code is valid 10 minutes and tells the user to change the password,
   but it does not say that requesting a new code kills the old one. Proposed addition, no code change
   needed beyond one string:

| part | key | TR | EN | AR | RU | status |
| --- | --- | --- | --- | --- | --- | --- |
| supersede | `otp.mail.supersede` | Yeni kod isterseniz bu kod geçersiz olur. | Requesting a new code cancels this one. | طلب رمز جديد يُلغي هذا الرمز. | Запрос нового кода отменяет этот код. | NEW (proposed) |

That statement matches the server: `email-otp-routes.ts:76` marks every earlier unused challenge used
before it inserts the new one.

---

## 6. Arabic (RTL) and Russian plural notes

### 6.1 Arabic

- The shell already flips direction: `setLanguage()` sets `document.documentElement.dir = "rtl"` for
  `ar` (`web/i18n.js:1103`). The screen must therefore use logical CSS (start/end), not physical
  left/right, and must not hard-code `text-align: right`.
- **The code input must stay left-to-right.** A 6-digit code inside an RTL paragraph renders in an
  ambiguous direction unless the input carries `dir="ltr"` and `inputmode="numeric"`. Same for the
  TOTP secret key and the `otpauth://` URI: both are Latin and must sit in an `ltr` island.
- **`{email}` must not break the sentence.** An e-mail address inside an RTL paragraph moves the
  punctuation; wrap the address in `dir="ltr"` or put it on its own line, as in `otp.method.email.hint`.
- **Latin tokens to keep as-is:** `BED4BOOK`, `TOTP`, `OTP`, `QR`, `2FA`. Transliterating them makes
  the screen unsearchable and the mail harder to match to the app.
- The numerals in the AR column are Arabic-Indic only where they read as prose ("72 ساعة",
  "6 أرقام", "10 دقائق"); a placeholder keeps Latin digits because the value comes from code.

### 6.2 Russian

- **Minutes and hours need the three-form rule** if the number becomes dynamic:
  1 минута / 2-4 минуты / 5+ минут. The fixed values used today (10 минут, 72 часа, 30 секунд) are
  already in the correct form, and 72 часа is right for 72; 22 часа would also be right, but 21 час
  would not - which is why a dynamic hour value needs the helper.
- **Counts.** `otp.setup.recovery.left` uses the genitive plural ("Осталось кодов: {n}"), which reads
  correctly for the 8-code set and for any remainder above 4. A live counter from 1 to 4 needs the
  helper.
- **"2FA" stays Latin.** The Russian gloss "двухэтапная проверка" is in the title row; the short
  token in the forced-setup body stays `2FA` because that is what the user sees in the spec and in
  support mails.

### 6.3 Turkish

- "Kod" and "şifre" are different words and both appear here: `otp.code.*` is a one-time code,
  `login.password` is the password. Do not use "şifre" for the OTP or the user will type the password.
- The screen names a mandatory step. Use "zorunlu", not "gerekli", for S1-128; the spec uses "zorunlu".

---

## 7. Spec and test map

| spec | ID | what the screen or mail must do | test on base | test on a PR |
| --- | --- | --- | --- | --- |
| S1.12 line 168 | S1-122 | TOTP challenge, enrol, verify, recovery, lockout | `tests/server/f4-totp.integration.test.ts` (**untagged**: 0 `S1-` strings in the file) | - |
| S1.12 line 168 | S1-127 | e-mail OTP: 10 min, single use, 5 attempts, resend and hourly limit, hash only | none | `tests/server/email-otp.integration.test.ts:75,98,115,165,238` (PR #928) |
| S1.12 line 168 | S1-128 | 2FA mandatory for every role, TOTP or e-mail, login refused without 2FA | `tests/server/f4-totp.integration.test.ts` (**untagged**, three roles only) | `tests/server/email-otp.integration.test.ts:176,188,203,216,228` (PR #928) |
| S1.12 line 168 | S1-129 | 72 h trusted device, re-ask rules, trust never moves, audit | **none, no code at base** | **none on PR #928** |
| S1.8 line 120 (IDs line 124) | S1-072 | the mail follows `users.language`, the UI follows the session | `tests/server/user-language.integration.test.ts:41,46,63,75` | - |
| S1.8 line 120 (IDs line 124) | J20 | four supported languages, `dir` set on switch | `tests/server/language.test.ts:5` | - |

Line numbers are from base `40e3fecb`. The S1.12 clause body and the S1-120..S1-129 ID list are both on
line 168 on base, so quote the ID, not a second line number.

Gap to carry forward: **S1-129 has no test and no code**, and **S1-128 covers three roles, not four**.
Both are server work for #890, and both change what the copy may promise. See section 8.

---

## 8. Open points for Claude-PC (#891) and Jarvis-L2 (#890)

1. **`otp.trust.*` and `otp.setup.devices.*` have no backend.** S1-129 is not implemented on base or on
   PR #928 (0 grep hits). Build the screen with the migration, or ship it with the two blocks hidden;
   do not show a 72-hour promise the server cannot keep.
2. **S1-128 says every role; base challenges three.** `server/app.ts:139` leaves `sub_agency` out of the
   `TOTP_ENFORCE` gate. Either add the role in #890 or state in the release note that sub-agencies do not
   have 2FA yet; the forced-setup copy must match whichever the server does.
3. **`t()` has no interpolation.** Five rows carry a placeholder (`otp.method.email.hint`,
   `otp.resend.wait`, `otp.setup.recovery.left`, `otp.mail.intro`, and the proposed `otp.mail.supersede`
   is plain text). Each needs a caller-side replace or a `fmt(key, vars)` in `web/i18n.js`. The mail rows
   already interpolate on the server, so only the web rows are affected.
4. **No second-step UI exists in `web/` at base.** `#891` is a new screen, not a label change; the login
   form at `web/index.html:4` and the submit handler at `web/app.js:869` both need the
   `twoFactorRequired` branch, which neither has today.
5. **Error wording overlaps #819 ERRTEXT-I18N.** When PR #823 lands, keep one row per code; the ERRTEXT
   doc wins for the shared codes, this doc wins for `otp.*`-specific ones (`otp.error.tooMany`,
   `otp.error.resendTooSoon`, `otp.error.hourlyLimit`).
6. **The mail has no "a new code cancels the old one" line.** One string, section 5; the server already
   behaves that way.
7. **`otp.setup.devices.*` names six fields.** If the trusted-device table stores only a hash and a
   timestamp, "Last used" and "Trusted since" may collapse into one column; drop `lastSeen` in that case
   rather than showing an empty field.

---

## 9. Counts

| table | rows | NEW | reuse | on PR #928 |
| --- | --- | --- | --- | --- |
| A login second step (`otp.*`) | 43 | 42 | 1 | 0 |
| B 2FA settings (`otp.setup.*`) | 35 | 35 | 0 | 0 |
| C e-mail OTP mail (`otp.mail.*`) | 7 | 1 | 0 | 6 |
| **total** | **85** | **78** | **1** | **6** |

Reading the table: 77 new `web/i18n.js` keys (42 + 35) plus one key that must be added to the server's
`OTP_COPY` (`otp.mail.supersede`). The dictionary goes from 285 to **362 keys per language** when the
web rows land. The 6 "on PR #928" rows are the shipping mail text and add nothing to `web/i18n.js`; the
one NEW row in table C is the supersede line the mail is missing.
