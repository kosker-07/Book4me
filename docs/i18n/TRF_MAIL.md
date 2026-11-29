# TRF-MAIL — transfer pickup / change / cancel e-mails, TR / EN / AR / RU

Task #977 (SERHAT docs lane), 26 Nov 2026. Base `93b06085` (`claude/clever-thompson-awnwcc`).
**Docs only: no server code, no template file, no send call.** This is the text the transfer module needs
once it exists; the screens' strings are in `docs/analysis/TRF-I18N.md` (PR #923) and the hotel booking
mails in `docs/analysis/MAIL-I18N.md` (PR #843).

## 1. Where the requirement comes from

| Item | Anchor | Status at base |
|---|---|---|
| "Alınış saati misafire / acenteye ve otele e-posta ile bildirilir" | spec `:388` (S1.27 point 7) | no text exists |
| Supplier / operational e-mails | spec `:126` (§S1.9) | rule only; hotel mails are `paymentReminder`, `contractExpiry` |
| S1-267 e-mail notification | spec `:394` | no test; transfer tests live on PR #369 / #696 |
| Suggested pickup, hand edit kept, "review" on flight change | spec `:382` | no code (this doc supplies mail 3 wording) |
| Mail templates today | `server/mail/templates.ts:23-47` | 4 templates, English only, **no locale parameter** |
| Transfer module today | `git ls-tree -r origin/claude/clever-thompson-awnwcc server` = 0 `transfer*` files | arrives with PR #369 (`098_transfer_contracts.sql`) and PR #696 (`server/transfer-contract-routes.ts`) |

So this document is the missing content, not a patch to a running sender.

## 2. Placeholder set (shared by all five mails)

The codebase interpolates `${data.field}` in `server/mail/templates.ts`, so a `{{field}}` here maps 1:1 to
a field name. **Never** name a field `supplier*`, `dmc*`, `net*`, `cost*`, `fee*`, `margin*`, `platform*` or
`commission*`: `assertSafeTemplateData` (`server/mail/templates.ts:5-13`) throws `FORBIDDEN_MAIL_FIELD` for
those. Use `agencyName`, `hotelName`, `operatorName`.

| Placeholder | Meaning | Example |
|---|---|---|
| `{{reference}}` | transfer job reference | `TR-2026-004182` |
| `{{guestName}}` | lead passenger | `Ayşe Yılmaz` |
| `{{guestCount}}` | adult / child / infant, already formatted | `2 + 1 + 0` |
| `{{hotelName}}` | pickup or drop-off hotel | `Lara Resort` |
| `{{pickupDate}}` | date, DMC format | `2026-12-04` |
| `{{pickupTime}}` | local time, 24 h | `06:15` |
| `{{flightNo}}` | flight number | `TK 2434` |
| `{{flightTime}}` | landing or departure, local | `09:30` |
| `{{vehicleType}}` | private / shared / VIP, translated | `VIP` |
| `{{meetingPoint}}` | arrival meeting point | `Terminal 1, exit gate B` |
| `{{signboardName}}` | name on the greeting sign | `YILMAZ` |
| `{{emergencyPhone}}` | operator 24 h line | `+90 242 000 00 00` |
| `{{newPickupTime}}` | recomputed suggestion | `05:50` |
| `{{cancelReason}}` | free text from the agency | `Flight cancelled` |
| `{{passengerLines}}` | one line per guest (mail 2 only) | see §5 |

Rules that apply to every row below:

- Times are local to the airport and always printed with the date, so a 22:00 vs 06:00 leg cannot be confused.
- No price, no net, no margin, no legal or refund promise. The spec gives none of these for a transfer mail.
- Every mail has a plain-text body; the HTML is the same text in `<p>` blocks (`wrap()` in the template file).
- One language per mail, taken from the recipient (S1.8): guest and agency mail in their language, the hotel
  copy in Turkish unless the hotel record says otherwise. Never mix two languages in one mail.

## 3. Mail 1 — pickup time to agency and guest (departure)

Recipients: agency user who booked, and the guest if an address is on the job.
Trigger: job confirmed or pickup time edited.

Subject (max 60 chars):

| Lang | Subject |
|---|---|
| TR | `Transfer alınış saati {{pickupDate}} {{pickupTime}} — {{reference}}` |
| EN | `Transfer pickup {{pickupDate}} {{pickupTime}} — {{reference}}` |
| AR | `موعد الاستقبال {{pickupDate}} {{pickupTime}} — {{reference}}` |
| RU | `Время подачи {{pickupDate}} {{pickupTime}} — {{reference}}` |

Body:

**TR**
```
Sayın {{guestName}},

{{reference}} numaralı transferiniz için otelden alınış saatiniz:
Tarih ve saat: {{pickupDate}} {{pickupTime}} (yerel saat)
Otel: {{hotelName}}
Uçuş: {{flightNo}} — kalkış {{flightTime}}
Araç: {{vehicleType}}
Buluşma noktası: {{meetingPoint}}

Sorularınız için 7/24 hat: {{emergencyPhone}}
Şoför bilgisi alınış saatinden önce ayrıca paylaşılır.
```

**EN**
```
Dear {{guestName}},

Your pickup for transfer {{reference}}:
Date and time: {{pickupDate}} {{pickupTime}} (local time)
Hotel: {{hotelName}}
Flight: {{flightNo}} — departure {{flightTime}}
Vehicle: {{vehicleType}}
Meeting point: {{meetingPoint}}

24/7 line for questions: {{emergencyPhone}}
Driver details are shared separately before pickup.
```

**AR**
```
عزيزي {{guestName}}،

موعد الاستقبال للنقل {{reference}}:
التاريخ والوقت: {{pickupDate}} {{pickupTime}} (التوقيت المحلي)
الفندق: {{hotelName}}
الرحلة: {{flightNo}} — الإقلاع {{flightTime}}
المركبة: {{vehicleType}}
نقطة اللقاء: {{meetingPoint}}

خط التواصل على مدار الساعة: {{emergencyPhone}}
تُرسل بيانات السائق في رسالة منفصلة قبل موعد الاستقبال.
```

**RU**
```
Здравствуйте, {{guestName}},

Время подачи для трансфера {{reference}}:
Дата и время: {{pickupDate}} {{pickupTime}} (местное время)
Отель: {{hotelName}}
Рейс: {{flightNo}} — вылет {{flightTime}}
Автомобиль: {{vehicleType}}
Место встречи: {{meetingPoint}}

Круглосуточная линия: {{emergencyPhone}}
Данные водителя приходят отдельным сообщением до подачи.
```

## 4. Mail 2 — daily pickup list to the hotel

Recipient: the hotel's transfer contact. One mail per hotel per day, several guests in one table.
Trigger: operations publishes the day's list (spec `:388`, "otel bazında alınış saati listesi").

Subject:

| Lang | Subject |
|---|---|
| TR | `{{pickupDate}} alınış listesi — {{hotelName}} ({{guestCount}} misafir)` |
| EN | `Pickups {{pickupDate}} — {{hotelName}}` |
| AR | `قائمة الاستقبال {{pickupDate}} — {{hotelName}}` |
| RU | `Подачи {{pickupDate}} — {{hotelName}}` |

Body: a short header, then `{{passengerLines}}`, one line per job, then the 24/7 line.

```
{{pickupTime}} | {{guestName}} ({{guestCount}}) | {{flightNo}} {{flightTime}} | {{vehicleType}}
```

Header per language:

| Lang | Body |
|---|---|
| TR | `Sayın {{hotelName}},\n\n{{pickupDate}} için alınış listemiz aşağıdadır. Misafirleri resepsiyondan alacağız.\n\n{{passengerLines}}\n\nDeğişiklik olursa aynı gün yazarız. 7/24 hat: {{emergencyPhone}}` |
| EN | `Dear {{hotelName}},\n\nBelow are the pickups for {{pickupDate}}. Guests are collected from reception.\n\n{{passengerLines}}\n\nWe write again the same day if anything changes. 24/7 line: {{emergencyPhone}}` |
| AR | `عزيزي {{hotelName}}،\n\nفيما يلي قائمة الاستقبال ليوم {{pickupDate}}. نستقبل الضيوف من الاستقبال.\n\n{{passengerLines}}\n\nسنراسلكم في اليوم نفسه عند أي تغيير. خط التواصل: {{emergencyPhone}}` |
| RU | `Здравствуйте, {{hotelName}},\n\nНиже список подач на {{pickupDate}}. Гостей забираем со стойки регистрации.\n\n{{passengerLines}}\n\nПри изменениях напишем в тот же день. Круглосуточная линия: {{emergencyPhone}}` |

No prices, no agency identity, no guest phone numbers in the hotel copy.

## 5. Mail 3 — change notice after a flight-time change

Recipients: agency, guest, and the hotel when the time moves more than 30 minutes.
Trigger: flight time edited on the job (spec `:382`). A hand-edited pickup time is **not** overwritten; it is
marked "review", so the mail says "to be confirmed" (`teyit bekliyor` / `to be confirmed` / `قيد التأكيد` /
`ожидает подтверждения`).

Subject (max 60 chars):

| Lang | Subject |
|---|---|
| TR | `Transfer saati değişti — {{reference}}` |
| EN | `Transfer time changed — {{reference}}` |
| AR | `تغيّر موعد النقل — {{reference}}` |
| RU | `Время трансфера изменилось — {{reference}}` |

Body:

**TR**
```
Sayın {{guestName}},

{{reference}} numaralı transferin uçuş saati güncellendi: {{flightNo}} — yeni kalkış {{flightTime}}.
Yeni önerilen alınış saati: {{newPickupTime}} (yerel saat), teyit bekliyor.
Operasyon teyit ettiğinde ayrıca yazarız. Önceden girdiğiniz saat varsa korunur ve gözden geçirilir.

7/24 hat: {{emergencyPhone}}
```

**EN**
```
Dear {{guestName}},

The flight time for transfer {{reference}} changed: {{flightNo}} — new departure {{flightTime}}.
New suggested pickup: {{newPickupTime}} (local time), to be confirmed.
We write again once operations confirms. A time you entered earlier is kept for review.

24/7 line: {{emergencyPhone}}
```

**AR**
```
عزيزي {{guestName}}،

تم تحديث وقت الرحلة للنقل {{reference}}: {{flightNo}} — الإقلاع الجديد {{flightTime}}.
موعد الاستقبال المقترح الجديد: {{newPickupTime}} (التوقيت المحلي)، قيد التأكيد.
سنراسلك عند تأكيد العمليات. الوقت الذي أدخلته سابقًا محفوظ للمراجعة.

خط التواصل على مدار الساعة: {{emergencyPhone}}
```

**RU**
```
Здравствуйте, {{guestName}},

Время рейса для трансфера {{reference}} изменилось: {{flightNo}} — новый вылет {{flightTime}}.
Новое предложенное время подачи: {{newPickupTime}} (местное время), ожидает подтверждения.
Напишем после подтверждения. Ранее указанное вами время сохранено для проверки.

Круглосуточная линия: {{emergencyPhone}}
```

## 6. Mail 4 — arrival greeting information

Recipient: agency and guest, plus the driver sheet copy for operations.
Trigger: arrival job confirmed. Arrival uses the landing time, **not** the pickup table (spec `:382`).

Subject:

| Lang | Subject |
|---|---|
| TR | `Karşılama bilgisi {{pickupDate}} {{flightTime}} — {{reference}}` |
| EN | `Arrival greeting {{pickupDate}} {{flightTime}} — {{reference}}` |
| AR | `معلومات الاستقبال {{pickupDate}} {{flightTime}} — {{reference}}` |
| RU | `Встреча в аэропорту {{pickupDate}} {{flightTime}} — {{reference}}` |

Body:

**TR**
```
Sayın {{guestName}},

{{flightNo}} uçuşuyla {{flightTime}} (yerel saat) inişinizde sizi havalimanında karşılayacağız.
Buluşma noktası: {{meetingPoint}}
Tabelada adınız: {{signboardName}}
Araç: {{vehicleType}} — otel: {{hotelName}}

Uçuşunuz rötar yaparsa bekliyoruz, ek bilgi için: {{emergencyPhone}}
```

**EN**
```
Dear {{guestName}},

We meet you at the airport on arrival of {{flightNo}} at {{flightTime}} (local time).
Meeting point: {{meetingPoint}}
Name on the sign: {{signboardName}}
Vehicle: {{vehicleType}} — hotel: {{hotelName}}

If your flight is delayed we wait. For updates: {{emergencyPhone}}
```

**AR**
```
عزيزي {{guestName}}،

نستقبلكم في المطار عند وصول الرحلة {{flightNo}} الساعة {{flightTime}} (التوقيت المحلي).
نقطة اللقاء: {{meetingPoint}}
الاسم على اللوحة: {{signboardName}}
المركبة: {{vehicleType}} — الفندق: {{hotelName}}

إذا تأخرت الرحلة ننتظر. للمستجدات: {{emergencyPhone}}
```

**RU**
```
Здравствуйте, {{guestName}},

Мы встречаем вас в аэропорту по прилёту {{flightNo}} в {{flightTime}} (местное время).
Место встречи: {{meetingPoint}}
Имя на табличке: {{signboardName}}
Автомобиль: {{vehicleType}} — отель: {{hotelName}}

При задержке рейса мы ждём. Для связи: {{emergencyPhone}}
```

## 7. Mail 5 — cancellation notice

Recipients: hotel, and the guest / agency who cancelled. Trigger: job cancelled (S1-266 status change).

Subject:

| Lang | Subject |
|---|---|
| TR | `Transfer iptal edildi — {{reference}}` |
| EN | `Transfer cancelled — {{reference}}` |
| AR | `تم إلغاء النقل — {{reference}}` |
| RU | `Трансфер отменён — {{reference}}` |

Body:

**TR**
```
Sayın {{guestName}},

{{reference}} numaralı transfer iptal edildi.
Tarih: {{pickupDate}} {{pickupTime}} — otel: {{hotelName}}
Neden: {{cancelReason}}

Bu transfer için ücret veya iade bilgisi bu mesajda yer almaz; sözleşme koşulları geçerlidir.
7/24 hat: {{emergencyPhone}}
```

**EN**
```
Dear {{guestName}},

Transfer {{reference}} has been cancelled.
Date: {{pickupDate}} {{pickupTime}} — hotel: {{hotelName}}
Reason: {{cancelReason}}

This message carries no charge or refund information; the contract terms apply.
24/7 line: {{emergencyPhone}}
```

**AR**
```
عزيزي {{guestName}}،

تم إلغاء النقل {{reference}}.
التاريخ: {{pickupDate}} {{pickupTime}} — الفندق: {{hotelName}}
السبب: {{cancelReason}}

لا تتضمن هذه الرسالة معلومات عن الرسوم أو الاسترداد؛ تُطبق شروط العقد.
خط التواصل: {{emergencyPhone}}
```

**RU**
```
Здравствуйте, {{guestName}},

Трансфер {{reference}} отменён.
Дата: {{pickupDate}} {{pickupTime}} — отель: {{hotelName}}
Причина: {{cancelReason}}

В этом сообщении нет данных о платеже или возврате; действуют условия договора.
Круглосуточная линия: {{emergencyPhone}}
```

## 8. Language and layout rules

- **AR**: set `lang="ar" dir="rtl"` on the mail HTML, keep `{{flightNo}}`, `{{reference}}`, times and phone
  numbers as Latin runs (they must not be reordered), and do not uppercase anything. The 24/7 line stays last.
- **RU**: avoid counting words after numbers. `гостей: {{guestCount}}`, `Рейс: {{flightNo}}` — colon form needs
  no plural declension. If a future text needs "через N часов", it needs the three forms and a formatter.
- **TR**: use `siz` form, no exclamation marks; the `-ınız` suffixes in the samples already assume a single
  guest and must not be generated per guest.
- **EN** is the fallback when a language has no text, same as `t()` in `web/i18n.js`.
- Subject length budget: 60 characters for TR/EN/RU, 55 for AR, so mobile clients do not truncate the reference.
- Body: 5 to 9 short lines, 78 characters per line max, so the text part renders in a narrow client.

## 9. What the code needs (not in this task)

1. Five functions next to the existing ones in `server/mail/templates.ts`, each taking `(locale, data)`:
   `trfPickupNotice`, `trfHotelPickupList`, `trfPickupChange`, `trfArrivalGreeting`, `trfCancelNotice`.
2. A locale source per recipient: agency language, guest language, hotel default TR. Today no template takes a
   language, so this is a signature change for the whole module, not only for transfer.
3. `{{passengerLines}}` is pre-rendered text; it must be escaped per line and capped (for example 50 rows) so a
   busy day does not produce one huge mail.
4. Tests worth adding with the module: one snapshot per mail per language, a `FORBIDDEN_MAIL_FIELD` case for a
   `supplierName` key, and an AR case that asserts `dir="rtl"`.

## 10. Evidence table

| Claim | Anchor | Verified |
|---|---|---|
| Pickup time is e-mailed to guest/agency and hotel | spec `:388` | yes |
| Arrival greeting uses landing time | spec `:382` | yes |
| Flight change flags hand-edited time "review" | spec `:382` | yes |
| S1-267 includes e-mail notification | spec `:394` | yes |
| S1.9 covers supplier e-mails | spec `:126` | yes |
| Existing mail templates are English only, no locale | `server/mail/templates.ts:23-47` | yes |
| Forbidden fields are rejected | `server/mail/templates.ts:5-13` | yes |
| No transfer mail exists at base | `git ls-tree -r … server | grep -c transfer` = 0 | yes |
| Transfer code arrives with PR #369 / PR #696 | those PRs' file lists | yes |

## 11. Questions this text does not answer

- Does the pilot want the hotel copy in Turkish only, or in the hotel's contract language? Assumed TR.
- Is the guest mail allowed at all when the booking came from an agency (S1.8 privacy)? Assumed yes, guest is the
  passenger and the mail carries no price; Claude to confirm.
- Which sender address and reply-to? That is `server/mail/addresses.ts` policy, not text.
