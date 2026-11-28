# PILOT-SUPPORT — problem reporting, triage and FAQ (TR / EN)

Task #821. M5 pilot starts **Monday 14 December**: one DMC and its sub-agencies, two weeks. This page is
the pilot's single reference for *"something is wrong — what do I do, who acts, how fast"*.

Docs only. Sources reused: `docs/PRODUCTION_READINESS.md` §5 (release and rollback), §6 (pre-live gates),
§9.3 (smoke checks), §9.4 (RTO/RPO); `docs/analysis/PILOT-GUIDE-DMC.md` (#790),
`docs/analysis/PILOT-GUIDE-AGENCY.md` (#791), `docs/analysis/PILOT-ACCEPT.md` (#760),
`docs/analysis/STAGING-CHECK-V1.md` (#806, PR — not on base at the time of writing),
`docs/analysis/PERF-ICONS.md` (#820), `docs/analysis/I18N-ERRTEXT.md` (#819).
Spec files (`docs/BED4BOOK_Sartname_*.md`) are untouched.

Base `d7d9b23`. Turkish first, English in the same structure (§1-§5 each carry a `TR` and an `EN` block).

---

# Bölüm A — Türkçe

## 1. Arıza nasıl bildirilir

Pilot kullanıcı bir sorun gördüğünde **tek bir GitHub kaydı** açar: `kosker-07/Book4me` deposunda başlık
`[PILOT][P0|P1|P2] <tek satır>` (örnek: `[PILOT][P1] Rezervasyon onaylandı ama voucher üretilmiyor`).
Başlıktaki seviye zorunlu, çünkü bu depoda öncelik etiket değil **başlık işaretidir** (P0 işler `P0 `
önekiyle durur) ve triyaj başlığı okuyarak başlar.

### Gönderilmesi gerekenler

| Alan | Neden | Nereden |
|---|---|---|
| Ekran görüntüsü (tam ekran) | Hata kodunu ve o anki sekmeyi gösterir | Tarayıcı |
| **Hata kodu** (`{ "error": "PRICE_CHANGED" }` gibi) | Sunucu tüm hataları bu zarfla döner; kod olmadan triyaj tahmine döner | Ekran / ağ paneli |
| Saat (dakika dahil) + saat dilimi | Log ve ledger kaydını eşlemek için | — |
| Rezervasyon numarası (uuid) | Rezervasyon, voucher, proforma ve iptal kayıtları bu id ile bağlı | Rezervasyon listesi |
| Yapılan adımlar (1-2-3) | Tekrar üretilebilirlik | — |
| Kullanıcı e-postası ve rol (DMC / acente / back office) | Yetki hatası ile veri hatasını ayırır | — |
| Arama parametreleri (otel, giriş-çıkış, oda, misafir sayısı) | "Otel çıkmıyor" şikâyetinin tek kanıtı | Arama ekranı |
| Tarayıcı ve sürüm | Yazı tipi/RTL/dosya önbelleği sorunları | — |

### Asla gönderilmeyecekler

- Şifre, 2FA kodu veya yedek kod, oturum çerezi, API anahtarı.
- Kart numarası, CVV, banka bilgisi.
- Misafir pasaport/tc kimlik görüntüsü, tam doğum tarihi. Misafir adı yeterli.
- Müşteriye ait tam adres veya telefon. Gerekliyse booking id verin, triyaj kaydı açar.

Ekran görüntüsü alırken sağ üstteki kullanıcı menüsünü kapatmaya gerek yok; ama **ağ panelinde
`Authorization` başlığı görünen bir kare almayın**. Token görünürse kareyi kırpın, kaydı yeniden açın.

## 2. Önem seviyeleri

| Seviye | Tanım | V1 otel akışından örnek | İlk yanıt (öneri) | Geçici çözüm hedefi |
|---|---|---|---|---|
| **P0** | Para veya rezervasyon kaybı, tüm pilotun çalışamaması, veri sızıntısı | Onaylanmış rezervasyonda otel yok / çift rezervasyon; ledger bakiyesi rezervasyonla uyuşmuyor; tüm kullanıcılar giriş yapamıyor; bir acentenin verisi başka acentede görünüyor | 30 dk içinde onay | 4 saat içinde durdurma veya geri alma |
| **P1** | Akışın bir adımı tıkalı, geçici çözüm var | Voucher üretilmiyor (onaylı rezervasyon), proforma üretilmiyor, iptal yapılamıyor, `PRICE_CHANGED` sürekli tekrar ediyor, arama sonuç vermiyor tek otelde | 4 saat içinde onay | 1 iş günü |
| **P2** | Kozmetik, yavaşlık, anlaşılmaz mesaj | Türkçe metin İngilizce görünüyor, ikonlar geç yükleniyor, mobilde başlık taşıyor, "AI yapılandırılmadı" mesajı yanıltıcı | 1 iş günü | Sürüm planına girer |

Süreler **sahibin onayına sunulan öneridir** (`docs/PRODUCTION_READINESS.md` §9.4 RTO ≤ 2 saat,
RPO ≤ 24 saat ile uyumlu). Pilot iki hafta olduğu için P0 hedefi RTO'nun altında tutuldu.

Seviye nasıl seçilir: "kullanıcı işini bitirebiliyor mu?" Hayır ve parasal sonuç var → P0. Hayır, ama
başka yolla bitebiliyor → P1. Evet, sadece rahatsız → P2.

## 3. Triyaj akışı ve kim ne yapar

1. **Kaydı açan** (pilot kullanıcı veya destek): başlıkta seviye, gövdede §1 listesi. P0 ise ayrıca
   **#753 kanalına tek satır** yazılır — GitHub bildirimini beklemeyin.
2. **Triyaj** (destek/Claude): kaydı doğrular, seviyeyi kesinleştirir, `in-progress` davranışını
   uygular, tekrar üretim adımını yazar. Yanlış seviye 24 saat içinde düzeltilir ve nedeni kayda yazılır.
3. **Kod sahibi** (Claude-PC / worker): düzeltme veya veri düzeltmesi. Veritabanına yazma, iade, allotment
   değiştirme **her zaman sahibin onayıyla** yapılır; worker kendi başına üretim/staging verisi değiştirmez.
4. **Sahip (kosker-07)**: seviye, süre ve geri alma kararı. §5 geri alma adımları sahibin onayı olmadan
   çalıştırılmaz.
5. **Kapanış**: düzeltme hangi sürümde çıktı, hangi test doğruladı, pilot ne görecek — üçü de kayda yazılır.

P0'da iletişim kuralı: her 30 dakikada bir tek satır durum, aynı kayıtta. Telefon/e-posta ile ayrı kanal
açmak yerine kaydı tek gerçek kaynak tutun.

## 4. Günlük pilot kontrolü (sahip için, 10 satır)

Her sabah 09:00 (TRT), aynı sırayla:

1. `GET /ready` → `{"ok":true,"database":"up"}`.
2. Son 24 saatte oluşan rezervasyon sayısı, duruma göre: `draft, awaiting_credit_approval, pending, approved, rejected, cancelled`.
3. Hata ile biten rezervasyon var mı (`rejected` + sunucu 5xx günlüğü).
4. 24 saatten uzun süredir `awaiting_credit_approval` bekleyen var mı (kredi onayı tıkanıklığı).
5. Onaylı bir rezervasyondan voucher üret → yanıt `%PDF-` ile başlıyor mu.
6. `pending`/`approved` bir rezervasyondan proforma üret (aynı kontrol).
7. `/api/finance/balances` ve `/api/finance/ledger` toplamları rezervasyon tutarlarıyla uyuşuyor mu.
8. Fazla satış kontrolü: `inventory_daily` üzerinde `sum(reserved) > max(allotment)` sorgusu **0 satır**
   (`docs/PRODUCTION_READINESS.md` §9.3).
9. Açık P0/P1 sayısı ve en eski kaydın yaşı.
10. Yeni migration/deploy olduysa `docs/PRODUCTION_READINESS.md` §5 kaydı (SHA, deploy id, `/ready`,
    smoke, geri alma kararı) tamam mı.

Bir satır kırmızıysa o gün yeni sürüm çıkmaz; önce kırmızı kapatılır.

## 5. Sık sorulan 10 soru

**1. Giriş yapamıyorum.**
`INVALID_CREDENTIALS` alıyorsanız e-posta/şifre hatası. İlk girişte 2FA zorunlu
(`server/app.ts:139-141`): uygulama kodu isteniyorsa kayıt tamamlanmamıştır. Yedek kod yoksa sahip
sıfırlar; kullanıcı kendi başına 2FA'yı kapatamaz.

**2. Aradığım otel listede yok.**
Sırayla kontrol: otel **yayında** mı (DMC panelinde "Acenteye yayınla"), rate plan **aktif** mi
(stop-sale = `rate_plans.active=false`), fiyatın para birimi **aktif** mi (`currencies.active`,
`server/app.ts:275`), tarih aralığı allotment içinde mi, oda/misafir sayısı sınır içinde mi
(en fazla 5 oda, `server/validation.ts:7`; en fazla 21 gece varsayılan, `server/app.ts:319`).

**3. "Fiyat değişti" uyarısı alıyorum.**
`PRICE_CHANGED`: teklif anındaki fiyat rezervasyon anında geçersiz. Teklif **30 dakika** geçerlidir
(`server/quotes.ts:6`) ve bu süre fiyat geçerliliğidir, stok tutma değildir. Aynı ekranda fiyatı
güncelleyip tekrar deneyin; tekrar ediyorsa P1 açın (`PRICE_CHANGED` + otel + tarih).

**4. Rezervasyon "kredi onayı bekliyor"da kaldı.**
Bu bir hata değil: acentenin kredi limiti yetersiz, back office onayı gerekiyor. Onay `Onayla`/`Reddet`
ile verilir. 24 saatten uzun sürüyorsa §4/4 maddesi kırmızıdır, back office'e hatırlatın.

**5. Voucher / proforma düğmesi çalışmıyor.**
Voucher yalnızca `approved` rezervasyonda üretilir (`server/app.ts:1422`), proforma `pending` ve
`approved` için (`:1466`). `draft` veya `rejected` kayıtta düğme sonuç vermez. PDF'in dili rezervasyonun
`document_language` alanından gelir; yanlış dil seçildiyse yeni belge gerekir, eski belge değişmez.

**6. Rezervasyonu iptal edemiyorum.**
Sunucu `draft`, `awaiting_credit_approval`, `pending` durumlarında iptale izin verir
(`server/app.ts:1112-1120`). Panelde iptal düğmesi yalnızca `draft`/`pending` için görünür
(`web/app.js:1297`), yani `awaiting_credit_approval` kaydında **arayüzde düğme yok** — kayıt açın, bu P1.

**7. Eski rezervasyonu listede göremiyorum.**
Acente listesi son **500** kaydı, yeniden eskiye döner ve süzgeç kabul etmez (`server/app.ts:992`).
Daha eskisi için rezervasyon id ile açın veya back office listesini kullanın (`:1147` süzgeçlidir).

**8. DMC kullanıcısı rezervasyon yapamıyor (403).**
Tasarım gereği: arama `sub_agency` + `system_admin` (`server/app.ts:411`), rezervasyon yalnızca
`sub_agency` (`:769`). DMC paneli acenteleri yönetir, satış yapmaz. Bu bir arıza değil.

**9. Sayfa yavaş, ikonlar geç geliyor.**
Ölçüldü: giriş ekranı 3G'de **1,97 MB / 12,4 s**, LCP 4,5 s ve her ziyarette yeniden indiriyor
(`docs/analysis/PERF-ICONS.md`, #820). Sebep iki dekoratif görsel. Bu P2'dir; kayıt açarsanız hangi
ekran ve bağlantı türünü yazın.

**10. ATLAS "AI yapılandırılmadı" diyor.**
Bu mesaj her başarısız koşuda gösterilir (`web/owner-assistant.js:37`), gerçek nedeni göstermez.
Koşu kimliği ile `GET /api/ai/runs/<runId>` çağrısının `error` alanı gerçek nedendir. Kayda run id yazın.
Not: ATLAS sohbeti yalnızca `system_admin` içindir; DMC/acente kullanıcısı `404 NOT_FOUND` alır
(`server/ai/owner-routes.ts:6-11`), bu da arıza değildir.

---

# Part B — English

## 1. How to report a problem

One GitHub record in `kosker-07/Book4me`, title `[PILOT][P0|P1|P2] <one line>`, for example
`[PILOT][P1] Approved booking produces no voucher`. The level in the title is mandatory: in this
repository priority is a **title marker**, not a label (P0 issues carry a `P0 ` prefix), and triage
starts by reading the title.

### What to send

| Field | Why | Where from |
|---|---|---|
| Full-screen screenshot | Shows the error code and the tab in use | Browser |
| **Error code** (`{ "error": "PRICE_CHANGED" }`) | Every server error uses this envelope; without the code triage is guesswork | Screen / network panel |
| Time to the minute, with timezone | Matches the request to logs and ledger rows | — |
| Booking reference (uuid) | Booking, voucher, proforma and cancellation all key on it | Booking list |
| Steps taken (1-2-3) | Reproducibility | — |
| User e-mail and role (DMC / agency / back office) | Separates a permission error from a data error | — |
| Search parameters (hotel, dates, rooms, guests) | The only evidence for "hotel does not appear" | Search screen |
| Browser and version | Font, RTL and caching problems | — |

### What never to send

- Password, 2FA code or backup code, session cookie, API key.
- Card number, CVV, bank details.
- Guest passport or national ID images, full date of birth. The guest name is enough.
- Full customer address or phone. Send the booking id and triage opens the record.

When you take a screenshot, do not capture a frame where the network panel shows the `Authorization`
header. If a token is visible, crop it and reopen the record.

## 2. Severity levels

| Level | Definition | Example from the V1 hotel flow | First response (proposal) | Workaround target |
|---|---|---|---|---|
| **P0** | Money or booking loss, the whole pilot blocked, data exposure | Approved booking with no hotel or a double booking; ledger balance does not match bookings; every user cannot log in; one agency sees another agency's data | Acknowledge in 30 min | Stop or roll back within 4 h |
| **P1** | One step of the flow blocked, workaround exists | No voucher on an approved booking, no proforma, cancellation impossible, `PRICE_CHANGED` repeating, search empty for a single hotel | Acknowledge in 4 h | 1 business day |
| **P2** | Cosmetic, slow, confusing message | Turkish text rendered in English, icons arriving late, mobile header overflow, misleading "AI not configured" | 1 business day | Goes into the release plan |

The times are a **proposal for the owner** and sit inside `docs/PRODUCTION_READINESS.md` §9.4
(RTO <= 2 h, RPO <= 24 h). The P0 target is tighter than RTO because the pilot is two weeks long.

How to choose: can the user finish the job? No, and money is involved -> P0. No, but another path works
-> P1. Yes, only uncomfortable -> P2.

## 3. Triage flow and ownership

1. **Reporter** (pilot user or support): severity in the title, §1 list in the body. For P0 also post one
   line on the #753 channel; do not wait for a GitHub notification.
2. **Triage** (support/Claude): validates the record, fixes the level, applies `in-progress`, writes the
   reproduction step. A wrong level is corrected within 24 h and the reason goes into the record.
3. **Code owner** (Claude-PC / worker): the fix or the data correction. Writing to the database,
   refunds and allotment changes **always need owner approval**; a worker never changes production or
   staging data on its own.
4. **Owner (kosker-07)**: level, timing and rollback decision. The §5 rollback steps are never run
   without the owner's approval.
5. **Close-out**: which release carries the fix, which test proved it, what the pilot will see.

P0 communication rule: one status line every 30 minutes, in the same record. Keep the record as the
single source rather than opening a parallel phone or e-mail thread.

## 4. Daily pilot check (owner, 10 lines)

Every morning at 09:00 (TRT), in this order:

1. `GET /ready` -> `{"ok":true,"database":"up"}`.
2. Bookings created in the last 24 h, by status: `draft, awaiting_credit_approval, pending, approved, rejected, cancelled`.
3. Any booking that ended in error (`rejected` plus server 5xx in the log).
4. Any booking in `awaiting_credit_approval` longer than 24 h (a credit-approval bottleneck).
5. Generate a voucher from an approved booking -> response starts with `%PDF-`.
6. Generate a proforma from a `pending`/`approved` booking (same check).
7. `/api/finance/balances` and `/api/finance/ledger` totals match booking amounts.
8. Oversell check: `sum(reserved) > max(allotment)` over `inventory_daily` returns **zero rows**
   (`docs/PRODUCTION_READINESS.md` §9.3).
9. Open P0/P1 count and the age of the oldest record.
10. If a migration or deploy happened, is the `docs/PRODUCTION_READINESS.md` §5 record complete (SHA,
    deployment id, `/ready`, smoke results, rollback decision)?

One red line blocks any new release that day; close the red line first.

## 5. Ten most likely questions

**1. I cannot log in.**
`INVALID_CREDENTIALS` means the e-mail/password pair. 2FA enrolment is forced on first login
(`server/app.ts:139-141`); if the app asks for a code, enrolment is incomplete. Only the owner can reset
it; a user cannot switch 2FA off.

**2. The hotel I want is not in the results.**
Check in this order: hotel **published** (DMC panel "publish to agencies"), rate plan **active**
(stop-sale is `rate_plans.active=false`), the price currency **active** (`currencies.active`,
`server/app.ts:275`), dates inside allotment, room and guest counts inside limits (max 5 rooms,
`server/validation.ts:7`; default max 21 nights, `server/app.ts:319`).

**3. I keep getting "price changed".**
`PRICE_CHANGED` means the price at quote time is no longer valid at booking time. A quote lives
**30 minutes** (`server/quotes.ts:6`), and that is price validity, not an inventory hold. Re-price on the
same screen and retry; if it repeats, open P1 with the code, hotel and dates.

**4. The booking is stuck in "awaiting credit approval".**
Not a defect: the agency credit limit is short and back office must approve. Approve with `Onayla` /
reject with `Reddet`. If it stays longer than 24 h, daily check line 4 is red for that day.

**5. The voucher / proforma button does nothing.**
A voucher exists only for `approved` bookings (`server/app.ts:1422`), a proforma for `pending` and
`approved` (`:1466`). On `draft` or `rejected` the button cannot work. The PDF language comes from the
booking's `document_language`; a wrong choice needs a new document, the old one never changes.

**6. I cannot cancel the booking.**
The server allows cancellation from `draft`, `awaiting_credit_approval` and `pending`
(`server/app.ts:1112-1120`). The panel shows the cancel button only for `draft`/`pending`
(`web/app.js:1297`), so an `awaiting_credit_approval` booking has **no button in the UI** — open a P1.

**7. An old booking is missing from the list.**
The agency list returns the last **500** rows, newest first, and takes no filters (`server/app.ts:992`).
Open the booking by id, or use the back-office list, which is filterable (`:1147`).

**8. A DMC user gets 403 on booking.**
By design: search is `sub_agency` + `system_admin` (`server/app.ts:411`), booking is `sub_agency` only
(`:769`). The DMC panel manages agencies; it does not sell. This is not a defect.

**9. The page is slow and icons arrive late.**
Measured: the login screen is **1.97 MB / 12.4 s** on 3G, LCP 4.5 s, and it re-downloads on every visit
(`docs/analysis/PERF-ICONS.md`, #820). Two decorative images cause it. This is P2; if you report it,
name the screen and the connection type.

**10. ATLAS says "AI not configured".**
That message is shown for every failed run (`web/owner-assistant.js:37`) and hides the real cause. The
`error` field of `GET /api/ai/runs/<runId>` is the real cause — put the run id in the record. Note that
the ATLAS chat is `system_admin` only; a DMC/agency user gets `404 NOT_FOUND`
(`server/ai/owner-routes.ts:6-11`), which is also not a defect.

---

# Part C — Evidence and coverage

| Claim used in this page | Source |
|---|---|
| Error envelope `{ error: "<CODE>" }`, code list | `docs/analysis/I18N-ERRTEXT.md` (#819), `web/service.js` |
| 2FA forced on first login | `server/app.ts:139-141` |
| Search roles `sub_agency` + `system_admin` | `server/app.ts:411` |
| Booking `sub_agency` only | `server/app.ts:769` |
| 6th condition for a search row: active currency | `server/app.ts:275` |
| Quote validity 30 min, price not inventory | `server/quotes.ts:6`, `:49` |
| Booking status set | `server/migrations/030_credit_limit_approval.sql:9` |
| Voucher / proforma status gates | `server/app.ts:1422`, `:1466` |
| Cancel statuses | `server/app.ts:1112-1120` |
| Cancel button only draft/pending | `web/app.js:1297` |
| Booking list last 500, no filters | `server/app.ts:992`; filtered back office `:1147` |
| Finance endpoints | `server/finance-routes.ts:33` (`/api/finance/ledger`), `:53` (`/api/finance/balances`) |
| Oversell query | `docs/PRODUCTION_READINESS.md` §9.3 |
| RTO / RPO | `docs/PRODUCTION_READINESS.md` §9.4 (lines 131-132) |
| Release and rollback record fields | `docs/PRODUCTION_READINESS.md` §5 (lines 59-65) |
| Pre-live gate tokens | `docs/PRODUCTION_READINESS.md` §6 (line 67, contract `tests/ci/gl6-readiness-gates.test.mjs`) |
| 1.97 MB login payload, LCP 4.5 s on 3G | `docs/analysis/PERF-ICONS.md` (#820) |
| Misleading AI message | `web/owner-assistant.js:37`, `server/ai/center-routes.ts:100` |

**Tests that already exist for the flows quoted here** (so a fix can be proven, not asserted):
`booking.integration.test.ts` (status transitions, cancel), `dmc-gates` / `dmc-admin-gate` (publish and
gate rules), `packages-search.e2e.mjs` (search visibility), `occupancy-booking.integration.test.ts`,
`child-age-bands` / `occupancy-pricing.test.ts` (limits), `f4-totp` (2FA), `finance-tenant`
(ledger isolation), `tenant-404-sweep` (cross-tenant reads), `ai-chat-not-configured.test.ts` (the
misleading AI message).

**Not covered at base, so a report is the only evidence:** payment schedule (module exists,
`server/payment-schedule.ts`, no caller), the cancel button for `awaiting_credit_approval` (server allows,
UI cannot reach), and image weight (`tests/` has no asset-budget assertion; see #820 §6).

**Open owner decisions this page depends on:** the P0/P1/P2 response times in §2 are a proposal, and the
reporting channel is GitHub because the pilot has no ticketing system yet. Both need a one-line approval
on #821 before 14 December.
