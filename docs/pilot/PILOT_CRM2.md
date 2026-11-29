# PILOT_CRM2 — hesap ekranı, rezervasyon vakaları ve Support (S171–S180)

Sürüm: 2026-11-26 · Base: `a39becf4` · Lane: SERHAT (docs-only) · Kapsam: §S1.21 `S1-180`, `S1-185`, `S1-190`, §8 onay kuralı

Bu dosya 10 pilot senaryosu içerir. PILOT-CRM (#867) Commercial → CRM hattını kapsıyordu; bu set
**hesap ekranı (customer 360)**, **rezervasyon üzerindeki vaka (case) bloğu** ve **Reservations →
Support** hattını kapsar.

Kritik ön bilgi: bu üç özelliğin **hiçbiri base'de yok**. Customer 360 PR **#926**
(`server/crm-360.ts`, `tests/server/crm-360.integration.test.ts`), vakalar PR **#465**
(`server/crm/cases.ts`, `100_crm_cases.sql`, `crm4a-cases.test.ts`), anketler PR **#671**
(`136_crm_surveys.sql`, `crm-surveys.integration.test.ts`) — üçü de **OPEN**, base'e girmedi.
Bu yüzden senaryoların çoğu "çalıştırılamaz, bekleyen PR" durumunda. Base'de çalışan kısım CRM
pipeline erişimi ve finansal onay kuralıdır.

Beklenen sonuç: **2 PASS-READY** (S171, S172), **2 PARTIAL** (S178, S179), **6 BLOCKED-NOT-BUILT**.

---

## 1. Spec haritası

| Bölüm | Spec satırı | Test ID'leri | Kapsam |
| --- | --- | --- | --- |
| §S1.21 CRM | 255 | `S1-180..189` (283) | `S1-180` customer 360, `S1-185` rezervasyon vakaları, `S1-190` değil |
| `S1-190` uyarısı | — | — | `S1-190` **§S1.22**'de (285): paket anahtarı + AI kartı kuralı. CRM hikâyesi değil |
| §8 onay kuralı | 250 | — | Operatör paket anahtarı; para çıkışı onayı `S1-189` |

`S1-180` testleri (PR #926): `S1-180a/b` ciro+marj, `S1-180c` look-to-book, `S1-180d` açık bakiye/kredi,
`S1-180e` vaka+memnuniyet yuvaları boş, `S1-180f` DMC yalnız kendi alt acentelerini görür, diğeri 404.
`S1-185` testleri (PR #465): `S1-185a` vaka açılışı ve tek yön ilerleme, `S1-185b` SLA ihlalinde önce
yetkiliye sonra sahibe eskalasyon, `S1-185c` yakın check-in önce, yabancı vaka 404, `S1-187` tarafların
kimlik gizlemesi.

## 2. Base'de olan erişim kuralları (bunlar senaryoların ön koşulu)

| Kural | Kanıt |
| --- | --- |
| CRM okuma rolleri: `master_agency`, `system_admin`, `back_office` | `server/crm/pipeline.ts:22` (`readAccess`) |
| CRM yazma yalnız `master_agency` | `server/crm/pipeline.ts:23` (`dmcAccess`) |
| CRM açık mı: `contract_services` + `package_modules` + `department_permissions` + `agency_module_toggles` | `server/crm/pipeline.ts:45-49` (`crmAllowed` → `fromRow`) |
| Acente kapsamı yoksa CRM kapalı | `server/crm/pipeline.ts:46` (`if (!agencyId) return false`) |
| Yabancı kayıt 404, 403 değil | `server/crm/pipeline.ts:84-88` (`visibleOpportunity`) |
| Platform-geniş operatör 404 kontrolünü atlar, ama `crmAllowed`'ı atlamaz | `server/crm/pipeline.ts:87` + `:46` |

**Bu tablo S171'in asıl testidir.** `crmAllowed` acente kimliği olmayan bir çağrıda `false` döner;
platform-geniş bir operatör hesabının `agencyId`'si boşsa CRM okuması `403 CRM_NOT_ENABLED` alır.
Pilotun ilk işi bunu doğrulamak: çalışıyorsa operatör hesabı bir acenteye bağlıdır, çalışmıyorsa
operatör CRM'i açılmaz ve #944 kapsamındaki UI bu yüzden boş kalır.

## 3. Senaryolar

### S171 — Operatör DMC hesabını açar, CRM alanını görür

| Alan | Değer |
| --- | --- |
| Rol | `system_admin` (pilot operatör), `back_office` |
| Spec | §S1.21 satır 255, `S1-180` |
| Bekleyen | UI #944 madde 1–3 (hesap ekranı CRM bloğu) |

Adımlar
1. Operatör bir DMC hesabının detay ekranını açar; "CRM" alanı görünür olmalı.
2. `GET /api/crm/opportunities` → `200`. `403 CRM_NOT_ENABLED` dönerse hesap `agencyId` taşımıyor
   demektir; bulgu olarak yaz, FAIL sayma (kural `server/crm/pipeline.ts:46`).
3. `GET /api/crm/opportunities/<başka DMC'nin id>` → `404 NOT_FOUND` (`:84-88`).
4. `back_office` ile aynı okuma → `200` (readAccess). Yazma denemesi
   (`POST /api/crm/opportunities`) → `403 FORBIDDEN` (`dmcAccess`).

Durum: **PASS-READY** (API). Hesap ekranındaki blok UI #944 ile gelir; UI yoksa adım 1'i atla.

### S172 — DMC yalnız kendi alt acentelerini görür, crm modülü açık olmalı

| Alan | Değer |
| --- | --- |
| Rol | `master_agency` (iki farklı DMC) |
| Spec | §S1.21 satır 255, `S1-180f`, `S1-190` yerine §8 paket kuralı |
| Bekleyen | `S1-180f` PR #926 (360 kapsamı); pipeline kapsamı base'de var |

Adımlar
1. CRM modülü **kapalı** DMC ile `GET /api/crm/opportunities` → `403 CRM_NOT_ENABLED`.
2. Modül açık DMC ile aynı çağrı → `200`, yalnız kendi ve alt acentelerinin fırsatları.
3. DMC B'nin fırsat id'siyle detay → `404` (403 sızdırmaz).
4. `S1-180f`: DMC kendi cirosunu görür, başka DMC'nin 360 kaydı `404` (PR #926 testi).

Durum: **PASS-READY** (adım 1–3 base). Adım 4 PR #926 ile gelir.

### S173 — Rezervasyondan vaka açma

| Alan | Değer |
| --- | --- |
| Rol | `master_agency` (satıcı DMC), `back_office` (destek) |
| Spec | §S1.21 satır 255–283, `S1-185` |
| Bekleyen | PR #465 (`POST /api/crm/cases`, `server/crm/cases.ts:127`) |

Adımlar
1. Rezervasyon detayında "Vaka aç" → `POST /api/crm/cases` gövde `{bookingId, subject, priority}`.
2. Beklenen: `201`, vaka `stage="opened"`, rezervasyona bağlı.
3. Aynı rezervasyona ikinci açık vaka: ürün kararı beklenir (spec sessiz) — gözlem olarak yaz.
4. `sub_agency` tokenı ile açma → `403` (`dmcAccess`).

Durum: **BLOCKED-NOT-BUILT** — vaka tablosu ve ucu base'de yok (`grep -rn "crm_cases" server/` boş).
PR #465 açık; `CASE_STAGES = opened, investigating, supplier_informed, resolved, closed`.

### S174 — Vaka hem Support listesinde hem hesapta görünür

| Alan | Değer |
| --- | --- |
| Rol | `back_office` (Support), `master_agency` (hesap) |
| Spec | §S1.21, `S1-185`, `S1-180e` |
| Bekleyen | PR #465 (`GET /api/crm/cases`), PR #926 (`S1-180e` vaka yuvası) |

Adımlar
1. S173'te açılan vakayı Support listesinde bul (`GET /api/crm/cases`).
2. Aynı vakayı DMC hesap ekranındaki "Vakalar" yuvasında gör.
3. Base'de `S1-180e` bu yuvayı **boş** bekler; dolu görünmesi PR #926 + #465 birlikte gelince doğrulanır.

Durum: **BLOCKED-NOT-BUILT** (iki PR'a bağlı).

### S175 — Durum zinciri: opened → investigating → supplier_informed → resolved → closed

| Alan | Değer |
| --- | --- |
| Rol | `master_agency` |
| Spec | §S1.21 `S1-185` |
| Bekleyen | PR #465, test `S1-185a` |

Adımlar
1. `PATCH /api/crm/cases/:id {"stage":"investigating"}` → `200`.
2. Geri dönüş denemesi `{"stage":"opened"}` → `409 INVALID_TRANSITION` (tek yön).
3. `resolved` → `closed` serbest; `closed` sonrası hiçbir geçiş yok.
4. Her geçiş audit'e aktör ve zamanla yazılır.

Durum: **BLOCKED-NOT-BUILT** (PR #465). Test: `S1-185a`.

### S176 — Yakın check-in önce sıralanır, yabancı vaka 404

| Alan | Değer |
| --- | --- |
| Rol | `back_office` |
| Spec | §S1.21 `S1-185` |
| Bekleyen | PR #465, test `S1-185c` |

Adımlar
1. Farklı check-in tarihli üç vaka aç; liste sırası en yakın check-in önce olmalı.
2. Başka DMC'nin vaka id'siyle detay → `404` (403 değil).

Durum: **BLOCKED-NOT-BUILT** (PR #465). Test: `S1-185c`.

### S177 — SLA sayacı ve iki kademeli eskalasyon

| Alan | Değer |
| --- | --- |
| Rol | `back_office`, `master_agency` (atanan + yönetici) |
| Spec | §S1.21 `S1-185` |
| Bekleyen | PR #465, test `S1-185b` |

Adımlar
1. Vaka SLA hedefini (`crm_case_sla`: operatör ayarı → acente override → platform varsayılanı) geç.
2. İlk eskalasyon atananın yöneticisine, bir SLA dilimi sonra sahibine gider; `escalation_level` artar.
3. Ekranda kalan süre sayacı görünür (UI #944).

Durum: **BLOCKED-NOT-BUILT** (PR #465). Test: `S1-185b`.

### S178 — Finansal etki onaysız uygulanmaz

| Alan | Değer |
| --- | --- |
| Rol | `master_agency` (DMC kitabı), `system_admin` (operatör kitabı) |
| Spec | §S1.21 `S1-189`, §8 onay kuralı (250) |
| Base kanıtı | `server/crm-approval.ts` (37 satır) + `tests/server/crm-approval.integration.test.ts` |

Adımlar
1. Para çıkışı sayılan üç eylem onay ister: `refund`, `compensation`, `loss_making`
   (`MONEY_OUT_ACTIONS`, `server/crm-approval.ts:11`).
2. Onaylayan: operatör kitabında sahip (`system_admin`), DMC kitabında o DMC'nin admini
   (`master_agency` + aynı `agencyId`) — `approverFor` `:29`, `canApprove` `:34-36`.
3. Onay gelmeden tutar değişmez, muhasebe satırı yazılmaz; ekranda "onay bekliyor" durur.
4. Bugün kural hazır ama vaka çözüm akışına bağlı değil: tek kullanım
   `server/ai/tools/platform.ts:177` (AI aracı kapısı). Çözüm akışı PR #465 ile gelir.

Durum: **PARTIAL** — kural ve test base'de (PASS-READY kısmı adım 1–2), uygulama akışı NOT-BUILT.

### S179 — Alıcı satıcıyı, satıcı alıcıyı görmez

| Alan | Değer |
| --- | --- |
| Rol | iki farklı DMC, `back_office` |
| Spec | §S1.21 `S1-187` |
| Base kanıtı | `visibleBooking()` `server/app.ts:1069-1085` (rezervasyon düzeyi) |

Adımlar
1. Rezervasyon/hizmet üzerinden açılan bir vakada DMC A, DMC B'nin kimliğini görmez; tersi de geçerli.
2. Base'de aynı kural rezervasyon cevabında uygulanıyor: `supplier_agency_id`, `taken_over_by`,
   `penalty_waived_by` DMC cevabından çıkarılır, `history` satırlarının `before/after` içinden de silinir.
3. Vaka düzeyinde kural PR #465 (`S1-187`) ile gelir.

Durum: **PARTIAL** — rezervasyon düzeyi base'de doğrulanabilir; vaka düzeyi NOT-BUILT.

### S180 — Support listesi indirme (S1-115)

| Alan | Değer |
| --- | --- |
| Rol | `back_office` |
| Spec | §S1.21 + §S1.10 `S1-115..117` indirme kapsamı |
| Base kanıtı | yalnız `GET /api/reports/sales.csv` (`server/report-routes.ts:81`) |

Adımlar
1. Support listesini (vakalar) CSV olarak indir.
2. Beklenen: aktif filtrelerle aynı satırlar, maskeli alanlar maskeli, dosya adı ve tarih damgası.

Durum: **BLOCKED-NOT-BUILT** — vaka listesi olmadığı için indirme de yok; base'de tek indirme satış
raporu CSV'si. PR #465 indirme eklemiyor (`pulls/465/files` listesinde export yok).

## 4. Özet

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | S171, S172 | 2 |
| PARTIAL | S178 (onay kuralı var, akış yok), S179 (rezervasyon var, vaka yok) | 2 |
| BLOCKED-NOT-BUILT | S173, S174, S175, S176, S177, S180 | 6 |

Pilot takvimi açısından anlamı: CRM2 setinin 6 senaryosu **PR #465 + #926 + #944** birleşmeden
çalıştırılamaz. Bunlar birleşmeden "CRM2 pilotu geçti" denemez.

## 5. Kapatılması gereken boşluklar

| # | Boşluk | Spec | Kanıt |
| --- | --- | --- | --- |
| 1 | Vaka tablosu/ucu yok (rezervasyon vakası, Support listesi) | `S1-185` (283) | `grep -rn "crm_cases" server/` boş; PR #465 OPEN |
| 2 | Customer 360 ucu yok | `S1-180` (283) | `server/crm-360.ts` yalnız PR #926'da |
| 3 | Memnuniyet/anket ucu yok | `S1-180`, §S1.21 | `136_crm_surveys.sql` yalnız PR #671'de |
| 4 | Hesap ekranı CRM bloğu yok (UI) | §S1.21 | #944 issue; `web/` içinde CRM hesap görünümü yok |
| 5 | Onay kuralı vaka akışına bağlı değil | `S1-189` | `crm-approval.ts` tek çağıran `ai/tools/platform.ts:177` |
| 6 | Vaka listesi indirme yok | `S1-115` | `report-routes.ts:81` tek CSV (satış) |
| 7 | `crmAllowed` acente kimliği olmayan operatörü reddediyor | §8, `S1-190` yerine §S1.22 | `server/crm/pipeline.ts:46` |
| 8 | Task briefindeki `S1-190` CRM maddesi değil | §S1.22 (285) | Spec: `S1-190` AI kartı kuralı |

7 numaralı satır tasarım olabilir (operatör CRM'i acente bağlamıyla açar) ama pilotta ilk gün
karşılaşılacak şey olduğu için yazıldı.

## 6. Kanıt tablosu

| Davranış | Kod / PR | Test |
| --- | --- | --- |
| CRM okuma/yazma rolleri | `server/crm/pipeline.ts:22-23` | pipeline testleri (base) |
| CRM modül kapısı (4 katman) | `server/crm/pipeline.ts:45-49` | `f2-package-matrix.integration.test.ts` |
| Yabancı kayıt 404 | `server/crm/pipeline.ts:84-88` | pipeline testleri (base) |
| Customer 360 alanları | PR #926 `server/crm-360.ts` | `S1-180a..f`, `S1-181a..c` |
| Vaka açılışı + tek yön zincir | PR #465 `server/crm/cases.ts:26,127` | `S1-185a` |
| SLA iki kademeli eskalasyon | PR #465 `server/crm/cases.ts` | `S1-185b` |
| Yakın check-in sırası | PR #465 | `S1-185c` |
| Vaka kimlik gizlemesi | PR #465 | `S1-187` |
| Para çıkışı onayı | `server/crm-approval.ts:11,29,34` | `tests/server/crm-approval.integration.test.ts` |
| Rezervasyon kimlik gizlemesi | `server/app.ts:1069-1085` | `S1-113c` (PILOT_SEC) |
| Anket/skor | PR #671 `136_crm_surveys.sql` | `crm-surveys.integration.test.ts` |

Yazıldığı an: 2026-11-26T17:17Z · Base `a39becf4` · PR durumları bu turda API'den okundu.
