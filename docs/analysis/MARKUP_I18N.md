# MARKUP-I18N — TR / EN / AR / RU string handles for agency customer markup and net-hide

Task: #1146 (SERHAT). Spec clause: **S1.24b** "Misafir satışında acente kârı" (owner decision 26 Nov 2026),
test IDs **S1-270 .. S1-276**. Feeds **MARKUP-2** (#1144, Claude-PC UI) and the guest offer PDF / mail of
**MARKUP-1** (#1143).

- Base branch `claude/clever-thompson-awnwcc` at `a924b722`.
- Dictionary measured at that base: `web/i18n.js`, **323 keys per language** (en = tr = ar = ru key sets),
  read with a real module import, not with grep. `mk.*` is unused today (`grep -c '"mk\.' = 0`), so the whole
  family below is new.
- Docs only. No `web/`, `server/` or spec file is changed by this task.

## 0. Where the clause lives (read this before citing a line)

**S1.24b is not on the base branch.** The base spec
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` at `a924b722` ends with S1.24 (line 330) and jumps to
S1.25. The clause text exists only at commit **`a485410`** ("docs(spec): S1.24b agency end-customer markup %
in search (S1-270..276)", PR #1120 family), where:

| Item | Location at `a485410` |
| --- | --- |
| Clause heading `## S1.24b Misafir satışında acente kârı` | line 348 |
| Clause body (four bullets) | lines 349-353 |
| Test ID line (S1-270 .. S1-276) | line 354 |
| Preceding clause S1.24 "Arama kuralları" | line 330 (on base too) |

So a doc or test that cites "S1.24b line 348" must say `a485410`, not the base head. Two of the IDs named in
the task brief: **S1-272 = "net fiyatı gizle" removes net price and profit amount from the screen**;
**S1-276 = per-user last value and agency default are remembered**. The brief lists them as "S1-272/276"
without saying which is which.

Scope of the clause: the markup applies to **all five search tabs** (Oteller / Uçuşlar / Paketler / Transfer /
Turlar), value **0-100 with at most two decimals**, and the customer price is **net x (1 + pct)**. Credit,
ledger, invoice and the amount paid to BED4BOOK stay at the agency net (S1-273/S1-274); DMC and operator must
never see the markup through any API, list or export (S1-275).

## 1. Terms (fixed once, used in all four languages)

| Concept | TR | EN | AR | RU | Note |
| --- | --- | --- | --- | --- | --- |
| The percentage field | Müşteri kârı | Customer markup | هامش ربح العميل | Наценка для клиента | The spec wording is "Müşteri kârı %". Keep the literal label in TR; other languages use their normal trade term. |
| What the agency pays | Net fiyat | Net price | السعر الصافي | Нетто-цена | Internal system name stays English (`netPrice`, `customer_markup_pct`). |
| What the guest pays | Müşteri fiyatı | Customer price | سعر العميل | Цена для клиента | Never "satış fiyatı" in TR; the spec fixes "müşteri fiyatı". |
| The difference | Kâr | Profit | الربح | Прибыль | Shown only to the agency. |
| The end customer | Misafir | Guest | الضيف | Гость | The panel role is "acente"; the end customer is "misafir". |

Rule that overrides style everywhere below: **internal names (keys, columns, API fields, audit events) are
English**, only the four display values are localised (S1.1).

## 2. Key namespace and naming contract

New family `mk.*` (markup). One namespace for the whole feature so MARKUP-2 and the guest-document code of
MARKUP-1 do not invent parallel names.

- `mk.field.*` - the input on the five search tabs.
- `mk.result.*` - the results panel and the net-hide toggle.
- `mk.booking.*` - booking form and booking detail (agency view only).
- `mk.guest.*` - guest offer PDF and guest e-mail.
- `mk.err.*` - validation messages.
- Placeholders are `{x}` (amount or percentage), `{hotel}` (hotel name), `{n}` (number of nights).
  `t()` in `web/i18n.js:1292` is a flat map lookup with **no interpolation helper**, so the caller replaces
  `{x}` itself today, or a future `fmt(key, vars)` does it. Guest documents are formatted on the server
  (`server/documents-i18n.ts` style), never in `web/`.

## 3. Table A - the field on the five search tabs (S1-270)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `mk.field.label` | Müşteri kârı % | Customer markup % | هامش ربح العميل % | Наценка для клиента % | Label of the numeric input. Short enough for the 390 px tab strip. |
| `mk.field.hint` | 0-100, en fazla 2 ondalık. Boşsa net fiyat gösterilir. | 0-100, up to 2 decimals. Empty shows the net price. | من 0 إلى 100، بحد أقصى منزلتين عشريتين. تركه فارغًا يعرض السعر الصافي. | От 0 до 100, не более двух знаков после запятой. Пусто - показывается нетто-цена. | Helper line under the field; also the ARIA `aria-describedby` text. |
| `mk.field.default` | Acente varsayılanı: {x}% | Agency default: {x}% | الإعداد الافتراضي للوكالة: {x}% | Значение по умолчанию для агентства: {x}% | Shown when the user has no personal value yet (S1-276). |
| `mk.field.remembered` | Son değeriniz: {x}% | Your last value: {x}% | آخر قيمة لك: {x}% | Ваше последнее значение: {x}% | Small caption after the first save (S1-276). |
| `mk.field.disabled` | Bu sekmede arama henüz yok | Search is not available in this tab yet | البحث غير متاح في هذا التبويب بعد | Поиск в этой вкладке пока недоступен | Keeps the field disabled with the existing "soon" state on tabs without live search (flight, package, transfer, tour). |
| `mk.err.range` | 0 ile 100 arasında bir değer girin. | Enter a value between 0 and 100. | أدخل قيمة بين 0 و100. | Введите значение от 0 до 100. | S1-270: out of range rejected. Server answer is `400`, message shows this key. |
| `mk.err.decimals` | En fazla 2 ondalık girin. | Use at most 2 decimals. | استخدم منزلتين عشريتين كحد أقصى. | Не более двух знаков после запятой. | S1-270: `12.345` rejected. Separate from range so the user knows what to fix. |
| `mk.err.number` | Geçerli bir sayı girin. | Enter a valid number. | أدخل رقمًا صالحًا. | Введите число. | Empty is valid (means "no markup"); letters and `12,5` in an en-US locale are not. |
| `mk.err.save` | Kâr oranı kaydedilemedi. Son değer korunuyor. | The markup could not be saved. Your last value is kept. | تعذر حفظ هامش الربح. تم الاحتفاظ بآخر قيمة. | Не удалось сохранить наценку. Последнее значение сохранено. | Only for the per-user memory write (S1-276). Must not block the search. |

## 4. Table B - results panel and the net-hide toggle (S1-271, S1-272)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `mk.result.customerPrice` | Müşteri fiyatı | Customer price | سعر العميل | Цена для клиента | Column/card label when a markup is set. Replaces the bare `search.price` header in that case. |
| `mk.result.applied` | Müşteri kârı: {x}% | Customer markup: {x}% | هامش ربح العميل: {x}% | Наценка для клиента: {x}% | Summary chip above the result list. |
| `mk.result.netPrice` | Net fiyat | Net price | السعر الصافي | Нетто-цена | Agency-only row. Hidden by the toggle. |
| `mk.result.profit` | Kâr: {x} | Profit: {x} | الربح: {x} | Прибыль: {x} | Agency-only row. Hidden by the toggle. |
| `mk.result.hideNet` | Net fiyatı gizle | Hide net price | إخفاء السعر الصافي | Скрыть нетто-цену | Toggle, on state (action label, not a state). |
| `mk.result.showNet` | Net fiyatı göster | Show net price | إظهار السعر الصافي | Показать нетто-цену | Toggle, off state. Needed because the toggle keeps one button whose label flips. |
| `mk.result.hidden` | Net fiyat ve kâr gizli | Net price and profit hidden | السعر الصافي والربح مخفيان | Нетто-цена и прибыль скрыты | Status line for screen readers and for the colleague looking at the screen. |
| `mk.result.onlyAgency` | Bu bilgi yalnız acentenize görünür | This is visible only to your agency | هذه المعلومات مرئية لوكالتك فقط | Эти данные видит только ваше агентство | Static note under the panel (S1-275). Also the wording to reuse if a DMC ever reports "missing field". |

Hard rule for this table: when the toggle is on, the DOM must not contain the net price or the profit at all.
A hidden-but-present value leaks through the DOM, through screenshots tools and through any future export -
that is a S1-272/S1-273 failure, not a styling choice.

## 5. Table C - booking form and booking detail (S1-274, S1-275)

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `mk.booking.customerTotal` | Misafir toplamı | Guest total | إجمالي الضيف | Итого для гостя | Booking form, above the existing `hs.payAmount` total. |
| `mk.booking.markupLine` | Müşteri kârı ({x}%) | Customer markup ({x}%) | هامش ربح العميل ({x}%) | Наценка для клиента ({x}%) | Booking detail, agency view. |
| `mk.booking.agencyOnly` | Kredi, defter ve fatura net fiyatla işlenir. | Credit, ledger and invoice use the net price. | يُحتسب الرصيد والدفتر والفاتورة بالسعر الصافي. | Кредит, реестр и счёт считаются по нетто-цене. | Explains why the ledger row differs from the guest total (S1-274). Shown to the agency, not to guests. |
| `mk.booking.unchanged` | Kâr oranı rezervasyon anında sabitlenir. | The markup is fixed when the booking is made. | يُثبَّت هامش الربح عند إنشاء الحجز. | Наценка фиксируется при создании брони. | The pct travels inside the signed quote, so a later default change does not re-price a booking. |

## 6. Table D - guest offer PDF and guest e-mail (S1-273)

These surfaces show the **customer price only**. No net price, no profit amount, no percentage, and no
"price excluding ..." wording that hints at a hidden component.

| Key | TR | EN | AR | RU | Where / note |
| --- | --- | --- | --- | --- | --- |
| `mk.guest.pdf.title` | Fiyat teklifi | Price offer | عرض سعر | Ценовое предложение | PDF heading. |
| `mk.guest.pdf.hotelLine` | {hotel} | {hotel} | {hotel} | {hotel} | Hotel name stays untranslated data. |
| `mk.guest.pdf.stayLine` | {n} gece | {n} nights | {n} ليالٍ | {n} ноч. | Nights; RU needs the plural form (see section 8). |
| `mk.guest.pdf.priceRow` | Toplam fiyat | Total price | السعر الإجمالي | Итоговая цена | The only money row on the guest document. |
| `mk.guest.pdf.perNightRow` | Gecelik fiyat | Price per night | السعر لليلة | Цена за ночь | Optional second row; still customer price only. |
| `mk.guest.pdf.validity` | Bu fiyat {x} tarihine kadar geçerlidir. | This price is valid until {x}. | هذا السعر صالح حتى {x}. | Цена действительна до {x}. | Reuse the quote validity instant; the record is a price-validity stamp, not an inventory hold. |
| `mk.guest.pdf.contact` | Sorularınız için acentenize başvurun. | Contact your agency for questions. | تواصل مع وكالتك لأي استفسار. | По вопросам обращайтесь в ваше агентство. | Footer; the guest's counterparty is the agency, not BED4BOOK. |
| `mk.guest.mail.subject` | Fiyat teklifiniz - {hotel} | Your price offer - {hotel} | عرض السعر الخاص بك - {hotel} | Ваше ценовое предложение - {hotel} | Subject line. Keep it under ~60 characters where the language allows. |
| `mk.guest.mail.intro` | Sayın misafirimiz, {hotel} için fiyat teklifimiz aşağıdadır. | Dear guest, our price offer for {hotel} is below. | عزيزنا الضيف، فيما يلي عرض السعر الخاص بـ {hotel}. | Уважаемый гость, ниже наше предложение по {hotel}. | Opening line. |
| `mk.guest.mail.priceLine` | Toplam: {x} | Total: {x} | الإجمالي: {x} | Итого: {x} | Body money line, customer price. |
| `mk.guest.mail.agency` | {agency} | {agency} | {agency} | {agency} | Sender name is the selling agency, data not a label. |
| `mk.guest.mail.footer` | Bu e-posta yalnızca alıcısına yöneliktir. | This e-mail is intended only for its recipient. | هذا البريد مخصص لمستلمه فقط. | Это письмо предназначено только для получателя. | Standard footer; keep it identical to the voucher/proforma footer wording if that ships first. |

## 7. Reuse - keys that already exist (do not add a second name)

Measured in `web/i18n.js` at `a924b722`. Line order in the file is the block order **en, tr, ar, ru**.

| Existing key | en line | tr line | ar line | ru line | Values (en / tr / ar / ru) | Use in MARKUP-2 |
| --- | --- | --- | --- | --- | --- | --- |
| `search.price` | 297 | 595 | 908 | 1233 | Price / Fiyat / السعر / Цена | Result header when **no** markup is set (keep the current header, do not replace it for everyone). |
| `hs.perNight` | 264 | 562 | 860 | 1185 | ≈ {x} / night / ≈ {x} / gece / ≈ {x} / ليلة / ≈ {x} / ночь | Per-night customer price under a result card. Reuse as is; do not retype the "≈". |
| `hs.payAmount` | 265 | 563 | 861 | 1186 | Pay in {x} / Ödeme: {x} / الدفع: {x} / К оплате: {x} | Booking form total (net path). `mk.booking.customerTotal` sits next to it. |
| `hs.book` | 253 | 551 | 849 | 1174 | Book / Rezervasyon / احجز / Забронировать | Existing CTA; the markup field must not push it below the fold. |
| `hs.detail` | 252 | 550 | 848 | 1173 | Offer details / Teklif detayı / تفاصيل العرض / Детали предложения | Detail panel where the net/profit rows live. |
| `hs.maxPrice` | 249 | 547 | 845 | 1170 | Max price / Azami fiyat / أقصى سعر / Макс. цена | Filter side only. Do **not** reuse it for the customer price label - a filter bound and a displayed price are different things. |
| `booking.amount` | 87 | 385 | 683 | 1008 | Amount / Tutar / المبلغ / Сумма | Booking detail money row (net). |
| `booking.price_corrected` | 96 | 394 | 692 | 1017 | Price corrected / Fiyat düzeltildi / تم تصحيح السعر / Цена исправлена | Existing re-price message. If a markup exists, the correction must show the corrected **customer** price next to it. |
| `hs.cancel` | 262 | 560 | 858 | 1183 | Cancellation: {x} / İptal: {x} / الإلغاء: {x} / Отмена: {x} | Existing cancellation line; unaffected by the markup. |

Reuse count: **9 keys, 0 new duplicates**. Everything else in sections 3-6 is new.

## 8. Totals, and the plural / RTL rules

New keys: **9 (field) + 8 (results) + 4 (booking) + 12 (guest) = 33**. With 9 reuses the feature needs 33 new
dictionary entries per language, so the dictionary goes **323 -> 356** per language. A later pass may merge
`mk.result.showNet`/`hideNet` into one key if the toggle renders a single label with a state attribute; that
would be 32 keys and 355. Do not merge them before the UI chooses.

Rules that apply to the new values:

1. **No interpolation in `t()`.** `web/i18n.js:1292` is `t(key, locale = language)` over a flat map. `{x}` and
   `{hotel}` are literal until the caller replaces them. Guest documents must format on the server.
2. **Russian plurals.** `mk.guest.pdf.stayLine` and any "guest" counter need three forms:
   ночь / ночи / ночей and гость / гостя / гостей. The existing `hs.perNight` uses the singular "ночь" for every
   count; that is pre-existing and out of scope, but do not copy the pattern into `mk.*`.
3. **Arabic digits and percent.** The dictionary uses Western digits everywhere and contains **no** Arabic
   percent sign (`grep -c '٪' web/i18n.js` = 0). Keep ASCII `%` and Western digits, and place the sign after the
   number in AR (`{x}%`) with an LRM (U+200E) at the end of the string so the bidi algorithm does not move it to
   the front of a following Arabic word. Never write `%{x}` in AR.
4. **Arabic layout.** `mk.field.label` sits in an RTL form; the container needs `dir="rtl"` (already set by
   `setLanguage`) and logical CSS (`padding-inline-start`, not `padding-left`) so the field and its hint align.
   Mixed `%` and Arabic text in one line is the usual break; keep the label short.
5. **Arabic guest PDF is a renderer task, not a translation task.** The voucher/proforma PDF registers only
   `DejaVuSans`, which has Arabic glyphs, but PDFKit does no shaping or bidi. So `mk.guest.pdf.*` values can be
   authored now, yet an AR guest offer PDF will render disconnected letters until the renderer work lands.
   Say "renderer gap" in the PR, not "missing translation".
6. **Turkish diacritics.** Write `kâr`, `Müşteri`, `geçerli`, `ondalık` with their diacritics; the sibling pilot
   and i18n docs carry them and an ASCII-folded string looks like a different product.
7. **Never show the field to DMC or operator roles (S1-275).** No key in `mk.*` may appear in a DMC or operator
   screen; the text must not say "hidden for you" either, because that discloses the mechanism.

## 9. Evidence table

| Claim | Proof |
| --- | --- |
| Clause text, four bullets, test ID line | spec at `a485410` lines 348-354 (not on base `a924b722`, which ends S1.24 at line 330) |
| Markup 0-100, max 2 decimals, five tabs | clause bullet 1 (line 349) + S1-270 (line 354) |
| Customer price = net x (1 + pct), rounding | clause bullet 2 (line 350) + S1-271 |
| Net-hide removes net and profit from the screen | clause bullet 2 (line 350) + S1-272 |
| Guest PDF / e-mail show customer price only | clause bullet 3 (line 351) + S1-273 |
| Booking stores pct + customer price; credit/ledger/invoice stay net | clause bullet 4 (line 352) + S1-274 |
| DMC/operator never see the markup | clause bullet 4 (line 352) + S1-275, S1.8 privacy rule |
| Per-user last value + agency default | clause bullet 1 (line 349) + S1-276 |
| 323 keys per language at base | `node` import of `web/i18n.js` at `a924b722`: en = tr = ar = ru = 323 |
| `mk.*` unused, no Arabic percent sign | `grep -c '"mk\.' web/i18n.js` = 0; `grep -c '٪' web/i18n.js` = 0 |
| `t()` has no interpolation | `web/i18n.js:1292` |
| 9 reusable keys with exact lines | section 7 table (en/tr/ar/ru line numbers) |
| AR guest PDF needs shaping/bidi | PDF font registration is `DejaVuSans` only (voucher/proforma path); PDFKit has no shaping |

## 10. Handover

- **MARKUP-2 (#1144, Claude-PC)** owns the actual `web/i18n.js` commit: 33 new keys x 4 languages, plus the
  caller-side `{x}` replacement. This doc is the handle list, not the dictionary patch.
- **MARKUP-1 (#1143, JARVIS-D)** must send the guest document labels in the guest's language; the strings in
  section 6 are written to be formatted on the server, so the mail/PDF layer needs a locale parameter
  (`server/mail/templates.ts` has none today).
- Open question for the owner, not for this lane: whether `mk.field.label` should read "Müşteri kârı %" (spec
  wording, literal) or "Kâr oranı %" (shorter, fits a 390 px strip). This doc uses the spec wording; a rename is
  one row here plus one key in the dictionary.
