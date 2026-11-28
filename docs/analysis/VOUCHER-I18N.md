# VOUCHER-I18N — fixed texts on the voucher PDF, the voucher e-mail and the booking-confirmation e-mail

Scope: EN / TR / AR / RU, one row per fixed text. Base `d7d9b233`. Docs only — no `server/`, `web/` or
migration change. Issue #827.

---

## Özet (TR)

1. **Voucher PDF'i zaten dört dilli bir sözlükten okuyor** ama sözlükte AR ve RU blokları İngilizce
   kopyasıdır: `server/documents-i18n.ts` içinde AR ve RU 49 anahtar taşır, EN/TR 51. Eksik iki anahtar
   `clientReference` ve `customerReference`; bu ikisi AR/RU belgede İngilizce çıkar.
2. **PDF'in en kritik paragrafı — iptal ve ödeme koşulu — tek dilde, Türkçe.** Metin sözlükten değil
   `server/rate-plan-terms.ts:4-9` içinden geliyor ve dil parametresi almıyor. Yani AR/RU/EN bir acentenin
   voucher'ında "Girişe 7 gün kalana kadar ücretsiz iptal..." yazıyor.
3. **PDF'te sözlüğe hiç girmemiş 8 sabit metin var**: eski rezervasyon notu (`server/voucher.ts:99`),
   `×` adet çarpanı (`:91`), `—` yer tutucu, `DD.MM.YYYY` tarih biçimi (`:43`), ` UTC` damgası (`:116`),
   ham durum kodları (`:85`), `BED4BOOK` yedek yazısı (`:71-74`) ve alt bilgi satırı (`:117`, sözlükte
   `footer` anahtarı var ama kullanılmıyor).
4. **Dört e-posta şablonunun tamamı İngilizce ve hiçbiri dil almıyor** (`server/mail/templates.ts`).
   Bunlardan **ikisi üretimde hiç çağrılmıyor**: `voucherReady()` ve `bookingConfirmation()` yalnızca
   `tests/server/mail.test.ts` içinde geçiyor — yani voucher e-postası ve rezervasyon onay e-postası
   yok. Canlı olan ikisi (`paymentReminder`, `contractExpiry`) acente kullanıcılarına gidiyor ve
   `agencies.document_language` değerini yok sayıyor.
5. **AR için engel font değil, şekillendirme.** `DejaVuSans.ttf` Arapça temel harfleri ve sunum
   biçimlerini içeriyor (cmap: `0606-0674`, `fb52-fba3`, `fe70-fefc`). PDFKit bağlaç (shaping) ve
   çift yönlü (bidi) dizgi yapmadığı için metin ayrık harflerle ve soldan sağa çizilir. Bu bir
   `server/` işi, bu belge yalnızca gereksinimi ve öneriyi kaydeder.

---

## 1. Surfaces

| # | Surface | Entry point | Language input today | Fixed texts localized? |
|---|---|---|---|---|
| S1 | Voucher PDF | `renderVoucher()` `server/voucher.ts:45` | `docLang` → `t(lang, key)` `:47-48` | 28 of 36 yes; cancellation block no |
| S2 | Voucher e-mail | `voucherReady()` `server/mail/templates.ts:29` | none | no — and **no caller** |
| S3 | Booking-confirmation e-mail | `bookingConfirmation()` `server/mail/templates.ts:23` | none | no — and **no caller** |
| S4 | Payment reminder (live) | `paymentReminder()` `:34`, sent by `server/booking-reminders.ts:57-60` | none | no |
| S5 | Contract-expiry notice (live) | `contractExpiry()` `:43`, sent by `server/crm/reminders.ts:80` | none | no |

Evidence for "no caller": `grep -rn "voucherReady\|bookingConfirmation" server/ tests/` returns
`server/mail/templates.ts` and `tests/server/mail.test.ts` only. The voucher reaches the agency as a
download (`res.setHeader("Content-Disposition", ...)` in `server/app.ts:1439`), not as an e-mail.

Language source: `agencies.document_language` (`server/app.ts:1004`), passed as `docLang`
(`server/app.ts:1431`), normalized by `docLangOf()` (`server/documents-i18n.ts:229-233`, unknown → `en`).
It is writable by the operator (`server/admin-routes.ts:803`) and by the DMC for its sub-agencies
(`server/dmc-routes.ts:84`).

---

## 2. Voucher PDF — every fixed text

