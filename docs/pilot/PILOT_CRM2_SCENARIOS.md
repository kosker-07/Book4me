# PILOT-CRM2 — müşteri 360 ve rezervasyon vakası pilot senaryoları S95–S104

Kapsam: V1 CRM (owner kararı 26 Kasım: CRM müşteri kaydında ve rezervasyonda). Müşteri 360 ekranı,
şirket zaman çizelgesi, rezervasyona bağlı vaka ve Reservations → Support ekranı.
Hedef iş: #944 UI-CRM-2 (PR #959). Format: `docs/pilot/PILOT_ONB_SCENARIOS.md` (PR #962),
`docs/pilot/PILOT_PERM_SCENARIOS.md` (PR #963).
Docs only; spec, `server/`, `web/` değişmez.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.21 satır 255–283 (test ID satırı 283),
§S1.26 satır 349 (ürün sahipliği), §S1.1 satır 6 (panel görünürlük sınırı). Base: `93b06085`.

Verdict ölçütü: **PASS-READY** = base'de kod + o davranışı koşan test; **PARTIAL** = kod var, test yok
ya da zincirin bir halkası eksik; **BLOCKED-NOT-BUILT** = base'de kod yok, yalnız menü/ekran metni var.

## 0. Bugünün durumu (base `93b06085`)

| Parça | Base'de var mı | Kanıt |
| --- | --- | --- |
| CRM modül kapısı (403 `CRM_NOT_ENABLED`) | Evet | `server/crm/pipeline.ts:97`, `:110`; `server/crm-routes.ts:23` |
| Fırsat (satış hattı) oku/yaz | Evet | `server/crm/pipeline.ts:94` GET, `:114` POST, `:147` PATCH |
| Hatırlatma kuralları CRUD | Evet | `server/crm-routes.ts:32`, `:40`, `:63`, `:93` |
| Müşteri 360 ucu | **Hayır** | PR #926 (`GET /api/crm/customers/:agencyId/360`, `/risk`) |
| Vaka (ticket) ucu | **Hayır** | PR #465 (`server/crm/cases.ts`, `crm_case_sla`, `escalateBreachedCases`) |
| Şirket zaman çizelgesi | **Hayır** | PR #959 "muted" listesinde; #866 |
| Memnuniyet anketi / puan | **Hayır** | PR #671 (`136_crm_surveys.sql`, `server/crm/surveys.ts`) |
| `web/customer360.js`, `web/support.js` | **Hayır** | `ls` boş; PR #959 ekliyor |

Uyarı (modül kapısı): CRM dört katmanın hepsi açık olmadan hiç açılmaz —
`contract_services` içinde `crm`, `package_modules.crm`, `department_permissions('master_agency','crm')`,
`agency_module_toggles.crm = true` (`crm` TOGGLE_GATED, `server/permissions.ts:43`). Base'de hiçbir
migration `packages` satırı eklemez ve departman tohumunda `crm` yok (`073_permission_engine.sql:42-46`).
Taze veri setinde her CRM çağrısı 403 döner (PERM-MATRIX, PR #860). Pilot öncesi bu dört satır kurulmalı,
yoksa S95–S104'ün hepsi "boş ekran" olarak FAIL görünür — kod hatası değil, veri eksiği.

## 1. Spec eşlemesi

Bu doküman yeni ID önermez; senaryoları var olan ID'lere bağlar.

| Senaryo | Spec maddesi | Test ID | Base'de ID etiketli test |
| --- | --- | --- | --- |
| S95, S96 | §S1.21 §1 müşteri 360 (ciro, kâr, L2B, bakiye, kredi, kaçan talep), satır 263 | S1-180 | **yok**; #926 `crm-360.integration.test.ts` (S1-180a-f) |
| S97 | §S1.21 §1 kayıp riski uyarısı | S1-181 | **yok**; #926 (S1-181a-c) |
| S98 | §S1.21 değişmez kural 1 (DMC yalnız kendi alt acenteleri) + satır 283 | S1-180 (DMC kapsamı) | Fırsat tarafı: `crm2-pipeline.test.ts:1` (yorum), 360 tarafı **yok** (#926 `CUSTOMER_NOT_FOUND`) |
| S99, S100 | §S1.21 §4 vaka akışı + SLA yükseltme + giriş tarihi yakın vaka | S1-185 | **yok**; #465 |
| S101 | §S1.21 §8 onay sınırı (iade/tazminat) | S1-189 | **yok**; base'de yalnız guard `server/crm-approval.ts` |
| S102 | §S1.21 değişmez kural 2 (alıcı-satıcı kimliği) | S1-187 | **yok**; #465 |
| S103 | §S1.21 §6 şirketler arası tek zaman çizelgesi | Ayrı ID yok | **yok**; #959 muted, #866 |
| S104 | §S1.21 §5 memnuniyet anketi ve puan toplama | S1-188 | **yok**; #671 (`crm-surveys.integration.test.ts`) |

Not: §S1.21'in ID listesi satır 283'te bitiyor; bu bölümde "S1-190" yoktur. Bu doküman S1-180..S1-189
aralığında kalır.

## 2. Roller

| Kısa ad | Rol | Not |
| --- | --- | --- |
| OP | `system_admin` | Tüm müşteriler; CRM okumasında `readAccess` içinde (`server/crm/pipeline.ts:22`) |
| BO | `back_office` | CRM okur, yazamaz: yazma yolu `dmcAccess` = yalnız `master_agency` (`:23`) |
| DMCA | `master_agency` | Yalnız kendi alt acenteleri; başka DMC kaydı 404 |
| SA | `sub_agency` | CRM'e hiç girmez (403 `CRM_NOT_ENABLED`) |

## 3. Senaryolar

Alanlar: **ID | amaç | ön koşul | adımlar | beklenen | spec | durum**.

### S95 — Operatörde müşteri 360 ekranı açılır
- **Amaç:** Hesap kaydından (DMC detayı) 360 panelinin açılması.
- **Ön koşul:** OP oturumu; en az bir DMC + alt acente; CRM dört katman açık (bkz. §0 uyarısı).
- **Adımlar:** Commercial → Customer 360 → hesap seç. Sonra aynı paneli DMC detay sayfasından aç.
- **Beklenen:** Aynı ortak bileşen iki yerden de açılır; 13 metrik grubu iskelet olarak görünür, sunucusu
  olmayanlar "yakında" durumunda kalır (PR #959). Bugün ekran yok.
- **Spec:** §S1.21 §1, satır 263. **Durum:** BLOCKED-NOT-BUILT — #959 (ekran) + #926 (veri).

### S96 — 360 metrikleri kaynakla tutarlı
- **Amaç:** Ciro, kâr, look-to-book, açık bakiye, kredi kullanımı, kaçan talep rakamlarının kaynakla eşleşmesi.
- **Ön koşul:** Bilinen rezervasyon + ledger + `query_log` geçmişi olan bir DMC.
- **Adımlar:** 360'ı aç; rakamları `bookings.total`, `ledger_lines` ve `query_log` toplamlarıyla karşılaştır.
- **Beklenen:** Para minor birimde döner, ledger major birimden bir kez SQL'de çevrilir; boş vaka/memnuniyet
  alanları 0 gösterir, hata vermez (S1-180a-f).
- **Spec:** §S1.21 §1 + satır 283, S1-180. **Durum:** BLOCKED-NOT-BUILT — #926.

### S97 — Kayıp riski uyarısı
- **Amaç:** Satışı/araması düşen hesapta otomatik uyarı.
- **Ön koşul:** Önceki eşit uzunlukta pencereye göre belirgin düşüş üretilmiş hesap.
- **Adımlar:** `/risk` ucunu çağır; ardından düşüş olmayan bir hesapla tekrarla.
- **Beklenen:** Düşüşte satış ve arama uyarısı; düşüş yoksa yanlış alarm yok (S1-181a-c).
- **Spec:** §S1.21 §1, S1-181. **Durum:** BLOCKED-NOT-BUILT — #926.

### S98 — Tenant izolasyonu 1: DMC başka DMC'nin müşterisini göremez
- **Amaç:** 360 ve fırsat okumasında kapsam sınırı.
- **Ön koşul:** DMCA ve DMCB, her birinin bir alt acentesi.
- **Adımlar:** DMCA oturumuyla (a) DMCB alt acentesinin 360'ını, (b) DMCB fırsatını iste.
- **Beklenen:** (a) 404 `CUSTOMER_NOT_FOUND` (#926); (b) 404 (base'de fırsat tarafı test edilmiş).
  Liste yalnız kendi alt acentelerini döndürür.
- **Spec:** §S1.21 değişmez kural 1 + satır 283, S1-180. **Durum:** PARTIAL — fırsat tarafı base'de
  (`crm2-pipeline.test.ts`), 360 tarafı #926.

### S99 — Rezervasyondan vaka açma ve aşama akışı
- **Amaç:** Vakanın rezervasyona bağlı açılması ve sabit aşama akışı.
- **Ön koşul:** DMCA'ya ait bir rezervasyon; CRM + Support görünür.
- **Adımlar:** Rezervasyon detayı → Cases → vaka aç (öncelik seç). Sonra aşamayı atla, geri al, tekrar et.
- **Beklenen:** Aşamalar `opened → investigating → supplier_informed → resolved → closed`; atlama/geri alma
  400 `INVALID_CASE`; her değişiklik audit'e yazılır (#465). Bugün blok "Open a case" pasif (#959).
- **Spec:** §S1.21 §4, S1-185. **Durum:** BLOCKED-NOT-BUILT — #465.

### S100 — SLA aşımı ve giriş tarihi yakın vaka
- **Amaç:** Otomatik yükseltme ve sıralama.
- **Ön koşul:** SLA süresi geçmiş açık vaka + giriş tarihi yaklaşan ikinci vaka.
- **Adımlar:** `escalateBreachedCases` işini koştur; listeyi yenile.
- **Beklenen:** Önce atananın yetkili kullanıcısına, sonra raporlama zincirinin tepesindeki owner'a
  yükseltir; iş yeniden koşturulabilir (idempotent); giriş tarihi yakın vaka üstte (#465).
- **Spec:** §S1.21 §4, S1-185. **Durum:** BLOCKED-NOT-BUILT — #465.

### S101 — Vaka çözümünün finansal etkisi onay sınırına düşer
- **Amaç:** İade/tazminatın onaysız uygulanmaması.
- **Ön koşul:** Vakada iade veya tazminat tutarı girilmiş.
- **Adımlar:** Çözümü kaydet; operatör tarafında ve DMC defterinde ayrı ayrı dene.
- **Beklenen:** Operatörde owner onayına, DMC'nin kendi defterinde DMC yöneticisinin onayına düşer;
  diğer adımlar otomatik. Base'de yalnız `server/crm-approval.ts` guard'ı var, tablo/kuyruk yok.
- **Spec:** §S1.21 §8, S1-189. **Durum:** BLOCKED-NOT-BUILT — #465 (vaka) + money-out kuyruğu yok.

### S102 — Tenant izolasyonu 2: yabancı vaka 404, kimlik gizleme
- **Amaç:** Vaka ve puanlarda kimlik sınırı.
- **Ön koşul:** DMCA rezervasyonunda açılmış vaka; DMCB oturumu.
- **Adımlar:** DMCB ile vakayı id ile iste; vaka içinde tedarikçi/DMC puanlarını ara.
- **Beklenen:** Yabancı vaka 404; alıcı satıcıyı, satıcı alıcıyı görmez; tedarikçi/DMC puanı yalnız
  operatöre görünür (S1-187, #465; puan tarafı #671).
- **Spec:** §S1.21 değişmez kural 2, S1-187. **Durum:** BLOCKED-NOT-BUILT — #465, #671.

### S103 — Şirket zaman çizelgesi (ilişki sağlığı)
- **Amaç:** Tek şirket için görüşme, not, e-posta, sözleşme, vaka, ödeme akışının tek çizelgede toplanması.
- **Ön koşul:** Aynı DMC'de en az bir sözleşme, bir vaka, bir ödeme kaydı.
- **Adımlar:** Hesap detayında Timeline sekmesini aç; sağlık göstergesini bozacak şekilde gecikmiş ödeme ekle.
- **Beklenen:** Kayıtlar tek çizelgede kronolojik; geçmişe dönük kayıt uydurulmaz; bozulmada erken uyarı.
- **Spec:** §S1.21 §6 (ayrı ID yok). **Durum:** BLOCKED-NOT-BUILT — #959 muted, #866.

### S104 — Konaklama sonrası memnuniyet anketi ve puan
- **Amaç:** Anketin konaklama bitince bir kez gitmesi, puanın doğru özneye dağılması.
- **Ön koşul:** Check-out tarihi geçmiş rezervasyon; DMCA'nın kendi posta ayarı (yoksa `NO_SELLER_MAIL_SETTINGS`).
- **Adımlar:** `planSurveyInvitations` + `sendDueInvitations` işlerini koştur; 1–5 puan gir; düşük puanla tekrarla.
- **Beklenen:** Davet bir kez gider ve yalnız satan DMC'nin posta ayarıyla; puan 90 günlük pencerede
  toplanır; düşük puanda tek uyarı; tedarikçi/DMC puanı yalnız operatöre görünür (S1-188, #671).
  Misafire anket yalnız satan tarafın izni ve kendi kanalıyla gider.
- **Spec:** §S1.21 §5, S1-188. **Durum:** BLOCKED-NOT-BUILT — #671.

## 4. Verdict özeti

| Durum | Senaryolar | Adet |
| --- | --- | --- |
| PASS-READY | — | 0 |
| PARTIAL | S98 | 1 |
| BLOCKED-NOT-BUILT | S95, S96, S97, S99, S100, S101, S102, S103, S104 | 9 |

CRM2 pilotu bugün koşulamaz: 10 senaryonun 9'u sunucu ya da ekran bekliyor. Koşulabilir tek parça
S98'in fırsat yarısıdır ve o da base'de test edilmiş durumda.

## 5. Kanıt tablosu

| Davranış | Kod / PR | Test |
| --- | --- | --- |
| CRM modül kapısı | `server/crm/pipeline.ts:97`, `server/crm-routes.ts:23` | `crm2-pipeline.test.ts`, `crm3-reminders.test.ts:112` |
| Fırsat CRUD + kapsam | `server/crm/pipeline.ts:94`, `:114`, `:147` | `crm2-pipeline.test.ts` (S1-182/S1-183, 12 test) |
| Hatırlatma kuralları | `server/crm-routes.ts:32-93` | `crm3-reminders.test.ts` (S1-184a-d) |
| Onay guard'ı | `server/crm-approval.ts` | `crm-approval.integration.test.ts` |
| 360 ucu | PR #926 | `crm-360.integration.test.ts` (8 test, S1-180a-f, S1-181a-c) |
| Vaka akışı + SLA | PR #465 (`server/crm/cases.ts`) | PR #465 spec |
| Memnuniyet | PR #671 (`136_crm_surveys.sql`) | `crm-surveys.integration.test.ts` |
| Ekranlar | PR #959 (`customer360.js`, `support.js`) | `department-landing.e2e.mjs` (Reservations 2 → 3) |

## 6. Pilot öncesi notlar

- Test dosyalarındaki `skip` yalnız `DATABASE_URL` yokken devreye girer; `CI=true` iken yoksa hata atar
  (`crm2-pipeline.test.ts:9-10`). Yani base'deki CRM testleri gerçekten koşuyor, "skip" görüntüsü aldatıcı.
- S1-185/S1-187/S1-188 için base'de ID etiketli test yok; pilot bir FAIL gördüğünde önce "kod var mı" diye
  bakılmalı, "test yok" tek başına regresyon kanıtı değildir.
- Ekranlar `web/` tarafında; bu lane kod değiştirmez. FAIL çıkarsa sahibi #944/#959 (Claude-PC).
- Aynı anda iki SERHAT worker'ı bu lane'de çalışır; senaryo numaraları çakışmasın diye S95–S104 ayrıldı.
  S26–S94 diğer pilot setlerinde kullanılıyor.
