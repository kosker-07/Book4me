# I18N-ERRTEXT — every UI error message in EN/TR/AR/RU

Task #819 (ERRTEXT-I18N). Branch `docs/i18n-errtext`, base `claude/clever-thompson-awnwcc` @ `d7d9b23`.
Analysis only: this document is the input for a later `web/` change (Claude-PC lane). Nothing in
`web/` or `server/` changes here.

**Spec:** §S1.8 *Değişmez ürün sahibi kuralları ve dil* (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`, line 103)
— interface languages TR/EN/AR/RU, no IP detection, user profile → browser → English fallback.
Acceptance and test IDs: S1-070 … S1-073 (same file, line 106).
**Staging evidence:** finding **F3** in `docs/analysis/STAGING-CHECK-V1.md` (line 206) — that file lives only on
`origin/docs/staging-check-v1` (PR #806, OPEN), not on base. F3 measured: with `lang=en` a wrong password
still renders the Turkish toast "E-posta veya şifre hatalı." and states that the cause is the
Turkish-only catalogue in `web/service.js`.

## 1. How the message on screen is built today

Four layers, in the order the browser applies them:

| # | Layer | Code | Behaviour |
|---|---|---|---|
| 1 | Code → text catalogue | `web/service.js:3-43` | object `errors`, **35 codes**, Turkish sentences only |
| 2 | 403 shortcut | `web/service.js:45` | `if (e.status === 403) return "Yetkiniz yok."` — **every** 403 loses its own code |
| 3 | Field detail suffix | `web/service.js:46-52` | appends `" Alanlar: "` + `key (VALUE)` per field error |
| 4 | Generic fallback | `web/service.js:53-56` | `errors[code] \|\| "İşlem başarısız: " + (code \|\| "Bilinmeyen hata")` |

Where the code comes from (`web/service.js:73-116`, `api()`):

- HTTP error: `err.code = data.error || "HTTP_" + res.status` (`:94-99`).
- Network failure: `throw Object.assign(new Error("Bağlantı hatası"), { code: "NETWORK_ERROR" })` (`:86-90`).

Neither `NETWORK_ERROR` nor `HTTP_<status>` exists in the catalogue, so a dropped connection and a 502
both render as `İşlem başarısız: NETWORK_ERROR` / `İşlem başarısız: HTTP_502`.

Two more catalogues exist outside `service.js`:

- `web/contract-import.js:5` `errorText` — 9 Turkish strings for the Excel import screen
  (`INVALID_XLSX`, `FILE_TOO_LARGE`, `NO_HOTELS_FOUND`, `DUPLICATE_IMPORT`, `ALREADY_CONFIRMED`,
  `INVALID_RATE_PLAN_TERMS`, `OWNER_AGENCY_REQUIRED`, `TOO_MANY_NIGHTS`, `FILE_REQUIRED`) plus
  `issueText` (`:7`) with 5 preview-issue strings, printed raw when absent (`:48`). Falls back to
  `ctx.errText(e)` at `:18`.
- `web/dmc-panel.js:8` `errorText` — 6 codes mapped to existing `dmc.error.*` i18n keys
  (`INVALID_MARKUP`, `INVALID_CREDIT_LIMIT`, `SUBAGENCY_INACTIVE`, `INVALID_SUBAGENCY`,
  `ALLOTMENT_UNAVAILABLE`, `PRICE_CHANGED`). Those keys exist in all four languages, so the DMC
  credit screen is the only error surface that already speaks four languages.

## 2. The 35 codes in the catalogue

Column *Raised at* names the route and the `httpError`/`json({error})` line that emits the code.

| # | Code | TR (today, verbatim) | EN | AR | RU | Raised at |
|---|---|---|---|---|---|---|
| 1 | `ALLOTMENT_BELOW_RESERVED` | Kontenjan mevcut rezervasyonlardan düşük olamaz. | Allotment cannot be lower than the reservations already made. | لا يمكن أن تكون الحصة أقل من الحجوزات القائمة. | Квота не может быть меньше уже созданных бронирований. | `PUT /api/admin/rate-plans/:id/calendar` (`admin-routes.ts:491`, 409) |
| 2 | `ALLOTMENT_UNAVAILABLE` | Kontenjan tükendi. Yeni arama yapın. | Allotment is sold out. Run a new search. | نفدت الحصة. يرجى إجراء بحث جديد. | Квота исчерпана. Выполните новый поиск. | `POST /api/agency/searches` (`app.ts:693`, `:734`, 409) |
| 3 | `BOOKING_NOT_FOUND` | Rezervasyon bulunamadı. | Booking not found. | لم يتم العثور على الحجز. | Бронирование не найдено. | 15 sites, e.g. `POST /api/agency/bookings/:id/submit` (`app.ts:895`, 404) |
| 4 | `BUYER_MUST_BE_MASTER` | Alıcı bir DMC olmalıdır. | The buyer must be a DMC. | يجب أن يكون المشتري شركة إدارة وجهة (DMC). | Покупатель должен быть DMC. | `POST /api/admin/distribution-rules` (`distribution-routes.ts:61`, 400) |
| 5 | `BUYER_MUST_DIFFER_FROM_SELLER` | Satıcı ve alıcı aynı DMC olamaz. | Seller and buyer cannot be the same DMC. | لا يمكن أن يكون البائع والمشتري نفس شركة DMC. | Продавец и покупатель не могут быть одной DMC. | `POST /api/admin/distribution-rules` (`distribution-routes.ts:55`, 400) |
| 6 | `CANCEL_NOT_ALLOWED` | Bu rezervasyon iptal edilemez. | This booking cannot be cancelled. | لا يمكن إلغاء هذا الحجز. | Это бронирование нельзя отменить. | `POST /api/agency/bookings/:id/cancel` (`app.ts:1120`, 409); also `PATCH /api/backoffice/bookings/:id/status` (`:1213`, **403 → hidden by the 403 rule**) |
| 7 | `CONTRACT_NOT_AVAILABLE` | Kontrat artık geçerli değil. | The contract is no longer valid. | العقد لم يعد ساريًا. | Договор больше не действует. | `POST /api/agency/searches` (`app.ts:645`, 409) |
| 8 | `DISTRIBUTION_RULE_EXISTS` | Bu satıcı, alıcı ve otel için zaten bir kural var. Mevcut kuralı düzenleyin. | A rule already exists for this seller, buyer and hotel. Edit the existing rule. | توجد قاعدة بالفعل لهذا البائع والمشتري والفندق. عدّل القاعدة الحالية. | Правило для этого продавца, покупателя и отеля уже существует. Отредактируйте его. | `POST /api/admin/distribution-rules` (`distribution-routes.ts:81`, 409) |
| 9 | `FX_RATE_UNAVAILABLE` | Güncel döviz kuru bulunamadı. | The current exchange rate is unavailable. | سعر الصرف الحالي غير متوفر. | Актуальный курс валют недоступен. | `POST /api/agency/searches` (`app.ts:469`, 409) |
| 10 | `HOTEL_NOT_OWNED_BY_SELLER` | Seçilen otel satıcı DMC'ye ait değil. | The selected hotel does not belong to the seller DMC. | الفندق المحدد لا يتبع شركة DMC البائعة. | Выбранный отель не принадлежит DMC-продавцу. | `POST /api/admin/distribution-rules` (`distribution-routes.ts:65`, 400) |
| 11 | `IDEMPOTENCY_KEY_REQUIRED` | İşlem anahtarı eksik. | The request key is missing. Reload the page and try again. | مفتاح الطلب مفقود. أعد تحميل الصفحة وحاول مرة أخرى. | Ключ запроса отсутствует. Обновите страницу и повторите попытку. | `POST /api/agency/bookings` (`app.ts:772`, 400) |
| 12 | `INVALID_CREDENTIALS` | E-posta veya şifre hatalı. | Email or password is incorrect. | البريد الإلكتروني أو كلمة المرور غير صحيحة. | Неверный адрес электронной почты или пароль. | `POST /api/auth/login` (`app.ts:137`, 401) |
| 13 | `INVALID_CURRENT_PASSWORD` | Mevcut şifre hatalı. | The current password is incorrect. | كلمة المرور الحالية غير صحيحة. | Текущий пароль неверен. | `POST /api/auth/change-password` (`app.ts:173`, `:177`, 401) |
| 14 | `INVALID_DISTRIBUTION_RULE` | Kural bilgileri geçersiz. | The rule details are invalid. | بيانات القاعدة غير صالحة. | Данные правила недействительны. | `POST`/`PATCH /api/admin/distribution-rules` (`distribution-routes.ts:34`, `:49`, `:53`, 400) |
| 15 | `INVALID_PUBLICATION` | Yayın bilgileri geçersiz. | The publication details are invalid. | بيانات النشر غير صالحة. | Данные публикации недействительны. | `POST /api/admin/publications` (`admin-routes.ts:550`, `:554`), `PATCH /api/admin/publications/:id` (`:592`, 400) |
| 16 | `INVALID_QUOTE` | Teklif geçersiz. | The quote is invalid. Search again. | عرض السعر غير صالح. يرجى البحث مرة أخرى. | Предложение недействительно. Выполните поиск заново. | `verifyQuote()` (`quotes.ts:62-69`), surfaced by `app.ts:787` (400) |
| 17 | `INVALID_RATE_PLAN` | Fiyat planı bilgileri geçersiz. | The rate plan details are invalid. | بيانات خطة الأسعار غير صالحة. | Данные тарифного плана недействительны. | `POST /api/admin/rooms/:id/rate-plans` (`admin-routes.ts:259`), `PATCH /api/admin/rate-plans/:id` (`:303`, 400) |
| 18 | `INVALID_ROOM` | Oda bilgileri geçersiz. | The room details are invalid. | بيانات الغرفة غير صالحة. | Данные номера недействительны. | `POST /api/admin/hotels/:id/rooms` (`admin-routes.ts:208`), `PATCH /api/admin/rooms/:id` (`:243`, 400) |
| 19 | `INVALID_STATUS_TRANSITION` | Bu durum değişikliği yapılamaz. | This status change is not allowed. | لا يمكن إجراء هذا التغيير في الحالة. | Это изменение статуса недоступно. | `PATCH /api/backoffice/bookings/:id/status` (`app.ts:1224`, 409) |
| 20 | `NATIONALITY_NOT_ELIGIBLE` | Aile milliyeti bu kontrata uygun değil. | The guest nationality is not eligible for this contract. | جنسية الضيوف غير مؤهلة لهذا العقد. | Гражданство гостей не подходит для этого договора. | `POST /api/agency/searches` (`app.ts:649`, 409) |
| 21 | `NATIONALITY_REQUIRED` | Aile milliyeti gerekli. | Guest nationality is required. | جنسية الضيوف مطلوبة. | Укажите гражданство гостей. | `POST /api/agency/searches` (`app.ts:421`, 400) |
| 22 | `OCCUPANCY_EXCEEDS_CAPACITY` | Oda kapasitesi aşıldı. | Room capacity is exceeded. | تم تجاوز سعة الغرفة. | Превышена вместимость номера. | `POST /api/agency/bookings` (`app.ts:838`, `:906`, `:909`, 409); `POST /api/dmc/credit-approvals/:id/approve` |
| 23 | `ONE_NATIONALITY_PER_FAMILY` | Aile için tek milliyet girilmelidir. | Enter one nationality per family. | يجب إدخال جنسية واحدة لكل عائلة. | Укажите одно гражданство на семью. | **not an HTTP code**: field value inside `VALIDATION_FAILED` (`validation.ts:102`), so it appears as `nationalities (ONE_NATIONALITY_PER_FAMILY)` in the layer-3 suffix |
| 24 | `PASSWORD_TOO_SHORT` | Şifre en az 12 karakter olmalı. | The password must be at least 12 characters. | يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل. | Пароль должен содержать не менее 12 символов. | `POST /api/auth/change-password` (`app.ts:168`, 400) |
| 25 | `PAYMENT_CURRENCY_NOT_SUPPORTED` | Ödeme para birimi desteklenmiyor. | The payment currency is not supported. | عملة الدفع غير مدعومة. | Валюта платежа не поддерживается. | `POST /api/agency/searches` (`app.ts:438`, 400; `:663`, 409) |
| 26 | `PRICE_CHANGED` | Fiyat değişti. Yeni arama yapın. | The price has changed. Run a new search. | تغيّر السعر. يرجى إجراء بحث جديد. | Цена изменилась. Выполните новый поиск. | `POST /api/agency/searches` (`app.ts:660`, `:661`, `:703`, 409) |
| 27 | `PRODUCT_NOT_PUBLISHED` | Bu ürün acentenize açık değil. | This product is not published to your agency. | هذا المنتج غير منشور لوكالتك. | Этот продукт не опубликован для вашего агентства. | `POST /api/agency/searches` (`app.ts:626`), `POST /api/agency/bookings` (`:789`, 404) |
| 28 | `QUOTE_EXPIRED` | Teklif süresi doldu. Yeniden arayın. | The quote has expired. Search again. | انتهت صلاحية عرض السعر. يرجى البحث مرة أخرى. | Срок действия предложения истёк. Выполните поиск заново. | `verifyQuote()` (`quotes.ts:81`) surfaced by `app.ts:787` (409) |
| 29 | `QUOTE_NATIONALITY_MISMATCH` | Ana misafirin milliyeti aile milliyetiyle eşleşmiyor. | The lead guest's nationality does not match the family nationality. | جنسية الضيف الرئيسي لا تطابق جنسية العائلة. | Гражданство основного гостя не совпадает с гражданством семьи. | `POST /api/agency/bookings` (`app.ts:802`, 409) |
| 30 | `QUOTE_OCCUPANCY_MISMATCH` | Misafir sayısı arama koşullarıyla eşleşmiyor. | The guest count does not match the search criteria. | عدد الضيوف لا يطابق معايير البحث. | Количество гостей не совпадает с условиями поиска. | `POST /api/agency/bookings` (`app.ts:798`, 409) |
| 31 | `SELLER_MUST_BE_MASTER` | Satıcı bir DMC olmalıdır. | The seller must be a DMC. | يجب أن يكون البائع شركة DMC. | Продавец должен быть DMC. | `POST /api/admin/distribution-rules` (`distribution-routes.ts:58`, 400) |
| 32 | `TOO_MANY_LOGIN_ATTEMPTS` | Çok fazla giriş denemesi. Daha sonra tekrar deneyin. | Too many login attempts. Try again later. | محاولات تسجيل دخول كثيرة جدًا. حاول لاحقًا. | Слишком много попыток входа. Повторите позже. | `POST /api/auth/login` (`app.ts:126`, 429) |
| 33 | `UNAUTHENTICATED` | Oturum sona erdi. | Your session has ended. Sign in again. | انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى. | Сеанс завершён. Войдите снова. | `http.ts:63`, `:67`, `support-mode.ts:78` (401) |
| 34 | `VALIDATION_FAILED` | Gönderilen bilgiler geçersiz. | The submitted details are invalid. | البيانات المرسلة غير صالحة. | Отправленные данные недействительны. | `POST /api/agency/searches` (`app.ts:422`), `POST /api/agency/bookings` (`:782`), calendar and contract rate-plans (400) |
| 35 | `VOUCHER_REQUIRES_APPROVED_BOOKING` | Voucher yalnızca onaylı rezervasyonda alınabilir. | A voucher can only be issued for an approved booking. | يمكن إصدار القسيمة فقط لحجز مؤكد. | Ваучер можно получить только для подтверждённого бронирования. | `GET /api/agency/bookings/:id/voucher` and `GET /api/backoffice/bookings/:id/voucher` (`app.ts:1422`, 409) |

Terminology is aligned with the existing dictionary so the table does not invent a second vocabulary:
`Booking` = Rezervasyon / الحجوزات / Бронирование, `nationality` = milliyet / جنسية / гражданство,
`price` = Fiyat / السعر / Цена, `allotment` = Kontenjan / الحصة / квота.

## 3. The fallback strings (layers 2-4)

These are not in the `errors` map at all, so they need their own keys.

| Key | TR (today) | EN | AR | RU |
|---|---|---|---|---|
| `err.forbidden` | Yetkiniz yok. | You do not have permission for this action. | ليس لديك إذن لهذا الإجراء. | Нет прав на это действие. |
| `err.fieldsPrefix` | `" Alanlar: "` | `" Fields: "` | `" الحقول: "` | `" Поля: "` |
| `err.genericPrefix` | `"İşlem başarısız: "` | `"Request failed: "` | `"فشلت العملية: "` | `"Не удалось выполнить: "` |
| `err.unknown` | Bilinmeyen hata | Unknown error | خطأ غير معروف | Неизвестная ошибка |
| `err.network` | (missing; prints `İşlem başarısız: NETWORK_ERROR`) | Cannot reach the server. Check your connection and try again. | تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى. | Сервер недоступен. Проверьте подключение и повторите попытку. |
| `err.httpStatus` | (missing; prints `İşlem başarısız: HTTP_502`) | Server error ({status}). Please try again. | خطأ في الخادم ({status}). يرجى المحاولة مرة أخرى. | Ошибка сервера ({status}). Повторите попытку. |

`err.fieldsPrefix` and `err.httpStatus` carry a leading space and a placeholder. `t()`
(`web/i18n.js:1132`) is a flat map read with no interpolation, so the caller must do the
substitution, exactly as the `hs.*` keys do today. Keep the ASCII comma+space separator in code.

## 4. Codes the server sends that have no entry

Measured on base `d7d9b23`: `httpError(<status>, "CODE")` and `res.status(<n>).json({ error: "CODE" })`
produce **172 distinct codes**. 33 of them are in the web catalogue (35 rows, two of them never
emitted as an HTTP code). **139 codes therefore reach the browser with no text** and print as
`İşlem başarısız: <CODE>`. `NOT_FOUND` and `FORBIDDEN` alone are raised on more than 60 routes. The areas below overlap, so
the row counts sum to more than 139 (`FORBIDDEN`, `NOT_FOUND` and `AGENCY_CONTEXT_REQUIRED` appear
in several).

Grouped by the route area that raises them (counts are distinct codes in that area):

| Area | Codes |
|---|---|
| Sub-agency / bookings (12) | `AGENCY_CONTEXT_REQUIRED`, `CONTRACT_CHANGED`, `DRAFT_REQUIRES_NEW_QUOTE`, `FORBIDDEN`, `IDEMPOTENCY_KEY_REUSED`, `INVALID_AT`, `INVALID_FILTER`, `INVALID_LOCATION`, `INVALID_PAGINATION`, `OCCUPANCY_NOT_PRICED`, `ONLY_DRAFT_CAN_BE_SUBMITTED`, `STAY_RESTRICTED` |
| Auth (5) | `CURRENT_AND_NEW_PASSWORD_REQUIRED`, `EMAIL_AND_PASSWORD_REQUIRED`, `INVALID_2FA_CODE`, `INVALID_RECOVERY_CODE`, `INVALID_SESSION` |
| DMC panel (12) | `AGENCY_CONTEXT_REQUIRED`, `ALREADY_SIGNED`, `BED4BOOK_SIGNATURE_REQUIRED`, `DRAFT_REQUIRES_NEW_QUOTE`, `INVALID_CREDIT_LIMIT`, `INVALID_DOCUMENT_LANGUAGE`, `INVALID_FILTER`, `INVALID_INPUT`, `INVALID_MARKUP`, `INVALID_SUBAGENCY`, `NOT_FOUND`, `SUBAGENCY_INACTIVE` |
| Back office (14) | `FORBIDDEN`, `HOTEL_NOT_FOUND`, `INTERVENTION_PERMISSION_REQUIRED`, `INVALID_AMOUNT`, `INVALID_INTERVENTION_ACTION`, `INVALID_INTERVENTION_RIGHTS`, `INVALID_JSON`, `INVALID_STATUS`, `INVALID_SUPPLIER_AGENCY`, `NOT_FOUND`, `PROFORMA_ISSUER_INCOMPLETE`, `PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`, `PROFORMA_REQUIRES_PRICE_SNAPSHOT`, `REASON_REQUIRED` |
| Admin (62) | `ACTIVE_REQUIRED`, `AGENCY_NOT_FOUND`, `AGENCY_REQUIRED`, `CONTRACT_CURRENCY_MISMATCH`, `CONTRACT_NOT_FOUND`, `CURRENCY_NOT_SUPPORTED`, `DATE_RANGE_TOO_LONG`, `DISTRIBUTION_RULE_SCOPE_IS_FIXED`, `EMAIL_ALREADY_EXISTS`, `EUR_IS_THE_REFERENCE_CURRENCY`, `FORBIDDEN`, `HOTEL_NAME_AND_LOCATION_REQUIRED`, `HOTEL_NOT_EMPTY`, `IMMUTABLE_FIELD`, `INVALID_ACTOR_KIND`, `INVALID_AGENCY`, `INVALID_ALLOTMENT`, `INVALID_CONTRACT`, `INVALID_CURRENCY`, `INVALID_DATE_RANGE`, `INVALID_DOCUMENT_LANGUAGE`, `INVALID_EXTRA_RANGE`, `INVALID_FX_RATES`, `INVALID_HOTEL_FIELDS`, `INVALID_MARKET_GROUP`, `INVALID_MODULES`, `INVALID_PAGINATION`, `INVALID_PARENT`, `INVALID_PERCENTAGE`, `INVALID_PLATFORM_SETTINGS`, `INVALID_PRICE`, `INVALID_RECOMPUTE_COMBINATIONS`, `INVALID_RULE`, `INVALID_SPECIAL_OFFER`, `INVALID_SPECIAL_OFFER_ROOMS`, `INVALID_STALL_DAYS`, `INVALID_STATUS`, `INVALID_USER`, `INVALID_ZERO_RESULT`, `MARKET_GROUP_NOT_FOUND`, `NATIONALITIES_REQUIRED`, `NOT_FOUND`, `NO_FIELDS_TO_UPDATE`, `OWNER_AGENCY_REQUIRED`, `OWNER_MUST_BE_ACTIVE_MASTER_AGENCY`, `PARENT_AGENCY_REQUIRED`, `PLATFORM_MARGIN_REQUIRED`, `PLATFORM_ROLE_HAS_NO_AGENCY`, `PUBLICATION_HAS_BOOKINGS`, `RATE_PLAN_HAS_INVENTORY`, `RATE_PLAN_HAS_PUBLICATIONS`, `RATE_PLAN_OF_ANOTHER_HOTEL`, `RATE_PLAN_REQUIRED`, `RATE_PLAN_TERMS_REQUIRED`, `ROLE_AGENCY_TYPE_MISMATCH`, `ROOM_HAS_RATE_PLANS`, `ROOM_HAS_SPECIAL_OFFERS`, `SUSPENSION_REASON_REQUIRED`, `TARGET_MUST_BE_ACTIVE_SUB_AGENCY`, `TARGET_NOT_IN_HIERARCHY`, `TOO_MANY_EXTRA_RANGES`, `UNKNOWN_OCCUPANCY` |
| AI (7) | `FORBIDDEN`, `INVALID_INPUT`, `INVALID_LIMIT`, `INVALID_QUESTION`, `INVALID_STATE`, `NOT_FOUND`, `NOT_OWNER` |
| CRM (8) | `CRM_NOT_ENABLED`, `INVALID_OPPORTUNITY`, `INVALID_REMINDER_RULE`, `INVALID_TRANSITION`, `LOST_NOTE_REQUIRED`, `LOST_REASON_REQUIRED`, `NOT_FOUND`, `RULE_EXISTS` |
| Supplier / onboarding (11) | `ALREADY_SIGNED`, `EMAIL_ALREADY_EXISTS`, `INVALID_INPUT`, `INVALID_PACKAGE`, `INVALID_SUBDOMAIN`, `NOT_FOUND`, `NO_REFUNDABLE_RATE`, `ONBOARDING_GATES_INCOMPLETE`, `SUBDOMAIN_TAKEN`, `SUPPLIER_DISABLED`, `SUPPLIER_ERROR` |
| Middleware (`server/http.ts`) (8) | `AGENCY_CONTEXT_REQUIRED`, `CSRF_CHECK_FAILED`, `DMC_CONTRACT_OUT_OF_TERM`, `DMC_PANEL_CLOSED`, `FORBIDDEN`, `PARENT_SUSPENDED`, `PASSWORD_CHANGE_REQUIRED`, `SESSION_REVOKED` |
| Contract import (9) | `ALREADY_CONFIRMED`, `DUPLICATE_IMPORT`, `FILE_REQUIRED`, `FILE_TOO_LARGE`, `IMPORT_NOT_FOUND`, `INVALID_HOTEL_SELECTION`, `INVALID_RATE_PLAN_TERMS`, `NO_HOTELS_FOUND`, `TOO_MANY_NIGHTS` (the screen already has its own 9-key map, see §1) |
| Other single routes (14) | `API_KEY_REQUIRED`, `INVALID_2FA_CHALLENGE`, `INVALID_AUDIT_FILTER`, `INVALID_DATE_RANGE`, `INVALID_INTEGRATION`, `INVALID_LANGUAGE`, `INVALID_MAIL_SETTINGS`, `INVALID_REPORT_FILTER`, `INVALID_SIGNATURE`, `PLATFORM_DOMAIN_RESERVED`, `REPORT_TOO_LARGE`, `SEARCH_QUERY_TOO_LONG`, `SEARCH_QUERY_TOO_SHORT`, `TOO_MANY_2FA_ATTEMPTS` |

### 4.1 The 403 rule hides the reason

`errText()` returns "Yetkiniz yok." for **any** 403 before it looks at the code. Seven codes are
answered with 403 and therefore never show their own text:
`CSRF_CHECK_FAILED` (`http.ts:70`), `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED` (`http.ts:118`),
`PARENT_SUSPENDED` (`:124`), `DMC_CONTRACT_OUT_OF_TERM` (`:130`), `DMC_PANEL_CLOSED` (`:140`),
and one of the two `CANCEL_NOT_ALLOWED` sites (`app.ts:1213`).
A suspended sub-agency, an expired DMC contract and a forced password change all look like
"no permission" to the pilot user. The 403 branch should key off the code when the code is in the
dictionary, and fall back to `err.forbidden` only otherwise.

### 4.2 Field values are raw codes too

`VALIDATION_FAILED` carries `fields`, and layer 3 prints `key (VALUE)`. The values are identifiers
from `server/validation.ts`: `REQUIRED`, `REQUIRED_ARRAY`, `REQUIRED_OBJECT`, `REQUIRED_VALID_DATE`,
`ISO_3166_ALPHA2_REQUIRED`, `ONE_NATIONALITY_PER_FAMILY`, `ONE_OCCUPANCY_PER_ROOM`,
`AT_LEAST_ONE_ADULT_PER_ROOM`, `MUST_MATCH_ADULTS_AND_CHILD_AGES`, `MUST_NOT_BE_IN_PAST`,
`STAY_MUST_BE_1_TO_60_NIGHTS`, `INTEGER_1_TO_5` (12 distinct). The field names themselves are also
server identifiers (`checkIn`, `roomOccupancies`, `nationalities`, …). So a Turkish user reading a
search error sees: `Alanlar: checkIn (REQUIRED_VALID_DATE)`.

### 4.3 Priority for the pilot (20 keys)

Highest value first: the login screen (the first error a pilot sees), the middleware (every screen),
then search and booking.

| Code | TR | EN | AR | RU |
|---|---|---|---|---|
| `EMAIL_AND_PASSWORD_REQUIRED` | E-posta ve şifre gerekli. | Email and password are required. | البريد الإلكتروني وكلمة المرور مطلوبان. | Укажите адрес электронной почты и пароль. |
| `CURRENT_AND_NEW_PASSWORD_REQUIRED` | Mevcut şifre ve yeni şifre gerekli. | The current password and the new password are required. | كلمة المرور الحالية والجديدة مطلوبتان. | Укажите текущий и новый пароль. |
| `PASSWORD_CHANGE_REQUIRED` | Devam etmek için şifrenizi değiştirmelisiniz. | You must change your password to continue. | يجب تغيير كلمة المرور للمتابعة. | Чтобы продолжить, смените пароль. |
| `PARENT_SUSPENDED` | Bağlı olduğunuz DMC askıya alındı. | Your parent DMC is suspended. | تم تعليق شركة DMC الأم التابعة لك. | Ваша головная DMC приостановлена. |
| `DMC_CONTRACT_OUT_OF_TERM` | DMC sözleşmesinin süresi doldu. | The DMC contract is out of term. | انتهت مدة عقد DMC. | Срок договора DMC истёк. |
| `DMC_PANEL_CLOSED` | DMC paneli şu anda kapalı. | The DMC panel is currently closed. | لوحة DMC مغلقة حاليًا. | Панель DMC сейчас закрыта. |
| `CSRF_CHECK_FAILED` | Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin. | Security check failed. Reload the page and try again. | فشل التحقق الأمني. أعد تحميل الصفحة وحاول مرة أخرى. | Проверка безопасности не пройдена. Обновите страницу и повторите попытку. |
| `SESSION_REVOKED` | Oturumunuz kapatıldı. Lütfen tekrar giriş yapın. | Your session was revoked. Sign in again. | تم إنهاء جلستك. يرجى تسجيل الدخول مرة أخرى. | Сеанс отозван. Войдите снова. |
| `AGENCY_CONTEXT_REQUIRED` | Bu işlem için bir acente hesabıyla giriş yapmalısınız. | Sign in with an agency account for this action. | سجّل الدخول بحساب وكالة لتنفيذ هذا الإجراء. | Для этого действия войдите в аккаунт агентства. |
| `NOT_FOUND` | Kayıt bulunamadı. | Record not found. | لم يتم العثور على السجل. | Запись не найдена. |
| `IDEMPOTENCY_KEY_REUSED` | Bu istek daha önce kullanıldı. Sayfayı yenileyip tekrar deneyin. | This request was already used. Reload the page and try again. | تم استخدام هذا الطلب من قبل. أعد تحميل الصفحة وحاول مرة أخرى. | Этот запрос уже использован. Обновите страницу и повторите попытку. |
| `CONTRACT_CHANGED` | Kontrat değişti. Lütfen yeniden arayın. | The contract changed. Search again. | تغيّر العقد. يرجى البحث مرة أخرى. | Договор изменился. Выполните поиск заново. |
| `DRAFT_REQUIRES_NEW_QUOTE` | Taslak rezervasyon eski bir fiyat taşıyor. Lütfen yeniden arayın. | This draft holds an old price. Search again. | تحتوي المسودة على سعر قديم. يرجى البحث مرة أخرى. | Черновик содержит устаревшую цену. Выполните поиск заново. |
| `ONLY_DRAFT_CAN_BE_SUBMITTED` | Yalnızca taslak rezervasyon gönderilebilir. | Only a draft booking can be submitted. | يمكن إرسال المسودة فقط. | Отправить можно только черновик. |
| `STAY_RESTRICTED` | Seçilen tarihler bu fiyat planının konaklama kuralına uymuyor. | The selected dates do not satisfy this rate plan's stay rule. | التواريخ المحددة لا تستوفي شرط الإقامة في خطة الأسعار هذه. | Выбранные даты не соответствуют правилу проживания тарифного плана. |
| `OCCUPANCY_NOT_PRICED` | Bu doluluk için fiyat tanımlı değil. | No price is defined for this occupancy. | لا يوجد سعر محدد لهذا الإشغال. | Для этой загрузки цена не задана. |
| `SEARCH_QUERY_TOO_SHORT` | Arama metni çok kısa. | The search text is too short. | نص البحث قصير جدًا. | Поисковый запрос слишком короткий. |
| `SEARCH_QUERY_TOO_LONG` | Arama metni çok uzun. | The search text is too long. | نص البحث طويل جدًا. | Поисковый запрос слишком длинный. |
| `INVALID_LANGUAGE` | Geçersiz dil. | Invalid language. | لغة غير صالحة. | Неверный язык. |
| `NETWORK_ERROR` | Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin. | Cannot reach the server. Check your connection and try again. | تعذر الوصول إلى الخادم. تحقق من اتصالك وحاول مرة أخرى. | Сервер недоступен. Проверьте подключение и повторите попытку. |

`INVALID_2FA_CODE` and `TOO_MANY_2FA_ATTEMPTS` belong to the 2FA enrolment screen (Claude-PC
workstream); that screen has no `web/` UI at this base, so they are not in this priority list.

## 5. Turkish text that needs a fix

| Code | TR today | Problem | Proposed TR |
|---|---|---|---|
| `IDEMPOTENCY_KEY_REQUIRED` | İşlem anahtarı eksik. | Developer-facing. The user never sees or supplies this key. | İstek anahtarı eksik. Sayfayı yenileyip tekrar deneyin. |
| `VOUCHER_REQUIRES_APPROVED_BOOKING` | Voucher yalnızca onaylı rezervasyonda alınabilir. | Mixed language (`Voucher`); "rezervasyonda" should be "rezervasyon için". | Voucher yalnızca onaylı rezervasyon için oluşturulabilir. |
| `PRODUCT_NOT_PUBLISHED` | Bu ürün acentenize açık değil. | "açık" is ambiguous; the panel verb is "yayınla". | Bu ürün acentenize yayınlanmadı. |
| `NATIONALITY_REQUIRED` | Aile milliyeti gerekli. | Disagrees with the UI label `search.nationality` = "Ailenin milliyeti". | Ailenin milliyeti gerekli. |
| `DISTRIBUTION_RULE_EXISTS` | Bu satıcı, alıcı ve otel için zaten bir kural var. | Reads as three separate rules; the rule is a triple. | Bu satıcı–alıcı–otel üçlüsü için zaten bir kural var. Mevcut kuralı düzenleyin. |
| `PRICE_CHANGED` / `QUOTE_EXPIRED` / `INVALID_QUOTE` | Fiyat değişti… / Teklif süresi doldu… / Teklif geçersiz. | The same object is called "fiyat" in one row and "teklif" in the other two; the UI has no "teklif" concept. | Unify on "fiyat teklifi": Fiyat teklifi değişti. Lütfen yeniden arayın. / Fiyat teklifinin süresi doldu. Lütfen yeniden arayın. / Fiyat teklifi geçersiz. Lütfen yeniden arayın. |
| `UNAUTHENTICATED` | Oturum sona erdi. | States the state, not the action. | Oturum sona erdi. Lütfen tekrar giriş yapın. |
| `ALLOTMENT_BELOW_RESERVED` | Kontenjan mevcut rezervasyonlardan düşük olamaz. | Grammatically loose ("düşük olamaz"); minor. | Kontenjan mevcut rezervasyon adedinin altına inemez. |
| `BUYER_MUST_BE_MASTER` / `SELLER_MUST_BE_MASTER` | …bir DMC olmalıdır. | Correct, but "DMC" is a Latin acronym inside a Turkish sentence; keep, it matches the UI. | no change |

`CANCEL_NOT_ALLOWED` at `app.ts:1213` and the other 403 codes are a **code** problem, not a text
problem: see §4.1. Changing the status code is `server/` work and out of this lane.

## 6. Key proposal and insertion

Phase 1 (this table): `err.<CODE>` for the 35 rows + 6 fallback keys = **41 keys**
(§3 lists 6, one of which, `err.forbidden`, replaces the hardcoded 403 string).
Dictionary size: **283 → 324 keys per language**. Verified at base: 283 keys in each of `en`
(`web/i18n.js:3`), `tr` (`:261`), `ar` (`:519`), `ru` (`:804`); there is **no** `err.*` key today
(`grep -c '"err\.'` → 0).

Phase 2 (optional, same mechanism): the 20 keys of §4.3 → 344, plus `err.field.<CODE>` for the 12
field values and `field.<name>` for the 9 field identifiers if the field suffix is to read in the
user's language.

Insertion rules for the later `web/` PR:

1. Append the block at the end of each of the four language objects. The file is not sorted
   alphabetically and already packs several keys per line, so append-only is consistent.
2. Replace the `errors[e.code]` lookup with a guarded dictionary read — `t("err." + e.code)` alone is
   not enough, because `t()` returns the key itself when the key is absent (`web/i18n.js:1132`).
   The pattern already used in `web/dmc-panel.js:10` is
   `Object.hasOwn(map, e.code) ? t(map[e.code]) : ctx.errText(e)`; the same guard works over
   `err.<CODE>` keys.
3. Keep the 403 branch, but check the dictionary first (§4.1).
4. `err.fieldsPrefix` and `err.httpStatus` need caller-side substitution; `t()` has no interpolation.
5. Arabic: the toast inherits `dir` from the document, so no per-string `dir` is needed, but Latin
   tokens inside AR text (`DMC`, `EUR`, `Idempotency-Key`) must stay LTR — wrap them in U+200E, and do
   not apply `text-transform` / `letter-spacing` to the AR block.
6. Russian: none of these strings needs a plural form; keep the genitive used in the existing
   dictionary ("бронирования", "предложения").
7. `web/contract-import.js` (9 + 5 strings) and `web/dmc-panel.js` (already keyed) are separate
   surfaces; fold the contract-import strings into the same `err.*` family in the same PR or a
   follow-up, but do not leave the screen on its own map.

## 7. Evidence

| Claim | Evidence |
|---|---|
| 35 codes in the Turkish catalogue | `web/service.js:3-43` (object `errors`) |
| 403 hides the code; fallback chain | `web/service.js:45`, `:53-56` |
| `NETWORK_ERROR` / `HTTP_<status>` have no entry | `web/service.js:86-90`, `:94-99`; the two `NETWORK_ERROR` hits are the throw and the code assignment, there is no dictionary entry |
| 41 new keys, no `err.*` today | `web/i18n.js` 283 keys × 4 languages; the set of key prefixes has no `err` |
| DMC panel already keyed | `web/dmc-panel.js:8-10`, `dmc.error.*` in all four blocks |
| Contract import has its own map | `web/contract-import.js:5`, `:7`, `:18` |
| 172 server codes, 139 without text | `httpError`/`json({error})` scan over `server/**/*.ts` on `d7d9b23` |
| Field values are raw codes | `server/validation.ts:102` and the `errors.<field> = "<CODE>"` assignments |
| No test covers `errText` | `grep -rn "errText" tests/` → 3 hits, all test doubles passing `errText: String` (`tests/e2e/ai-center-grid.e2e.mjs:74`, `:224`, `tests/e2e/hotelbeds-test-bookings.e2e.mjs:79`) |
| Server codes are tested | `INVALID_CREDENTIALS` `tests/server/dmc-admin-gate.integration.test.ts:243`; `TOO_MANY_LOGIN_ATTEMPTS` `tests/server/v1-flows.integration.test.ts:273`; `PRICE_CHANGED` `tests/server/booking.integration.test.ts:353`; `QUOTE_EXPIRED` `tests/server/rules.test.ts:101`; `CANCEL_NOT_ALLOWED` `tests/server/booking.integration.test.ts:244`; `VALIDATION_FAILED` `:469`; `NATIONALITY_REQUIRED` `tests/server/nationality.integration.test.ts:209` |
| Four languages, no IP detection | spec §S1.8 line 103, test IDs S1-070…S1-073 |
| Finding that opened this task | `docs/analysis/STAGING-CHECK-V1.md:206` on `origin/docs/staging-check-v1` (PR #806) |

Clause IDs for the implementing PR: **S1-072** (profile → browser → English fallback, no IP
detection) and **S1-073** (regression) are the ids the dictionary work serves; the error text itself
has no dedicated clause, because §S1.8 fixes the language rule, not the strings.

## 8. Out of scope

- No change to `web/` or `server/` in this task; the table is applied by the Claude-PC lane.
- Phase 2 translations for the remaining server codes are not written here. The grouped list in
  §4 is the inventory; the 20 pilot-visible ones are translated in §4.3.
- 2FA and audit-log screens have no `web/` UI at this base, so their codes are listed but not
  prioritised.
- The supplier/Hotelbeds test-booking screen is operator-only (§S4.14), so its 11 codes are not in
  the pilot priority list.
