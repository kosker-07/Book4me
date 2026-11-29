# PILOT_SETUP — pilot kurulum listesi (12 Ocak öncesi)

Kapsam: base `a39becf4`, 26 Kasım 2026. Bu doküman pilot öncesi kurulumun **kim tarafından, hangi ekrandan, hangi uçla** yapılacağını tek yerde toplar. Yalnız dokümandır: yeni görev ya da PR önermez, `server/` ve `web/` dosyalarına dokunmaz.

Senaryo kimlikleri `PILOT_INDEX` (PR #1066) bloklarıyla aynıdır: S26–S32 transfer, S33–S39 2FA, S40–S47 sahiplik, S48–S60 finans, S61–S72 onboarding, S73–S82 yetki, S83–S94 kontrat, S95–S104 CRM2 görünüm, S109–S122 rezervasyon, S123–S133 departman, S140–S147 duyuru, S161–S170 kredi, S171–S180 CRM2 kabul.

Yöntem: aşağıdaki her uç noktası ve satır numarası base ağacından `git show origin/claude/clever-thompson-awnwcc:<dosya>` ile okundu; satırlar 26 Kasım 2026 18:10Z'de doğrulandı. "Base durumu" üç değer alır: **VAR** (uç çalışır), **KISMEN** (uç var ama zincirin bir halkası eksik), **YOK** (uç yok; SQL ya da açık PR gerekir).

## 1. Kurulum sırası (tek oturum, ~90 dk)

Sıra bağlayıcı. Modül/paket olmadan yetki çözücü fail-closed döner; DMC panel kapısı açılmadan DMC hiçbir uca ulaşamaz.

1. Paket satırı + modüller (yalnız SQL, 10 dk)
2. DMC hesabı ve DMC kullanıcısı (operatör, 10 dk)
3. 2FA kaydı: DMC, operatör, alt acente (10 dk)
4. DMC sözleşmesi: 2 imza + 4 evrak + operatör onayı — panel kapısı (20 dk)
5. Otel + otel sözleşmesi + fiyat planı + allotment (20 dk)
6. Döviz kurları: ECB günlük (5 dk)
7. Alt acente hesabı + kredi limiti + yayın (10 dk)
8. CRM hatırlatma kuralı (opsiyonel, 5 dk)

## 2. Adım tablosu

| # | Adım | Kim | Arayüz / uç | Girdi | Açtığı pilot blokları | Base durumu |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Paket satırı + modüller | Operatör (SQL) | `INSERT INTO packages`; modüller `PUT /api/admin/packages/:id/modules` (`server/admin-routes.ts:679`) | paket adı; modüller: hotel, transfer, finance, crm, agent | S73–S82, S95–S104, S26–S32 | KISMEN — okuma `:664`, modül yazma `:679`; paket **oluşturma** ucu yok |
| 2 | Paketin ajansa atanması | Operatör (SQL) | `UPDATE agencies SET package_id = ...` | paket id | S73–S82, S61–S72 | YOK — `package_id` yazan uç yok (issue #882/#883, plan ucu #855) |
| 3 | Departman izin satırları | Operatör (SQL) | `INSERT INTO department_permissions (role, module)` | master_agency için crm, agent (varsa transfer/finance zaten var) | S95–S104, S171–S180, S123–S133 | YOK — tohum `073_permission_engine.sql:42-46` master_agency'de 7 modül tutar, **crm ve agent yok** |
| 4 | DMC hesabı | Operatör | `POST /api/operator/dmcs` (`server/onboarding-routes.ts:60`) | DMC adı, vergi no, admin e-posta, ilk şifre | S61–S72 | VAR |
| 5 | DMC panel kapısı | DMC + operatör | imza `POST /api/dmc/contracts/:version/sign` (`server/onboarding-routes.ts:380`); evrak `POST /api/operator/dmcs/:id/documents` (`:500`), onay `:558`; DMC onayı `POST /api/operator/dmcs/:id/approve` (`:574`) | 2 imza + 4 evrak + operatör onayı | tüm DMC blokları | VAR — kapı `server/http.ts:140` `DMC_PANEL_CLOSED` |
| 6 | 2FA kaydı | Her kullanıcı | `POST /api/auth/2fa/enrol` (`server/totp-routes.ts:31`), `/verify` (`:32`), kurtarma `/recover` (`:38`) | authenticator uygulaması | S33–S39 | KISMEN — zorunluluk `server/app.ts:139` yalnız system_admin/back_office/master_agency; e-posta OTP PR #928 (CONFLICTING) |
| 7 | Otel kaydı | Operatör | `POST /api/admin/hotels` (`server/admin-routes.ts:116`); kontrat içe aktarma oteli `draft` açar (`server/contract-import-routes.ts:97`) | otel adı, bölge, kategori | S83–S94, S109–S122 | VAR |
| 8 | Otel sözleşmesi + fiyat planı | Operatör | `POST /api/admin/hotels/:id/contracts` (`server/contract-routes.ts:44`), `POST /api/admin/contracts/:id/rate-plans` (`:109`); Excel yolu `POST /api/contracts/import/preview` (`server/contract-import-routes.ts:40`) + `/confirm` (`:71`) | tarih aralığı, para birimi, fiyat, allotment, release | S83–S94, S109–S122 | VAR |
| 9 | Yayın (DMC → alt acente) | DMC | `PUT /api/dmc/subagencies/:id/markup` `{publishAll:true}` (`server/dmc-routes.ts:96`) | markup yüzdesi | S109–S122, S161–S170 | KISMEN — yalnız toplu yayın; tek otel yayını ucu yok |
| 10 | Döviz kurları | Operatör | `POST /api/admin/fx-rates` (`server/contract-routes.ts:244`) veya `npx tsx server/cli/import-ecb-rates.ts` | günlük ECB kuru | S109–S122, S83–S94, S48–S60 | VAR — tazelik penceresi varsayılan 96 s (`server/fx.ts:8`) |
| 11 | Alt acente hesabı + kredi limiti | DMC | `POST /api/dmc/subagencies` (`server/dmc-routes.ts:42`), limit `PATCH /api/dmc/subagencies/:id` (`:63`) `creditLimitEur` | ad, e-posta, EUR limit | S161–S170, S109–S122 | VAR |
| 12 | CRM hatırlatma kuralı + DMC SMTP | DMC | `POST /api/crm/reminder-rules` (`server/crm-routes.ts:40`); DMC SMTP: `tenant_mail_settings` aktif + doğrulanmış alan adı | tetik `contract_ending` / `payment_due`, gün 1..365 | S95–S104 | KISMEN — kural VAR; satır 3 (modül izni) olmadan `403 CRM_NOT_ENABLED`; SMTP yoksa `skipped / NO_DMC_MAIL_SETTINGS`; mail gövdesi İngilizce |

## 3. Base'de ucu olmayan adımlar

Pilot günü bunlar "FAIL" değil, **kurulum eksiği** sayılmalı. Her satırın karşısında açacak iş var.

| Adım | Neden yok | Açacak iş | Bugünkü çözüm |
| --- | --- | --- | --- |
| Paket oluşturma | Yalnız GET/PUT var (`server/admin-routes.ts:664`, `:679`) | issue #887 / #883 (UI), #855 (plan ucu) | SQL `INSERT INTO packages` |
| Paket ataması | `agencies.package_id` yazan uç yok | issue #882, #855 | SQL `UPDATE agencies` |
| Departman izni | Tohumda crm/agent satırı yok (`073_permission_engine.sql:42-46`) | #882/#883 kapsamı | SQL `INSERT INTO department_permissions` |
| DMC'nin kendi kredi limiti | Uç yok; yalnız DMC → alt acente limiti (`server/dmc-routes.ts:63`) | finans paketi (#920/#913 kuyruğu) | SQL `UPDATE agencies SET credit_limit_eur` (EUR-only) |
| Transfer sözleşmesi | Base'de transfer dosyası yok (`git ls-tree` = 0) | PR #369 (temiz, `098_transfer_contracts.sql`), satış/operasyon PR #933 (CONFLICTING) | yok — S26–S32 ve S90 koşmaz |
| Duyuru | Base'de `announcement` geçmez | PR #901 (`server/announcement-routes.ts`, `142_announcements.sql`), UI #887 | yok — S140–S147 koşmaz |
| Tek otel yayını | Panel butonu var, tek otel ucu yok; yalnız `publishAll` | mevcut iş kapsamı dışında (kayıt amaçlı) | `publishAll:true` |

## 4. Kurulum sonrası duman testi

Kurulum bitti sayılmadan önce beş kontrol; her biri tek çağrı.

1. DMC girişi → `GET /api/dmc/permissions` (`server/dmc-routes.ts:132`) 200 ve menü dolu.
2. `PATCH /api/dmc/subagencies/:id` → alt acente limiti panelde görünür.
3. `GET /api/admin/fx-rates` (`server/contract-routes.ts:234`) → bugünün kuru, kaynak ECB.
4. Alt acente oturumu `POST /api/search` (`server/app.ts:411` rol kümesi) → en az bir satır; allotment koşulu `server/app.ts:283` (`allotment - reserved >= $4`).
5. 2FA sıfırlama yolu: `POST /api/admin/users/:id/2fa/disable` (`server/totp-routes.ts:57`) yalnız system_admin; kullanıcı yeniden `/enrol` yapar.

## 5. Tuzaklar

- **Yetki fail-closed'dur.** `fromRow()` (`server/permissions.ts:57-63`) dört katmanı birden ister: `contract_services`, `package_modules`, `department_permissions`, `user_permissions`; `crm` ayrıca `agency_module_toggles` ister (`TOGGLE_GATED`, `:43`). Eksik halka 403 üretir, boş liste değil.
- **Panel kapısı her şeyi kapatır.** Sözleşme imzalanmadan `DMC_PANEL_CLOSED` (`server/http.ts:140`); yalnız `/api/operator/*`, kendi sözleşme imzası ve `GET /api/dmc/contracts/current` açık (`server/http.ts:106-113`).
- **2FA zorunluluğu rol kümesine bağlıdır** (`server/app.ts:139`): `sub_agency` bugün zorunlu değil; S33–S39'un e-posta OTP yarısı PR #928 ile gelir.
- **FX tazeliği 96 saattir** (`server/fx.ts:8`, `FX_MAX_AGE_HOURS`). Hafta sonu ECB yayınlamaz; cuma kuru pazartesi hâlâ geçerlidir. Kur güncellenmezse EUR dışı teklifler aramadan düşer.
- **Yayın toplu yapılır.** `publishAll` alt acentenin `active` olmasını ister; pasif alt acente `409 SUBAGENCY_INACTIVE` döner (`server/dmc-routes.ts:105`).
- **Mail gövdesi tek dillidir.** `server/mail/templates.ts` dil parametresi almaz (`locale` geçmez); TR/AR/RU bekleyen S95–S104 adımları bu yüzden kısmen PARTIAL'dır.
- **DMC kuralı DMC'nin kendi SMTP'sini ister.** Operatör kuralı platform mailini kullanır; DMC kuralı `tenant_mail_settings` (aktif + doğrulanmış alan adı) yoksa `skipped / NO_DMC_MAIL_SETTINGS` olur, mail gitmez.
- **Paket satırı yoksa DMC menüsü boş açılır.** Hiçbir migration `packages` satırı eklemez (`git grep "INSERT INTO packages" server/migrations` = 0); taze veritabanında adım 1 atlanırsa onboarding sonrası panel boş görünür.

## 6. Kanıt tablosu

| İddia | Kanıt |
| --- | --- |
| Modül listesi ve toggle kapısı | `server/permissions.ts:7`, `:43` |
| Dört katmanlı yetki çözümü | `server/permissions.ts:57-63` |
| Departman tohumu crm/agent içermez | `server/migrations/073_permission_engine.sql:42-46` |
| DMC hesabı ve panel kapısı | `server/onboarding-routes.ts:60`, `:380`, `:500`, `:558`, `:574`; `server/http.ts:140` |
| 2FA uçları ve rol kümesi | `server/totp-routes.ts:26`, `:31`, `:32`, `:38`, `:57`; `server/app.ts:139` |
| Otel ve sözleşme yazma yolları | `server/admin-routes.ts:116`; `server/contract-routes.ts:44`, `:109`; `server/contract-import-routes.ts:40`, `:71`, `:97` |
| FX yazma ve tazelik | `server/contract-routes.ts:234`, `:244`; `server/fx.ts:8`; `server/cli/import-ecb-rates.ts` |
| Alt acente + limit + yayın | `server/dmc-routes.ts:42`, `:63`, `:96`, `:105` |
| CRM hatırlatma kuralı | `server/crm-routes.ts:40`; `server/crm/reminders.ts:15`, `:19-20` |
| Hatırlatma maili ve DMC SMTP koşulu | `server/crm/reminders.ts:75-91` (render), `:111` (`NO_DMC_MAIL_SETTINGS`); `server/mail/templates.ts` (`locale` yok) |
| Arama rol kümesi ve allotment koşulu | `server/app.ts:411`, `:283` |
