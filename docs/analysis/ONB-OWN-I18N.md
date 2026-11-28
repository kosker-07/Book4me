# ONB-OWN-I18N — TR / EN / AR / RU strings for DMC onboarding approval and ownership / open-for-sale screens

**Task:** #899 (SERHAT lane, docs only). **Branch:** `docs/onb-own-i18n`.
**Base:** `claude/clever-thompson-awnwcc` @ `40e3fecb`.
**Re-anchor:** `onboarding-routes.ts` refs are quoted at base `a39becf4` (2026-11-26); #1000 inserted 40 lines at `:207`, which shifted every ref below that point by +40 (for example `:433` is now `:473`).
**Feeds:** Claude-PC #896 UI-ONB-1 and #898 UI-OWN-1.
**Spec:** S1.5 DMC onboarding and contract lifecycle — `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:92`,
acceptance `:102`, test IDs `S1-040..S1-048` at `:103`. S1.26 product ownership and open-for-sale —
same file `:349`, acceptance `:360`, test IDs `S1-250..S1-257` at `:361`. S1.8 owner rules `:120`.

Both sections are on base now (#881 / `docs/spec-owner-decisions-26nov` merged), so the line numbers
above are correct at `40e3fecb`.

**Scope:** a key table only. This PR does not touch `web/i18n.js`, `server/` or any spec file.
Claude-PC adds the keys with the screens.

---

## 1. What exists today (measured at `40e3fecb`)

`web/i18n.js` has **285 keys in each of en / tr / ar / ru**; the four key sets are identical
(`node --input-type=module -e 'import("./web/i18n.js")...'` prints `en=285 tr=285 ar=285 ru=285`).

Families: `dmc 37, dmcContract 17, intervention 7, globalSearch 5, booking 29, queryLog 31,
dashboard 8, ai 44, nav 10, integrations 21, hotelbeds 34, hotel 4, columns 12, login 6, top 6,
search 12`.

Two families this task names **do not exist**:

| family | keys at base | consequence |
| --- | --- | --- |
| `onb.*` | **0** | the whole onboarding approval screen is new |
| `own.*` | **0** | the whole ownership / open-for-sale screen is new |

But `dmc.*` (37) and `dmcContract.*` (17) already carry a real part of the vocabulary, and
`booking.status.*` carries the booking status chips. Every row below therefore has a
**Reuse** column that names an existing key when one fits; untagged rows are new.

Reusable keys confirmed present (do not re-add):

- `dmc.approvals.approve` / `.reject` / `.approved` / `.rejected` — Approve / Reject / "approved." / "rejected."
- `dmc.subagencies.title` / `.name` / `.status` / `.active` / `.passive` / `.empty` / `.save` / `.saved`
- `dmc.subagencies.openAll` ("Open all my hotels"), `dmc.subagencies.created` / `.updated` / `.skipped`
- `dmc.error.subagencyInactive` ("Cannot publish to an inactive sub-agency")
- `dmcContract.*` — contract read/sign screen: `title`, `version`, `starts`, `ends`, `services`,
  `currencies`, `payment`, `extra`, `language`, `accept`, `sign`, `pending`, `empty`, `loading`,
  `loadError`, `signError`, `retry`
- `booking.status.draft` / `.pending` / `.approved` / `.rejected` / `.cancelled`
- `columns.owner` ("Owner agency"), `columns.status`, `columns.hotel`, `globalSearch.empty`,
  `globalSearch.error`, `ai.close`, `hotel.activate` / `hotel.deactivate`

---

## 2. Server facts the strings must match (checked at `40e3fecb`)

**Onboarding gate** — `server/migrations/076_dmc_onboarding.sql:9-24`:

| gate | column | values |
| --- | --- | --- |
| signature 1 | `contract_signed_bed4book` | boolean |
| signature 2 | `contract_signed_dmc` | boolean |
| documents | `documents_approved` | `0..4` |
| operator approval | `admin_approved` | boolean |
| derived | `panel_open` | true only when all four hold (DB CHECK at `:27`) |

The four document slots are fixed: `["signed_contract","company_info","tax_certificate","bank_info"]`
(`server/onboarding-routes.ts:473`). Each slot is decided alone; **a rejection needs a reason**
(`:535-536`, max 1000 chars, `400 INVALID_INPUT {fields:{reason:"REQUIRED"}}`), and a re-upload of a
rejected slot returns it to `pending` and clears the reason (`:513-518`).

Final approval refuses with **`409 ONBOARDING_GATES_INCOMPLETE`** (`:602`) and audits the refusal as
`dmc_onboarding.approval_refused`. Success audits `dmc_onboarding.admin_approved` (`:596`). Document
rejection audits `dmc.document.rejected` (`:550`); approvals are not audited.

**Panel gate message** — `server/http.ts:140` answers `403 {"error":"DMC_PANEL_CLOSED"}`. A closed
*parent* panel reuses the same code (`:120`), so one string covers both.

**Routes the two screens talk to** (same file):

| route | line | roles |
| --- | --- | --- |
| `POST /api/operator/dmcs` | `:60` | `system_admin` |
| `POST /api/operator/dmcs/:id/contracts` | `:176` | `system_admin`, `master_agency` |
| `POST .../contracts/:version/sign` (parent signs) | `:307` | `system_admin`, `master_agency` |
| `POST /api/dmc/contracts/:version/sign` (DMC signs) | `:340` | `master_agency`, `sub_agency` |
| `GET /api/dmc/contracts/current` | `:382` | `master_agency` |
| `GET /api/operator/dmcs/:id` (gate snapshot) | `:412` | `system_admin`, `master_agency` |
| `POST /api/operator/dmcs/:id/documents` | `:460` | `system_admin`, `master_agency`, `sub_agency` |
| `POST .../documents/:docId/approve` | `:518` | `system_admin`, `master_agency` |
| `POST .../documents/:docId/reject` | `:519` | `system_admin`, `master_agency` |
| `POST /api/operator/dmcs/:id/approve` (final) | `:534` | `system_admin`, `master_agency` |
| `GET /api/operator/dmcs/:id/documents` | `:568` | `system_admin` |

**Open-for-sale** — `server/admin-routes.ts`:

| route | line | who | errors |
| --- | --- | --- | --- |
| `POST /api/admin/publications` | `:548` | `managers` | `400 INVALID_PUBLICATION`, `400 INVALID_PUBLICATION {reason:"MARKUP_PRECISION"}`, `400 TARGET_MUST_BE_ACTIVE_SUB_AGENCY`, `409 TARGET_NOT_IN_HIERARCHY` |
| `PATCH /api/admin/publications/:id` | `:589` | `managers` | as above |
| `DELETE /api/admin/publications/:id` | `:573` | `managers` | `404 NOT_FOUND` |
| `POST /api/admin/hotels` | `:115` | `managers` | `400 HOTEL_NAME_AND_LOCATION_REQUIRED`, `400 OWNER_AGENCY_REQUIRED`, `400 OWNER_MUST_BE_ACTIVE_MASTER_AGENCY` |

`publicationHierarchy` (`:637-645`) is the S1-252 / S1-253 rule in code: a `master_agency` caller
fails with `409 TARGET_NOT_IN_HIERARCHY` when the target sub-agency's parent is not the hotel owner.
An operator (`system_admin`) passes `restrictToOwner=false` and sees the wider tree.

**S1-250 conflict to resolve before the UI ships.** S1.26 §1 says the upload form has **no** owner
selection and the operator's product is written to the single BED4BOOK owner record. At this base the
hotel upload route still requires `ownerAgencyId` from a platform-wide caller
(`admin-routes.ts:119-122`), the contract-import form renders a `DMC` owner selector
(`web/contract-import.js:64`), and `agencies.type` is only `('master','sub')`
(`001_initial.sql:6`) so no row can hold the "BED4BOOK" owner identity. Labels in Table B are written
for the target rule; the screen cannot drop the selector until that route changes. This is a code
task, not an i18n one — raised as open point O2 in §5.

---

## 3. Table A — `onb.*` (onboarding approval)

Column meanings: **Reuse** names an existing key instead of a new one. Every row names the spec ID it
serves.

### A1 — DMC list and status chips

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `onb.list.title` | DMC onboarding | DMC başvurusu (tamamlama) | تأهيل شركة إدارة الوجهات | Подключение DMC | — | S1-040 |
| `onb.list.subtitle` | Panels stay closed until every gate is complete. | Tüm kapılar tamamlanmadan panel kapalı kalır. | تبقى اللوحة مغلقة حتى تكتمل جميع الشروط. | Панель остаётся закрытой, пока не выполнены все условия. | — | S1-040 |
| `onb.list.empty` | No DMC in onboarding. | Onboarding'de DMC yok. | لا توجد شركة إدارة وجهات قيد التأهيل. | Нет DMC в процессе подключения. | `globalSearch.empty` pattern | S1-040 |
| `onb.list.emptyHint` | Create a DMC with company name, admin e-mail and package. | DMC'yi firma adı, yönetici e-postası ve paketle oluşturun. | أنشئ شركة إدارة وجهات بالاسم التجاري والبريد الإداري والحزمة. | Создайте DMC: название фирмы, e-mail администратора и пакет. | — | S1-040 |
| `onb.status.open` | Panel open | Panel açık | اللوحة مفتوحة | Панель открыта | — | S1-044 |
| `onb.status.closed` | Panel closed | Panel kapalı | اللوحة مغلقة | Панель закрыта | — | S1-044 |
| `onb.status.suspended` | Suspended | Askıda | موقوفة | Приостановлено | — | S1-046 |
| `onb.col.dmc` | DMC | DMC | شركة إدارة الوجهات | DMC | — | S1-040 |
| `onb.col.address` | Panel address | Panel adresi | عنوان اللوحة | Адрес панели | — | S1-048 |
| `onb.col.gates` | Gates | Kapılar | الشروط | Условия | — | S1-044 |
| `onb.col.owner` | Owner agency | Sahip acente | الوكالة المالكة | Агентство-владелец | `columns.owner` | S1-257 |
| `onb.col.status` | Status | Durum | الحالة | Статус | `columns.status` | S1-040 |
| `onb.col.actions` | Actions | İşlemler | الإجراءات | Действия | — | S1-040 |

### A2 — Gate checklist

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `onb.gate.title` | Panel access gates | Panel erişim kapıları | شروط الوصول إلى اللوحة | Условия доступа к панели | — | S1-044 |
| `onb.gate.signB2b` | Signed by BED4BOOK | BED4BOOK imzası | موقّع من BED4BOOK | Подписано BED4BOOK | — | S1-042 |
| `onb.gate.signDmc` | Signed by the DMC | DMC imzası | موقّع من شركة إدارة الوجهات | Подписано DMC | — | S1-042 |
| `onb.gate.documents` | Documents approved ({n}/4) | Onaylı belgeler ({n}/4) | المستندات المعتمدة ({n}/4) | Документы одобрены ({n}/4) | — | S1-043 |
| `onb.gate.admin` | Operator approval | Operatör onayı | موافقة المشغّل | Одобрение оператора | — | S1-044 |
| `onb.gate.done` | Done | Tamam | مكتمل | Выполнено | — | S1-044 |
| `onb.gate.pending` | Waiting | Bekliyor | قيد الانتظار | Ожидает | `booking.status.pending` | S1-044 |
| `onb.gate.missing` | Missing | Eksik | ناقص | Не выполнено | — | S1-044 |
| `onb.gate.readyHint` | Every gate is complete. The panel can be approved. | Tüm kapılar tamam. Panel onaylanabilir. | اكتملت جميع الشروط. يمكن اعتماد اللوحة. | Все условия выполнены. Панель можно одобрить. | — | S1-044 |
| `onb.gate.blockedHint` | The panel cannot open until all four gates are complete. | Dört kapı tamamlanmadan panel açılamaz. | لا يمكن فتح اللوحة حتى تكتمل الشروط الأربعة. | Панель не откроется, пока не выполнены все четыре условия. | — | S1-044 |
| `onb.panel.closed` | This DMC's panel is closed until onboarding is approved. | Bu DMC'nin paneli onboarding onaylanana kadar kapalıdır. | لوحة شركة إدارة الوجهات هذه مغلقة حتى اعتماد التأهيل. | Панель этого DMC закрыта до одобрения подключения. | — | S1-044 |

`onb.panel.closed` maps to `403 DMC_PANEL_CLOSED` (`server/http.ts:140`). The same string is shown
when a parent DMC is closed and the child inherits the block.

### A3 — The four document slots

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `onb.doc.signed_contract` | Signed contract | İmzalı sözleşme | العقد الموقّع | Подписанный договор | — | S1-043 |
| `onb.doc.company_info` | Company information | Şirket bilgileri | معلومات الشركة | Сведения о компании | — | S1-043 |
| `onb.doc.tax_certificate` | Tax certificate | Vergi levhası | الشهادة الضريبية | Свидетельство о налогах | — | S1-043 |
| `onb.doc.bank_info` | Bank details | Banka bilgileri | البيانات البنكية | Банковские реквизиты | — | S1-043 |
| `onb.doc.status.pending` | Not uploaded | Yüklenmedi | لم يُرفع | Не загружен | — | S1-043 |
| `onb.doc.status.review` | Waiting for review | İnceleme bekliyor | بانتظار المراجعة | Ожидает проверки | — | S1-043 |
| `onb.doc.status.approved` | Approved | Onaylandı | معتمد | Одобрен | `booking.status.approved` | S1-043 |
| `onb.doc.status.rejected` | Rejected | Reddedildi | مرفوض | Отклонён | `booking.status.rejected` | S1-043 |
| `onb.doc.upload` | Upload document | Belge yükle | رفع المستند | Загрузить документ | — | S1-043 |
| `onb.doc.replace` | Upload again | Yeniden yükle | إعادة الرفع | Загрузить снова | — | S1-043 |
| `onb.doc.reuploadHint` | A new upload returns this slot to review and clears the rejection reason. | Yeni yükleme bu alanı incelemeye alır ve ret gerekçesini siler. | الرفع من جديد يعيد هذه الخانة للمراجعة ويمسح سبب الرفض. | Новая загрузка вернёт документ на проверку и очистит причину отказа. | — | S1-043 |
| `onb.doc.reason` | Rejection reason | Ret gerekçesi | سبب الرفض | Причина отказа | — | S1-043 |
| `onb.doc.reasonPlaceholder` | Write why this document is rejected | Bu belgenin neden reddedildiğini yazın | اكتب سبب رفض هذا المستند | Укажите, почему документ отклонён | — | S1-043 |
| `onb.doc.reasonRequired` | A rejection reason is required. | Ret için gerekçe zorunludur. | سبب الرفض مطلوب. | Причина отказа обязательна. | — | S1-043 |
| `onb.doc.reasonTooLong` | The reason is too long (max 1000 characters). | Gerekçe çok uzun (en fazla 1000 karakter). | السبب طويل جدًا (1000 حرف كحد أقصى). | Причина слишком длинная (не более 1000 символов). | — | S1-043 |
| `onb.doc.approve` | Approve | Onayla | موافقة | Одобрить | `dmc.approvals.approve` | S1-043 |
| `onb.doc.reject` | Reject | Reddet | رفض | Отклонить | `dmc.approvals.reject` | S1-043 |
| `onb.doc.approvedMsg` | Document approved. | Belge onaylandı. | تم اعتماد المستند. | Документ одобрен. | `dmc.approvals.approved` | S1-043 |
| `onb.doc.rejectedMsg` | Document rejected. | Belge reddedildi. | تم رفض المستند. | Документ отклонён. | `dmc.approvals.rejected` | S1-043 |

### A4 — Final approval, reject dialog, "complete your account"

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `onb.approve.action` | Approve panel access | Panel erişimini onayla | اعتماد الوصول إلى اللوحة | Одобрить доступ к панели | — | S1-044 |
| `onb.approve.confirmTitle` | Open the panel for this DMC? | Bu DMC için panel açılsın mı? | فتح اللوحة لشركة إدارة الوجهات هذه؟ | Открыть панель для этого DMC? | — | S1-044 |
| `onb.approve.confirmBody` | The DMC and its sub-agencies gain panel access immediately. The decision is written to the operator audit. | DMC ve alt acenteleri hemen panel erişimi kazanır. Karar operatör audit'ine yazılır. | تحصل الشركة ووكالاتها الفرعية على الوصول إلى اللوحة فورًا. يُسجَّل القرار في سجل تدقيق المشغّل. | DMC и его субагентства сразу получают доступ к панели. Решение записывается в аудит оператора. | — | S1-044 |
| `onb.approve.confirm` | Approve and open | Onayla ve aç | اعتماد وفتح | Одобрить и открыть | — | S1-044 |
| `onb.approve.cancel` | Cancel | Vazgeç | إلغاء | Отмена | `booking.notes.cancel` | S1-044 |
| `onb.approve.done` | Panel opened. | Panel açıldı. | تم فتح اللوحة. | Панель открыта. | — | S1-044 |
| `onb.approve.refused` | The panel cannot open yet: signatures, documents or operator approval are missing. | Panel henüz açılamaz: imza, belge veya operatör onayı eksik. | لا يمكن فتح اللوحة بعد: هناك توقيع أو مستند أو موافقة مشغّل ناقص. | Панель пока нельзя открыть: не хватает подписей, документов или одобрения оператора. | — | S1-044 |
| `onb.dmc.completeTitle` | Complete your account | Hesabınızı tamamlayın | أكمل حسابك | Завершите настройку аккаунта | — | S1-044 |
| `onb.dmc.completeBody` | Sign the contract and upload the four documents. Your panel opens after the operator approves them. | Sözleşmeyi imzalayın ve dört belgeyi yükleyin. Operatör onayladıktan sonra paneliniz açılır. | وقّع العقد وارفع المستندات الأربعة. تُفتح لوحتك بعد اعتماد المشغّل لها. | Подпишите договор и загрузите четыре документа. Панель откроется после одобрения оператором. | — | S1-042, S1-043 |
| `onb.dmc.waiting` | Waiting for operator approval | Operatör onayı bekleniyor | بانتظار موافقة المشغّل | Ожидает одобрения оператора | — | S1-044 |

`onb.approve.cancel` can reuse `booking.notes.cancel` ("Cancel" / "Vazgeç" / "إلغاء" / "Отмена").
The confirm text deliberately says **audit**, because both the approval and the refusal are audited
(`dmc_onboarding.admin_approved`, `dmc_onboarding.approval_refused`).

### A5 — Server error codes these routes return

Every code below is reachable from the two screens. The screen must show the mapped string, not the
raw code.

| code | EN | TR | AR | RU | Reuse | Source |
| --- | --- | --- | --- | --- | --- | --- |
| `onb.err.gatesIncomplete` | Not every gate is complete; the panel stays closed. | Tüm kapılar tamam değil; panel kapalı kalır. | ليست كل الشروط مكتملة؛ تبقى اللوحة مغلقة. | Выполнены не все условия; панель остаётся закрытой. | — | `409 ONBOARDING_GATES_INCOMPLETE` `:562` |
| `onb.err.panelClosed` | This DMC's panel is closed. | Bu DMC'nin paneli kapalı. | لوحة هذه الشركة مغلقة. | Панель этого DMC закрыта. | `onb.panel.closed` | `403 DMC_PANEL_CLOSED` `http.ts:140` |
| `onb.err.alreadySigned` | This contract is already signed. | Bu sözleşme zaten imzalandı. | هذا العقد موقّع بالفعل. | Этот договор уже подписан. | — | `409 ALREADY_SIGNED` `:274`, `:319`, `:361` |
| `onb.err.reasonRequired` | A rejection reason is required. | Ret için gerekçe zorunludur. | سبب الرفض مطلوب. | Причина отказа обязательна. | `onb.doc.reasonRequired` | `400 INVALID_INPUT reason:REQUIRED` `:496` |
| `onb.err.invalidDocType` | Unknown document type. | Bilinmeyen belge türü. | نوع مستند غير معروف. | Неизвестный тип документа. | — | `400 INVALID_INPUT type:INVALID` `:466` |
| `onb.err.invalidPackage` | Unknown package. | Bilinmeyen paket. | حزمة غير معروفة. | Неизвестный пакет. | — | `400 INVALID_PACKAGE` `:80` |
| `onb.err.invalidSubdomain` | This address is not valid. | Bu adres geçersiz. | هذا العنوان غير صالح. | Этот адрес недопустим. | — | `400 INVALID_SUBDOMAIN` `:84` |
| `onb.err.emailExists` | This admin e-mail is already in use. | Bu yönetici e-postası zaten kullanımda. | هذا البريد الإداري مستخدم بالفعل. | Этот e-mail администратора уже занят. | — | `409 EMAIL_ALREADY_EXISTS` `:87` |
| `onb.err.subdomainTaken` | This panel address is already taken. | Bu panel adresi zaten alınmış. | عنوان اللوحة هذا مستخدم بالفعل. | Этот адрес панели уже занят. | — | `409 SUBDOMAIN_TAKEN` `:89` |
| `onb.err.forbidden` | You cannot decide on your own onboarding. | Kendi onboarding'inizde karar veremezsiniz. | لا يمكنك اتخاذ قرار في تأهيلك الخاص. | Вы не можете принимать решение по своему подключению. | — | `403 FORBIDDEN` `:48`, `:55` |
| `onb.err.notFound` | Not found. | Bulunamadı. | غير موجود. | Не найдено. | — | `404 NOT_FOUND` (foreign DMC, foreign document) |

Every `404 NOT_FOUND` is deliberate: a foreign DMC and an unknown id answer the same way (S1.1 /
S1-252). Do not add a friendlier "you do not have access to this DMC" string; it would leak existence.

---

## 4. Table B — `own.*` (ownership and open-for-sale)

### B1 — Upload without an owner selector

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `own.upload.title` | Upload hotels and contracts | Otel ve sözleşme yükle | رفع الفنادق والعقود | Загрузка отелей и договоров | — | S1-250 |
| `own.upload.noOwner` | The owner is set automatically: the account that uploads owns the product. | Sahip otomatik belirlenir: ürünü yükleyen hesap sahibidir. | يُحدَّد المالك تلقائيًا: الحساب الذي يرفع هو المالك. | Владелец определяется автоматически: продукт принадлежит загрузившему аккаунту. | — | S1-250, S1-251 |
| `own.upload.operatorHint` | Your uploads are owned by BED4BOOK. | Yüklemelerinizin sahibi BED4BOOK'tur. | مرفوعاتك مملوكة لـ BED4BOOK. | Ваши загрузки принадлежат BED4BOOK. | — | S1-250 |
| `own.upload.dmcHint` | Your uploads are owned by your company. | Yüklemelerinizin sahibi şirketinizdir. | مرفوعاتك مملوكة لشركتك. | Ваши загрузки принадлежат вашей компании. | — | S1-251 |
| `own.upload.owner` | Owner | Sahip | المالك | Владелец | `columns.owner` | S1-250 |
| `own.upload.ownerBed4book` | BED4BOOK | BED4BOOK | BED4BOOK | BED4BOOK | brand, keep Latin | S1-250 |
| `own.upload.ownerDmc` | My company | Şirketim | شركتي | Моя компания | — | S1-251 |
| `own.err.ownerRequired` | No owner account was resolved for this upload. | Bu yükleme için sahip hesabı belirlenemedi. | لم يتم تحديد حساب مالك لهذا الرفع. | Не удалось определить аккаунт-владельца для загрузки. | — | `400 OWNER_AGENCY_REQUIRED` `admin-routes.ts:120` |
| `own.err.ownerMustBeMaster` | The owner must be an active DMC. | Sahip aktif bir DMC olmalıdır. | يجب أن يكون المالك شركة إدارة وجهات نشطة. | Владелец должен быть активным DMC. | — | `400 OWNER_MUST_BE_ACTIVE_MASTER_AGENCY` `:122` |
| `own.err.hotelNameRequired` | Hotel name and location are required. | Otel adı ve konum zorunludur. | اسم الفندق والموقع مطلوبان. | Название отеля и локация обязательны. | — | `400 HOTEL_NAME_AND_LOCATION_REQUIRED` `:118` |

### B2 — "Open for sale" screen

| key | EN | TR | AR | RU | Reuse | Spec |
| --- | --- | --- | --- | --- | --- | --- |
| `own.sale.title` | Open for sale | Satışa aç | فتح للبيع | Открыть для продажи | — | S1-252 |
| `own.sale.subtitle` | Choose who may sell this product. | Bu ürünü kimin satabileceğini seçin. | اختر من يحق له بيع هذا المنتج. | Выберите, кто может продавать этот продукт. | — | S1-252 |
| `own.sale.bed4book` | BED4BOOK marketplace | BED4BOOK pazar yeri | سوق BED4BOOK | Маркетплейс BED4BOOK | — | S1-252, S1-254 |
| `own.sale.bed4bookHint` | Open the product on the marketplace or take it off sale. Existing bookings are not affected. | Ürünü pazara açın veya pasife alın. Mevcut rezervasyonlar etkilenmez. | افتح المنتج في السوق أو أوقف بيعه. لا تتأثر الحجوزات القائمة. | Откройте продукт на маркетплейсе или снимите с продажи. Существующие бронирования не меняются. | — | S1-254 |
| `own.sale.mySubagencies` | My sub-agencies | Alt acentelerim | وكالاتي الفرعية | Мои субагентства | `dmc.subagencies.title` | S1-252 |
| `own.sale.operatorSubagencies` | My own sub-agencies | Kendi açtığım alt acenteler | وكالاتي الفرعية التي أنشأتها | Мои собственные субагентства | — | S1-253 |
| `own.sale.marketplace` | Marketplace distribution | Pazar yeri dağıtımı | توزيع السوق | Дистрибуция на маркетплейсе | — | S1-253 |
| `own.sale.open` | Open for sale | Satışa aç | فتح للبيع | Открыть для продажи | — | S1-254 |
| `own.sale.close` | Take off sale | Yayını kapat | إيقاف البيع | Снять с продажи | — | S1-254 |
| `own.sale.active` | On sale | Satışta | متاح للبيع | В продаже | — | S1-254 |
| `own.sale.inactive` | Off sale | Satışta değil | غير متاح للبيع | Не в продаже | — | S1-254 |
| `own.sale.markup` | Markup | Kâr oranı | هامش الربح | Наценка | `dmc.subagencies.profitRate` | S1-252 |
| `own.sale.markupFixed` | Fixed amount | Sabit tutar | مبلغ ثابت | Фиксированная сумма | — | S1-252 |
| `own.sale.markupPercent` | Percent | Yüzde | نسبة مئوية | Процент | — | S1-252 |
| `own.sale.save` | Save | Kaydet | حفظ | Сохранить | `dmc.subagencies.save` | S1-252 |
| `own.sale.saved` | Publication saved. | Yayın kaydedildi. | تم حفظ النشر. | Публикация сохранена. | `dmc.subagencies.saved` | S1-252 |
| `own.sale.closedHint` | New sales stop; existing bookings stay valid. | Yeni satış durur; mevcut rezervasyonlar geçerli kalır. | تتوقف المبيعات الجديدة؛ تبقى الحجوزات القائمة سارية. | Новые продажи прекращаются; существующие бронирования сохраняются. | — | S1-254 |
| `own.sale.empty` | This product is not open to any buyer yet. | Bu ürün henüz hiçbir alıcıya açık değil. | هذا المنتج غير مفتوح لأي مشترٍ بعد. | Этот продукт пока не открыт ни одному покупателю. | — | S1-252 |
| `own.sale.emptySubagencies` | You have no sub-agencies of your own. | Kendi açtığınız alt acente yok. | ليس لديك وكالات فرعية خاصة. | У вас нет собственных субагентств. | `dmc.subagencies.empty` | S1-253 |
| `own.sale.count` | {n} buyers | {n} alıcı | {n} مشترٍ | {n} покупателей | — | S1-252 |
| `own.sale.confirmClose` | Take this product off the marketplace? New sales stop immediately. | Bu ürün pazar yerinden kaldırılsın mı? Yeni satışlar hemen durur. | إيقاف بيع هذا المنتج في السوق؟ تتوقف المبيعات الجديدة فورًا. | Снять продукт с маркетплейса? Новые продажи прекратятся сразу. | — | S1-254 |
| `own.sale.subagencyActive` | Active · deactivate | Aktif · pasife al | نشط · إلغاء التنشيط | Активно · деактивировать | `dmc.subagencies.active` | S1-253 |
| `own.sale.subagencyPassive` | Inactive · activate | Pasif · aktifleştir | غير نشط · تفعيل | Неактивно · активировать | `dmc.subagencies.passive` | S1-253 |

### B3 — Publication error codes

| code | EN | TR | AR | RU | Reuse | Source |
| --- | --- | --- | --- | --- | --- | --- |
| `own.err.invalidPublication` | The publication details are not valid. | Yayın bilgileri geçersiz. | بيانات النشر غير صالحة. | Неверные данные публикации. | — | `400 INVALID_PUBLICATION` `:550`, `:592` |
| `own.err.markupPrecision` | Markup has too many decimals. | Kâr oranının ondalık basamağı fazla. | عدد المنازل العشرية للهامش كبير جدًا. | Слишком много знаков после запятой в наценке. | `dmc.error.invalidMarkup` | `400 INVALID_PUBLICATION reason:MARKUP_PRECISION` `:554` |
| `own.err.targetNotActive` | The target must be an active sub-agency. | Hedef aktif bir alt acente olmalıdır. | يجب أن يكون الهدف وكالة فرعية نشطة. | Целевое агентство должно быть активным субагентством. | `dmc.error.subagencyInactive` | `400 TARGET_MUST_BE_ACTIVE_SUB_AGENCY` `:557` |
| `own.err.notInHierarchy` | This sub-agency is not your own; you cannot publish to it. | Bu alt acente size ait değil; ona yayın açamazsınız. | هذه الوكالة الفرعية ليست تابعة لك؛ لا يمكنك النشر إليها. | Это субагентство не ваше; публиковать для него нельзя. | — | `409 TARGET_NOT_IN_HIERARCHY` `:644` |
| `own.err.notFound` | Not found. | Bulunamadı. | غير موجود. | Не найдено. | `onb.err.notFound` | `404 NOT_FOUND` |

`own.err.notInHierarchy` is the visible face of S1-252 / S1-253. A foreign sub-agency must be a
**404-class** answer to the caller; the hierarchy check returns `409` for the *shape* problem but the
screen must never list a foreign sub-agency in the first place (`admin-routes.ts:655-656` scopes the
selector query by parent). Keep `own.err.notFound` for the DELETE of a foreign publication id.

---

## 5. RTL, plural and left-in-English notes

**AR (right-to-left).**

1. Every `onb.*` and `own.*` row is RTL. The gate checklist reads right-to-left, so the status chip
   must sit at the **inline start** (use `margin-inline-start`, not `margin-left`).
2. `onb.gate.documents` carries `({n}/4)`. Put the count in an isolated span so the bidi algorithm
   does not move it to the wrong side: `المستندات المعتمدة (4/‎{n}‎)`. The parentheses around a
   number-plus-slash pair flip visually otherwise.
3. `own.upload.ownerBed4book` is `BED4BOOK`, a Latin brand token. Wrap it in `dir="ltr"` in AR so it
   does not break the sentence direction. Same rule for `BED4BOOK` inside `onb.gate.signB2b` and
   `onb.panel.closed`.
4. The two dash-chips (`own.sale.subagencyActive`, `.subagencyPassive`) use `·` as a separator. In AR
   the middle dot must stay between the two phrases; the existing `dmc.subagencies.active` value
   already does this and can be copied.
5. No new AR font work is needed for the browser UI — `web/i18n.js` is HTML text. This is a
   `dir=rtl` layout task only, not the PDF-font problem in `VOUCHER-I18N.md`.

**RU plurals.** Two rows show a count:

| key | form 1 | form 2-4 | form 5+ |
| --- | --- | --- | --- |
| `own.sale.count` | `{n} покупатель` | `{n} покупателя` | `{n} покупателей` |
| `onb.gate.documents` | n/a — count is `0..4` and stays with `/4` | | |

`web/i18n.js` has **no plural helper**: `t()` is a flat map read and `{n}` reaches the DOM verbatim
unless the caller replaces it. So `own.sale.count` needs either (a) three keys
(`own.sale.count.one`, `.few`, `.many`) that the caller picks, or (b) a `fmt(key, vars)` helper. This
is open point O1.

**Nothing English left in TR / AR / RU.** The only rows where a Latin token is correct are the brand
words: `BED4BOOK`, `DMC`. Every other cell above is translated. `onb.list.title` uses `DMC başvurusu
(tamamlama)` because the bare word "onboarding" in a Turkish cell reads as an English leak; the
product guide (`docs/analysis/PILOT-GUIDE-DMC.md` §2) keeps "onboarding" in running prose, but a
standalone screen title should be Turkish. If Claude prefers a shorter form, `DMC açılışı` also works.

---

## 6. Open points for Claude-PC

**O1 — interpolation and plurals.** `own.sale.count` and `onb.gate.documents` both need variables.
`t()` currently has no `fmt(key, vars)`; every caller does a manual `replace`. Options: add
`fmt(key, vars)` to `web/i18n.js` (one helper, all four languages benefit) or ship three RU plural
keys and a `/4` template. Recommend the helper; it also unlocks the existing `hotelbeds.
confirmCancellation` (`{fee}`) placeholder that today is replaced by hand.

**O2 — the upload form still has an owner selector.** S1-250 / S1-251 say there is none. At
`40e3fecb` the hotel route requires `ownerAgencyId` for a platform-wide caller
(`admin-routes.ts:119-122`), `web/contract-import.js:64` renders a DMC selector, and
`agencies.type` cannot hold a BED4BOOK owner row (`001_initial.sql:6`). The B1 labels are written for
the target rule. #898 cannot remove the selector until the route and the owner record change; that is
a code task, out of this lane.

**O3 — one string for a closed parent panel.** `DMC_PANEL_CLOSED` covers both "this DMC is not
approved" and "your parent DMC is suspended" (`server/http.ts:120`, `:140`). One string is fine for
the DMC, but the operator-context screen may want to say which. If Claude wants two strings, split
`onb.panel.closed` into `onb.panel.closedSelf` and `onb.panel.closedParent`.

**O4 — audit wording.** `onb.approve.confirmBody` says the decision is audited. That is true for the
approval and the refusal, but the four document approvals are **not** audited
(`onboarding-routes.ts:548-551` audits only rejects). Do not add "every decision is audited" to any
other string.

**O5 — no test asserts these labels.** `tests/server/dmc-onboarding.integration.test.ts` (S1-040),
`dmc-contract` (S1-041, S1-047), `dmc-signatures` (S1-042, S1-047), `dmc-documents` (S1-043, S1-047),
`dmc-gates` + `dmc-admin-gate` (S1-044, S1-046) and `subagency-onboarding` (S1-046, S1-047) cover the
server rules the screens show. S1-045 (post-approval update) and every `S1-25x` clause have **no**
test at base; `grep -rn "S1-25[0-9]" tests/ server/` returns nothing. The i18n work here is not gated
by a test, so the screen PR must carry its own evidence.

---

## 7. Evidence table (behaviour → code → test)

| behaviour | code | test |
| --- | --- | --- |
| panel closed at creation | `076_dmc_onboarding.sql:9-24` | `dmc-onboarding.integration.test.ts` (S1-040) |
| contract scope / language / accept | `onboarding-routes.ts:176`, `:347` | `dmc-contract.integration.test.ts` (S1-041) |
| two signatures | `onboarding-routes.ts:314`, `:359`, `:399-400` | `dmc-signatures.integration.test.ts` (S1-042) |
| four documents, reject with reason | `onboarding-routes.ts:473`, `:535-551` | `dmc-documents.integration.test.ts` (S1-043) |
| final admin gate | `onboarding-routes.ts:574-602` | `dmc-gates` + `dmc-admin-gate` (S1-044) |
| suspend closes the panel | `onboarding-routes.ts` suspend path, `http.ts:140` | `dmc-gates.integration.test.ts` (S1-046) |
| child chain | `onboarding-routes.ts:42-56` | `subagency-onboarding.integration.test.ts` (S1-047) |
| publish to a sub-agency | `admin-routes.ts:548` | `publication-selector.test.ts` |
| hierarchy refuses a foreign target | `admin-routes.ts:637-645` | `publication-selector.test.ts`, `marketplace-invariants.test.ts` |
| upload owner is the caller | `admin-routes.ts:119-122` | `marketplace-invariants.test.ts` |
| S1-250..S1-257 (ownership rules) | partially: `admin-routes.ts:119-122`, `:637-645` | **none at base** |

---

## Graphify

Graphify runs on this PR. This agent has no Graphify MCP tools, so the verdict is read over REST from
`repos/kosker-07/Book4me/pulls/<n>/reviews`. A docs-only PR normally gets "Skipped — only changes
documentation" plus a `PASS` gate and a `verification_scope: N function(s)` advisory (the blast radius
counts the code paths the doc cites). A later commit on the same PR does not get a second AI review;
the reviewed sha and the docs-only delta are recorded in the PR body instead.
