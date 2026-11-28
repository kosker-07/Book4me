# PILOT-ANN — B2B announcements: pilot scenarios and missing strings (S1-019)

Task #1051, SERHAT docs lane. Base `a39becf4` (`claude/clever-thompson-awnwcc`), 26 Nov 2026.
One file, docs only: no `server/`, no `web/`, no spec edit.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.2 "B2B duyurular" rule text at
line 57 and its single test ID **S1-019** at line 58. Server task #886, PR **#901** on
`feature/ann-1-announcements`; UI task #887 (Claude-PC, no product PR yet).

Scenario ID block **S140–S147** is free (taken blocks: S26-32, S40-47, S48-60, S61-72, S73-82,
S83-94, S95-104, S109-122, S123-133, S134-139).

## 1. What the server actually ships (read from PR #901, not from the spec)

Source of truth for the checks below: `server/migrations/142_announcements.sql` and
`server/announcement-routes.ts` on `feature/ann-1-announcements`, plus the PR #901 body.

| Piece | Reality at PR #901 |
|---|---|
| Tables | `announcements`, `announcement_reads` (one row per user per announcement) |
| Languages | `title_{tr,en,ar,ru}` + `body_{tr,en,ar,ru}`, each `NOT NULL DEFAULT ''`, with a CHECK that at least one title and one body are filled |
| Audience | `audience_type IN ('all_dmc','all_sub','agency_list','dmc_subs')`, `audience_ids uuid[]`, `audience_dmc_id` (required for `dmc_subs`) |
| Importance | `importance IN ('normal','important')` |
| Window | `publish_at` (default `now()`), `expires_at` (nullable), `archived_at` (nullable) |
| Routes | create, list, sent, detail, read, archive (`server/announcement-routes.ts`) |
| Visibility | "live" = `publish_at <= now()` and not expired and not archived; audience is exact, never inherited |
| Read receipt | per user, `announcement_reads` |
| Mail | copy goes through `enqueueMail` with the sender's tenant settings (`tenantOf`) |
| Audit | create and archive audited |
| DMC sender | `agency_list` only, every id must be its own sub-agency, else `403 AUDIENCE_OUTSIDE_SCOPE` |
| Tests | `tests/server/announcements.integration.test.ts` 7/7 pass on `bed4book_ann1`; mutations M238 (window), M239 (DMC scope) |

## 2. Pilot scenarios

`durum` is what a tester can expect today: PR #901 is unmerged and the UI is #887, so every scenario is
**BLOCKED-UI** until #887 lands and **BLOCKED-CODE** until #901 merges. Data needed: two DMCs (A, B),
each with two sub-agencies; one operator user with the Commercial department; one operator user without
it; DMC-A admin; two sub-agency users under DMC-A.

| ID | Amaç | Ön koşul | Adımlar | Beklenen | Spec | Durum |
|---|---|---|---|---|---|---|
| S140 | Operator tüm DMC'lere duyuru | operator Commercial yetkili | `audience_type=all_dmc`, 4 dilde başlık/metin, yayınla; DMC-A ve DMC-B ile giriş | Her iki DMC listesinde satır var, okunmadı sayacı 1; alt acente listesinde **yok** (kitle miras alınmaz) | S1-019 | BLOCKED-UI/CODE |
| S141 | Seçili DMC | DMC-A ve DMC-B var | `agency_list=[A]` ile yayınla; B ile detay aç | B listesinde yok; B detayda `404` (yabancı kayıt 404 eşdeğerliği, S1.1) | S1-019, S1.1 | BLOCKED-UI/CODE |
| S142 | Tüm alt acenteler | DMC-A'nın 2 alt acentesi | `audience_type=all_sub` ile yayınla | A'nın iki alt acentesi görür, DMC-A kendisi **görmez**; DMC-B'nin alt acenteleri görmez. Kayıt belirsizse bu senaryo FAIL değil, açık soru (bkz. §4 madde 4) | S1-019 | BLOCKED-UI/CODE |
| S143 | Seçili DMC'nin alt acenteleri | DMC-A id'si | `audience_type=dmc_subs`, `audience_dmc_id=A` | A'nın iki alt acentesi görür; A'nın kendisi ve B tarafı görmez; `audience_dmc_id` boşsa istek `400` | S1-019 | BLOCKED-UI/CODE |
| S144 | Yayın penceresi | ileri tarihli `publish_at` | (a) `publish_at=+1 gün` yayınla, DMC-A ile bak; (b) `expires_at` geçmiş kayıt (c) arşivlenmiş kayıt | (a) (b) (c) hiçbiri kutuda yok; (a) yayına girince görünür. Detay route'u pencere dışı kaydı hedef kitleye `200` mi `404` mü döndürüyor - ölçülüp yazılmalı | S1-019 | BLOCKED-UI/CODE |
| S145 | Okundu bilgisi | S140 duyurusu, aynı DMC-A altında 2 kullanıcı | kullanıcı-1 kutuyu açar, kullanıcı-2 açmaz | kullanıcı-1 için okundu; kullanıcı-2 sayacı 1 kalır; ikinci açılış yeni satır üretmez (idempotent) | S1-019 | BLOCKED-UI/CODE |
| S146 | DMC kendi alt acentesine | DMC-A admin | (a) `agency_list` = A'nın iki alt acentesi; (b) `agency_list` = DMC-B'nin bir alt acentesi; (c) Commercial yetkisi olmayan operator | (a) `200`; (b) `403 AUDIENCE_OUTSIDE_SCOPE`; (c) `403` | S1-019 | BLOCKED-UI/CODE |
| S147 | Tenant sızıntısı ve e-posta | DMC-A duyurusu + DMC-B kullanıcısı | (a) B ile A'nın duyuru id'sini aç; (b) mail kopyası açık, DMC-A SMTP yok | (a) `404`; (b) mail `NO_DMC_MAIL_SETTINGS` ile atlanır, duyuru yine görünür (e-posta ikincil) | S1.1, S1-019 | BLOCKED-UI/CODE |