`t()` is a flat `{{name}}` substitution with English fallback (`server/documents-i18n.ts:221-227`); there
is no plural handling and no direction handling.

Keys the voucher actually uses are the 28 rows below. AR and RU are **currently English copies** for every
row; the AR/RU column shows the proposed value. `†` marks a key that is *missing* from the AR/RU block, so
the fallback is not even a copy but a different key set (49 vs 51).

| Key | EN (current) | TR (current) | AR (proposed) | RU (proposed) |
|---|---|---|---|---|
| `pdfTitleVoucher` | BED4BOOK Voucher {{no}} | BED4BOOK Voucher {{no}} | قسيمة BED4BOOK {{no}} | Ваучер BED4BOOK {{no}} |
| `pdfSubjectVoucher` | Accommodation voucher {{no}} | Konaklama voucher {{no}} | قسيمة إقامة {{no}} | Ваучер на проживание {{no}} |
| `headerLine` | Hotel Wholesale Platform · www.bed4book.com | Hotel Wholesale Platform · www.bed4book.com | منصة بيع الفنادق بالجملة · www.bed4book.com | Оптовая платформа отелей · www.bed4book.com |
| `docTitleVoucher` | Accommodation Voucher | Konaklama Voucher'ı | قسيمة إقامة | Ваучер на проживание |
| `bookingNo` | Booking No | Rezervasyon No | رقم الحجز | Номер брони |
| `status` | Status | Durum | الحالة | Статус |
| `statusApproved` | Confirmed | Onaylandı | مؤكد | Подтверждено |
| `hotel` | Hotel | Otel | الفندق | Отель |
| `location` | Location | Konum | الموقع | Местоположение |
| `checkIn` | Check-in | Giriş | تاريخ الوصول | Заезд |
| `checkOut` | Check-out | Çıkış | تاريخ المغادرة | Выезд |
| `nights` | Nights | Gece | عدد الليالي | Количество ночей |
| `room` | Room | Oda | الغرفة | Номер |
| `board` | Board | Pansiyon | نوع الإقامة | Питание |
| `cancellation` | Cancellation and payment | İptal ve ödeme | الإلغاء والدفع | Отмена и оплата |
| `guest` | Guest | Misafir | الضيف | Гость |
| `occupancy` | Occupancy | Kişi | الإشغال | Размещение |
| `perRoom` | Per-room occupancy | Oda dağılımı | الإشغال لكل غرفة | Размещение по номерам |
| `roomNo` | Room {{n}} | Oda {{n}} | غرفة {{n}} | Номер {{n}} |
| `adult` | adult | yetişkin | بالغ | взрослый |
| `child` | child | çocuk | طفل | ребёнок |
| `nationality` | Nationality | Uyruk | الجنسية | Гражданство |
| `agency` | Agency | Acente | الوكالة | Агентство |
| `operationNote` | Operation notes | Operasyon notu | ملاحظات التشغيل | Примечания по операции |
| `clientReference` | Client reference | BED4BOOK referansı | مرجع BED4BOOK | Ссылка BED4BOOK |
| `customerReference` | Customer reference | Müşteri referansı | مرجع العميل | Ссылка клиента |
| `issued` | Issued | Düzenlenme | تاريخ الإصدار | Выдан |
| `footer` | BED4BOOK · www.bed4book.com · founder@bed4book.com | same | same (brand only) | same (brand only) |

Two rows need a decision, not a translation:

- **`clientReference` means two different things.** EN says "Client reference", TR says "BED4BOOK
  referansı". `server/voucher.ts:35` defines it as *ours* (`B4B-...`) and `customerReference` as the
  buyer's. EN therefore reads backwards for the reader: "Client" is the buyer, the value is ours. Proposal:
  EN `BED4BOOK reference`, and keep the AR/RU values above.
- **`footer` is a brand string** and should stay Latin in RTL documents; only the separators flip (see §6).

---

## 3. Voucher PDF — fixed texts with no key at all

