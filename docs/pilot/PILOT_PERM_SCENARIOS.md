# PILOT-PERM — yetki şablonu pilot senaryoları S73–S82

Kapsam: **S1.2b** — operatör personel yapısı, departman yetkileri ve yetki şablonları
(`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` satır **45**, `**Test ID:**` satır **55**:
`S1-014`, `S1-016`, `S1-017`, `S1-018`; DMC tarafı S1.2b §6). Girdi: #857 PERM-MATRIX
(`docs/analysis/PERM-MATRIX.md`, PR #860) rol × modül matrisi. Format: PR #945 (`PILOT_TRF_SCENARIOS.md`).

Docs only; spec, sunucu veya web kodu değişmez.

Base: `93b06085`. Etiketler: **PASS-READY** (base'de kod + test var), **PARTIAL** (formül var, yönetim yok),
**BLOCKED-NOT-BUILT** (base'de kod yok).

## 1. Roller ve başlangıç verisi

| Kısa ad | Rol | Not |
| --- | --- | --- |
| OP | `system_admin` | Dep'tan bağımsız; tüm `/api/operator/*` ve `/api/admin/*` açık |
| BO | `back_office` | Operatör personeli; S1.2b'de departmana bağlı olması gereken kullanıcı |
| DMCA | `master_agency` | Kendi acentesinin kullanıcılarını açar (`POST /api/admin/users`, `server/admin-routes.ts:862`) |
| SA | `sub_agency` | DMC ekranlarına erişemez |
| PEER | başka DMC | Yabancı kayıt 404 eşdeğerliği |

Başlangıç verisi: pilot dataset (`docs/analysis/PILOT_DATA_V1.md`, PR #755, §5.7). Yetki girdileri dört katman:
sözleşme kapsamı (`agencies.contract_services`), paket (`packages`/`package_modules`), rol şablonu
(`department_permissions`), acente anahtarı (`agency_module_toggles`); beşinci katman kişiye özel
`user_permissions` (yalnız izin kaldırma).

## 2. Senaryo dizini

| # | Senaryo | Rol | ID | Bugün beklenen | Kanıt (base) |
| --- | --- | --- | --- | --- | --- |
| S73 | Operatör personeli yalnız kendi departmanını görür (menü + doğrudan URL) | BO | S1-014 | BLOCKED-NOT-BUILT | yok (#882/#883) |
| S74 | Departman dışı API çağrısı reddedilir | BO | S1-014 | BLOCKED-NOT-BUILT | yalnız rol kontrolü (`server/http.ts:122`) |
| S75 | Yeni back-office kullanıcısına şablon uygulanır | OP | S1-016 | BLOCKED-NOT-BUILT | `POST /api/admin/users` alanları: email/parola/rol/agencyId (`:863`) |
| S76 | Etkin yetki = şablon ∩ departman ∩ paket (kaldırma kazanır) | OP | S1-016 | PARTIAL | `server/permissions.ts:66-75`, `tests/server/f1-permissions.test.ts:12/18/22/28/32` |
| S77 | DMC admini kendi kullanıcısına daha dar şablon verir | DMCA | S1.2b §6 | BLOCKED-NOT-BUILT | kullanıcı açma yalnız rol seçer (`:862-890`) |
| S78 | Alt acente kullanıcısı DMC ekranına ve ucuna erişemez | SA | S1-018 | PASS-READY | `server/dmc-routes.ts:42/63/96` (`access`), `tests/server/dmc-isolation.integration.test.ts:35-64` |
| S79 | Yetkisiz API çağrısı reddedilir; yabancı kayıt 404 eşdeğeri | PEER | S1-018 | PARTIAL | `dmc-isolation...:35/44`; `tests/server/tenant-404-route-inventory.md` 45 satırın 40'ı beklemede |
| S80 | Kaldırılan izin bir sonraki istekte geçerli olur | OP | S1-016 | PARTIAL | `PERMISSION_SQL` her istekte okur (`permissions.ts:66-75`); yazan uç yok |
| S81 | Her yetki değişikliği audit'e yazılır | OP | S1-017 | PARTIAL | `package.modules_updated` `admin-routes.ts:688`, `agency.modules_updated` `:706`, `user.created` `:887` |
| S82 | Değişiklik Audit log ekranında görünür | OP | S1-017 | BLOCKED-NOT-BUILT | `GET /api/admin/audit` (`server/audit-read-routes.ts:31`) var; `web/app.js` içinde audit ekranı yok (`grep -c audit` = 0) |

---

## S73 — Departman menüsü (S1-014) — BLOCKED-NOT-BUILT

**Adımlar:** OP, BO kullanıcısını "Rezervasyonlar" departmanına atar. BO giriş yapar; menüyü okur;
adres çubuğuna Finans ekranının yolunu yazar.
**Beklenen:** menüde yalnız o departmanın modülleri; doğrudan URL 403 veya menüye yönlendirme; sayfa
kabuğu (header, dil, tema) aynı kalır.
**Bugün:** BLOCKED-NOT-BUILT. Base'de **departman kavramı yok**: migration'larda `departments` tablosu yok,
`department_permissions` yalnız **role** göre yazılmış (`server/migrations/073_permission_engine.sql:36-45`),
kullanıcıda departman alanı yok (`POST /api/admin/users` gövdesi `:863`). Menü `role` + modül listesinden
üretilir (`web/app.js` `adminNav`). Sunucu işi #882 (OPS-DEPT-1, başlamadı), UI #883.

## S74 — Departman dışı API (S1-014) — BLOCKED-NOT-BUILT

**Adımlar:** BO oturumuyla `GET /api/admin/agencies` ve `GET /api/finance/ledger` çağrılır; sonra
`GET /api/admin/audit`.
**Beklenen:** departmanı dışındaki her uç 403 `FORBIDDEN` (yabancı tenant kaydı için 404 kuralı korunur).
**Bugün:** BLOCKED-NOT-BUILT. Base'de karar yalnız **rol** üzerinden: `roles("system_admin","back_office")`
(`server/admin-routes.ts:697/758/819/842`) ve operatör baypası (`server/http.ts:122`). Departman parametresi
olmadığı için "departman dışı" durumu üretilemez; senaryo #882 sonrası çalışır.

## S75 — Yeni kullanıcıya şablon (S1-016) — BLOCKED-NOT-BUILT

**Adımlar:** OP `POST /api/admin/users` ile `{email, password, role:"back_office", agencyId:null}` açar;
yanıtta izin kümesi aranır; BO giriş yapıp `GET /api/me` çağırır.
**Beklenen:** kullanıcı, rolünün departman şablonuyla açılır; etkin izin listesi yanıtta görünür.
**Bugün:** BLOCKED-NOT-BUILT. Uç yalnız dört alan alır (`server/admin-routes.ts:863`); şablon seçimi,
departman ataması ve izin listesi döndürme yok. `GET /api/me` yalnız kimlik + acente döndürür.

## S76 — Etkin yetki formülü (S1-016) — PARTIAL

**Adımlar:** Aynı kullanıcı için sırayla bir katman kapatılır: (a) sözleşmeden `finance` çıkarılır,
(b) pakette `finance` kapatılır, (c) acente anahtarında `finance` kapatılır (`PUT /api/admin/agencies/:id/modules`,
`server/admin-routes.ts:697`), (d) `user_permissions` satırı `allowed=false` yapılır.
**Beklenen:** her adımda etkin izin kümesinden `finance` düşer; hiçbir katman "ekleme" yapamaz,
**kaldırma her zaman kazanır**.
**Bugün:** PARTIAL. Formül gerçekten uygulanıyor ve birim testi var: `PERMISSION_SQL` (`server/permissions.ts:66-75`)
`contract_services` ∩ `package_modules` ∩ `department_permissions` ∩ `agency_module_toggles` ∩
`user_permissions` hesaplar; `tests/server/f1-permissions.test.ts:12/18/22/28/32` beş durumu kapsar ve
"denial her zaman kazanır" kuralını doğrular. Eksik olan yönetim tarafıdır: `user_permissions` tablosunu
**hiçbir uç yazmaz** (yalnız `tests/server/f7-support-mode.integration.test.ts` doğrudan INSERT eder) ve
"departman" katmanı rol adıyla taklit edilir. Bu yüzden (d) adımı bugün yalnız DB ile kurulabilir.

## S77 — DMC kendi kullanıcısını daraltır (S1.2b §6) — BLOCKED-NOT-BUILT

**Adımlar:** DMCA, `POST /api/admin/users` ile bir `sub_agency` kullanıcısı açar (uç `master_agency` rolüne
açıktır, `:862`); bu kullanıcı için modül listesi göndermeyi dener; sonra kendi acentesinin modül anahtarını
kapatmayı dener (`PUT /api/admin/agencies/:id/modules`).
**Beklenen:** DMC kendi kullanıcısına ebeveyn kapsamını aşmayan daha dar bir izin verebilir; anahtar
değişikliği DMC'nin kendisinde de denetlenir.
**Bugün:** BLOCKED-NOT-BUILT. Kullanıcı açma yalnız `email/password/role/agencyId` alır (`:863`);
`master_agency` için ek kural yalnız **rol** ve **acente** sınırıdır (`:874-878`). Modül anahtarı ucu
`system_admin` + `back_office` (`:697`), DMC'ye kapalı. Yani bugünkü tek daraltma yolu DMC'nin rol seçimidir.

## S78 — Alt acente DMC ekranına erişemez (S1-018) — PASS-READY

**Adımlar:** SA oturumuyla `POST /api/dmc/subagencies`, `PATCH /api/dmc/subagencies/:id`,
`PUT /api/dmc/subagencies/:id/markup` çağrılır; panelde DMC menüsü aranır.
**Beklenen:** her uç `403 FORBIDDEN`; DMC menü öğeleri görünmez.
**Bugün:** PASS-READY. Üç uç `access` ara katmanıyla korunur (`server/dmc-routes.ts:42/63/96`).
Kiracı izolasyonu testleri aynı dosyada: `tests/server/dmc-isolation.integration.test.ts:35/44/52/64`
(yabancı kayıt ve var olmayan UUID aynı yanıtı verir).

## S79 — Yabancı kayıt 404 eşdeğerliği (S1-018) — PARTIAL

**Adımlar:** PEER oturumuyla A1'e ait bir acente/rezervasyon/belge kimliği `GET`/`PATCH` edilir; sonra rastgele
bir UUID denenir. İki yanıtın gövdesi ve durum kodu karşılaştırılır.
**Beklenen:** iki yanıt ayırt edilemez (404, aynı gövde).
**Bugün:** PARTIAL. Kural motoru yerinde ve D1 testleri geçiyor (`dmc-isolation...:35/44`), ancak kapsam
eksik: `tests/server/tenant-404-route-inventory.md` 45 uç satırının **40'ı "Pending PG execution"**.
Pilot turunda yalnız envanterde kapsanmış uçlar PASS yazılır; kalan 40 satır için senaryo "kanıt yok"
olarak işaretlenir, FAIL değil.

## S80 — Kaldırma bir sonraki istekte (S1-016) — PARTIAL

**Adımlar:** Açık bir SA/DMCA oturumunda `hotel` modülü kapatılır (`PATCH /api/admin/agencies/:id`
veya `PUT /api/admin/agencies/:id/modules`); aynı oturumla modül listesi yeniden okunur (DMCA:
`GET /api/dmc/permissions`, `server/dmc-routes.ts:132`; SA: `GET /api/agency/bookings` — base'de
SA modül listesini dönen uç yok); sonra
`POST /api/auth/login` ile yeni oturum alınıp aynı çağrı yapılır.
**Beklenen:** izin her istekte yeniden hesaplanır; kaldırma sonraki istekte etkilidir, oturumun yeniden
açılması gerekmez.
**Bugün:** PARTIAL. `PERMISSION_SQL` her istekte çalışır (`server/permissions.ts:66-75`); `permissions()` sonucu
istek başına okunur, yani modül kaldırma bir sonraki istekte etkilidir. Eksik: (a) kişiye özel izin için
yazacak uç yok, (b) kaldırma oturumu **düşürmez** (`token_version` artmaz) — bu spec'in istediği davranış
olabilir; ama "kaldırma = erişim biter" beklentisi test edilmemiştir.

## S81 — Değişiklik audit'e yazılır (S1-017) — PARTIAL

**Adımlar:** Sırayla paket modülü (`PUT /api/admin/packages/:id/modules`), acente anahtarı
(`PUT /api/admin/agencies/:id/modules`), kullanıcı açma ve pasifleştirme yapılır; sonra
`GET /api/admin/audit` çağrılır.
**Beklenen:** her değişiklik için bir audit satırı: aktör, hedef, önce/sonra.
**Bugün:** PARTIAL. Audit satırları var: `package.modules_updated` (`server/admin-routes.ts:688`),
`agency.modules_updated` (`:706`, `after: rows`), `user.created` (`:887`), `user.activated`/`user.deactivated`
(`:909`). Eksik: departman/şablon değişikliği için audit yok, çünkü **böyle bir uç yok**; `user_permissions`
değişikliği de audit'lenmiyor (yazan uç yok).

## S82 — Audit log ekranı (S1-017) — BLOCKED-NOT-BUILT

**Adımlar:** OP, panelde Audit log ekranını arar; S81'de üretilen satırı filtreleyip okur; CSV indirir.
**Beklenen:** ekran listeler, filtreler, aktör/hedef/zaman gösterir; indirme S1-115 kuralına uyar.
**Bugün:** BLOCKED-NOT-BUILT. Okuma ucu var (`GET /api/admin/audit`, `server/audit-read-routes.ts:31`, kapsam
SQL içinde sabit `:21-22`), fakat `web/app.js` içinde audit ekranı yok (`grep -c audit web/app.js` = 0) ve
indirme ucu yok. Pilot turunda S82 curl ile PASS yazılamaz; "UI yok" olarak raporlanır.

---

## 3. Kanıt tablosu

| Davranış | Kod | Test / envanter |
| --- | --- | --- |
| Etkin izin formülü (5 katman) | `server/permissions.ts:66-75` | `f1-permissions.test.ts:12/18/22/28/32` |
| Kaldırma kazanır | `permissions.ts:72`, `073:49-53` | `f1-permissions.test.ts:22` |
| Rol şablonu (departman yerine) | `073_permission_engine.sql:36-45` | — |
| Acente modül anahtarı + audit | `server/admin-routes.ts:697/706` | — |
| Paket modülü + audit | `server/admin-routes.ts:679/688` | `f2-package-matrix.integration.test.ts` |
| Kullanıcı açma (4 alan) | `server/admin-routes.ts:862-890` | — |
| Kişiye özel izin okuması | `permissions.ts:72`, `server/support-mode.ts:21/60` | `f7-support-mode.integration.test.ts:56/149` |
| DMC uçları `master_agency` | `server/dmc-routes.ts:42/63/96` | `dmc-isolation.integration.test.ts:35-64` |
| Operatör baypası | `server/http.ts:122` | — |
| Audit okuma | `server/audit-read-routes.ts:31/21-22` | `tests/server/f6-audit.integration.test.ts` |
| Kiracı 404 envanteri | — | `tenant-404-route-inventory.md` (45 satır, 40 beklemede) |

## 4. Blokaj sırası

1. **S73, S74, S75, S77, S82** kod bekliyor: departman modeli ve şablon ucu (#882), UI (#883), audit ekranı.
2. **S76, S80** yönetim ucu bekliyor: `user_permissions` yazacak bir uç (izin ver/kaldır) + audit.
3. **S79** envanter kapsamı bekliyor: 40 uç için PG koşumu.
4. **S78** bugün çalıştırılabilir; SA + PEER hesabı yeterli.

## 5. Çalıştırma kaydı

Satır biçimi: `senaryo | rol | tarih-saat (UTC) | sonuç | HTTP kodu / görünen metin | kanıt`.
BLOCKED-NOT-BUILT satırı FAIL sayılmaz. FAIL yalnız kod var ve spec'e aykırı davranıyorsa yazılır; bu turda
böyle bir satır yok.

## 6. English (condensed)

Ten scenarios S73–S82 for spec §S1.2b (line 45, test IDs line 55). The permission formula is real and tested:
`PERMISSION_SQL` (`server/permissions.ts:66-75`) intersects contract scope, package modules, the role
template, agency toggles and per-user rows, and `f1-permissions.test.ts` proves "denial wins" in five cases.
What is missing is the operator side of S1.2b: there is no department model at base (no `departments` table,
`department_permissions` is keyed by role only, and users have no department), no API writes `user_permissions`
(only tests do), `POST /api/admin/users` accepts just email/password/role/agencyId, and there is no audit
screen in `web/` although `GET /api/admin/audit` exists. Audit rows do exist for package modules, agency
modules and user create/activate. Sub-agency isolation is finished and tested (`dmc-isolation`), but only 5 of
the 45 routes in the tenant-404 inventory have a PG run, so S79 stays PARTIAL. S78 is the only scenario that
can be executed end to end today.
