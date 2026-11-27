# PROD-PERM-CASES — Ürün yazma yetkisi: vaka tablosu (S1-347 / S1-344)

Görev: **#1258** (SERHAT, docs-only). Kural kaynağı: **S1.30 §2b madde 1 + 4** — spec dosyasında
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` satır **420-425**, spec yalnız **PR #1244**
dalında (`docs/s1-28-menu-department-rules`), base'de yok. S1.26 satır **349-361** base'de var.
Ölçüm tabanı: **`ae098cda`**. Uygulama işi: **#1257 PROD-PERM-1** (`feature/prod-perm-1`), bu doküman
onun test ızgarasıdır; kod değişikliği önermez, yalnız hücreyi ve kararı sabitler.

Hücre değerleri: `allow` (işlem geçer) · `403` (kimlik doğru, yetki yok) · `404` (kayıt yok gibi) ·
`hidden` (menüde görünmez) · `stub` (menüde görünür, ekran yok).

## 1. Bugünkü kod gerçeği (ölçüldü)

1. Bütün ürün yazma rotaları `...managers` kullanır: `server/admin-routes.ts:20` =
   `[authenticate, roles("system_admin","back_office","master_agency")]`. **`sub_agency` her ürün
   yazmasında 403 alır** — istisnası yok.
2. `isPlatformWide = system_admin | back_office` (`server/http.ts:15`). Yani **back_office her
   otelin** sahibidir: departman kapısı bugün yok (o iş #985 / #1046'da).
3. Kapsam kapısı `ownedHotel` (`server/admin-routes.ts:62-66`): platform genişi olmayan çağıran,
   `owner_agency_id !== agencyId` olan her kayıtta **404** alır. Kayıt yokluğu ile yabancı kayıt
   ayırt edilmez (S1.1 eşdeğerliği).
4. Sahiplik: `uploadOwnerAgencyId` (`:120-129`) platform genişi olmayanı **kendi `agencyId`**'sine
   yazar; platform genişi **BED4BOOK** sahip kaydına yazar. `contract-import-routes.ts:20` `ownerFor`
   aynı mantık. Yani bir alt acente kapıyı geçseydi ürün **alt acentenin** olurdu, ebeveyn DMC'nin
   değil — §2b.4'ün istediği bu değil.
5. `agencies.can_load_products` yalnız `server/dmc-routes.ts:17/24/53/84` içinde okunur ve yazılır;
   **hiçbir yazma rotası bu bayrağı yetki için okumaz.** Bugün bayrak sadece menü filtresidir
   (`web/app.js:603`). Migration 074.
6. Menü: DMC `My Products` (`web/app.js:154`, modül kapısıyla); alt acente `soon-my-products`
   (`:114`), bayrak `true` ise görünür (`:603`) ama `soon-` olduğu için "yakında" ekranı açılır
   (`:910`).

## 2. Aktörler

| Kod | Aktör | Rol / bayrak | Kaynak |
| --- | --- | --- | --- |
| A1 | Operatör, Ürün departmanı üyesi | `back_office` | S1.30 §2b.4, S1.2b |
| A2 | Operatör, başka departman üyesi | `back_office` | S1.30 §1 |
| A3 | Owner | `system_admin` | S1.30 §1.1 |
| A4 | DMC yöneticisi | `master_agency` | S1.3 |
| A5 | Alt acente, `can_load_products=true` | `sub_agency` | §2b.4 |
| A6 | Alt acente, `can_load_products=false` | `sub_agency` | §2b.4 |
| A7 | Yabancı DMC yöneticisi (kendi kapsamı dışındaki kayıt) | `master_agency` | S1.1 |

## 3. Ana matris — kayıt aktörün yazma kapsamında

Kolondaki işlem, **aktörün kendi kapsamındaki** bir kayda uygulanır (kendi oteli / kendi kontratı /
kendi ithalatı). Bugünkü sonuç, hedef kural parantezde.

| Aktör | Otel aç (`POST /api/admin/hotels`) | Kontrat import onayla | SPO ekle/düzenle | Stop-sale ekle/sil | Pazar (milliyet) kuralı | Satışa aç |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | `allow` (kendi dept.) | `allow` | `allow` | `allow` | `allow` | `allow` |
| A2 | `allow` → **403** (#1046) | `allow` → **403** | `allow` → **403** | `allow` → **403** | `allow` → **403** | `allow` → **403** |
| A3 | `allow` | `allow` | `allow` | `allow` | `allow` | `allow` |
| A4 | `allow` (sahip = DMC) | `allow` (sahip = DMC) | `allow` | `allow` | `allow` (market grubu `platformWriters`, `contract-routes.ts:30`) | `allow` |
| A5 | `403` → **allow**, sahip **ebeveyn DMC** | `403` → **allow** | `403` → **allow** | `403` → **allow** | `403` → **allow** | `403` → **allow** |
| A6 | `403` | `403` | `403` | `403` | `403` | `403` |
| A7 | `404` | `404` | `404` | `404` | `404` | `404` |

Not: A5 satırı S1-347'nin tamamıdır. `403` bugünkü `roles(...)` sonucu; `allow` hedefi
`fee`/bayrak kapısının **önce** geçilmesini, sonra kapsamın **ebeveyne** çözülmesini gerektirir
(S1-347b). A2'deki `403` bu görevin kapsamı dışındadır (#1046), tabloda yalnız çelişki görünmesin
diye yazıldı.

## 4. Kapsam dışı kayıt — aynı işlem, başka sahip

| Durum | Bugünkü sonuç | Kural |
| --- | --- | --- |
| DMC yöneticisi başka DMC'nin oteli | `404` | S1-347c, S1-344 |
| DMC yöneticisi BED4BOOK sahipli otel | `404` | S1-344a |
| Alt acente (bayrak açık) başka DMC'nin oteli | `403` → **404** | S1-347c |
| Alt acente (bayrak açık) BED4BOOK sahipli otel | `403` → **404** | S1-344a |
| Alt acente (bayrak açık) kardeş alt acentenin kaydı | veri yok | S1.26.6 |
| Operatör (A1/A2), herhangi bir otel | `allow` | S1.30 §2b.1 |
| Satışa açmada hedef | DMC → yalnız kendi alt acenteleri (`assertSaleTarget`, `admin-routes.ts:814`), yabancı hedef `404`; BED4BOOK hedefi = pazar kuralı | S1-252 / S1-253 |

Sıra kuralı: **önce kimlik/yetki (403), sonra kapsam (404).** Bayrak kapalı alt acente hiçbir kaydı
sorgulamaz; bu yüzden bayrak kapalıyken yabancı ID de 403 döner, 404 değil (S1-347 "yetkisiz çağrı
reddedilir" + S1-347c "yabancı kayıt 404" aynı hücrede çakışırsa yetki kazanır).

## 5. Menü sütunu (S1-344 "aynı ekranlar", S1-320 menü)

| Aktör | Menüde | Durum |
| --- | --- | --- |
| A1 | Ürün departmanı (S1.30 §2 adı **Ürün**; bugün S1.2 sırası) | ekranlar var |
| A2 | Ürün departmanı | `hidden` (#1046 sonrası) |
| A3 | Ürün | ekranlar var |
| A4 | `My Products` (`web/app.js:154`, modül kapısı) | ekranlar var |
| A5 | `My Products` (`:603` bayrak açık) | `stub` — "yakında" (`:910`); S1-344 istediği: aynı ekranlar |
| A6 | yok (`:603` filtre) | `hidden` |
| A7 | kendi `My Products` | yabancı kayıt görünmez |

## 6. PROD-PERM-1 sonrası hedef ve test eşlemesi

| Test ID | Hücre | Beklenen |
| --- | --- | --- |
| S1-347a | A6 × SPO / stop-sale / import onay / milliyet kuralı | `403` |
| S1-347b | A5 × yazma | `allow`; yazılan kayıt **ebeveyn DMC** sahipli otelde |
| S1-347c | A5 × başka DMC | `404` |
| S1-347d | A4 × kendi oteli (regresyon) | `allow`, sahip değişmez |
| S1-344a | A5 × BED4BOOK sahipli otel | `404` |

Yeni test dosyası: `tests/server/prod-perm.integration.test.ts` (PROD-PERM-1'de yazılır).
Korunacak mevcut testler: `f3-alt-acente`, `stop-sale`, `tenant-404-admin-j16c`,
`contract-import-market`, `dmc-admin-gate`.

## 7. Boşluklar ve açık kararlar

1. **Sahiplik çözümü (en kritik).** `uploadOwnerAgencyId` ve `ownerFor` alt acenteyi kendi ID'sine
   yazar. Bayrak açık alt acente için sahip `agencies.parent_agency_id` olmalı; aksi hâlde S1-347b
   geçemez ve DMC kendi ürününü alt acentesinde göremez.
2. **Bayrak bugün yetki değil.** `can_load_products` yalnız menüde okunur; sunucuda okunmadığı için
   S1-347a bugün 403 döner (rol kapısı sayesinde), ama bayrak açıkken de 403 döner. Tek satırlık
   "önce bayrak" kapısı olmadan A5 `allow` olamaz.
3. **Kapsam zinciri.** Alt acentenin yazacağı otel ebeveynin oteli; alt acentenin kendi oteli yok
   (S1.26: yükleme sahibi ebeveyn). `ownedHotel` bu yüzden `agencyId` yerine "ebeveyn zinciri"
   karşılaştırmalı; aksi hâlde bayrak açık alt acente kendi ebeveyninin otelinde 404 alır.
4. **Operatör departman kapısı bu göreve dahil değil** (#985 / #1046). Bugün A2 de `allow`.
5. **Modül/paket kapısı yok.** Ürün yazmaları `package_modules` / `contract_services` kontrol
   etmez; DMC paketi ürün modülünü kapatırsa API yine yazar (menü kapanır). S1-344 "aynı ekranlar"
   bunu çözmez; ayrı iş.
6. **Satışa açmada alt acente.** `assertSaleTarget` (`:814`) `isPlatformWide` olmayan çağıranda
   `target.parent_agency_id === ownerAgencyId` ister; alt acente bayrak açıkken kendi adına hedef
   gösteremez. §2b.4 alt acenteye satışa açma vermiyor (yalnız yükleme/SPO/stop-sale/pazar kuralı),
   bu yüzden A5 × satışa aç hücresi **hedef değil**: kararı spec'ten teyit gerekir.
7. **Silme yetkisi.** S1-347 "SPO ve stop-sale işlemi" der; silme (DELETE) ayrı yazılmamış. Aynı
   kapıya bağlanması önerilir, ama test ID'si yok.
8. **Bayrak sonradan kapanırsa** alt acentenin daha önce yazdığı kayıtlar ebeveynin malı kalır
   (S1.26.1 mantığı); geri alma/taşıma kuralı yok.

## 8. Kanıt satırları

| Ne | Nerede |
| --- | --- |
| Yazma rol kapısı | `server/admin-routes.ts:20` (`managers`) |
| Platform genişi tanımı | `server/http.ts:15` |
| Kapsam (404) kapısı | `server/admin-routes.ts:62-66`, `HOTEL_SQL:67` |
| Sahiplik çözümü (otel / import) | `server/admin-routes.ts:120-129`, `server/contract-import-routes.ts:20-24` |
| Otel açma | `server/admin-routes.ts:130-146` |
| SPO | `server/admin-routes.ts:413`, `:437`, `:458` |
| Stop-sale | `server/admin-routes.ts:580`, `:612`, otel kontrolü `:587` |
| Milliyet kuralı | `server/contract-routes.ts:136`, silme `:157`; market grubu `:30`, `:181` |
| Import onayı | `server/contract-import-routes.ts:71` |
| Satışa aç / pazar | `server/admin-routes.ts:641`, hedef kuralı `:814-833` |
| Bayrak | `server/dmc-routes.ts:17/24/53/84`, migration `074` |
| Menü | `web/app.js:114`, `:154`, `:603`, `:910` |
| Spec | S1.30 §2b (PR #1244, satır 420-425), S1.26 (satır 349-361) |

Bu doküman kod değiştirmez; PROD-PERM-1'in testleri bu tabloyu birebir izler.