| # | Text today | Where | Language today | Proposed key | EN | TR | AR | RU |
|---|---|---|---|---|---|---|---|---|
| 1 | `Eski rezervasyon / Legacy booking` | `server/voucher.ts:99` | both, mixed in one cell | `legacyBooking` | Legacy booking | Eski rezervasyon | حجز قديم | Старое бронирование |
| 2 | `—` placeholder (5 places) | `:81`, `:100`, `:102` | n/a | `notProvided` | — | — | — | — |
| 3 | `× ` room multiplier | `:91` | n/a | `roomCountSuffix` | `{{room}} × {{n}}` → keep `×`, order `n × room` in AR | same | `{{n}} × {{room}}` | `{{n}} × {{room}}` |
| 4 | Date `DD.MM.YYYY` | `:43` `trDate()` | TR convention for all | `dateFormat` per language | `DD.MM.YYYY` (keep) | `DD.MM.YYYY` | `DD.MM.YYYY` + Latin digits | `DD.MM.YYYY` |
| 5 | ` UTC` on the issue stamp | `:116` | fixed | `issuedUtc` | Issued ... UTC | Düzenlenme ... UTC | ... UTC | ... UTC |
| 6 | Raw status codes | `:85` — only `approved` maps | raw English enum | `statusDraft`/`statusAwaitingCredit`/`statusPending`/`statusRejected`/`statusCancelled` | Draft / Awaiting credit approval / Pending / Rejected / Cancelled | Taslak / Kredi onayı bekliyor / Beklemede / Reddedildi / İptal | مسودة / بانتظار موافقة الائتمان / قيد الانتظار / مرفوض / ملغى | Черновик / Ожидает одобрения кредита / В ожидании / Отклонено / Отменено |
| 7 | Cancellation paragraph | `server/rate-plan-terms.ts:4-9` | **Turkish only** | `termsUndefined`, `freeCancelUntil`, `penalty`, `noShow`, `paymentDue` | see §4 | mevcut metin | see §4 | see §4 |
| 8 | Wordmark fallback | `server/voucher.ts:71`, `:74` | `BED4BOOK` | none needed | brand | brand | brand | brand |

Row 6 is the visible defect on a Turkish voucher today: `statusTR` exists in `web/app.js:2467` for the
screen, but the PDF has no equivalent, so `pending` prints as `pending`.

Row 7 is the biggest one. The cancellation and payment paragraph — the part a guest actually reads at the
desk — is assembled in Turkish and ignores `docLang` entirely:

```ts
// server/rate-plan-terms.ts:4-9
if (!validateRatePlanTerms(cancellationPolicy, paymentTerms))
  return "Koşullar tanımlı değil / Terms not defined";
return `Girişe ${c.freeUntilDays} gün kalana kadar ücretsiz iptal, sonrasında ${penalty(...)} ceza.
        No-show: ${penalty(...)}. Ödeme: girişten ${p.dueDaysBeforeCheckIn} gün önce.`;
```

It also mixes languages in its own fallback string, and `Girişe` is a typo for `Girişten`.

---

## 4. The cancellation paragraph, in four languages

Proposed segmentation (6 keys, parameters `{{days}}`, `{{n}}`, `{{pct}}`). Values keep the current
sentence structure so the change is a translation, not a rule change.

| Key | EN | TR | AR | RU |
|---|---|---|---|---|
| `termsUndefined` | Terms not defined | Koşullar tanımlı değil | الشروط غير محددة | Условия не заданы |
| `freeCancelUntil` | Free cancellation until {{days}} days before check-in | Girişten {{days}} gün öncesine kadar ücretsiz iptal | إلغاء مجاني حتى {{days}} يومًا قبل الوصول | Бесплатная отмена не позднее чем за {{days}} дн. до заезда |
| `penaltyNights` | then {{n}} nights penalty | sonrasında {{n}} gece ceza | بعد ذلك غرامة {{n}} ليلة | затем штраф {{n}} ноч. |
| `penaltyPercent` | then {{pct}}% penalty | sonrasında %{{pct}} ceza | بعد ذلك غرامة {{pct}}٪ | затем штраф {{pct}}% |
| `noShow` | No-show: {{penalty}} | No-show: {{penalty}} | عدم الحضور: {{penalty}} | Неявка: {{penalty}} |
| `paymentDue` | Payment {{days}} days before check-in | Ödeme girişten {{days}} gün önce | الدفع قبل {{days}} يومًا من الوصول | Оплата за {{days}} дн. до заезда |

Notes for the implementer:

- `penaltyNights` / `penaltyPercent` are chosen by `penaltyType` today; the two keys make the unit part of
  the sentence instead of hard-coding `gece`/`%`.
