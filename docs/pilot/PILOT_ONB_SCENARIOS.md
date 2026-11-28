# PILOT-ONB — DMC ve alt acente onboarding pilot senaryoları S61–S72

Kapsam: **S1.5** (`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` satır **92**, test ID satır **103**:
`S1-040..S1-048`) + **S1.26 / S1-257** (operatörün açtığı alt acente). V1 kapsamı: DMC ve alt acente
onboarding'i. Bu doküman **yalnızca senaryo ve kanıt**tır; spec, sunucu veya web kodu değişmez.
Satır referansları base `a39becf4` (2026-11-26) içindir: #1000 `server/onboarding-routes.ts:207` altına 40 satır ekledi, 207 sonrası tüm `:NNN` referansları +40 kaydı (ör. `:433` -> `:473`, `:562` -> `:602`).

Format `docs/pilot/PILOT_TRF_SCENARIOS.md` (PR #945), `docs/pilot/PILOT_OWN_SCENARIOS.md` (PR #955) ve
`docs/pilot/PILOT_FIN_SCENARIOS.md` (PR #958) ile aynıdır.

Base: `93b06085`. Kanıt etiketleri: **PASS-READY** (base'de kod ve test var, staging'de çalıştırılabilir),
**PARTIAL** (akışın bir parçası base'de yok), **BLOCKED-NOT-BUILT** (base'de kod yok).

## 1. Roller

| Kısa ad | Rol | Ne yapar |
| --- | --- | --- |
| OP | `system_admin` | DMC açar, sözleşmeyi yazar, BED4BOOK tarafını imzalar, belge onaylar/reddeder, son admin onayını verir, askıya alır |
| BO | `back_office` | Askı/resume ve modül anahtarı yapabilir; onboarding onayı veremez |
| DMCA | `master_agency` | Kendi sözleşmesini seçtiği dilde kabul eder, belge yükler, alt acente açar ve onaylar |
| SA | `sub_agency` | Kendi sözleşmesini imzalar, kendi dört belgesini yükler |
| PEER | başka bir DMC (`master_agency`) | Başka tenant'ın onboarding kaydına erişemez (404) |

## 2. Başlangıç verisi

- Pilot dataset: `docs/analysis/PILOT_DATA_V1.md` (§5.7 hesap listesi). Bu doküman A1 (DMC), L1 (alt acente)
  ve PEER (ikinci DMC) hesaplarını kullanır; parolalar repoda yoktur.
- Yeni DMC her senaryo turunda OP tarafından açılır (`POST /api/operator/dmcs`), böylece "kapalı başlangıç"
  her turda sıfırdan görülür. Ad: `PILOT ONB <tur>-<n>`, alt alan adı boş bırakılırsa addan türetilir.
- S1-047 için A1 altında bir alt acente (L1) kullanılır; L1'in onboarding dosyası DMC panelinden açılır.

## 3. Senaryo dizini

| # | Senaryo | Rol | ID | Bugün beklenen | Test (base) |
| --- | --- | --- | --- | --- | --- |
| S61 | DMC açılır, panel KAPALI başlar | OP, DMCA | S1-040 | PASS-READY | `dmc-onboarding.integration.test.ts:45/79/101` |
| S62 | Sözleşme v1: kapsam, para birimi, süre, dil, geçersiz gövde | OP | S1-041 | PASS-READY | `dmc-contract.integration.test.ts:63/92/115/131` |
| S63 | İki imza: önce BED4BOOK, sonra DMC kendi dilinde | OP, DMCA | S1-042 | PASS-READY | `dmc-signatures.integration.test.ts:80/112/161/193` |
| S64 | Dört belge ayrı ayrı onay/ret, gerekçeli ret, yeniden yükleme | OP, DMCA | S1-043 | PASS-READY | `dmc-documents.integration.test.ts:64/90/125` |
| S65 | Son admin kapısı; eksik kapı 409; DB kısıtı | OP | S1-044 | PASS-READY | `dmc-admin-gate.integration.test.ts:75/98/116`, `076_dmc_onboarding.sql:27-30` |
| S66 | Onay sonrası kapsam/para birimi/süre güncellemesi (yeniden imza istemez) | OP | S1-045 | PARTIAL | yok |
| S67 | Tek tık askı: panel + tüm adresler + çocuklar; resume kapıları baypas etmez | OP, BO, DMCA | S1-046 | PASS-READY | `dmc-admin-gate.integration.test.ts:135/163/172/222/251`, `dmc-gates.integration.test.ts:208` |
| S68 | Alt hesap zinciri: ebeveyn imzası + alt hesap imzası + 4 belge + ebeveyn onayı | DMCA, SA, PEER | S1-047 | PASS-READY | `subagency-onboarding.integration.test.ts:105/128/141/173/191/205/234/259` |
| S69 | Alt hesap kapsamı ebeveyni aşamaz; ebeveyn kapanınca alt hesap kapanır | DMCA | S1-047 | PARTIAL | `:234`, `:259` (kapsam alt kümesi testi yok) |
| S70 | Panel adresi: kendi alan adı hakkı + operatör anahtarı, yoksa `firma.bed4book.com` | OP, DMCA | S1-048 | BLOCKED-NOT-BUILT | `dmc-brand-domain.integration.test.ts:103/118` (yalnız standart adres, S1-060) |
| S71 | Operatörün açtığı alt acente (ebeveyn BED4BOOK) | OP | S1-257 | BLOCKED-NOT-BUILT | yok (branch `feature/own1-product-ownership` @ `25d900d4`) |
| S72 | Aynı akışın UI'dan uçtan uca yürüyüşü | OP, DMCA | S1-040..048 | BLOCKED-NOT-BUILT | UI PR #908 |

Not: base'deki onboarding testleri `{ skip }` ile işaretlidir; `DATABASE_URL` yoksa atlanır
(`dmc-brand-domain.integration.test.ts:16`). "Test var" demek "CI'da koşuyor" demek değildir; staging turunda
elle koşulur.

---

## S61 — DMC açılır, panel KAPALI başlar (S1-040)

**Başlangıç:** OP oturumu; pilot dataset yüklü.
**Adımlar:**
1. OP `POST /api/operator/dmcs` ile `{name, adminEmail, packageId}` gönderir (`server/onboarding-routes.ts:60`).
2. Dönen gövdedeki `panel_open` alanı okunur.
3. DMCA, geçici parola ile `POST /api/auth/login` yapar; ardından `GET /api/dmc/subagencies`
   (`server/dmc-routes.ts:14`) çağırır.
4. Aynı istek PEER oturumu ile `GET /api/operator/dmcs/<yeni-id>` üzerinden denenir.

**Beklenen:**
- Ajans `type='master'`, admin kullanıcı `force_password_change=true`, `dmc_onboarding` satırı oluşur (`:60-75`).
- `panel_open = false`. İlk giriş `403 PASSWORD_CHANGE_REQUIRED` döner (parola değişene kadar), sonrasında
  panel çağrıları `403 DMC_PANEL_CLOSED` (`server/http.ts:118-141`).
- PEER aynı id için `404 NOT_FOUND` alır (tenant sızıntısı yok).
**Bugün:** PASS-READY.

## S62 — Sözleşme v1 (S1-041)

**Başlangıç:** S61'de açılan DMC; OP oturumu.
**Adımlar:**
1. OP `POST /api/operator/dmcs/:id/contracts` ile `{startsOn, endsOn, services[], currencies[], extraTerms,
   paymentTerms}` yazar (`:176-205`).
2. Aynı gövde geçersiz tarih/boş `services` ile tekrar gönderilir.
3. `GET /api/operator/dmcs/:id/contracts` ve `.../contracts/1` okunur.
4. Gövde bir kez daha gönderilir (v2 beklenir).

**Beklenen:**
- İlk kayıt `version=1`, `dmc.contract.saved` audit satırı; panel hâlâ KAPALI.
- Geçersiz gövde `400 INVALID_INPUT` + `fields` döner, hiçbir satır yazılmaz.
- İkinci kayıt `version=2`; v1 okunabilir kalır, böylece imza bir sürüme bağlanabilir.
- Yeni sürüm imzasız başlar: `syncSignatureGates` kapıları son sürüme taşır (`:197`, `:331-340`).
**Bugün:** PASS-READY.

## S63 — İki imza (S1-042)

**Başlangıç:** v1 sözleşmesi olan DMC.
**Adımlar:**
1. DMCA, BED4BOOK imzası yokken `POST /api/dmc/contracts/1/sign` çağırır.
2. OP `POST /api/operator/dmcs/:id/contracts/1/sign` ile BED4BOOK tarafını imzalar.
3. DMCA `{language:"tr"}` ile kabul çağrısını yapar; `language` alanı boş bırakılarak tekrarlanır.
4. İki taraf da aynı sürümü ikinci kez imzalamayı dener.

**Beklenen:**
- Adım 1: `409 BED4BOOK_SIGNATURE_REQUIRED` (`:399`).
- Adım 2: `dmc_signatures` satırı `side='bed4book'`; panel KAPALI.
- Adım 3: `language` ∈ {en,tr,ar,ru} zorunlu (`:389-391`), yoksa `400 INVALID_INPUT`; kabul kutusu
  işaretlenmeden imza yok. Başarılı kayıt `side='dmc'`, `accepted=true`.
- Adım 4: `409 ALREADY_SIGNED`.
- Kapalı panelde yalnız iki uç erişilebilir: `POST /api/dmc/contracts/:version/sign` ve
  `GET /api/dmc/contracts/current` (`server/http.ts:106-109`).
**Bugün:** PASS-READY.

## S64 — Dört belge (S1-043)

**Başlangıç:** iki imzası tamam DMC.
**Adımlar:**
1. DMCA sırayla `signed_contract`, `company_info`, `tax_certificate`, `bank_info` yükler
   (`POST /api/operator/dmcs/:id/documents`, `:500`).
2. Bilinmeyen tip (`"other"`) gönderilir.
3. OP bir belgeyi gerekçe vermeden reddeder; sonra gerekçeyle reddeder.
4. Reddedilen belge yeniden yüklenir; OP diğer üçünü onaylar.

**Beklenen:**
- Dört belge `pending`; bilinmeyen tip `400 INVALID_INPUT {fields:{type:"INVALID"}}` (`:505-507`).
- Gerekçesiz ret `400 INVALID_INPUT {fields:{reason:"REQUIRED"}}` (`:535-536`); gerekçeli ret yalnız o
  belgeyi `rejected` yapar, `dmc.document.rejected` audit'i yazar.
- Yeniden yükleme aynı slota döner: `pending`, `reason=NULL` (`:517-520`).
- ret sonrası panel KAPALI kalır; `documents_approved` 4 olana kadar admin onayı 409 alır.
**Bugün:** PASS-READY.

## S65 — Son admin kapısı (S1-044)

**Başlangıç:** 4 belgeden 3'ü onaylı DMC.
**Adımlar:**
1. OP `POST /api/operator/dmcs/:id/approve` çağırır.
2. Dördüncü belge onaylanır ve çağrı tekrarlanır.
3. PEER aynı uç ile onay denemesi yapar.

**Beklenen:**
- Adım 1: `409 ONBOARDING_GATES_INCOMPLETE` (`:602`); hiçbir alan değişmez.
- Adım 2: `admin_approved=true`, `panel_open=true` tek UPDATE'te; `dmc_onboarding.admin_approved` audit'i.
- DB kısıtı kapıyı korur: `CHECK (NOT panel_open OR (contract_signed_bed4book AND contract_signed_dmc AND
  documents_approved = 4 AND admin_approved))` (`076_dmc_onboarding.sql:27-30`).
- Adım 3: `404 NOT_FOUND` (başka tenant onaylayamaz).
**Bugün:** PASS-READY.

## S66 — Onay sonrası güncelleme (S1-045) — PARTIAL

**Başlangıç:** paneli açık DMC.
**Adımlar:**
1. OP `PATCH /api/admin/agencies/:id` ile kredi tavanı/para birimi benzeri alanı günceller
   (`server/admin-routes.ts:758`).
2. OP `PUT /api/admin/agencies/:id/modules` ile modül açar (`:697`).
3. OP sözleşmedeki `services`/`currencies` alanını **yeniden imza istemeden** değiştirmeyi dener.

**Beklenen:** Spec (satır 100): kapsam, para birimi ve süre yeniden imza istemeden güncellenebilir, değişiklik
operatör audit'inde görünür.
**Bugün:** PARTIAL. Base'de `dmc_contracts` üzerinde UPDATE yok (`grep "UPDATE dmc_contracts server/"` = 0).
Kapsam değişikliğinin tek yolu yeni sürüm yazmak; yeni sürüm ise `syncSignatureGates` ile imza kapılarını
sıfırlar ve panel yeniden KAPANIR. Yani bugünkü davranış spec'in tersidir: kapsam değişikliği yeniden imza
ister. Kredi tavanı ve modül anahtarı güncellenebilir, ama bunlar sözleşme kapsamı değildir.
**Karar gereken:** yeni bir "kapsam revizyonu" ucu mu (imza gerektirmez, audit'li), yoksa S1-045 metninin
düzeltilmesi mi. Pilot için FAIL yazılmaz; PARTIAL olarak raporlanır.

## S67 — Askı ve adresler (S1-046)

**Başlangıç:** paneli açık DMC + bir alt hesabı, canlı oturumlar.
**Adımlar:**
1. OP `POST /api/admin/agencies/:id/suspend` çağırır (`server/admin-routes.ts:819`).
2. DMCA canlı oturumuyla `GET /api/dmc/subagencies` (`server/dmc-routes.ts:14`), sonra `POST /api/auth/login` denenir.
3. SA oturumu ile aynı çağrılar denenir.
4. OP `POST /api/admin/agencies/:id/resume` çağırır (`:842`).
5. Panel kapalı bir DMC resume edilerek kapı baypas edilmeye çalışılır.

**Beklenen:**
- Askı `active=false`, `suspension_reason`, `suspended_at` yazar ve audit'ler; aynı işlemde
  `token_version` artırıldığı için DMC'nin **canlı oturumu** `401 SESSION_REVOKED` alır
  (`server/admin-routes.ts:831-833`, `server/http.ts:87`), login reddedilir.
- Alt hesabın canlı oturumu da aynı işlemde düşer (`401 SESSION_REVOKED`); askı sürerken
  **yeni** oturum `403 PARENT_SUSPENDED` alır (`server/http.ts:124`).
- Resume adresleri açar; **kapalı paneli açmaz** ve süre kapısını baypas etmez (G8).
- Askı DMC'nin kendi adresini de çocuk adreslerini de kapatır (S1-064, `dmc-brand-domain...:172/193/219`).
**Bugün:** PASS-READY.

## S68 — Alt hesap zinciri (S1-047)

**Başlangıç:** A1 DMC paneli açık; L1 henüz yok.
**Adımlar:**
1. DMCA `POST /api/dmc/subagencies` ile alt hesap açar (`server/dmc-routes.ts:53`).
2. L1 admini giriş yapar ve panel çağırır.
3. DMCA (ebeveyn) L1 için sözleşme yazar; BED4BOOK tarafını ebeveyn imzalar; L1 kendi dilinde kabul eder.
4. L1 dört belgesini yükler; DMCA her birini onaylar; DMCA son admin onayını verir.
5. PEER, L1'in onboarding uçlarına erişmeyi dener.
6. A1 askıya alınır; L1 oturumu ve girişi denenir.

**Beklenen:**
- L1 `type='sub'`, `parent_agency_id=A1`; `panel_open=false` (admin e-postası verilmişse) ve panel erişimi
  `DMC_PANEL_CLOSED`.
- İmza sırası: önce ebeveyn (BED4BOOK tarafı = ebeveyn DMC), sonra çocuk; ters sıra `409
  BED4BOOK_SIGNATURE_REQUIRED`, ikinci imza `409 ALREADY_SIGNED`.
- Belge kararını yalnız ebeveyn DMC verir (`:528`); dört onay + ebeveyn admin onayı paneli açar (`:595`).
- PEER her çocuk onboarding ucunda `404 NOT_FOUND`.
- Ebeveyn askısı çocuk oturumunu düşürür; resume çocuk panelini açmaz.
**Bugün:** PASS-READY (`tests/server/subagency-onboarding.integration.test.ts`).

## S69 — Alt hesap kapsamı ebeveyni aşamaz (S1-047) — PARTIAL

**Adımlar:**
1. L1 sözleşmesine ebeveynin kapsamında olmayan bir hizmet yazılır (ör. A1'de `transfer` yoksa `transfer`).
2. L1 panelinde o modül açılmaya çalışılır.
3. A1 kapatılır; L1'in modül erişimi denenir.

**Beklenen:** Spec satır 101: "Alt hesabın hizmetleri/para birimleri ebeveynin kapsamını aşamaz; ebeveyn
kapanırsa alt hesap da kapanır."
**Bugün:** PARTIAL. Zincir kapıları (askı, panel) çalışıyor; ancak `server/onboarding-routes.ts` içinde
çocuk sözleşmesinin hizmet listesini ebeveyn kapsamıyla karşılaştıran bir kontrol yok (`grep "SUBSET|
contract_services"` = 0). Etkili izin `server/permissions.ts` üzerinden hesaplandığı için pratikte sızıntı
olmayabilir; **staging'de ölçülmesi gereken** bir maddedir. Sızıntı görülürse hata sunucudadır, senaryoda değil.

## S70 — Panel adresi / kendi alan adı (S1-048) — BLOCKED-NOT-BUILT

**Adımlar:**
1. DMC oluşturulurken `subdomain` verilir; `GET /api/operator/dmcs/:id` ile `address` okunur (`:452`).
2. Sözleşmeye kendi alan adı hakkı yazılır ve operatör anahtarı aranır.
3. Doğrulanmamış alan adı ile giriş denenir.

**Beklenen:** kendi alan adı yalnız sözleşmede hak varsa ve operatör açtıysa kullanılır; doğrulanmamış alan
adı etkinleşmez; hak yoksa standart adres; askı iki adresi de kapatır.
**Bugün:** BLOCKED-NOT-BUILT. Base'de alan adı kavramı yok: adres `dmc_onboarding.subdomain` +
`.bed4book.com` (`server/dmc-routes.ts:51-60`, `server/onboarding-routes.ts:70-75`). Kendi alan adı için
sözleşme hakkı, operatör anahtarı, DNS/SSL doğrulaması ve doğrulanmamış adres kapısı yok. Base'in
kapsadığı kısım standart adres ve askıdır (`S1-060/S1-064`, `dmc-brand-domain.integration.test.ts:103/118/172`).
Operatör prosedürü `docs/guides/` tarafındaki DMC alan adı rehberi (PR #947) ile anlatılır; kod yok.

## S71 — Operatörün açtığı alt acente (S1-257) — BLOCKED-NOT-BUILT

**Adımlar:**
1. OP `POST /api/operator/dmcs` ile alt acente açmayı dener (gövdede `type:"sub"`).
2. Alt acentenin ebeveyni olarak BED4BOOK görünmeli; panel/kapı zinciri DMC ile aynı işlemeli.

**Beklenen:** S1.26: operatör kendi alt acentesini açar; ebeveyn BED4BOOK'dur; onboarding zinciri aynıdır.
**Bugün:** BLOCKED-NOT-BUILT. Base'de operatör ucu yalnız `type='master'` yazar
(`INSERT INTO agencies(...,'master',...)`, `server/onboarding-routes.ts:60-75`); `type='sub'` yalnız DMC
panelinden açılır ve ebeveyni o DMC'dir. Platform sahipliği için branch
`feature/own1-product-ownership` @ `25d900d4` var, PR yok (#897).

## S72 — UI'dan uçtan uca (S1-040..S1-048) — BLOCKED-NOT-BUILT

**Adımlar:** OP, S61–S65'i tarayıcıdan yürütür: DMC oluşturma formu, DMC listesi, onay kuyruğu, kapalı panel
tamamlama ekranı; DMCA aynı ekranlarda sözleşmeyi okur ve belge yükler.
**Beklenen:** hiçbir adım curl gerektirmez; hata mesajları `DMC_PANEL_CLOSED`, `ONBOARDING_GATES_INCOMPLETE`
gibi kodlarla eşleşir.
**Bugün:** BLOCKED-NOT-BUILT. UI işi PR #908 (`ui/claude-pc-onb-1`) üzerinde açık; base'de DMC yönetim
listesi/onay kuyruğu ekranı yok. Pilot UI turu #908 merge edilmeden koşulamaz.

---

## 4. Kanıt tablosu

| Davranış | Kod | Test (base) |
| --- | --- | --- |
| DMC oluşturma, kapalı başlangıç | `server/onboarding-routes.ts:60-75` | `dmc-onboarding.integration.test.ts:45/79/101` |
| Sözleşme v1/v2, audit | `server/onboarding-routes.ts:176-205` | `dmc-contract.integration.test.ts:63/92/115/131` |
| Ebeveyn imzası zorunlu | `:331-340`, `:399` | `dmc-signatures.integration.test.ts:80` |
| DMC kabulü + dil | `:380-420` | `dmc-signatures.integration.test.ts:112` |
| ALREADY_SIGNED / dar muafiyet | `:400`, `server/http.ts:106-109` | `dmc-signatures.integration.test.ts:161/193` |
| Dört belge tipi | `server/onboarding-routes.ts:473` | `dmc-documents.integration.test.ts:64` |
| Gerekçeli ret | `:530-545` | `dmc-documents.integration.test.ts:90` |
| Yeniden yükleme tek slot | `:515-522` | `dmc-documents.integration.test.ts:125` |
| Son admin kapısı | `:574-606` | `dmc-admin-gate.integration.test.ts:75/98/116` |
| Panel açma DB kısıtı | `server/migrations/076_dmc_onboarding.sql:27-30` | `dmc-onboarding.integration.test.ts:79` |
| Askı / resume | `server/admin-routes.ts:819/842` | `dmc-admin-gate.integration.test.ts:135/163/172/222/251` |
| Süre kapısı | `server/http.ts:126-130` | `dmc-gates.integration.test.ts:136/146/155/167` |
| Alt hesap zinciri | `server/dmc-routes.ts:53-60`, `server/onboarding-routes.ts:33/45` | `subagency-onboarding.integration.test.ts:105..259` |
| Alt hesap izolasyonu 404 | `server/onboarding-routes.ts:33` | `subagency-onboarding.integration.test.ts:234` |
| Standart adres | `server/dmc-routes.ts:51`, `server/onboarding-routes.ts:70-75` | `dmc-brand-domain.integration.test.ts:103/118` |
| Onay sonrası kapsam güncellemesi | yok | yok |

## 5. Blokaj sırası

1. **S70, S71, S72** kod bekliyor (alan adı, operatör alt acentesi, onboarding UI).
2. **S66** karar bekliyor (kapsam revizyonu ucu) — bu bir ürün kararıdır, hata değil.
3. **S69** staging'de ölçüm bekliyor (alt küme kontrolü).
4. **S61–S65, S67, S68** bugün çalıştırılabilir; OP + DMCA + SA + PEER hesapları yeterli.

## 6. Çalıştırma kaydı

Her satır için: `senaryo | rol | tarih-saat (UTC) | sonuç (PASS/FAIL/PARTIAL/BLOCKED) | HTTP kodu / görünen
metin | kanıt (ekran görüntüsü veya komut çıktısı)`. FAIL yazılan satır için hata sunucuda mı senaryoda mı
ayrımı yapılır; sunucu hatası ise ilgili issue numarası eklenir.

## 7. English (condensed)

PILOT-ONB holds 12 acceptance scenarios S61–S72 for spec §S1.5 (test IDs S1-040..S1-048 at spec line 103) plus
S1-257. Base `93b06085` builds the whole chain and has tests for S1-040..S1-044, S1-046 and S1-047, so those
scenarios are runnable today. Three gaps are recorded as facts, not guesses:
(1) S1-045 is not implemented — no route updates contract scope after approval, and writing a new contract
version resets the signature gates and re-closes the panel, which is the opposite of the spec;
(2) S1-048 own-domain has no code on base — addresses are `<subdomain>.bed4book.com` only, and the guide
lives in PR #947;
(3) S1-257 operator-opened sub-agency exists only on `feature/own1-product-ownership` (`25d900d4`), no PR.
Also: base onboarding tests are `{ skip }` without `DATABASE_URL`, so "test exists" is not "test runs in CI".
