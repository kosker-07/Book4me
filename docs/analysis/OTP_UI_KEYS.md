# OTP-UI-KEYS - the `otp.*` strings of PR #1158 against OTP-I18N (#939) and the base error codes

**Task:** #1163 (SERHAT lane, docs only). **Branch:** `docs/otp-ui-keys`.
**Base:** `claude/clever-thompson-awnwcc` @ `a924b722` (2026-11-26).
**Measured:** PR #1158 `ui/claude-pc-otp-trial` @ `283b098b` (13 files) and the reference table
PR #939 `docs/otp-i18n` @ `848a1382` (`docs/analysis/OTP-I18N.md`, 84 key rows).
**Spec:** S1.12 "Güvenlik, gizlilik ve üretim" in `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`,
heading at line 162 and the test-ID line at 168 (S1-122 TOTP, S1-127 e-mail OTP 10 min / single use /
5 attempts / resend limit, S1-128 2FA for every role, S1-129 72-hour device trust).

**Scope:** a key audit only. This PR does not touch `web/`, `server/` or any spec file. Every proposed
text change below is for Claude-PC (UI-OTP-1, #891) or Jarvis-L2 (#890) to apply.

## 1. What PR #1158 ships today

| item | measured value |
| --- | --- |
| `web/i18n.js` | +140 lines, 0 removed |
| new keys | **35**, all under the flat `otp.*` prefix, in 4 languages (140 rows) |
| dictionary | 323 keys per language at base -> **358** on the branch (en/tr/ar/ru key sets identical) |
| consumer | `web/second-factor.js` (new, 145 lines); `web/app.js` wires it into the login form |
| error text | `web/second-factor.js:11` looks up `otp.error.` plus the server code (or the message as a fallback) and uses `t("otp.error.generic")` when neither exists |

The brief for this task said "+92 lines"; the measured diff is **+140** (35 keys x 4 languages).

The dynamic lookup at `second-factor.js:11` matters for the error review: a server code with no
`otp.error.<CODE>` key does not fail loudly, it silently shows the generic sentence.

## 2. The 35 keys

| key | EN | TR | AR | RU | in #939? | issue |
| --- | --- | --- | --- | --- | --- | --- |
| `otp.title` | Second step | İkinci adım | الخطوة الثانية | Второй шаг | yes | same key, different meaning: #1158 titles the login step, #939 names the feature |
| `otp.digit` | Digit {n} of 6 | 6 haneden {n}. hane | الرقم {n} من 6 | Цифра {n} из 6 | no | AR/RU fine; no #939 row for the digit-box label |
| `otp.appLead` | Enter the 6-digit code from your authenticator app. | Doğrulama uygulamanızdaki 6 haneli kodu girin. | أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة. | Введите 6-значный код из приложения-аутентификатора. | no | #939 puts this text under `otp.method.totp.hint` |
| `otp.appLabel` | App code | Uygulama kodu | رمز التطبيق | Код приложения | no | #939 `otp.code.label` (Verification code) is the same slot |
| `otp.verify` | Verify | Doğrula | تحقق | Подтвердить | yes | identical in all four languages |
| `otp.useRecovery` | Use a recovery code | Kurtarma kodu kullan | استخدم رمز الاسترداد | Использовать код восстановления | no | #939 `otp.recovery.use` |
| `otp.backToPassword` | Back to the password | Şifreye dön | العودة إلى كلمة المرور | Назад к паролю | no | #939 `otp.back` says 'Back to the password step' |
| `otp.backToCode` | Back to the code | Koda dön | العودة إلى الرمز | Назад к коду | no | #939 has one back key only; this one is new |
| `otp.recoveryLead` | Enter one of your recovery codes. Each code works once. | Kurtarma kodlarınızdan birini girin. Her kod bir kez çalışır. | أدخل أحد رموز الاسترداد. كل رمز يعمل مرة واحدة. | Введите один из кодов восстановления. Каждый код действует один раз. | no | #939 splits it: `otp.recovery.hint` (each code once) |
| `otp.recoveryLabel` | Recovery code | Kurtarma kodu | رمز الاسترداد | Код восстановления | no | #939 `otp.recovery.title` |
| `otp.enrolTitle` | Set up your authenticator app | Doğrulama uygulamanızı kurun | إعداد تطبيق المصادقة | Настройте приложение-аутентификатор | no | #939 `otp.setup.totp.title` |
| `otp.enrolLead` | Scan the QR code with an authenticator app (or type the key), then enter the 6-digit code it shows. | QR kodu bir doğrulama uygulamasıyla okutun (ya da anahtarı yazın), sonra gösterdiği 6 haneli kodu girin. | امسح رمز QR بتطبيق مصادقة (أو اكتب المفتاح) ثم أدخل الرمز المكوّن من 6 أرقام الذي يظهره. | Отсканируйте QR-код приложением-аутентификатором (или введите ключ), затем введите показанный 6-значный код. | no | #939 folds QR + key into `otp.setup.totp.qr` + `otp.setup.totp.manual` |
| `otp.enrolQrAlt` | QR code for the authenticator app | Doğrulama uygulaması için QR kodu | رمز QR لتطبيق المصادقة | QR-код для приложения-аутентификатора | no | accessibility label; #939 has no row for it |
| `otp.enrolSecret` | Key | Anahtar | المفتاح | Ключ | no | #939 `otp.setup.totp.key` |
| `otp.enrolConfirm` | Enter the code from the app to finish the setup. | Kurulumu bitirmek için uygulamadaki kodu girin. | أدخل الرمز من التطبيق لإنهاء الإعداد. | Введите код из приложения, чтобы завершить настройку. | no | #939 `otp.setup.totp.confirm` |
| `otp.recoveryTitle` | Your recovery codes | Kurtarma kodlarınız | رموز الاسترداد الخاصة بك | Ваши коды восстановления | no | #939 `otp.setup.recovery.title` |
| `otp.recoveryOnce` | They are shown only now. Write them down and keep them safe; each works once if you lose the app. | Yalnızca şimdi gösterilir. Not alın ve güvenli saklayın; uygulamayı kaybederseniz her biri bir kez işe yarar. | تُعرض الآن فقط. دوّنها واحفظها بأمان؛ يعمل كل منها مرة واحدة إذا فقدت التطبيق. | Они показываются только сейчас. Запишите и храните в безопасности; каждый работает один раз, если вы потеряете приложение. | no | #939 `otp.setup.recovery.hint` |
| `otp.continue` | I saved them, continue | Kaydettim, devam et | حفظتها، تابع | Я сохранил, продолжить | no | no #939 row; nearest is `otp.setup.saved` |
| `otp.error.generic` | That did not work. Try again. | Olmadı. Tekrar deneyin. | لم ينجح ذلك. حاول مرة أخرى. | Не получилось. Повторите. | no | no #939 row; the dynamic fallback of `web/second-factor.js:11` |
| `otp.error.INVALID_2FA_CODE` | The code is wrong. Check it and try again. | Kod yanlış. Kontrol edip tekrar deneyin. | الرمز خاطئ. تحقق منه وحاول مرة أخرى. | Код неверный. Проверьте и повторите. | no | #939 `otp.error.invalidCode`; code-style key name instead |
| `otp.error.TOO_MANY_2FA_ATTEMPTS` | Too many wrong codes. Wait 15 minutes, then try again. | Çok fazla yanlış kod. 15 dakika bekleyip tekrar deneyin. | رموز خاطئة كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى. | Слишком много неверных кодов. Подождите 15 минут. | no | #939 `otp.error.tooMany` |
| `otp.error.INVALID_2FA_CHALLENGE` | The sign-in took too long. Enter the password again. | Giriş çok uzun sürdü. Şifreyi yeniden girin. | استغرق تسجيل الدخول وقتًا طويلًا. أدخل كلمة المرور مجددًا. | Вход занял слишком много времени. Введите пароль снова. | no | #939 `otp.error.challengeExpired` |
| `otp.error.INVALID_RECOVERY_CODE` | This recovery code is not valid or was already used. | Bu kurtarma kodu geçersiz ya da kullanılmış. | رمز الاسترداد غير صالح أو مستخدم. | Код восстановления недействителен или уже использован. | no | #939 has no recovery error; nearest `otp.error.invalidCode` |
| `otp.emailLead` | We sent a 6-digit code to {to}. It is valid for 10 minutes. | {to} adresine 6 haneli bir kod gönderdik. 10 dakika geçerli. | أرسلنا رمزًا من 6 أرقام إلى {to}. صالح لمدة 10 دقائق. | Мы отправили 6-значный код на {to}. Он действует 10 минут. | no | #939 splits it into `otp.method.email.hint` + `otp.code.expires` |
| `otp.emailLabel` | E-mail code | E-posta kodu | رمز البريد الإلكتروني | Код из письма | no | #939 `otp.method.email` |
| `otp.resend` | Send the code again | Kodu yeniden gönder | أعد إرسال الرمز | Отправить код снова | yes | #939 'Resend code' (shorter); values differ in EN/AR/RU |
| `otp.resendIn` | Send again in {n} s | {n} sn sonra yeniden gönder | أعد الإرسال بعد {n} ث | Повторно через {n} с | no | #939 names the placeholder `{seconds}`, #1158 uses `{n}`; JS replaces `{n}` |
| `otp.sent` | The code was sent. | Kod gönderildi. | تم إرسال الرمز. | Код отправлен. | yes | #939 says 'by e-mail'; #1158 is generic and is used for the e-mail step only |
| `otp.useApp` | Use the app code instead | Bunun yerine uygulama kodunu kullan | استخدم رمز التطبيق بدلًا من ذلك | Использовать код приложения | no | #939 `otp.switchToTotp` |
| `otp.useEmail` | Use an e-mail code instead | Bunun yerine e-posta kodu kullan | استخدم رمز البريد بدلًا من ذلك | Использовать код из письма | no | #939 `otp.switchToEmail`; near-duplicate of `otp.useEmailInstead` |
| `otp.useEmailInstead` | Use an e-mail code instead of the app | Uygulama yerine e-posta kodu kullan | استخدم رمز البريد بدلًا من التطبيق | Использовать код из письма вместо приложения | no | #939 `otp.switchToEmail`; duplicate of `otp.useEmail` above |
| `otp.setupApp` | Set up an authenticator app instead | Bunun yerine doğrulama uygulaması kur | إعداد تطبيق مصادقة بدلًا من ذلك | Настроить приложение-аутентификатор | no | #939 `otp.setup.totp.start` |
| `otp.error.INVALID_OTP_CODE` | The code is wrong or has expired. Check it or send a new one. | Kod yanlış ya da süresi dolmuş. Kontrol edin ya da yeni kod isteyin. | الرمز خاطئ أو منتهي. تحقق منه أو اطلب رمزًا جديدًا. | Код неверный или просрочен. Проверьте его или запросите новый. | no | #939 `otp.error.invalidCode`; code exists only on PR #928 |
| `otp.error.OTP_RESEND_TOO_SOON` | Wait a minute before asking for another code. | Yeni kod istemeden önce bir dakika bekleyin. | انتظر دقيقة قبل طلب رمز آخر. | Подождите минуту перед новым кодом. | no | #939 `otp.error.resendTooSoon`; code only on PR #928 |
| `otp.error.OTP_HOURLY_LIMIT` | Too many codes requested this hour. Try again later. | Bu saatte çok fazla kod istendi. Daha sonra tekrar deneyin. | طُلبت رموز كثيرة هذه الساعة. حاول لاحقًا. | Слишком много кодов за час. Повторите позже. | no | #939 `otp.error.hourlyLimit`; code only on PR #928 |

Reading the table: "in #939?" = the same key string appears in the OTP-I18N proposal of PR #939.
`no` is not automatically a defect - #939 proposes 84 rows against these 35 - but every `no` row is a
naming decision, and 31 of them are unnamed in the reference table.

## 3. Findings

**F1 - the two documents agree on 4 keys out of 84.** #939 proposes 43 login keys plus 35
`otp.setup.*` keys for the settings screen - 78 web rows, 77 of them new, which its own count puts at
a dictionary of 362 keys per language.
#1158 ships 35 keys in one flat `otp.*` namespace. Only `otp.title`, `otp.verify`, `otp.resend` and
`otp.sent` exist in both; the other 31 shipped keys are unlisted in #939, and 80 of #939's 84 rows are
absent from #1158. The setup screen's strings are `otp.enrol*` / `otp.recovery*` here versus
`otp.setup.totp.*` / `otp.setup.recovery.*` there.

**F2 - `otp.title` changed meaning.** #1158 uses it as the screen heading, "Second step" /
"İkinci adım" / AR `الخطوة الثانية` / RU `Второй шаг`. #939 defines the same key as the feature name,
"Two-step verification" / "İki adımlı doğrulama" / AR `التحقق بخطوتين` / RU `Двухэтапная проверка`,
and puts "Complete the second step to protect your account" under `otp.subtitle`, which #1158 does not
ship. If #939's text wins later, the login heading silently becomes the feature name.

**F3 - `otp.sent` is generic where #939 is specific.** #1158 says "The code was sent." and only the
e-mail step uses it (`second-factor.js:84`). #939 says "The code was sent by e-mail". The generic text
is correct for the shipped screen; the difference only matters if the key is reused for an app-code
confirmation.

**F4 - `otp.resend` wording.** #1158 "Send the code again" versus #939 "Resend code"; EN, AR and RU
differ, TR is the same string. Both are understandable; pick one before the strings freeze.

**F5 - error keys use the server code as the key name.** #1158 maps `otp.error.INVALID_2FA_CODE`,
`otp.error.TOO_MANY_2FA_ATTEMPTS`, `otp.error.INVALID_2FA_CHALLENGE`, `otp.error.INVALID_RECOVERY_CODE`,
`otp.error.INVALID_OTP_CODE`, `otp.error.OTP_RESEND_TOO_SOON`, `otp.error.OTP_HOURLY_LIMIT` plus
`otp.error.generic`. #939 proposes semantic names (`otp.error.invalidCode`, `tooMany`,
`resendTooSoon`, `hourlyLimit`, `challengeExpired`). The code-style naming is the better fit here: the
lookup at `second-factor.js:11` is `otp.error.` + server code, with no mapping table to maintain.

