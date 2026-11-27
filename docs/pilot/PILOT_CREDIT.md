# PILOT-CREDIT — kredi zinciri pilot senaryoları S161–S170

Kapsam: iki seviyeli kredi sahipliği — operatör → DMC limiti, DMC → kendi alt acentesi limiti, limit
aşımında doğru ebeveynin manuel onayı, onay öncesi ledger sıfırı, ret ve tekrar denemelerin güvenliği,
FX anlık görüntüsü ve eşzamanlılık. Roller: OP (`system_admin`), BO (`back_office`), DMC
(`master_agency`), SA (`sub_agency`).

Format: `docs/pilot/PILOT_BOOK_SCENARIOS.md` (PR #974), `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963),
`docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973). Docs only; spec, `server/`, `web/` değişmez. Bu PR
`docs/pilot/` dizinini oluşturur (base'de yok).

**Numara notu:** Bu set S161–S170 kullanır (görev metnindeki aralık). Base'de ve açık pilot
branch'lerinde S16x aralığı boştur; mevcut bloklar S26–S32 TRF, S40–S47 OWN, S48–S60 FIN, S61–S72 ONB,
S73–S82 PERM, S83–S94 CONTRACT, S95–S104 CRM2, S109–S122 BOOK.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` — §S1.4 satır **81** (maddeler 82–87,
kabul kriterleri 89, test ID listesi 90: S1-030…S1-035). §S1.26 satır 349 (operatörün açtığı alt
acenteler). Base: `a39becf4`.

Verdict ölçütü: **PASS-READY** = base'de kod + o davranışı koşan test; **PARTIAL** = kod var, test ya da
zincirin bir halkası eksik; **BLOCKED-NOT-BUILT** = base'de uç/kod yok.

## 0. Zincir tek bakışta (base `a39becf4`)

| Adım | Uç | Satır | Rol |
| --- | --- | --- | --- |
| Limit yazma (DMC → alt acente) | `PATCH /api/dmc/subagencies/:id` | `server/dmc-routes.ts:63` | `master_agency` (+ destek oturumu) |
| Limit okuma (DMC paneli) | `GET /api/dmc/subagencies` | `server/dmc-routes.ts:14`, SELECT `:17` | `master_agency` |
| Limit yazma (operatör → DMC) | **uç yok** | — | — |
| Rezervasyon + limit kontrolü | `POST /api/agency/bookings` | `server/app.ts:769`, kontrol `:759-766`, karar `:846-850` | `sub_agency` |
| Onay kuyruğu | `GET /api/dmc/credit-approvals` | `server/app.ts:931` | `master_agency` |
| Kredi onayı | `POST /api/dmc/credit-approvals/:id/approve` | `server/app.ts:942` | `master_agency` |
| Kredi reddi | `POST /api/dmc/credit-approvals/:id/reject` | `server/app.ts:976` | `master_agency` |
| Rezervasyon onayı (ledger burada) | `PATCH /api/backoffice/bookings/:id/status` | `server/app.ts:1208` | `system_admin`, `back_office`, `master_agency` (kendi oteli) |
| Ledger trigger | DB | `050_finance_ledger.sql:115-125`, yeniden tanım `092_cancel_penalty.sql:142-155` | — |

**Kritik ayrım:** kredi onayı rezervasyonu *onaylamaz*; `awaiting_credit_approval` → `pending` yapar ve
stoğu o an alır (`server/app.ts:964`). Muhasebe kaydı ancak rezervasyon `approved` olunca yazılır —
trigger `NEW.status = 'approved'` koşuluna bakar (`050_finance_ledger.sql:117`). Yani "kredi onayı
sonrası ledger" ifadesi, rezervasyon onayı adımını kasteder; bu iki adım pilotta ayrı gözlenmelidir.

## 1. Roller

| Kısa ad | Rol | Bu zincirde |
| --- | --- | --- |
| OP | `system_admin` | Tüm ajansları okur; **kredi limiti yazamaz** (uç yok), **kredi onayı veremez** (`roles("master_agency")` + `requireAgency`) |
| BO | `back_office` | Rezervasyon onayı verebilir (ledger'ı tetikler), kredi onayı veremez |
| DMC | `master_agency` | Kendi alt acentesinin limitini yazar, limit aşımını onaylar/reddeder |
| SA | `sub_agency` | Rezervasyon yapar, bekleyen talebini iptal edebilir (`server/app.ts:1114`) |

## 2. Senaryolar

Alanlar: **ID | amaç | ön koşul | adımlar | beklenen | spec | durum**.

### S161 — Operatör DMC kredi limitini belirler (S1-030)
- **Amaç:** OP'in bir DMC (master) için limit, kullanılabilir bakiye, para birimi ve ödeme vadesini
  yazması; DMC'nin kendi limitini değiştirememesi.
- **Ön koşul:** OP oturumu; bir `master` tipi ajans id'si; ajansın `credit_limit_eur` değeri bilinir.
- **Adımlar:** (a) `PATCH /api/admin/agencies/:id` gövdesinde yalnız `{"creditLimitEur": 5000}` gönder,
  (b) `GET /api/admin/agencies` ile oku, (c) aynı gövdeyi DMC tokeni ile gönder.
- **Beklenen (spec):** (a) limit kaydedilir ve audit'e yazılır; (c) 403. Limit için para birimi ve vade
  alanları da yazılabilmeli.
- **Gerçek (base):** (a) `400 INVALID_AGENCY` — bu uç yalnız `active`, `parentAgencyId`,
  `marketplaceMarkupPercent`, `platformFeePercent`, `documentLanguage` kabul eder
  (`server/admin-routes.ts:796`, UPDATE `:801`). (b) `credit_limit_eur` alanı vardır ve okunur
  (`server/dmc-routes.ts:17`) ama operatörün yazacağı uç yoktur. Para birimi/vade kolonu da yoktur;
  tek alan `agencies.credit_limit_eur` (EUR-only).
- **Spec:** §S1.4 satır 82, S1-030. **Durum:** BLOCKED-NOT-BUILT.

### S162 — DMC kendi alt acentesine limit yazar (S1-031)
- **Amaç:** Limit doğrulaması, temizleme ve DMC kapsamı.
- **Ön koşul:** DMC oturumu (kendi ajansı A); A'nın alt acentesi SA; başka bir DMC B.
- **Adımlar:** (a) `creditLimitEur: "abc"`, (b) `-5`, (c) `"250.50"`, (d) `GET /api/dmc/subagencies` ile
  oku, (e) `null` ile temizle, (f) aynı alt acenteye B tokeni ile yaz, (g) SA tokeni ile yaz,
  (h) `{"name": "x"}` gönder.
- **Beklenen:** (a)(b) `400 INVALID_CREDIT_LIMIT`; (c)(e) 200, alan metin olarak (`"250.50"`, `null`)
  döner; (d) liste satırında görünür; (f) 404 ve gövde "olmayan id" ile birebir aynı; (g) 403;
  (h) `400 INVALID_SUBAGENCY`.
- **Spec:** §S1.4 satır 83, S1-031. **Durum:** PASS-READY — `dmc-credit.integration.test.ts:165` (C5).

### S163 — Limit aşımı asla otomatik onaylanmaz (S1-032)
- **Amaç:** Eşik davranışı: limit altı, limit üstü ve limitsiz.
- **Ön koşul:** SA oturumu; SA'ya açılmış tek otel; 2 gece × 230,00 EUR (vergi/komisyon dahil fiyat).
- **Adımlar:** (a) limit `100` iken rezervasyon yap, (b) limiti `1000` yap ve tekrar rezervasyon yap,
  (c) limiti `null` yap ve tekrar rezervasyon yap.
- **Beklenen:** (a) `awaiting_credit_approval`; (b) `pending`; (c) `pending` (limit yok = onay adımı yok).
  Karşılaştırma EUR bazında: `sum(payment_amount × payment_eur_per_unit)` (pending + approved) + yeni
  tutar > `credit_limit_eur` (`server/app.ts:761-765`). Limit `0` da bir eşiktir: her rezervasyon aşım
  sayılır.
- **Spec:** §S1.4 satır 85, S1-032. **Durum:** PASS-READY — C1 `:96`, C2 `:118`.

### S164 — Onayı yalnız doğru ebeveyn verir (S1-032, S1-034)
- **Amaç:** Onay/ret yetkisinin ebeveyn DMC ile sınırlı olması.
- **Ön koşul:** A'nın alt acentesinde limit aşan bir `awaiting` rezervasyon; B DMC oturumu; SA oturumu.
- **Adımlar:** (a) B ile `GET /api/dmc/credit-approvals`, (b) B ile approve ve reject, (c) var olmayan bir
  uuid ile approve ve reject, (d) SA ile approve, (e) rezervasyon durumunu oku.
- **Beklenen:** (a) boş liste; (b) 404 ve gövde (c) ile birebir aynı (varlık sızdırmaz); (d) 403;
  (e) `awaiting_credit_approval` değişmemiş.
- **Spec:** §S1.4 satır 85. **Durum:** PASS-READY — C4 `:148`.
- **Sapma:** operatörün açtığı alt acentenin (ebeveyn BED4BOOK) limit aşımını onaylayacak uç yoktur:
  `credit-approvals` uçları `roles("master_agency")` + `requireAgency` ile korunur
  (`server/app.ts:931`, `:942`, `:976`; `server/http.ts:145-148`), OP `403 AGENCY_CONTEXT_REQUIRED` alır.
  §S1.4 satır 84–85'teki "operatör onaylar" ayağı BLOCKED-NOT-BUILT; S1.26 kapsamı için ayrı iş gerekir.

### S165 — Onay bekleyen talep kesinleşmiş rezervasyon değildir (S1-033)
- **Amaç:** Bekleyen talebin stok, belge ve satıcı görünürlüğü açısından "yok" sayılması.
- **Ön koşul:** Limit aşan tek rezervasyon (`awaiting`); A DMC oturumu.
- **Adımlar:** (a) `inventory_daily.reserved`, (b) `booking_nights` satır sayısı, (c) SA ile proforma,
  (d) A ile `GET /api/backoffice/bookings`, (e) A ile
  `PATCH /api/backoffice/bookings/:id/status {status:"approved"}`.
- **Beklenen:** (a) artmamış, (b) 0, (c) `409 PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING`
  (`server/app.ts:1466`), (d) listede yok (satıcı DMC kapsamı `awaiting` satırlarını gizler,
  `server/app.ts:1129`), (e) 404 (olmayan rezervasyonla aynı yanıt).
- **Ek:** SA kendi bekleyen talebini iptal edebilir (`server/app.ts:1114`, `from` listesinde
  `awaiting_credit_approval` vardır); bu iptal stok bırakmaz çünkü stok hiç alınmamıştı.
- **Spec:** §S1.4 satır 86, S1-033. **Durum:** PASS-READY — C1 `:96`, S1-033a `:189`.

### S166 — Ret: sıfır ledger (S1-034)
- **Amaç:** Ret kararının muhasebeye hiç dokunmaması.
- **Ön koşul:** `awaiting` rezervasyon; A DMC oturumu.
- **Adımlar:** (a) `POST /api/dmc/credit-approvals/:id/reject`, (b) durum, (c) `ledger_entries` ve
  `ledger_lines` sayısı, (d) stok.
- **Beklenen:** (a) 200; (b) `rejected`; (c) 0 / 0; (d) değişmez. Audit'e `booking.rejected` düşer
  (`server/booking-transition.ts` üzerinden `booking.${to}`).
- **Spec:** §S1.4 satır 86, S1-034. **Durum:** PASS-READY — S1-034a `:200`.

### S167 — Aynı onay iki kez işlenemez (S1-034)
- **Amaç:** Onayın tekil/idempotent olması ve tekrarlayan kararın reddedilmesi.
- **Ön koşul:** İki ayrı `awaiting` rezervasyon (biri paralel test için).
- **Adımlar:** (a) aynı rezervasyon için approve'u iki kez paralel çağır, (b) `booking_status_history`
  ve audit satırlarını say, (c) approve edilmiş rezervasyona tekrar approve çağır.
- **Beklenen:** (a) sonuç kümesi `{200, 404}`; (b) tam bir `to_status='pending'` geçişi ve tam bir
  `booking.credit_approved` audit satırı (`server/app.ts:966-969`); (c) 404, durum ve stok değişmez,
  ek ledger satırı yok.
- **Not:** kredi onayı stoğu alır (`server/app.ts:964`) ama ledger yazmaz; ledger için rezervasyon
  onayı gerekir (S167 senaryosunda `PATCH .../status` ayrıca koşulur ve `S1-034b` bunu doğrular).
- **Spec:** §S1.4 satır 86, S1-034. **Durum:** PASS-READY — S1-034b `:213`, S1-034c `:229`.

### S168 — FX anlık görüntüsü ve audit (S1-035)
- **Amaç:** Çoklu para biriminde limit karşılaştırmasının donmuş kurla deterministik olması; kurun,
  zamanın ve onaylayanın saklanması.
- **Ön koşul:** Ödeme para birimi EUR dışı olan (ör. USD) bir yayın; SA oturumu; A DMC oturumu.
- **Adımlar:** (a) limiti iki kaydın arasına koyacak şekilde ayarla ve rezervasyon yap, (b) onaydan önce
  `fx_rate_history`'ye yeni kur satırı ekle, (c) approve çağır, (d) `booking_price_snapshots` ve
  `audit_logs` satırlarını oku.
- **Beklenen:** (a) karşılaştırma snapshot alanlarıyla yapılır (`payment_amount`,
  `payment_eur_per_unit` — `006_contracts_nationality.sql:177-185`), yani rezervasyon anındaki kur;
  (b)(c) kur history id'si değiştiyse `409 PRICE_CHANGED` ve `reason: "FX_RATE_CHANGED"`
  (`server/app.ts:660-661`); (d) audit `booking.credit_approved` onaylayanı ve zamanı saklar
  (`server/app.ts:968-969`), kur ise snapshot'ta durur.
- **Gerçek:** Kod yolu vardır; ancak **hiçbir test EUR dışı ödeme para birimiyle limit karşılaştırması
  yapmıyor** (kredi testi yalnız EUR ile kurulur) ve "kur audit'te saklanır" ifadesi tam karşılanmaz —
  kur snapshot'ta, audit gövdesinde yoktur.
- **Spec:** §S1.4 satır 87, S1-035. **Durum:** PARTIAL.

### S169 — İki paralel talep limiti aşamaz (S1-035)
- **Amaç:** Eşzamanlı iki rezervasyonun limiti birlikte aşamaması.
- **Ön koşul:** Limit yalnız bir rezervasyonu karşılayacak kadar (ör. tek rezervasyon 230, limit 300).
- **Adımlar:** (a) iki `POST /api/agency/bookings` isteğini aynı anda gönder, (b) ikisinin durumunu oku,
  (c) ikisini de onayla.
- **Beklenen:** En fazla biri `pending`; diğeri `awaiting_credit_approval` olmalı.
- **Gerçek:** `creditExceeded` düz bir `SELECT`'tir (`server/app.ts:759-766`); ajans satırında
  `FOR UPDATE`, advisory lock veya serileştirme yoktur. Varsayılan READ COMMITTED seviyesinde eşzamanlı
  iki işlem birbirinin commit edilmemiş rezervasyonunu görmez, ikisi de kontrolü geçebilir. Bu davranışı
  koşan test yoktur.
- **Spec:** §S1.4 satır 87, S1-035. **Durum:** PARTIAL (limit aritmetiği var, eşzamanlılık koruması yok).

### S170 — Onay stoğu yeniden doğrulayarak alır (S1-032)
- **Amaç:** Onaydan önce fiyat/uygunluk değişirse onayın stok almaması.
- **Ön koşul:** Limit aşan `awaiting` rezervasyon; A DMC oturumu.
- **Adımlar:** (a) hedef gecenin `inventory_daily.price` değerini değiştir ve approve çağır, (b) fiyatı
  geri al ve tekrar approve çağır, (c) oda kapasitesini aşan bir talep için approve çağır.
- **Beklenen:** (a) `409 PRICE_CHANGED` ve stok değişmez; (b) 200, `reserved` +2, `booking_nights` 2,
  durum `pending`; (c) `409 OCCUPANCY_EXCEEDS_CAPACITY`
  (`server/app.ts:958-960`, `:961` kontrat, `:962-963` FX, `:964` stok).
- **Spec:** §S1.4 satır 85, S1-032. **Durum:** PASS-READY — C3 `:127`.

## 3. Verdict özeti

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | S162, S163, S164, S165, S166, S167, S170 | 7 |
| PARTIAL | S168, S169 | 2 |
| BLOCKED-NOT-BUILT | S161 | 1 |

Pilot koşulabilirlik: DMC → alt acente zinciri (limit yazma → aşım → manuel onay/ret → stok → ledger)
base'de çalışıyor ve test edilmiş. İki gerçek açık vardır: operatör tarafı (S161 limit yazma, S164
operatör onayı) hiç yoktur; FX ve eşzamanlılık (S168, S169) kod yoluna sahip ama test edilmemiş ya da
korunmamıştır. Bu iki başlık pilot öncesi kapatılmalı ya da pilot kapsamı dışında yazılmalıdır.

## 4. Kanıt tablosu

| Davranış | Kod | Test |
| --- | --- | --- |
| Durum kümesi (`awaiting_credit_approval` dahil) | `030_credit_limit_approval.sql:9` | `dmc-credit.integration.test.ts` |
| Limit aşım hesabı (EUR maruziyet) | `server/app.ts:759-766` | C1 `:96`, C2 `:118` |
| Rezervasyonda karar ve statü | `server/app.ts:846-850` | C1 `:96` |
| Bekleyen talepte stok/proforma/görünürlük | `server/app.ts:1129`, `:1466` | C1 `:96` |
| Alt acente limit yazma + doğrulama | `server/dmc-routes.ts:63`, `:69-78` | C5 `:165` |
| Onay kuyruğu ve kapsam | `server/app.ts:931-936` | C4 `:148` |
| Onay akışı (stok, geçiş, audit) | `server/app.ts:942-969` | C3 `:127`, S1-034c `:229` |
| Ret akışı | `server/app.ts:976-981` | S1-034a `:200` |
| Ledger yalnız `approved` | `050_finance_ledger.sql:117`, `092_cancel_penalty.sql:144` | S1-033a `:189`, S1-034b `:213` |
| FX snapshot alanları | `006_contracts_nationality.sql:177-185` | — (yok) |
| FX yeniden doğrulama | `server/app.ts:656-665` | `rules.test.ts` (genel FX) |
| Operatör → DMC limit | — (uç yok) | — (yok) |

## 5. Gap listesi (spec satırı, test yok)

| # | Spec | Gap | Durum |
| --- | --- | --- | --- |
| 1 | §S1.4 satır 82, S1-030 | Operatör DMC limiti/bakiyesi/para birimi/vadesi yazacak uç yok; `PATCH /api/admin/agencies/:id` `creditLimitEur` alanını reddeder | BLOCKED-NOT-BUILT |
| 2 | §S1.4 satır 84–85, §S1.26 | Operatörün açtığı alt acentenin limit aşımını onaylayacak uç yok; `credit-approvals` yalnız `master_agency` | BLOCKED-NOT-BUILT |
| 3 | §S1.4 satır 87, S1-035 | EUR dışı ödeme para biriminde limit karşılaştırması test edilmemiş | PARTIAL |
| 4 | §S1.4 satır 87, S1-035 | "Kur audit'te saklanır": kur snapshot'ta, audit gövdesinde yok | PARTIAL |
| 5 | §S1.4 satır 87, S1-035 | Eşzamanlı iki rezervasyon limiti birlikte aşabilir (kilit yok), test yok | PARTIAL |
| 6 | §S1.4 satır 82 | "Para birimi ve ödeme vadesi" alanları yok; `agencies.credit_limit_eur` EUR-only | BLOCKED-NOT-BUILT |

## 6. Koşum notları

- Eşiği kurarken maruziyet toplamı yalnız `pending` + `approved` durumlarını sayar
  (`server/app.ts:761-763`); `awaiting_credit_approval` sayılmaz çünkü stok tutmuyor.
- Limit `null` = limitsiz; `0` = her rezervasyon aşım. Kurulumda yanlışlıkla `0` yazmak pilotu kilitler.
- Kredi onayı için `master_agency` + ajans bağlamı gerekir; `system_admin` ve `back_office` bu adımı
  koşamaz (403). Pilot ekibinde DMC hesabı yoksa S164/S166/S167/S170 bloke olur — bu yetki kuralıdır,
  hata değildir.
- Rezervasyon `Idempotency-Key` ister (`server/app.ts:771-772`); tekrar denemesi çift rezervasyon
  üretmemelidir.
- Kredi onayı ile rezervasyon onayını ayrı adım olarak koşun: ilki `pending` yapar ve stok alır, ikincisi
  ledger yazar. Ledger satırlarını yalnız ikinci adımdan sonra bekleyin.
- S168 için EUR dışı ödeme para birimi seed'i gerekir; base test fixture'ları yalnız EUR kullanır.

## 7. Çapraz referanslar

- Rezervasyon → voucher/proforma → iptal zinciri: `docs/pilot/PILOT_BOOK_SCENARIOS.md` (PR #974).
- Rol/izin matrisi ve 403 davranışları: `docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963).
- Kredi onayının CRM/müşteri tarafı: `docs/pilot/PILOT_CRM2_SCENARIOS.md` (PR #973).
- Kabul senaryolarındaki pilot kabul listesi: `docs/analysis/PILOT_ACCEPT.md` (PR #764).
