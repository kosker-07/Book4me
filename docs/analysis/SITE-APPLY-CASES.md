# SITE-APPLY-CASES — public application endpoint cases + operator-list strings

Issue #1182. Analysis only: no product code, no spec edit, no `web/` or `server/` change.
Base `claude/clever-thompson-awnwcc` at `8b5858ba` (27 Nov 2026). Every claim cites file and line at
that base, or names the branch/PR that carries the code.

Sources read (nothing else):

| What | Where | Note |
|---|---|---|
| Spec clause | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.25 at line 341; test IDs S1-240..S1-242 on line **347** | see the scope note below: the annex the task names is **not** in the repo, and §S1.25 does not describe the application endpoint at all |
| Endpoint contract | issue #1181, comment 2026-11-27T00:58Z (agreed with Claude-PC) | request/response/CORS/storage rules quoted in §1 |
| Panel implementation | `corporate-site/assets/apply.js` at its head: **115 lines** on `ui/claude-pc-site-fix` (#1216), **111 lines** on `ui/claude-pc-site-apply` (#1173) | both copies share the word table (lines 6-27) byte-for-byte; `#1216` reads `data-apply-lang` where `#1173` reads `data-lang`, and only `#1216` has `followSite()` (lines 111-114). `#1216` is used for line numbers because it is the open PR |
| Existing dictionary | `web/i18n.js`, 506 keys per language at base | measured by importing the module, not by grep |

The file does not exist at base (`git cat-file -e origin/<base>:corporate-site/assets/apply.js` fails), so
every `apply.js` line number below is the `#1216` head `ui/claude-pc-site-fix`, not base.

### 0.1 Scope note — the annex is not in the repo, and §S1.25 is not about this endpoint

The task names "annex 'Başvuru Paneli ve Giriş Sayfası' §3–§5". At base `8b5858ba` there is no such
file: `git ls-tree -r origin/<base> docs | grep -i sartname` lists eight spec files and none of them is
an application-panel annex, and `grep -rn -i "başvuru" docs/*.md` inside the spec file returns nothing.

The closest clause is **§S1.25 Kurumsal site** (line 341), and it is a **site** clause: same Liquid
Glass language as the app, the four languages with Arabic RTL, SEO thresholds, and the claim audit.
Its three test IDs are S1-240 (design parity), S1-241 (SEO tags, hreflang, canonical, sitemap,
robots), S1-242 (only permitted claims, four languages, RTL, Lighthouse thresholds). **None of the
three tests the application endpoint.** So the panel's HTTP contract has no spec ID at base; this doc
carries the contract from issue #1181 and proposes **S1-243..S1-246** for the four behaviours that
need an ID (§4).

Consequence for the merger: this doc is consistent with §S1.25 as written and does not claim S1-24x
coverage it does not have. If the annex is meant to exist, it needs a spec PR from Claude, and the
case table below should then be rechecked against it.

## 1. What the endpoint contract actually says, and what is missing at base

From the #1181 comment:

- `POST /api/public/applications`, body `{type, details, contact, language}`, public, no auth.
- Rate-limited **per IP**. Captcha-free for V1 but with a **honeypot field**. Size limits.
- `201 {id}` on success; `400` with field errors.
- CORS: only the configured corporate-site origin(s), read from config, never `*`.
- Storage: the record lands in the operator panel (Commercial → applications / CRM lead) with an
  **audit entry**; retention rules apply.

Absent at base `8b5858ba`:

| Fact | Check | Result |
|---|---|---|
| Route | `grep -rn "api/public" server/` | 0 hits |
| Table | `grep -rln "CREATE TABLE.*applications" server/migrations/` | 0 hits |
| Module key | `server/permissions.ts:7` `MODULES` | `hotel, transfer, flight, tour, finance, reservations, reports, agent, crm` — no `applications` |
| CORS config | `grep -rn "Access-Control-Allow-Origin" server/` | 0 hits, so the "configured origin" list does not exist yet |
| Body limit | `server/app.ts:71` `express.json({ limit: "1mb" })` | 1 MB ceiling, no per-field cap |

So every "expected HTTP" below is the **contract** result, not an observation. The panel's own
behaviour (what the visitor sees) *is* observable, and it is in the last column.

Two consequences worth stating up front, because they change how the operator list must be built:

1. **The panel does not send the contracted shape.** `payloadOf()` (`apply.js:99-103`) sends
   `{type, details:{regions, monthlyVolume, technology}, contact:{company, person, email, phone, language}, pageLanguage, source}`.
   There is no top-level `language`; the chosen language rides in `contact.language` and the page
   language in `pageLanguage`. Either the server reads `contact.language` or the panel must add the
   top-level field. This is the first mismatch (§3, M1).
2. **The enum values are English display labels, not codes.** `payloadOf()` maps the chip indexes
   back through `T.en.regions` / `T.en.volumes` / `T.en.techs`, so a Turkish visitor's "Ege" is stored
   as `"Aegean"` and an Arabic visitor's `"إيجه"` as `"Aegean"`. Good for one canonical value, bad for
   the TR operator list, which will show English words unless the panel localises them (§3, M4).

## 2. Case table — `POST /api/public/applications`

Contract columns: expected status, stored `type`, and the operator list row. `contact` shapes follow
the panel's own gate: `apply.js:92` refuses to submit unless **company, person and (e-mail or phone)**
are all non-empty. A "neither" case therefore never reaches the network — it is a client-side block,
not a server answer, and that distinction is the row's point.

| # | type | step-2 choices | contact | language | Expected HTTP | Stored `type` | Operator list row |
|---|---|---|---|---|---|---|---|
| 1 | booking | region Antalya, volume "50 - 200", no tech | email only | tr | 201 `{id}` | `booking` | New; type Hotel booking; 1 region; TR badge |
| 2 | booking | region Istanbul, volume "Over 1000", tech "API access" | phone only | en | 201 | `booking` | New; phone column filled, email blank |
| 3 | booking | no region, no volume, no tech (all optional) | both | ar | 201 | `booking` | New; region/volume cells empty, not "—" in error |
| 4 | tech | region Aegean, tech "XML/JSON integration" | email only | ru | 201 | `tech` | New; type Technology and integration |
| 5 | tech | tech "White-label" only | both | tr | 201 | `tech` | New; 1 technology chip |
| 6 | both | region Outside Turkey, volume "Up to 50", tech all three | email only | en | 201 | `both` | New; both blocks filled |
| 7 | both | no choices at all | phone only | ar | 201 | `both` | New; empty details block renders as blank, not null |
| 8 | booking | region "Other Turkey", volume "Up to 50" | both | ru | 201 | `booking` | New; RU language badge, contacts complete |
| 9 | booking | any | **neither** email nor phone | tr | **no request**; panel shows `need` string | — | — |
| 10 | tech | any | **neither** | ar | **no request**; panel shows `need` string | — | — |
| 11 | both | any | **neither** | ru | **no request**; panel shows `need` string | — | — |
| 12 | any | any | email only, but no `@` (`"abc"`) | en | 400 `INVALID_INPUT` with `fields.email` | — | no row |
| 13 | any | any | phone only, `"x"` (1 char) | tr | 400 `fields.phone` (contract does not fix a minimum; propose 7 digits) | — | no row |
| 14 | any | any | company empty string, e-mail set | en | 400 `fields.company` (client would block; direct API call proves the server rule) | — | no row |
| 15 | `""` (no type) | any | complete | tr | 400 `fields.type` | — | no row |
| 16 | `"hotel"` (invented type) | any | complete | en | 400 `fields.type` (allowed set is `booking`/`tech`/`both`) | — | no row |
| 17 | booking | any | complete | `de` (not a site language) | 400 `fields.language`, **or** 201 stored as `en` — contract silent; pick 400 and reject unknown (see §3, M7) | — | — |
| 18 | booking | any | complete | ar, company name Arabic `شركة النور` | 201; stored raw UTF-8, no transliteration | `booking` | AR row must render RTL (`dir="rtl"` + `unicode-bidi: plaintext` per cell) |
| 19 | tech | any | complete | ar, company name Latin `Nour Trading` | 201 | `tech` | Latin name inside an AR page must not jump: per-cell `unicode-bidi: plaintext` |
| 20 | booking | company 5 000 chars | complete | tr | 400 `fields.company` (proposed `max 200`); today the client sends it, under the 1 MB body cap | — | no row |
| 21 | booking | notes/tech 5 000 chars | complete | en | 400 `fields.details` (proposed 2 000) | — | no row |
| 22 | booking | body 1.2 MB (padding) | complete | en | 413 from `express.json` (`app.ts:71`), no route code runs | — | no row |
| 23 | booking | any | complete | tr | **429** `TOO_MANY_APPLICATIONS` after N per IP per window; propose 5 / hour, mirroring `LOGIN_WINDOW_MINUTES = 15` (`server/login-guard.ts:14`) and the `429 TOO_MANY_LOGIN_ATTEMPTS` shape (`server/app.ts:127`) | — | no row |
| 24 | booking | any | complete, honeypot field filled | tr | 201 `{id}` with **no** stored row (silent drop) — the contract requires the field but never says how to answer; a 400 hands the bot the answer | — | no row |
| 25 | booking | any | complete | tr | duplicate submit: second POST with the same body — **no idempotency key today**, so a retried request writes a second row | `booking` | two rows, same content, different `created_at` |
| 26 | any | any | complete | en | CORS preflight `OPTIONS` from `https://b2b.bed4book.com` — a **different** origin; `corporate-site/README.md:3` names that host as the booking app, not as the site | 403, no `Access-Control-Allow-Origin` | — |
| 27 | any | any | complete | en | preflight from the configured corporate origin | 204 with `Access-Control-Allow-Origin: <that origin>`, never `*` | — |

Observations that matter for the operator list:

- **Rows 1–8 are the only happy paths, and they all end in the same list state: New.** Nothing in the
  panel sets a status; `new / contacted / closed` is a server+UI feature (§3, M8).
- **Row 24 (honeypot) is the one place where "201 but no row" is correct.** If the operator list ever
  shows a count, it must count stored rows, not 201s.
- **Row 25 (duplicate) is a real gap, not a formality.** `apply.js:93` disables the send button while
  the request is in flight, so a double click is safe; a retry after a network error is not. The
  cheapest fix is a client-generated `clientRequestId` (a `crypto.randomUUID()` in the payload) with a
  unique index — a server-side task, not this doc.
- **Rows 12/13/14 never show a field error to the visitor.** `apply.js:96` is
  `step = r.ok ? 4 : 5`, so **every** non-2xx answer, 400 and 429 alike, renders the fallback screen
  with the mailto button. That is safe (nothing is lost) but it cannot say which field is wrong
  (§3, M3).

## 3. Strings — operator list + confirmation + error

### 3.1 Mismatches against what PR #1173 / #1216 already ships

Checked by reading `corporate-site/assets/apply.js` on both branches (byte-identical word table) and
`web/i18n.js` at base (506 keys per language, imported and counted, key sets identical).

| # | Mismatch | Evidence | Effect |
|---|---|---|---|
| M1 | payload language shape | `apply.js:99-103` sends `contact.language` + `pageLanguage`; #1181 contract says top-level `language` | server must accept one or the other; storing both is the safest |
| M2 | no honeypot field | `grep -c honeypot apply.js` = 0 | the contract's spam rule cannot work until the panel adds a hidden input |
| M3 | no field-level error rendering | `apply.js:96` `step = r.ok ? 4 : 5` | 400 bodies with `fields` are discarded; the visitor sees "could not be saved" |
| M4 | enum values stored as English labels | `payloadOf()` maps through `T.en.*` | TR/AR/RU operator rows must localise the stored English strings, or the DB should store codes |
| M5 | no length caps | no `maxlength` in `apply.js:78` field builder | oversize text reaches the server; the server must cap (rows 20/21) |
| M6 | only 2 site languages wired | `followSite()` (`apply.js:111-114`, only on #1216) reads `document.documentElement.lang`; the site toggle ships `tr`/`en` | AR/RU are reachable only inside the panel, so `pageLanguage` and `contact.language` legitimately differ |
| M7 | unknown `language` value undefined | contract silent | propose 400 `fields.language`; never silently store `de` |
| M8 | `new / contacted / closed` exists nowhere | `grep '"applications\.' web/i18n.js` = 0; no `status.new`/`contacted`/`closed` key | the three statuses are new keys **and** a new column |
| M9 | confirmation copy already correct, keep one source | `apply.js:11/16/21/26` `thanksText` matches the spec sentence in all four languages | do not re-translate for the panel; reuse the same wording verbatim |
| M10 | error copy exists, wording differs from the task brief | `apply.js` `fallback` = "could not be saved **right now**" | keep the panel string shorter ("could not be saved") because the panel retries; the site needs the softer wording |

Reuse check: **no existing key can carry any of these.** The dictionary has no `applications.*`
(0 hits), no `company`, `person` or `phone` key (0 hits each), and `booking.status.pending`
("Pending/Beklemede/قيد الانتظار/На рассмотрении", `web/i18n.js:91/571/1051/1558`) is a booking
status — reusing it for an application would make a booking status change ripple into the site panel.
Everything below is a **new** key: none of the **25** rows in §3.2-§3.5 collides with a key that
already exists (checked key by key against `web/i18n.js` at base). One of the 25 is dropped again a
few lines below (`col.language` reuses `top.language`), so the net add is **24** keys and each
language goes from 506 to **530**.

### 3.2 Proposed keys — column titles (`siteApply.col.*`)

| key | TR | EN | AR | RU |
|---|---|---|---|---|
| `siteApply.col.received` | Alındığı zaman | Received | وقت الاستلام | Получено |
| `siteApply.col.type` | Tür | Type | النوع | Тип |
| `siteApply.col.company` | Şirket | Company | الشركة | Компания |
| `siteApply.col.person` | Yetkili | Contact | المسؤول | Контактное лицо |
| `siteApply.col.email` | E-posta | E-mail | البريد الإلكتروني | Эл. почта |
| `siteApply.col.phone` | Telefon | Phone | الهاتف | Телефон |
| `siteApply.col.regions` | Bölgeler | Regions | المناطق | Регионы |
| `siteApply.col.volume` | Aylık hacim | Monthly volume | الحجم الشهري | Месячный объём |
| `siteApply.col.technology` | Teknoloji | Technology | التقنية | Технологии |
| `siteApply.col.language` | Dil | Language | اللغة | Язык |
| `siteApply.col.status` | Durum | Status | الحالة | Статус |

`col.language` may reuse `top.language` (TR "Dil", EN "Language", AR "اللغة", RU "Язык",
`web/i18n.js:339` and siblings) — that one key is identical in all four, so reuse it and drop
`siteApply.col.language`. `col.email` is close to `login.email` ("Email/E-posta/البريد الإلكتروني/Эл. почта")
but EN differs ("Email" vs "E-mail"); keep the new key so the site and the panel do not drift.

### 3.3 Proposed keys — type values (`siteApply.type.*`)

Needed because the stored value is the English label (M4); the list must show the operator's language.

| key | TR | EN | AR | RU |
|---|---|---|---|---|
| `siteApply.type.booking` | Otel rezervasyonu | Hotel booking | حجز الفنادق | Бронирование отелей |
| `siteApply.type.tech` | Teknoloji ve entegrasyon | Technology and integration | التقنية والتكامل | Технологии и интеграция |
| `siteApply.type.both` | Her ikisi | Both | كلاهما | И то и другое |

### 3.4 Proposed keys — statuses (`siteApply.status.*`)

| key | TR | EN | AR | RU |
|---|---|---|---|---|
| `siteApply.status.new` | Yeni | New | جديد | Новая |
| `siteApply.status.contacted` | İletişime geçildi | Contacted | تم التواصل | Связались |
| `siteApply.status.closed` | Kapatıldı | Closed | مغلق | Закрыта |

Also needed, because a status without an action is a dead list:

| key | TR | EN | AR | RU |
|---|---|---|---|---|
| `siteApply.action.markContacted` | İletişime geçildi olarak işaretle | Mark as contacted | وضع علامة تم التواصل | Отметить как «связались» |
| `siteApply.action.close` | Başvuruyu kapat | Close application | إغلاق الطلب | Закрыть заявку |
| `siteApply.empty` | Başvuru yok | No applications | لا توجد طلبات | Заявок нет |

Status machine proposed (mirrors the booking status style, `dangerous transitions need a reason`):
`new -> contacted -> closed`, and `new -> closed` (spam / not relevant). No reopening in V1.
`contacted` should stamp `contacted_at` + the acting user id, so the audit entry has something to say.

### 3.5 Proposed keys — confirmation and error

| key | TR | EN | AR | RU |
|---|---|---|---|---|
| `siteApply.thanks` | Talebiniz alındı | Your request was received | تم استلام طلبك | Заявка получена |
| `siteApply.thanksText` | Ekibimiz 24 saat içinde dönecek. | Our team will get back to you within 24 hours. | سيعود فريقنا إليك خلال 24 ساعة. | Наша команда свяжется с вами в течение 24 часов. |
| `siteApply.saveFailed` | Başvuru kaydedilemedi | The application could not be saved | تعذّر حفظ الطلب | Не удалось сохранить заявку |
| `siteApply.saveFailedHint` | Tekrar deneyin; sorun sürerse e-posta bağlantısını kullanın. | Try again; if it keeps failing, use the e-mail link. | أعد المحاولة؛ إذا استمرت المشكلة فاستخدم رابط البريد. | Повторите попытку; если не выходит, используйте ссылку для письма. |
| `siteApply.throttled` | Çok fazla başvuru gönderildi. Lütfen sonra tekrar deneyin. | Too many applications. Please try again later. | تم إرسال طلبات كثيرة. يرجى المحاولة لاحقًا. | Слишком много заявок. Попробуйте позже. |

`thanks` and `thanksText` must be **byte-identical** to `apply.js` `thanks`/`thanksText` on
`#1216` (`:11`, `:16`, `:21`, `:26`) — the spec sentence "Ekibimiz 24 saat içinde dönecek" now has one
authoritative Turkish form, and a second, different translation would be a defect the moment both are
on screen. All four current values are correct; no change is needed on the site side.

`siteApply.saveFailed` is deliberately shorter than `apply.js` `fallback` ("…şu an…"/"…right now"):
the panel can retry, and a "right now" that never passes reads as a lie. `siteApply.throttled` gives
429 its own message, which the current panel cannot show (M3) but the panel-side list page can.

### 3.6 RTL and plurals — the two rules that break silently

- **AR table cells.** `dir="rtl"` on the container is not enough: a Latin company name inside an AR
  row re-orders its trailing punctuation. Set `unicode-bidi: plaintext` on each text cell (row 18/19).
- **RU counts.** "1 заявка / 2 заявки / 5 заявок". A flat `t()` map (`web/i18n.js:2020`, no
  interpolation and no plural helper) cannot do this, so the list header must either avoid the count
  or take three keys (`siteApply.count.one/few/many`) and pick in code. Same constraint already
  documented for the transfer keys.

## 4. Proposed spec IDs (Claude decides; this doc only proposes)

No spec ID at base covers the application endpoint (see §0.1). Four behaviours are worth an ID,
written in the same shape as the existing S1-24x lines:

| proposed | clause text (TR) | proves |
|---|---|---|
| S1-243 | Genel başvuru uç noktası kimlik doğrulaması olmadan çalışır, IP başına saatte 5 başvuru ile sınırlıdır ve honeypot alanı doluysa kayıt açmadan 201 döner. | rows 1-8, 23, 24 |
| S1-244 | Geçersiz tür, eksik şirket/yetkili veya iletişimsiz başvuru 400 ve alan bazlı hata döner; panel bu hatayı alan üzerinde gösterir. | rows 9-16, M3 |
| S1-245 | Başvuru operatör panelinde türü, bölgeleri, hacmi, teknolojisi, dört dil rozeti ve `yeni / iletişime geçildi / kapatıldı` durumuyla listelenir; her durum değişikliği denetim kaydına yazılır. | §3.2-§3.4, M8 |
| S1-246 | Aynı başvuru iki kez gönderildiğinde tek kayıt oluşur (istemci istek kimliği + tekil indeks). | row 25, M-dup |

These are proposals in an analysis doc, not a spec edit: per the 2026-11-25 channel rule, spec text
changes go through Claude first.

## 5. What this doc does not decide

- Server behaviour is task #1181 (`queue:serhat-2`); the case table gives it the expected answers, not
  the implementation.
- The operator list screen is a `web/` task; this doc names the keys and the columns, and does not
  touch `web/i18n.js`.
- The absent annex and the §S1.25 scope question are recorded in §0.1; the four proposed IDs in §4
  are suggestions for Claude, not a spec edit.

## 6. Evidence table

| Claim | Where |
|---|---|
| Route and table absent at base | `grep -rn "api/public" server/` = 0; no `applications` migration |
| 1 MB body cap | `server/app.ts:71` |
| 429 shape to copy | `server/app.ts:127`; window const `server/login-guard.ts:14` |
| Client gate (company+person+email/phone) | `apply.js:92` |
| Every non-2xx becomes the mailto fallback | `apply.js:96` |
| Payload shape | `apply.js:99-103` |
| English enum labels | `apply.js:101` (`T.en.regions/volumes/techs`) |
| Send button disabled in flight | `apply.js:93` |
| Confirmation copy in 4 languages | `apply.js:11/16/21/26` |
| No honeypot, no maxlength | `grep -c honeypot apply.js` = 0; field builder `apply.js:78` |
| Five existing browser tests, none of them HTTP | `corporate-site/tests/site-apply.spec.cjs` on #1216, tests at `:6` (request carries the choices), `:30` (type decides details), `:39` (endpoint blocked -> mailto), `:55` (four languages, RTL), `:65` (keyboard) |
| Dictionary size and reuse candidates | `web/i18n.js` imported: 506 keys in each of en/tr/ar/ru; `top.language` at `:339` |
| Booking status keys are not reusable | `web/i18n.js:91/571/1051/1558` |
| Spec clause and test IDs | `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:341` (clause), `:347` (S1-240..S1-242) |