**F6 - two base error codes have no text.** The screen can receive six codes from
`server/totp-routes.ts`; four have a key, `2FA_ALREADY_ENABLED` (`:31`, 409) and `2FA_NOT_ENABLED`
(`:39`, 409) do not, so both render "That did not work. Try again." in every language. Neither is
reachable from the shipped screens in a single-user flow (enrol only runs when 2FA is off, recovery
only when it is on), so this is a quality gap rather than a broken flow - see the table in section 5.

**F7 - three error keys are ahead of their codes.** `INVALID_OTP_CODE`, `OTP_RESEND_TOO_SOON` and
`OTP_HOURLY_LIMIT` do not exist on base (`git grep` over `server/` at `a924b722` = 0 hits); they come
with PR #928 (`feature/otp-1-email`). The keys are harmless if #928 lands, and dead weight if it does
not. `second-factor.js:85` already branches on `OTP_RESEND_TOO_SOON` and `OTP_HOURLY_LIMIT`.

**F8 - translation quality is sound.** No English left in TR/AR/RU (no row where the local value
equals EN), every AR value is Arabic script, every RU value is Cyrillic, and the placeholders survive
in all four languages: `{n}` in `otp.digit` and `otp.resendIn` (35 rows checked), `{to}` in
`otp.emailLead`. The JS replaces `{n}` and `{to}` at `second-factor.js:21`, `:80`, `:88`.