- Arabic numbers: use Western digits (`{{days}}`) unless the owner asks for Eastern Arabic numerals. Mixed
  Latin runs (dates, `B4B-...`, `www.bed4book.com`) inside an RTL line need isolating marks or a separate
  line; see §6.
- Russian needs the genitive plural, which a flat `{{n}} дн.` abbreviation avoids on purpose.

---

## 5. E-mail templates

All five functions live in `server/mail/templates.ts` and build their copy inline. None takes a language.

| Template | Line | Live? | Sender | Fixed texts |
|---|---|---|---|---|
| `bookingConfirmation` | `:23` | **no caller** | — | subject `Booking confirmation {{ref}}`, title, 4 sentences, `BED4BOOK` footer |
| `voucherReady` | `:29` | **no caller** | — | subject `Voucher {{ref}}`, title, 2 sentences, footer |
| `paymentReminder` | `:34` | live | `server/booking-reminders.ts:57`, `server/crm/reminders.ts:87` | subject, title, 1 sentence, link label `I have read this reminder` |
| `contractExpiry` | `:43` | live | `server/crm/reminders.ts:80` | subject, title, 1 sentence |

Recipients are **agency users**, not guests (`server/booking-reminders.ts:56`: `SELECT id, email FROM users
WHERE agency_id = $1`). So the right language is the agency's `document_language`, the same value the PDF
already uses — no new data is needed.

Proposed keys and values for the two live templates plus the two dead ones, so they are ready when a sender
is added:

| Key | EN | TR | AR | RU |
|---|---|---|---|---|
| `mail.confirmSubject` | Booking confirmation {{ref}} | Rezervasyon onayı {{ref}} | تأكيد الحجز {{ref}} | Подтверждение брони {{ref}} |
| `mail.confirmTitle` | Booking confirmation | Rezervasyon onayı | تأكيد الحجز | Подтверждение брони |
| `mail.confirmBody` | Your booking {{ref}} at {{hotel}} is confirmed. Stay: {{in}} to {{out}}. Total: {{total}} {{cur}}. | {{ref}} numaralı {{hotel}} rezervasyonunuz onaylandı. Konaklama: {{in}} – {{out}}. Toplam: {{total}} {{cur}}. | تم تأكيد حجزك {{ref}} في {{hotel}}. الإقامة: من {{in}} إلى {{out}}. الإجمالي: {{total}} {{cur}}. | Бронь {{ref}} в отеле {{hotel}} подтверждена. Проживание: {{in}} – {{out}}. Итого: {{total}} {{cur}}. |
| `mail.greeting` | Dear {{name}}, | Sayın {{name}}, | عزيزي {{name}}، | Уважаемый(ая) {{name}}, |
| `mail.voucherSubject` | Voucher {{ref}} | Voucher {{ref}} | قسيمة {{ref}} | Ваучер {{ref}} |
| `mail.voucherBody` | The voucher for booking {{ref}} at {{hotel}} is ready in your account. | {{ref}} numaralı {{hotel}} rezervasyonunuzun voucher'ı hesabınızda hazır. | قسيمة الحجز {{ref}} في {{hotel}} جاهزة في حسابك. | Ваучер по брони {{ref}} в отеле {{hotel}} готов в вашем аккаунте. |
| `mail.reminderSubject` | Payment reminder {{ref}} | Ödeme hatırlatması {{ref}} | تذكير بالدفع {{ref}} | Напоминание об оплате {{ref}} |
| `mail.reminderBody` | Booking {{ref}} has {{amount}} {{cur}} due by {{date}}. | {{ref}} numaralı rezervasyonun {{amount}} {{cur}} ödemesi {{date}} tarihine kadar. | الحجز {{ref}} عليه {{amount}} {{cur}} مستحقة قبل {{date}}. | По брони {{ref}} к {{date}} подлежит оплате {{amount}} {{cur}}. |
| `mail.readLink` | I have read this reminder | Bu hatırlatmayı okudum | لقد قرأت هذا التذكير | Я прочитал(а) это напоминание |
| `mail.expirySubject` | Contract {{no}} ends on {{date}} | {{no}} numaralı sözleşme {{date}} tarihinde bitiyor | العقد {{no}} ينتهي في {{date}} | Договор {{no}} заканчивается {{date}} |

