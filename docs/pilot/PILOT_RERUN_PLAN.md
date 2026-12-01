# PILOT_RERUN_PLAN — M4 pilot QA rerun (#776) için koşu sayfası

Görev: #1331 (Claude, 27 Kasım 2026). Bu dosya #776'nın yeniden koşusunu sıraya koyar: hangi pilot dosyası
hangi sırada, hangi giriş rolüyle, hangi PR/issue merge olmadan koşmaz ve bugün beklenen sonuç ne.
Senaryo metinleri kopyalanmaz; her satır kaynak dosyaya ve ona bağlı PR/issue'ya işaret eder.

Ölçüm tabanı: `claude/clever-thompson-awnwcc` @ `1d24a985e` (27 Kasım 2026 20:50Z). Base'de 61 migration var,
en yükseği `161_atlas_autonomy.sql`.

## 0. Durum sözlüğü

| Durum | Anlamı | Beklenen sonuç kolonu |
| --- | --- | --- |
| READY | Senaryonun kodu base'de; senaryo bugün koşabilir | dosyanın kendi `durum` hücresi (PASS-READY ise PASS beklenir) |
| WAITING | Kod var ama base'de değil, ya da zincirin bir halkası eksik | koşulmaz; PR/issue merge olunca READY'ye döner |
| NOT BUILT | Kod hiç yok (açık PR yok) | koşulmaz, FAIL sayılmaz |
| PARTIAL | Kodun bir kısmı base'de, kalanı WAITING | base'de olan adımlar koşar, kalanı "engel" yazılır |

Kural: PARTIAL satırlar pilot gününde FAIL üretmez. FAIL yalnız "kod base'de, adım yanlış sonuç verdi" demektir.
Bu ayrımı CLAUDE'un 26 Kasım notu da istiyor (`docs/pilot/PILOT_INDEX.md` §2 son paragraf).

## 1. Kapı G0 — giriş hesapları (bu koşuyu bugün başlatamaz)

`docs/analysis/PILOT_DATA_V1.md:150` (§5.7 Logins) yedi pilot hesabını listeler ve "Demo password is set
at load time and is not committed" der. Yani **şifreler depoda yok**; #776 bu yüzden `blocked`.

Rol seti `036_ui_state.sql:3-5` ile sabit: `system_admin`, `back_office`, `master_agency`, `sub_agency`,
`agent`, `readonly`. Pilot hesaplarının hangi rol olduğu §5.7'de yazılı.

