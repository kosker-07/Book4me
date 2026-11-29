# MAIL-I18N — transactional mails in TR / EN / AR / RU

Base: `claude/clever-thompson-awnwcc` @ **`d7d9b233`** (2026-11-25). Issue: #837. Lane: SERHAT (analysis only,
no `server/` or `web/` change in this PR).

Scope: every e-mail the system sends to a customer or agency in V1, with the four language columns and a short
proposal. Included: payment reminder, contract expiry, the "I have read this reminder" page, the shared footer.
Covered elsewhere and only linked here: voucher + booking-confirmation wording (**#834 VOUCHER-I18N**).

Spec: S1.8 (line 104) UI language rule and `document_language`; S1.9 (line 111) "hatırlatmalar yalnızca e-posta
ile gönderilir"; S1.10 (line 115) finance e-mail reminders; S1-072 language precedence; S1-092 supplier mails.
Glossary and agent names follow #823 I18N-ERRTEXT and #779 I18N-AUDIT-1 (bare `ATLAS`…`CARE`, never `4ATLAS`).

---

## 1. What actually sends mail at this base

| Mail | Template | Code | Sender | Recipient | Live? |
|---|---|---|---|---|---|
| Payment reminder | `paymentReminder()` | `server/mail/templates.ts:34-41` | `server/booking-reminders.ts:60` | every active user of the booking agency | **yes**, worker every 15 min (`:76-81`) |
| Payment/contract reminder (CRM rules) | `paymentReminder()` / `contractExpiry()` | `server/mail/templates.ts:34-45` | `server/crm/reminders.ts:133` | active users of the recipient agency | **yes**, when a DMC or operator rule is active |
| Contract expiry | `contractExpiry()` | `server/mail/templates.ts:43-45` | `server/crm/reminders.ts:133` | active users of the recipient agency | **yes**, under `contract_ending` rules |
| Owner alert + daily digest | inline strings | `server/ai/owner-notify.ts:32,58-60` | same file | platform owner | yes, internal only |
| Booking confirmation / voucher ready | `bookingConfirmation()` / `voucherReady()` | `server/mail/templates.ts:23-32` | — | — | **no production caller** (see #834) |
| Password reset | — | `server/password-reset-routes.ts:25` | — | — | **no mail at all** (see §2) |
| 2FA enrolment / challenge | — | `server/totp-routes.ts` | — | — | **no mail at all** (see §2) |

`wrap()` (`templates.ts:16-19`) is the shared skeleton: `<h2>{title}</h2>`, one `<p>` per line, a grey
`BED4BOOK` footer, and a plain-text twin `title \n\n lines \n\n BED4BOOK`. Every customer mail below is
produced by that function, so the footer and the paragraph shape are the same in all four mails.

## 2. Three corrections to the brief's code map

The #837 code map lists a "reset mail text" and "2FA messages shown/sent". Neither is an e-mail at this base:

1. **Password reset sends no mail.** `reset()` generates the temporary password and returns it in the HTTP
   response (`password-reset-routes.ts:14,25`), so the admin reads it on screen and passes it on. There is no
   template to translate; if a reset mail is wanted, it is a new feature, not a translation.
2. **2FA sends no mail.** `totp-routes.ts` returns API errors (`INVALID_2FA_CODE`, `TOO_MANY_2FA_ATTEMPTS`)
   and an `otpauth://` URI for the authenticator app. Those are UI strings, not mail; #819 ERRTEXT-I18N and
   #823 cover that catalogue.
3. **Booking confirmation and voucher mails never run**: `grep -rn "bookingConfirmation\|voucherReady" server/`
   matches only their definitions in `templates.ts`. They exist for `tests/server/mail.test.ts`. Their wording
   is #834's subject, so it is linked, not repeated.

## 3. Mail 1 — Payment reminder (`paymentReminder`)

Recipient: active users of the booking agency. Trigger: `payment_due_soon` 3 days before the due date, then
`payment_due` on it; the second is skipped once the first is read (`booking-reminders.ts:11,51`).
Placeholders come from `booking-reminders.ts:57-58` and must stay exactly as written.

| Row | EN (as in code) | TR | AR | RU |
|---|---|---|---|---|
| Subject | `Payment reminder ${reference}` | `Ödeme hatırlatması ${reference}` | `تذكير بالدفع ${reference}` | `Напоминание об оплате ${reference}` |
| Heading | `Payment reminder` | `Ödeme hatırlatması` | `تذكير بالدفع` | `Напоминание об оплате` |
| Body line 1 | `Booking ${reference} has ${amountDue} ${currency} due by ${dueDate}.` | `${reference} numaralı rezervasyonun ${dueDate} tarihine kadar ${amountDue} ${currency} ödemesi var.` | `على الحجز ${reference} مبلغ ${amountDue} ${currency} مستحق حتى ${dueDate}.` | `По брони ${reference} до ${dueDate} нужно оплатить ${amountDue} ${currency}.` |
| Link label (HTML only) | `I have read this reminder` | `Bu hatırlatmayı okudum` | `لقد قرأت هذا التذكير` | `Я ознакомился с напоминанием` |
| Text part link line | `I have read this reminder: ${readUrl}` | `Bu hatırlatmayı okudum: ${readUrl}` | `لقد قرأت هذا التذكير: ${readUrl}` | `Я ознакомился с напоминанием: ${readUrl}` |
| Footer | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` |

Notes:

- The HTML link is injected before the grey footer block (`templates.ts:38-40`), so the label and the text-part
  line must be translated together or the two parts of one mail disagree.
- `${amountDue}` is `bookings.total` as a string and `${currency}` is an ISO code (`booking-reminders.ts:45,57`).
  Both stay Latin and keep their order in every locale; only the sentence around them changes.
- RU uses `Я ознакомился` to avoid a gendered `прочитал/прочитала` in a mail sent to unknown users.
- TR keeps the placeholder-first pattern of the English line; AR puts the amount first, which is the natural
  Arabic order for "X owes Y until Z".

## 4. Mail 2 — Contract expiry (`contractExpiry`)

Recipient: active users of the agency whose contract is ending. Trigger: a CRM rule with `contract_ending`
(`crm/reminders.ts:12`), sent on the rule's day.

| Row | EN (as in code) | TR | AR | RU |
|---|---|---|---|---|
| Subject | `Contract ${contractNumber} ends on ${endDate}` | `${contractNumber} numaralı sözleşme ${endDate} tarihinde sona eriyor` | `العقد ${contractNumber} ينتهي في ${endDate}` | `Договор ${contractNumber} заканчивается ${endDate}` |
| Heading | `Contract expiry` | `Sözleşme bitişi` | `انتهاء العقد` | `Окончание договора` |
| Body line 1 | `Contract ${contractNumber} ends on ${endDate}. Please review it before then.` | `${contractNumber} numaralı sözleşme ${endDate} tarihinde sona eriyor. Lütfen o tarihten önce gözden geçirin.` | `العقد ${contractNumber} ينتهي في ${endDate}. يُرجى مراجعته قبل ذلك.` | `Договор ${contractNumber} заканчивается ${endDate}. Пожалуйста, проверьте его до этой даты.` |
| Footer | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` |

`${endDate}` is a `YYYY-MM-DD` string from the database (`crm/reminders.ts`, `b.due_date::text` style). The doc
keeps it unformatted: the proposal below formats dates per locale, and that is a separate change from wording.

## 5. The `/r/:token` page ("I have read this reminder")

The link in Mail 1 opens a public page with no session (`server/app.ts:91-97`, CSP `default-src 'none'`).
Its two sentences are customer-facing text and are currently English only.

| Row | EN (as in code) | TR | AR | RU |
|---|---|---|---|---|
| Success | `Thank you. The reminder is marked as read.` | `Teşekkürler. Hatırlatma okundu olarak işaretlendi.` | `شكرًا. تم تعليم التذكير كمقروء.` | `Спасибо. Напоминание отмечено как прочитанное.` |
| Bad token | `This link is not valid.` | `Bu bağlantı geçerli değil.` | `هذا الرابط غير صالح.` | `Эта ссылка недействительна.` |
| `<title>` | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` | `BED4BOOK` |

This page cannot read `users.language`: the token is the only key, and one reminder row fans out to every active
user of the agency (`booking-reminders.ts:56-60`). The language must be decided when the mail is sent (§9.7).

## 6. Footer and HTML skeleton

`wrap()` writes `BED4BOOK` in the grey footer and in the text part, and uses `font-family:Arial,sans-serif` with
`max-width:560px`. Two rules follow from the existing markup:

1. The brand stays `BED4BOOK` in all four languages. It is the seller identity (S1-071) and a proper name.
2. `<h2>` and `<p>` carry no `dir` attribute today. For AR the wrapper needs `dir="rtl"` and `text-align:right`;
   otherwise the heading, the body and the footer align to the wrong edge while the text itself renders RTL.

## 7. Internal mail that stays English

`server/ai/owner-notify.ts` sends `BED4BOOK alert` and `BED4BOOK daily summary — <day>` to the platform owner.
The body is the raw summary text. This is operator-only, has no recipient profile, and S1.8 keeps system-internal
text English, so it needs no translation. Recorded here so a later pass does not "fix" it half-way.

## 8. Spec position: S1.8 says templates are English

S1.8 (spec line 104) reads, in one sentence: "Sistem içi adlar, tablo/kolonlar, API, audit olayları ve şablonlar
**İngilizce**". Two readings exist, and the choice belongs to the owner:

- **Narrow (recommended):** "şablonlar" means template identifiers, keys and code, matching "sistem içi adlar".
  Customer-visible text then follows the same rule as the interface: profile → browser → English.
- **Broad:** every template body stays English, and this doc becomes a proposal that contradicts S1.8.

Because the broad reading would forbid the task outright, the owner should confirm the narrow one before code
lands. In the meantime nothing in the repo depends on either reading: no mail reads `users.language` today.

## 9. Proposal (10 lines)

1. Recipient language = `users.language` (`061_user_language.sql:2`; NULL = browser fallback on first sign-in),
   fallback `en`. `agencies.document_language` (`070_agency_document_language.sql`) stays PDF-only (S1.8).
2. No IP detection, at any step (S1.8, S1-072).
3. One mail, one language: subject, heading, every body line and the link label come from the same locale.
   Mixed output is the defect this task exists to prevent.
4. A dictionary module `server/mail/i18n.ts` (new file; it does not exist at base) mirrors `server/documents-i18n.ts`: one map per locale, keys per
   string, the template functions take a `lang` argument. No string concatenation across languages.
5. Placeholders keep the code's own names (`${reference}`, `${amountDue}`, `${currency}`, `${dueDate}`,
   `${contractNumber}`, `${endDate}`, `${readUrl}`); a locale may reorder them but never rename or drop one.
6. Brand `BED4BOOK` and ISO currency codes stay Latin; wrap them in `<bdi>` inside an RTL block so a reference
   such as `B-2026-00123` keeps its left-to-right order.
7. AR needs `dir="rtl"` plus `text-align:right` on the `wrap()` container, no `letter-spacing`/`uppercase`, and
   the existing Arial stack or a font that covers Arabic. The text part needs nothing: clients do bidi.
8. Store the chosen language on the reminder row (`booking_reminders`, `crm_reminders`) at send time, because
   `/r/:token` has no session and one row serves several users.
9. Format dates and amounts per locale (ICU) in the same change; the tables above keep the raw database strings.
10. `owner-notify` stays English (§7). Owner decision needed on S1.8 "şablonlar" (§8) before implementation.

## 10. Evidence table

| Behaviour | Code | Test at base |
|---|---|---|
| Payment reminder wording, HTML escaping, forbidden-field guard | `server/mail/templates.ts:15,34-41` | `tests/server/mail.test.ts:50-54` |
| Reminder planned 3 days before the due date, skipped once read | `server/booking-reminders.ts:11,30-35,51` | `tests/server/booking-reminders.integration.test.ts` |
| Reminder leaves with the DMC's own mail settings | `server/booking-reminders.ts:55-60` | `tests/server/mail.integration.test.ts` |
| CRM rule mail path (DMC settings vs platform mail) | `server/crm/reminders.ts:104-135` | `tests/server/crm3-reminders.test.ts` |
| Read-link page, no login, token is the only key | `server/app.ts:91-97` | `tests/server/booking-reminders.integration.test.ts` |
| UI language precedence and persistence | `server/language-routes.ts:6-24`, `061_user_language.sql` | `tests/server/language.test.ts:5`, `tests/server/user-language.integration.test.ts:41` |
| `document_language` applies to vouchers/proformas only | `server/app.ts:1431,1502` | `tests/server/document-language.integration.test.ts:40` |
| Voucher / confirmation mail wording (no production caller) | `server/mail/templates.ts:23-32` | `tests/server/mail.test.ts:50` — see #834 |

Graphify: not connected in this worker; the review on this PR is read over REST and recorded in the PR body.