Notlar:

- S140 ve S142 birlikte "kitle miras alınmaz" kuralını kanıtlar; ikisi ayrı yazılmalı, tek senaryoda birleştirilmemeli.
- Aynı duyuruyu iki kez okumak `announcement_reads` üzerinde ikinci satır üretmemeli (S145). Bu, `ON CONFLICT DO NOTHING` ile sağlanıyorsa testi de olmalı; bugün 7 testte okundu idempotentliği yok.
- S144 (c) arşiv, spec'te adı geçmeyen bir alan. Davranış doğru olabilir, ama "spec'te yok" notu pilot raporunda görünmeli.

## 3. Missing strings — only the gap

`docs/analysis/OPS-I18N.md` (PR #895) already defines the **compose** screen family §3.4 `ann.*`
(`ann.title`, `ann.new`, `ann.empty`, `ann.error.foreignDmc`, ...). Do not duplicate those.
What is missing is the **receiver** side and the audience/importance vocabulary that the compose form
needs and OPS-I18N does not carry.

| # | Key | TR | EN | AR | RU |
|---|---|---|---|---|---|
| 1 | `ann.inbox.title` | Duyurular | Announcements | الإعلانات | Объявления |
| 2 | `ann.inbox.unread` | {n} okunmamış | {n} unread | {n} غير مقروء | Непрочитанных: {n} |
| 3 | `ann.important.strip` | Önemli duyuru | Important announcement | إعلان مهم | Важное объявление |
| 4 | `ann.markRead` | Okundu olarak işaretle | Mark as read | تعليم كمقروء | Отметить как прочитанное |
| 5 | `ann.audience.allDmc` | Tüm DMC'ler | All DMCs | جميع DMC | Все DMC |
| 6 | `ann.audience.allSub` | Tüm alt acenteler | All sub-agencies | جميع الوكالات الفرعية | Все субагентства |
| 7 | `ann.audience.agencyList` | Seçili alıcılar | Selected recipients | مستلمون محددون | Выбранные получатели |
| 8 | `ann.audience.dmcSubs` | Seçili DMC'nin alt acenteleri | Sub-agencies of a DMC | الوكالات الفرعية لـ DMC محددة | Субагентства выбранной DMC |
| 9 | `ann.importance.normal` | Bilgi | Information | معلومات | Информация |
| 10 | `ann.importance.important` | Önemli | Important | مهم | Важно |
| 11 | `ann.window.from` | Yayın zamanı | Publish time | وقت النشر | Время публикации |
| 12 | `ann.window.until` | Bitiş zamanı | End time | وقت الانتهاء | Время окончания |
| 13 | `ann.state.hiddenUntil` | Yayında değil | Not published yet | لم يُنشر بعد | Ещё не опубликовано |
| 14 | `ann.state.expired` | Süresi doldu | Expired | منتهي الصلاحية | Истёк срок |
| 15 | `ann.state.archived` | Arşivde | Archived | مؤرشف | В архиве |
| 16 | `ann.mail.copy` | E-posta kopyası gönderilsin | Send an e-mail copy | إرسال نسخة بالبريد | Отправить копию по почте |
| 17 | `ann.empty.receiver` | Yeni duyuru yok | No new announcements | لا إعلانات جديدة | Новых объявлений нет |
| 18 | `ann.error.outsideScope` | Yalnız kendi alt acentelerinize duyuru gönderebilirsiniz | You can announce only to your own sub-agencies | يمكنك الإعلان لوكالاتك الفرعية فقط | Объявление доступно только своим субагентствам |
| 19 | `ann.readAt` | Okundu: {tarih} | Read: {date} | تمت القراءة: {التاريخ} | Прочитано: {дата} |

Translation rules that apply (same as the rest of this lane):

- Flat dictionary, no interpolation helper: `{n}` and `{tarih}`/`{date}` stay literal until a caller
  replaces them, or `web/i18n.js` gets a `fmt()`. Write the placeholder, do not bake a number in.
- Russian plural for #2: a bare `{n} непрочитанных` is wrong for 1-4, and there is no plural helper.
  Row 2 therefore uses the case-neutral `Непрочитанных: {n}`. When `fmt()` lands, switch to
  `1 непрочитанное` / `2-4 непрочитанных` / `5+ непрочитанных`.
- Arabic: `dir="rtl"` on the block; `DMC` and the date placeholder stay Latin and need a `dir="ltr"`
  span. Do not uppercase or letter-space the AR title.
- #18 duplicates the intent of `ann.error.foreignDmc` in OPS-I18N §3.4 with a different key name. Keep
  **one**: prefer reusing `ann.error.foreignDmc` and drop #18 unless the server code lands on
  `AUDIENCE_OUTSIDE_SCOPE` as the only surfaced code.

## 4. Mismatches between S1-019 and PR #901

These are reportable as-is; none is a blocker for the pilot, but each changes what a tester expects.

1. **Audience vocabulary drifts three ways.** Spec (line 57) names four audiences: tüm DMC'ler, seçili
   DMC'ler, tüm alt acenteler, seçili DMC'nin alt acenteleri. The migration CHECK has
   `all_dmc, all_sub, agency_list, dmc_subs` (four, matching the spec). The PR #901 body instead
   describes `agencyClause` as `all_dmc` / `agency_list` / **`all_suppliers`** - a type that does not
   exist in the migration, and it drops `all_sub` and `dmc_subs`. The body should be corrected; the
   schema is the one that follows the spec.
2. **"Optional e-mail copy" has no per-announcement switch.** Spec says the mail copy is optional
   ("isteğe bağlı e-posta kopyası"). `142_announcements.sql` has no `mail_copy`/`notify` column and the
   PR body describes mail as unconditional ("Mail copy goes through `enqueueMail`"). Either add a column
   or state that the toggle lives in the sender's tenant mail settings only. Ask #886.
3. **DMC sender is narrower than "aynı şekilde".** Spec: a DMC may announce to its own sub-agencies
   "the same way". PR: a DMC may use `agency_list` only, so `all_sub` from a DMC returns
   `403 AUDIENCE_OUTSIDE_SCOPE`. A DMC with 200 sub-agencies cannot use the bulk audience. Decide
   whether `all_sub` is allowed for a DMC sender (scoped to itself) - this is the difference between
   S146(a) passing and a usability complaint.
4. **`all_sub` visibility for the DMC itself is undefined.** The schema lets an operator pick "all
   sub-agencies" with no parent DMC. The PR says audience is exact and never inherited, so the DMC that
   owns those sub-agencies does not see the announcement. That is defensible, but §S1.2 does not say it.
   Scenario S142 records the expected result I propose; confirm before the pilot.
5. **Audit coverage.** Spec: "Her duyuru audit'e yazılır". PR: create and archive audited. There is no
   update route today, so nothing is missing in practice - but if an edit route lands later it needs the
   same audit line.
6. **Read idempotency is untested.** Per-user read receipts exist; the 7 tests (a-g) do not assert that
   the second open of the same announcement keeps one row. S145 covers it.

## 5. Status

- Code: PR #901 OPEN (unmerged), branch `feature/ann-1-announcements`; `142_announcements.sql` and
  `server/announcement-routes.ts` exist only there. Nothing about announcements is on base
  (`git ls-tree -r origin/<base> server | grep -c announcement` = 0).
- UI: task #887 has no product PR at base; there is no `web/` announcements screen, so every scenario is
  BLOCKED-UI today.
- Strings: the compose family already exists in `docs/analysis/OPS-I18N.md` §3.4 (`ann.*`); this doc adds
  the 19 receiver/vocabulary rows above and nothing else.
