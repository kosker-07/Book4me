# DOC-I18N review — contract, proforma and voucher texts (EN/AR/RU)

Docs-only review for #520, S1 follow-up to the language rule of Proje_Sartnamesi
(contract in the reader's chosen language; `agencies.document_language` for voucher and
proforma). No `server/` or `web/` change. Base: `claude/clever-thompson-awnwcc` @ `39ea41e`.
`onboarding-routes.ts` refs are re-anchored to base `a39becf4` (2026-11-26): #1000 inserted 40 lines at `:207`, so the pre-#1000 numbers `:225-250` / `:337-366` are `:265-290` / `:377-406` today.

## Spec and existing test mapping

**Spec section:** `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` **§S1.8 — Değişmez ürün sahibi kuralları ve dil** (line 104). The rule: contracts are read in the reader's chosen language; `agencies.document_language` applies only to voucher and proforma. The section's Test ID line (108) names **S1-070** (marketplace privacy), **S1-071** (proforma seller = BED4BOOK), **S1-072** (interface language: user profile → browser → English, no IP detection; contract in the reader's language; `document_language` for voucher/proforma) and **S1-073** (regression).

**Existing tests that pin the rule today** — this review adds none, because it is docs-only:

| Test ID | File | Pins |
|---|---|---|
| DL1 | `tests/server/document-language.integration.test.ts:40` | agency `document_language` PATCH + validation |
| DL2 | `tests/server/document-language.integration.test.ts:81` | voucher language follows `document_language` |
| DL3 | `tests/server/document-language.integration.test.ts:135` | proforma language + seller hidden |
| S1-072a..d | `tests/server/user-language.integration.test.ts:41,46,63,75` | language endpoints, persistence + audit, only TR/EN/AR/RU, per-user scope |
| J20 | `tests/server/language.test.ts:5` | supported profile languages are en/tr/ar/ru only |
| S1-071 / GL4 / J24 | `tests/server/j24-proforma-issuer.integration.test.ts`, `tests/server/gl4-proforma-issuer-config.integration.test.ts` | proforma issuer identity |

**Not covered by any of these tests** (the gaps this review quantifies): the ar/ru dictionaries are byte-identical EN copies (no test asserts a non-EN document value), `customerReference` and `clientReference` are missing in ar/ru, and Arabic has no glyph/shaping/RTL support. Those are the follow-ups DOC-I18N-1..6 below.

## 1. Scope and method

Read-only inspection of:

- `server/documents-i18n.ts` — the only document dictionary (`dict`, `t()`, `docLangOf()`);
- `server/voucher.ts`, `server/proforma.ts` — the two renderers (`docLangOf()` at
  `voucher.ts:47`, `proforma.ts:55`; DejaVuSans fonts at `voucher.ts:11-12`,
  `proforma.ts:10-11`);
- `server/migrations/070_agency_document_language.sql` — `document_language` accepts
  `en|tr|ar|ru`, default `en`;
- `server/onboarding-routes.ts:265-290` + `server/migrations/079_dmc_contract.sql` — the
  DMC contract side of the rule.

Key counts were extracted with a small parser over the four dictionary blocks and
compared per language; the table below was generated from that output, so every current
value is verbatim from the source.

## 2. Inventory and parity

| language | keys | notes |
|---|---|---|
| en | 51 | reference dictionary and the fallback |
| tr | 51 | complete, but two strings kept in English and one wrong word order |
| ar | 49 | **every value is a copy of English**; `customerReference` and `clientReference` absent |
| ru | 49 | same as ar |

`t()` resolves `dict[lang]?.[key] ?? dict["en"][key] ?? key`, so the two absent Arabic and
Russian keys fall back to English silently, and a wrong key name renders as the key itself.
There is no compile-time key type and no parity test, so this drift is invisible to CI.

## 3. Review table

`= EN` in the AR/RU column means the stored value is byte-identical to the English string,
i.e. the language is not translated at all. Proposed text is the text to put into the
dictionary; a `TR:`/`EN:` entry means that language changes too.

| key | TR source | EN | AR current | RU current | problem | proposed text |
|---|---|---|---|---|---|---|
| `pdfTitleVoucher` | BED4BOOK Voucher {{no}} | BED4BOOK Voucher {{no}} | = EN | = EN | no-translation; TR keeps EN 'Voucher' | AR: قسيمة BED4BOOK {{no}} · RU: Ваучер BED4BOOK {{no}} · TR: BED4BOOK Vauçeri {{no}} |
| `pdfSubjectVoucher` | Konaklama voucher {{no}} | Accommodation voucher {{no}} | = EN | = EN | no-translation; TR keeps EN 'voucher' | AR: قسيمة إقامة {{no}} · RU: Ваучер на проживание {{no}} · TR: Konaklama vauçeri {{no}} |
| `headerLine` | Hotel Wholesale Platform · www.bed4book.com | Hotel Wholesale Platform · www.bed4book.com | = EN | = EN | no-translation; TR is still English; bare URL inside RTL text | AR: منصة بيع الفنادق بالجملة · ‎www.bed4book.com‎ · RU: Оптовая платформа бронирования отелей · www.bed4book.com · TR: Otel Toptan Satış Platformu · www.bed4book.com |
| `docTitleVoucher` | Konaklama Voucher'ı | Accommodation Voucher | = EN | = EN | no-translation; TR suffix 'Voucher'ı is broken (vowel + apostrophe) | AR: قسيمة إقامة · RU: Ваучер на проживание · TR: Konaklama Vauçeri |
| `docTitleProforma` | Proforma | Proforma | = EN | = EN | no-translation | AR: فاتورة أولية · RU: Проформа |
| `pdfSubjectProforma` | Proforma {{no}} için rezerve {{bookingNo}} | Proforma {{no}} for booking {{bookingNo}} | = EN | = EN | no-translation; TR literal word order ('için rezerve') | AR: فاتورة أولية {{no}} للحجز {{bookingNo}} · RU: Проформа {{no}} по брони {{bookingNo}} · TR: Rezervasyon {{bookingNo}} için proforma {{no}} |
| `notTaxInvoice` | Vergi faturası değildir | Not a tax invoice | = EN | = EN | no-translation; legal term | AR: ليست فاتورة ضريبية · RU: Не является налоговым счётом-фактурой |
| `issued` | Düzenlenme | Issued | = EN | = EN | no-translation | AR: تاريخ الإصدار · RU: Дата выдачи |
| `seller` | Satıcı | Seller | = EN | = EN | no-translation | AR: البائع · RU: Продавец |
| `agency` | Acente | Agency | = EN | = EN | no-translation | AR: الوكالة · RU: Агентство |
| `bookingNo` | Rezervasyon No | Booking No | = EN | = EN | no-translation | AR: رقم الحجز · RU: Номер брони |
| `customerReference` | Müşteri referansı | Customer reference | — missing | — missing | missing-key in ar/ru (silent EN fallback); no-translation | AR: مرجع العميل · RU: Ссылка клиента |
| `clientReference` | BED4BOOK referansı | Client reference | — missing | — missing | missing-key in ar/ru; EN label contradicts its value (B4B-… = our reference) | AR: مرجع BED4BOOK · RU: Ссылка BED4BOOK · EN: BED4BOOK reference |
| `status` | Durum | Status | = EN | = EN | no-translation | AR: الحالة · RU: Статус |
| `statusApproved` | Onaylandı | Confirmed | = EN | = EN | no-translation | AR: مؤكد · RU: Подтверждено |
| `hotel` | Otel | Hotel | = EN | = EN | no-translation | AR: الفندق · RU: Отель |
| `location` | Konum | Location | = EN | = EN | no-translation | AR: الموقع · RU: Местоположение |
| `checkIn` | Giriş | Check-in | = EN | = EN | no-translation | AR: تاريخ الوصول · RU: Заезд |
| `checkOut` | Çıkış | Check-out | = EN | = EN | no-translation | AR: تاريخ المغادرة · RU: Выезд |
| `nights` | Gece | Nights | = EN | = EN | no-translation | AR: عدد الليالي · RU: Ночей |
| `room` | Oda | Room | = EN | = EN | no-translation | AR: الغرفة · RU: Номер |
| `board` | Pansiyon | Board | = EN | = EN | no-translation; TR 'Pansiyon' is the hotel term, EN 'Board' is opaque | AR: نوع الإقامة · RU: Питание |
| `cancellation` | İptal ve ödeme | Cancellation and payment | = EN | = EN | no-translation | AR: الإلغاء والدفع · RU: Отмена и оплата |
| `guest` | Misafir | Guest | = EN | = EN | no-translation | AR: النزيل · RU: Гость |
| `occupancy` | Kişi | Occupancy | = EN | = EN | no-translation; TR 'Kişi' is a guess for EN 'Occupancy' | AR: عدد الأشخاص · RU: Размещение |
| `perRoom` | Oda dağılımı | Per-room occupancy | = EN | = EN | no-translation | AR: الإشغال لكل غرفة · RU: Размещение по номерам |
| `nationality` | Uyruk | Nationality | = EN | = EN | no-translation | AR: الجنسية · RU: Гражданство |
| `operationNote` | Operasyon notu | Operation notes | = EN | = EN | no-translation; EN label is plural, value is a single note | AR: ملاحظات التشغيل · RU: Примечания по заезду · EN: Operation note |
| `adult` | yetişkin | adult | = EN | = EN | no-translation; EN/TR lowercase is fine mid-sentence | AR: بالغ · RU: взрослый |
| `child` | çocuk | child | = EN | = EN | no-translation | AR: طفل · RU: ребёнок |
| `footer` | BED4BOOK · www.bed4book.com · founder@bed4book.com | BED4BOOK · www.bed4book.com · founder@bed4book.com | = EN | = EN | ok — brand and contact only, same string in every language | AR: BED4BOOK · www.bed4book.com · founder@bed4book.com · RU: BED4BOOK · www.bed4book.com · founder@bed4book.com |
| `proformaInfo` | Bu belge ödeme öncesi bilgilendirme amaçlıdır; vergi faturası veya e-fatura değildir. Tutarlar rezervasyon anında dondurulmuş fiyat ve kurlara dayanır. | This document is for information before payment; it is not a tax invoice or e-invoice. Amounts are based on the price and exchange rates frozen at booking. | = EN | = EN | no-translation; legal disclaimer | AR: هذا المستند للاطلاع قبل الدفع وليس فاتورة ضريبية أو فاتورة إلكترونية. تعتمد المبالغ على السعر وأسعار الصرف المثبتة وقت الحجز. · RU: Этот документ носит информационный характер до оплаты; он не является налоговым счётом-фактурой или электронным счётом. Суммы рассчитаны по ценам и курсам, зафиксированным при бронировании. |
| `proformaNo` | Proforma No | Proforma No | = EN | = EN | no-translation | AR: رقم الفاتورة الأولية · RU: Номер проформы |
| `proformaVersion` | sürüm {{v}} | version {{v}} | = EN | = EN | no-translation | AR: الإصدار {{v}} · RU: версия {{v}} |
| `proformaReplaces` | , {{no}} yerine | , replaces {{no}} | = EN | = EN | no-translation; leading comma must be the Arabic comma in RTL | AR: ، يحل محل {{no}} · RU: , заменяет {{no}} |
| `sellerLegal` | Satıcı ünvanı | Seller legal name | = EN | = EN | no-translation | AR: الاسم القانوني للبائع · RU: Юридическое наименование продавца |
| `sellerAddress` | Adres | Address | = EN | = EN | no-translation | AR: العنوان · RU: Адрес |
| `sellerTaxOffice` | Vergi Dairesi | Tax Office | = EN | = EN | no-translation; legal term | AR: مكتب الضرائب · RU: Налоговая инспекция |
| `sellerTaxNumber` | Vergi No | Tax Number | = EN | = EN | no-translation; legal term | AR: الرقم الضريبي · RU: Налоговый номер |
| `sellerPhone` | Telefon | Phone | = EN | = EN | no-translation | AR: الهاتف · RU: Телефон |
| `sellerEmail` | E-posta | Email | = EN | = EN | no-translation | AR: البريد الإلكتروني · RU: Эл. почта |
| `stay` | Konaklama | Stay | = EN | = EN | no-translation | AR: الإقامة · RU: Проживание |
| `contractAmount` | Kontrat tutarı | Contract amount | = EN | = EN | no-translation; legal term | AR: مبلغ العقد · RU: Сумма по договору |
| `paymentAmount` | Ödenecek tutar | Amount payable | = EN | = EN | no-translation | AR: المبلغ المستحق · RU: Сумма к оплате |
| `exchangeRate` | Kur | Exchange rate | = EN | = EN | no-translation | AR: سعر الصرف · RU: Курс обмена |
| `rounding` | yuvarlama: half-up | rounding: half-up | = EN | = EN | no-translation; 'half-up' left in English in every language | AR: التقريب: half-up · RU: округление: half-up |
| `guests` | Misafirler | Guests | = EN | = EN | no-translation | AR: الضيوف · RU: Гости |
| `roomsCount` | oda | rooms | = EN | = EN | no-translation; TR bare 'oda' is not a count label | AR: غرف · RU: номеров |
| `adults` | yetişkin | adults | = EN | = EN | no-translation | AR: بالغون · RU: взрослых |
| `children` | çocuk | children | = EN | = EN | no-translation | AR: أطفال · RU: детей |
| `roomNo` | Oda {{n}} | Room {{n}} | = EN | = EN | no-translation | AR: الغرفة {{n}} · RU: Номер {{n}} |

## 4. Structural findings (blockers that a text patch cannot fix)

1. **Arabic and Russian are not translated.** 49 of 51 keys per language are literal copies
   of English. An agency with `document_language = 'ar'` or `'ru'` gets an English PDF.
2. **Arabic cannot render in the current fonts.** Voucher and proforma register only
   `DejaVuSans.ttf` / `DejaVuSans-Bold.ttf`. DejaVu Sans has no Arabic glyphs, so the
   proposed Arabic strings would print as blank boxes. An Arabic-capable font is needed
   (for example Noto Naskh Arabic or Amiri), bundled like the current assets.
3. **No bidi or shaping.** PDFKit writes text left to right without Arabic shaping or
   bidi reordering, and both renderers lay out fixed left-aligned label/value columns
   (`voucher.ts`, `proforma.ts`). Translated Arabic needs at least a shaping step and a
   mirrored column order, plus the LRM isolate proposed for `headerLine`.
   Treat 2 and 3 as one follow-up: Arabic support is a renderer task, not a dictionary task.
4. **Silent English fallback.** A missing key prints English with no log line. The
   proposed parity test (task DOC-I18N-1) makes the 49/51 gap fail loudly before this ships.
5. **Turkish quality.** Three defects: `pdfSubjectProforma` word order
   ("için rezerve"), `docTitleVoucher` suffix ("Voucher'ı"), and `headerLine` left in
   English. `occupancy` ("Kişi") and `roomsCount` ("oda") read as guesses.
6. **Label/value mismatch.** `clientReference` renders the booking's `client_reference`,
   which is the platform-side `B4B-…` reference (see `089_supplier_bookings.sql:5-17`).
   The TR string says "BED4BOOK referansı" and is right; the EN string says "Client
   reference" and misleads. Align EN to TR instead of the reverse.
7. **Pluralisation is a word list.** `adults`/`children`/`roomsCount` are bare words and
   the renderers glue them to numbers ("2 adults"). Russian needs 1/2-4/5+ forms and
   Arabic needs dual/plural forms. Follow-up DOC-I18N-4 covers this; do not paper over it
   with one form per language.

## 5. The contract half of the rule is not implemented

`dmc_signatures.language` records which language the DMC signatory chose
(`onboarding-routes.ts:377-406`), and `GET /api/operator/dmcs/:id/contracts/:version`
returns the contract. But `dmc_contracts` stores only term dates, services, currencies and
free-text `extra_terms`/`payment_terms` (`079_dmc_contract.sql:9-30`). There is no
translated contract template and no per-language contract body. So "the contract in the
reader's chosen language" today means only "the choice is recorded". Two options:

- (a) add a versioned contract template per language and render it at signature time, with
  the signature pointing at template version + language; or
- (b) state in the contract flow that the contract body is officer-authored and the
  language field records the signer's acknowledgement language only.

Recommendation: (b) for the current scope, because (a) needs legal text per language and a
template-version model that does not exist yet. Decide before writing the follow-up task.

## 6. Follow-up code tasks (for a code worker, not this lane)

- **DOC-I18N-1 — dictionary parity gate.** Typed key union, and a test that every language
  has exactly the EN key set. Acceptance: a removed `ar` key fails `npm run test:server`.
- **DOC-I18N-2 — AR/RU dictionary fill.** Apply the proposed column above (or the owner's
  corrected text). Acceptance: `t()` returns non-EN text for all keys in `ar`/`ru`;
  snapshot of a rendered voucher/proforma per language.
- **DOC-I18N-3 — Arabic rendering.** Bundle an Arabic font, shape and reorder bidi text,
  mirror the label/value columns for `dir=rtl`. Acceptance: Arabic voucher and proforma
  PNGs show connected glyphs and right-aligned columns; no box glyphs.
- **DOC-I18N-4 — plural forms.** Number-aware forms for `adults`, `children`,
  `roomsCount` (and `nights` in Russian). Acceptance: ru renders 1/2-4/5+ forms, ar renders
  dual.
- **DOC-I18N-5 — TR/EN typos from §3.** Three TR strings plus the EN `clientReference`
  and `operationNote` labels. Acceptance: diff is dictionary-only.
- **DOC-I18N-6 — contract language decision.** Implement (a) or (b) from §5 and document
  it in the contract flow. Acceptance: the signing UI and the audit trail state the same
  rule.

## 7. Open owner questions

1. Arabic and Russian are offered in `document_language` (070 check constraint), yet no
   translation exists. Should the API reject `ar`/`ru` until DOC-I18N-2/3 ship, or keep
   accepting them and print English?
2. Is `clientReference` the platform reference (`B4B-…`) on every document type, or only on
   supplier bookings? The proposed EN label assumes "yes".
3. Who owns the legal wording of `proformaInfo`, `notTaxInvoice` and the tax-field labels
   per market? The proposed Arabic/Russian text is a faithful translation, not legal advice.
4. For §5, option (a) or (b)?
5. Should `headerLine` keep the English product name ("Hotel Wholesale Platform") as a brand
   string instead of translating it?

## 8. What was verified (read-only)

- Key sets and values: parser over `server/documents-i18n.ts`; en/tr 51 keys, ar/ru 49,
  missing `customerReference` and `clientReference`.
- Language plumbing: `docLangOf()` used by both renderers; `document_language` constrained
  to `en,tr,ar,ru` (migration 070); no `bidi`/Arabic shaping dependency in the renderers.
- Fonts: only `DejaVuSans` regular and bold are registered.
- Contract: `dmc_contracts` columns inspected; no language columns; only
  `dmc_signatures.language`.
- No test run: docs-only change, no code touched.