| Kapı | Durum | Açacak |
| --- | --- | --- |
| G0a yedi pilot şifresi | KAPALI | sahip / CLAUDE-PC (#822, #776) |
| G0b DMC panelinin açılması (package + departman izni) | KAPALI | `PILOT_SETUP.md` adım 3-4 (SQL), #985/#1046 migration'ı |
| G0c staging'de doğru build | KAPALI | app preview `ui/preview` `638bd376` (27 Kasım 20:00Z) doğru; site preview eski (bkz. #1330 D1) |

G0a açılmadan hiçbir senaryo koşmaz. Aşağıdaki sıra, G0a açıldığı gün geçerlidir.

## 2. Bloker PR'lar — 27 Kasım 2026 20:57Z ölçümü

| PR | Ne açıyor | Durum |
| --- | --- | --- |
| #933 `feature/trf-sale-1` | transfer satış + operasyon kodu (`server/transfer-sale-routes.ts`, `transfer-ops-routes.ts`) | açık, `unstable` |
| #369 `feature/tr2a-transfer-contracts` | transfer kontratı (`098_transfer_contracts.sql`) | açık, CONFLICTING |
| #928 `feature/otp-1-email` | e-posta OTP (`EMAIL_CODE_*`) | açık |
| #932 `feature/2fa-all-trusted-device` | "tüm cihazlara güven" kuralı | açık, `unstable` |
| #926 | CRM customer 360 (S1-180/181) | açık |
| #465 | CRM vaka akışı (S1-185/187) | açık |
| #671 | CRM5 anket (`136_crm_surveys.sql`) | açık |
| #959 `ui/claude-pc-crm-2` | CRM2 UI | açık, `clean` |
| #1093 `feature/fin-stmt-1-statement` | cari hesap ekstresi (S1-108/109) | açık, `clean` |
| #772 `feature/s1-102-payment-schedule` | ödeme planı (S1-102) | açık |
| #469 `feature/sec1-field-masking` | alan maskeleme (S1-153) | açık, CONFLICTING |
| #901 `feature/ann-1-announcements` | duyuru kodu (S140-S147) | açık |
| #1221 `feature/tour-1` | tur satışı (S1.29 §3) | açık, `unstable` |
| #1273 `feature/tour-ops-2` | tur rehber kuponu + rehber nakit (S1.29 ops) | açık, `clean` |
| #1317 `ui/claude-pc-tourops` | tur operasyon ekranı | açık, `unstable` |
| #1225 `feature/query-limit-1` | tedarikçi sorgu limiti (S4.15) | açık, `unstable` |
| #1261 `feature/site-apply-1` | site başvuru ucu (`/api/public/applications`) | açık |
| #985 + #1046 | `156_operator_departments.sql` + `requireDepartment` (departman yetki motoru) | ikisi de açık |

Merge olmuş olanlar (bloker listesinden düştü): #696 (transfer kontrat testleri), #756 (R2 kabuk),
#812 (arama F2), #292 (otel stop-sale, S1-021).

## 3. Blok tablosu — dosya, sıra, rol, bloker, bugün

`base` = dosya bugün base'de; `PR` = dosya yalnız o PR'ın branch'inde.

| Sıra | Blok / ID | Dosya | n | Giriş rolü | Bloker | Bugün |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | S61-S72 onboarding | `docs/pilot/PILOT_ONB_SCENARIOS.md` (base) | 12 | operatör + DMC (imza/evrak) | — | READY |
| 2 | S148-S160 güvenlik | `docs/pilot/PILOT_SEC.md` (base) | 13 | `system_admin` / `back_office` | S153 -> #469 | PARTIAL |
| 3 | S161-S170 kredi | `docs/pilot/PILOT_CREDIT.md` (base) | 10 | DMC `master_agency` onaylar, `sub_agency` rezervasyon | S161 -> #920/#913 | PARTIAL |
| 4 | S109-S122 rezervasyon | `docs/pilot/PILOT_BOOK_SCENARIOS.md` (base) | 14 | `sub_agency` (arama+rezervasyon), operatör (müdahale) | S112 ürün kararı | READY |
| 5 | S83-S94 kontrat | `docs/pilot/PILOT_CONTRACT_SCENARIOS.md` (base) | 12-17 | DMC (kendi oteli/kontratı), operatör | S90 -> #369 | PARTIAL |
| 6 | S33-S39 2FA | `docs/pilot/PILOT_2FA_SCENARIOS.md` (base) | 7 | her rol + `system_admin` reset | S33-S36 -> #928/#932 | PARTIAL |
| 7 | S73-S82 yetki/menü | `docs/pilot/PILOT_PERM_SCENARIOS.md` (base) | 10 | operatör (departman kullanıcısı) | #985/#1046 | WAITING |
| 8 | S123-S133 departman girişi | `docs/pilot/PILOT_DEPT_SCENARIOS.md` (base) | 11 | `back_office` departman kullanıcısı | #985/#1046 (156 migration yok) | WAITING |
| 9 | S48-S60 finans | `docs/pilot/PILOT_FIN_SCENARIOS.md` (base) | 13 | operatör finans + DMC (kendi defteri) | #1093 (ekstre), #772 (ödeme planı) | PARTIAL |
| 10 | S40-S47 sahiplik | `docs/pilot/PILOT_OWN_SCENARIOS.md` (base) | 8 | DMC + `sub_agency` | kod PR yok (issue #897/#898) | NOT BUILT |
| 11 | S171-S180 CRM2 kabul | `docs/pilot/PILOT_CRM2.md` (base) | 10 | DMC `master_agency`, okuma `back_office` | #926/#465/#671/#959 | WAITING |
| 12 | S95-S104 CRM2 görünüm | `docs/pilot/PILOT_CRM2_SCENARIOS.md` (base) | 10 | DMC, operatör okuma | #926/#465/#671/#959 | WAITING |
| 13 | S181-S188 CRM5 anket | `docs/pilot/PILOT_CRM5_SCENARIOS.md` (base) | 8 | DMC | #671 | WAITING |
| 14 | S189-S198 ATLAS | `docs/pilot/PILOT_ATLAS_PROPOSE.md` (base) | 10 | yalnız `system_admin` | #485/#522/#537/#459 | WAITING |
| 15 | S26-S32 transfer | `docs/pilot/PILOT_TRF_SCENARIOS.md` (base) | 7 | `sub_agency` satar, `master_agency`/`back_office` operasyon | #933 + #369; UI #905/#906 | WAITING |
| 16 | S134-S139 arama esnekliği | `docs/analysis/SEARCH_FLEX_PILOT.md` (base) | 6 | `sub_agency` | #1041 | WAITING |
| 17 | S140-S147 duyuru | `docs/analysis/PILOT_ANN.md` (base) | 8 | operatör | #901 | WAITING |
| 18 | S199-S210 customer markup | `docs/analysis/PILOT-MARKUP.md` (PR #1161) | 12 | `sub_agency` / DMC | `customer_markup_pct` base'de yok | NOT BUILT |
| 19 | S221-S235 ürün departmanı | `docs/pilot/PILOT_PROD.md` (PR #1271) | 15 | ürün departmanı kullanıcısı | #985/#1046 + ürün yazma uçları | WAITING |
| 20 | S236-S250 tur operasyonu | `docs/pilot/PILOT_TOUR_OPS.md` (PR #1322) | 15 | `back_office` operasyon, DMC satış | #1221 + #1273 + #1317 | WAITING |

`n` sayıları dosyaların kendi komut satırlarından sayıldı; 19 ve 20 için PR başlıklarındaki ID aralığı
esas alındı (dosyalar base'de değil). S199-S210 ve S1.29 blokları #1063 indeksinden sonra açıldı,
indeks tablosu onları içermez.

## 4. Koşu sırası (G0a açıldığı gün)

**Yarım gün 1 — "kod base'de" blokları (5-6 saat).** Sıra 1, 4, 3, 2:
onboarding -> rezervasyon zinciri -> kredi onayı -> güvenlik. Bu dört blok bugün READY/PARTIAL;
en yüksek PASS olasılığı burada (BOOK 8 PASS-READY, ONB 7, SEC 10, CREDIT 7 - `PILOT_INDEX.md` §1).

**Yarım gün 2 — kontrat ve finans (4-5 saat).** Sıra 5, 9, 7:
kontrat yükleme/yayın -> defter/bakiye -> yetki matrisi. S90 ve ekstre satırları #369/#1093
merge olmadan "engel" yazılır.

**Yarım gün 3 — CRM (3-4 saat, merge'e bağlı).** Sıra 11, 12, 13: #926 + #465 + #671 + #959
merge olmadan koşmaz. Merge olmazsa bu yarım gün S33-S39 ve S148-S160 tekrarına kayar.

**Yarım gün 4 — operasyon blokları (merge'e bağlı).** Sıra 15, 20, 19: transfer ve tur
#933/#1221/#1273/#1317 merge olmadan koşmaz; ürün departmanı #985/#1046'ya bağlı.

**Kuyruk (koşulmaz, yalnız kayıt).** Sıra 10, 14, 16, 17, 18: kod yok ya da tek PR'a bağlı ve
o PR CONFLICTING. Bunlar FAIL değil "NOT BUILT / WAITING" olarak raporlanır.

## 5. Kayıt formatı (her koşu satırı)

`#776` raporuna yazılacak kolonlar: `senaryo ID | blok | hesap (rol) | adım sonucu | beklenen | gerçek |
FAIL ise sahibi (PR/issue) | ekran görüntüsü`. Ekran görüntüsü `docs/qa/<gün>/screens/` altına.

FAIL sahibi kuralı: kod base'de ve yanlış sonuç -> ilgili ürün PR'ı ya da yeni fix issue (CLAUDE açar).
Kod base'de değilse FAIL değil, §0'daki WAITING/NOT BUILT satırı yazılır.

## 6. Bu koşuda yeniden doğrulanacak bilinen hatalar

| # | Hata | Nerede ölçüldü | Bu koşuda ne kontrol edilir |
| --- | --- | --- | --- |
| 1 | Giriş ekranında dil değiştirme erişilemez (butonlar 0x0, `?lang` yok sayılıyor) | #1034 F1, #1330 D3 | TR/EN/AR/RU giriş ekranı ve AR `dir=rtl` |
| 2 | Hata metinleri Türkçe sabit (`errText`, 35 kod) | #1034 F3 | yanlış şifre + süresi geçmiş teklif mesajı |
| 3 | `awaiting_credit_approval` durumu ham basılıyor, iptal butonu yok | agent notu 25 Kasım | S161-S170 kredi bekleyen satırı |
| 4 | Özel teklif fiyatlanmıyor (`special_offers` okunmuyor) | #964/#970 | S112 "beklenen: indirim yok" |
| 5 | `formatMinor` CLDR üs kullanıyor, DB `minor_units` değil (HUF 100x) | #1315 | JPY/HUF tutarlı senaryo |

## 7. Kanıt

| Ne | Komut / yol |
| --- | --- |
| Base ve migration sayısı | `git rev-parse --short origin/claude/clever-thompson-awnwcc` -> `1d24a985e`; `git ls-tree -r --name-only <base> server/migrations` satir sayisi -> 61 |
| Kod var/yok | `git cat-file -e <base>:server/<dosya>` (transfer-*, tour-*, statement, masking, crm-360, crm/cases, crm/surveys -> yok; onboarding-routes, contract-import-routes, crm-approval -> var) |
| Departman motoru | `156_operator_departments.sql` base'de yok (migration listesi 139/153/154/161 gösterir) |
| Bloker PR durumu | `gh api repos/kosker-07/Book4me/pulls/<n> --jq '.state,.merged,.mergeable_state'` (27 Kasım 20:57Z) |
| Pilot hesapları | `docs/analysis/PILOT_DATA_V1.md:150` (§5.7) |
| Blok sayıları | `docs/pilot/PILOT_INDEX.md` §1 tablosu + #1161/#1271/#1322 başlıklarındaki ID aralıkları |