**F9 - small wording items for Claude-PC.** `otp.backToPassword` drops the word "step" that #939
keeps; `otp.useEmail` and `otp.useEmailInstead` are two keys for one action ("Use an e-mail code
instead") on two screens - one key with one text would do; `otp.digit` ("Digit {n} of 6") is an
aria-label only and has no #939 row.

## 4. Fix list for Claude-PC (cheapest first)

1. Add `otp.error.2FA_ALREADY_ENABLED` and `otp.error.2FA_NOT_ENABLED` (4 languages each) so F6
   stops falling back to the generic sentence. Suggested EN: "Two-step verification is already on for
   this account." / "Two-step verification is not on for this account yet."
2. Collapse `otp.useEmailInstead` into `otp.useEmail` (one call site each, `second-factor.js:102`
   and `:128`); keeps one text per action.
3. Decide F2: keep `otp.title` as the screen heading and add #939's `otp.subtitle` if the feature name
   is wanted on the same screen, or rename the heading key to `otp.heading` so `otp.title` can hold
   "Two-step verification".
4. Decide F4 wording once (`otp.resend`), before the strings are copied into the trial runbook.
5. If #928 is delayed, drop the three F7 keys with it; do not ship them alone.

Nothing here blocks the trial. The screen is fully translated in four languages today; F6 is the only
finding a pilot user can see without knowing the code.

## 5. Error-code coverage of the shipped screen

| code | source | HTTP | `otp.error.<code>` | shown to the user |
| --- | --- | --- | --- | --- |
| `INVALID_2FA_CHALLENGE` | `server/totp-routes.ts:19`, `:22` | 401 | yes | "The sign-in took too long. Enter the password again." |
| `INVALID_2FA_CODE` | `server/totp-routes.ts:32` | 401 | yes | "The code is wrong. Check it and try again." |
| `TOO_MANY_2FA_ATTEMPTS` | `server/totp-routes.ts:23` | 429 | yes | "Too many wrong codes. Wait 15 minutes, then try again." |
| `INVALID_RECOVERY_CODE` | `server/totp-routes.ts:51` | 401 | yes | "This recovery code is not valid or was already used." |
| `2FA_ALREADY_ENABLED` | `server/totp-routes.ts:31` | 409 | **no** | generic ("That did not work. Try again.") |
| `2FA_NOT_ENABLED` | `server/totp-routes.ts:39` | 409 | **no** | generic |
| `INVALID_OTP_CODE` | PR #928 only | 401 | yes | "The code is wrong or has expired. Check it or send a new one." |
| `OTP_RESEND_TOO_SOON` | PR #928 only | 429 | yes | "Wait a minute before asking for another code." |
| `OTP_HOURLY_LIMIT` | PR #928 only | 429 | yes | "Too many codes requested this hour. Try again later." |

`TWO_FACTOR_REQUIRED` is thrown client-side by `web/service.js` when the second step callback is
missing; `web/app.js` always passes it, so no key is needed.

The screen is also reached from the login form: on the PR branch, `web/app.js:883` passes the second
step callback to `signIn` and `web/app.js:893` maps `otp.error.INVALID_2FA_CHALLENGE` when the
challenge expires before the step renders - that key exists.

## 6. Rename map if #939's table is taken as the target

Only needed if the team decides to follow the OTP-I18N naming instead of the shipped flat keys. Values
stay as shipped unless the row says otherwise.

| #1158 key | #939 key | note |
| --- | --- | --- |
| `otp.title` | `otp.title` | same key, different value (F2) |
| `otp.appLead` | `otp.method.totp.hint` | |
| `otp.appLabel` | `otp.code.label` | |
| `otp.useRecovery` | `otp.recovery.use` | |
| `otp.recoveryLead` | `otp.recovery.hint` | #939 splits the "each code once" half |
| `otp.recoveryLabel` | `otp.recovery.title` | |
| `otp.backToPassword` | `otp.back` | |
| `otp.enrolTitle` | `otp.setup.totp.title` | |
| `otp.enrolSecret` | `otp.setup.totp.key` | |
| `otp.enrolConfirm` | `otp.setup.totp.confirm` | |
| `otp.recoveryTitle` | `otp.setup.recovery.title` | |
| `otp.recoveryOnce` | `otp.setup.recovery.hint` | |
| `otp.emailLabel` | `otp.method.email` | |
| `otp.useApp` | `otp.switchToTotp` | |
| `otp.useEmail`, `otp.useEmailInstead` | `otp.switchToEmail` | one key for two call sites |
| `otp.setupApp` | `otp.setup.totp.start` | |
| `otp.error.INVALID_2FA_CODE` | `otp.error.invalidCode` | plus a mapping table in JS |
| `otp.error.TOO_MANY_2FA_ATTEMPTS` | `otp.error.tooMany` | |
| `otp.error.INVALID_2FA_CHALLENGE` | `otp.error.challengeExpired` | |
| `otp.error.INVALID_OTP_CODE` | `otp.error.invalidCode` | |
| `otp.error.OTP_RESEND_TOO_SOON` | `otp.error.resendTooSoon` | |
| `otp.error.OTP_HOURLY_LIMIT` | `otp.error.hourlyLimit` | |
| `otp.resendIn` | `otp.resend.wait` | placeholder `{n}` vs `{seconds}` |

Keys with no #939 counterpart: `otp.digit`, `otp.backToCode`, `otp.enrolLead`, `otp.enrolQrAlt`,
`otp.continue`, `otp.emailLead`, `otp.error.generic`, `otp.error.INVALID_RECOVERY_CODE`. All of them
are strings the shipped screen really renders, so #939 should add them (or point at an equivalent row)
if its table becomes the target.

## 7. Method and reference audit

- Keys and values were extracted from the branch blob, not typed:
  `git show origin/ui/claude-pc-otp-trial:web/i18n.js`, regex on `"otp.*": "..."`, 140 matches split
  into four blocks of 35; the four key sets are identical (checked).
- Dictionary sizes measured by importing the module:
  `node --input-type=module -e 'await import(...)'` -> base 323, branch 358 per language.
- #939 rows parsed from `git show origin/docs/otp-i18n:docs/analysis/OTP-I18N.md` (84 rows).
- Error codes read from `server/totp-routes.ts` at base; the three e-mail OTP codes verified absent
  from base with `git grep` over `server/`.
- Every line cited above resolves on base `a924b722` except the two PR-only items, which name their
  PR (#928) or their branch (#1158, #939).