Constraints that survive translation: `assertSafeTemplateData()` (`:7-13`) rejects any data key matching
`net|margin|markup|fee|platform|supplier|dmc|cost|commission`, so the placeholder set above is safe, but
`{{cur}}` must stay a currency code (never a symbol table that could include a supplier name).
`wrap()` (`:16-19`) hard-codes the `BED4BOOK` footer and `<div>`/`<p>` markup — the footer stays brand-only
in every language; the host direction must be set per language by the caller (`dir="rtl"` for `ar`).

---

## 6. Arabic: what has to be true before an AR voucher is usable

1. **Font coverage is not the problem.** `fc-query --format='%{charset}' server/assets/fonts/DejaVuSans.ttf`
   lists `0606-0674`, `0679-06bf`, `fb52-fba3`, `fe70-fefc` — base letters *and* presentation forms.
2. **Shaping and bidi are.** PDFKit draws each code point in logical order with its isolated form. Without a
   shaper the word is unreadable, not merely unstyled. Fix belongs in `server/` (pre-shape with a reshaper
   plus bidi reorder, or render HTML→PDF); this document only records the requirement.
3. **Column order must mirror.** The label column is x=50 width 190 and the value column x=250 width 295
   (`server/voucher.ts:108-110`). In RTL the label goes right, the value left, and the label/value baselines
   stay row-aligned (`doc.y` handling at `:107-111`).
4. **Mixed-direction values need isolation.** `B4B-...`, `PF-2026-000001`, `www.bed4book.com`,
   `founder@bed4book.com`, dates and currency codes are Latin runs inside an RTL string; wrap them in
   U+2066…U+2069 (LRI/PDI) or place them on their own line.
5. **Punctuation.** `·` separators in `headerLine`/`footer` and the `,`/`.` inside the Arabic sentences must
   be the Arabic comma `،` and full stop `.`, not the Latin equivalents.
6. **Digits.** Keep Western digits unless the owner asks otherwise; `{{n}}` substitution does no conversion.

---

## 7. Coverage counts

| Group | Keys | AR | RU | TR |
|---|---|---|---|---|
| `server/documents-i18n.ts` dictionary | 51 | 49 (missing `clientReference`, `customerReference`) | 49 (same two) | 51 |
| Dictionary rows that are real AR/RU translations | 0 of 49 | 0 | 0 | — |
| Voucher PDF keys in use | 28 | 26 present, 2 fallback | 26 present, 2 fallback | 28 |
| Voucher PDF texts with no key | 8 | 0 | 0 | 0 (row 7 is TR) |
| Mail templates | 4 | 0 | 0 | 0 |
| Live mail templates | 2 | 0 | 0 | 0 |

New keys this document proposes: **16** (6 cancellation + 10 mail) plus 7 voucher-side keys from §3 rows 1,
5, 6 (5 status keys) and the date/currency format constants. Dictionary size after the change: 51 → 67 for
EN/TR, 49 → 67 for AR/RU.

---

## 8. Existing tests and gaps

| Test | Line | What it asserts |
|---|---|---|
| `tests/server/logo-integration.test.ts` | `:39` L4, `:40` L5 | voucher embeds the logo; missing logo falls back to the wordmark and does not crash |
| `tests/server/document-language.integration.test.ts` | `:40` DL1 | `agencies.document_language` PATCH + validation, per-agency |
| `tests/server/mail.test.ts` | `:50-54` | HTML escaping and `FORBIDDEN_MAIL_FIELD` rejection |

Gaps, none of them covered today:

- No test asserts that a `tr` voucher contains Turkish labels, or that an `ar` voucher contains no English
  label except the brand.
- No test asserts that the cancellation paragraph follows `docLang` — every existing voucher assertion
  passes with the Turkish paragraph.
- No test sends `voucherReady()` or `bookingConfirmation()`, which is how both became dead code without a
  failing test.
- No test asserts AR glyph order in the produced PDF. If shaping is added, this needs a text extraction
  assertion (the PDF text stream, not a pixel diff).

---

## 9. Limits

- No PDF was rendered for this document; every claim is source-level. The AR values are proposals written
  by a non-native reviewer and need a native check before merge — `FLAG` on each AR row of §2 would be the
  honest state, and the owner should treat them as draft copy.
- The mail language source was not exercised against a live `agencies.document_language` value above `en`;
  §5 says which column to read, not what a staging send produced.
- `invoice`-style documents (proforma) use the same dictionary and the same `ratePlanTermsText`, so every
  finding in §2-§4 applies to the proforma PDF as well. Proforma-specific rows are out of scope here.
