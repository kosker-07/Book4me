# PILOT_PROD — Ürün departmanı pilot senaryoları (operatör + DMC paneli)

Kapsam: S1.30 §2b (Ürün departmanı: iki panelde aynı ekranlar) ve §2b kalem 1-4.
Ölçüm tabanı: `ae098cda`. Spec metni: PR #1244 (`docs/s1-28-menu-department-rules`),
`docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:396-425` (§2b = 412-421, test ID satırı 425).

Bu dosya yalnız senaryo listesidir; kod değişikliği içermez. Her satırdaki "PR" kolonu, senaryonun
geçmesi için birleşmesi gereken iştir. **Bu PR'lar birleşmeden ilgili satır BEKLİYOR sayılır**;
taban `ae098cda` üzerinde yalnız S1-346 (stop-sale, 084) ve SPO tablosu (085) vardır.

| Kısaltma | Anlamı |
| --- | --- |
| BEKLİYOR | Gerekli PR açık; senaryo bugün koşturulamaz (kusur değil) |
| HAZIR | Gerekli kod tabanda; senaryo bugün koşturulabilir |
| KISMİ | Bir parça tabanda, kritik parça açık PR'da |

## 1. Senaryo matrisi (S221-S232, 12 satır)

Aktör kısaltmaları: OP = operatör personeli (Ürün departmanı yetkili), DMCA = DMC yöneticisi,
SA = alt acente kullanıcısı, SISTEM = arka plan.

| ID | Amaç | Ön koşul | Adımlar | Beklenen | Spec / test | PR | Durum |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **S221** | Operatörün yüklediği otelin sahibi BED4BOOK olur (S1-250) | OP oturumu, Ürün departmanı yetkisi; Excel + form yükleme ekranı | 1) Otel kontratı yükle (form). 2) Önizle. 3) Onayla (confirm). 4) `GET /api/admin/hotels/:id` ile sahibi oku. 5) Aynı yüklemeyi `ownerAgencyId` alanı **dolu** göndererek tekrarla | Otel `agencies.is_platform_owner = true` olan BED4BOOK'a ait olur. Formda ve API'de sahip seçimi yoktur; gönderilen `ownerAgencyId` **yok sayılır**, hata dönmez | S1-250 · `contract-import.integration.test.ts:101` | #1265 | BEKLİYOR |
| **S222** | DMC kendi otelini yükler (S1-251) | DMCA oturumu, DMC paketinde `hotel` açık | 1) DMC paneli > My Products > kontrat yükle. 2) Form ile yükle. 3) Onayla. 4) Otelin sahibini oku | Otel DMC'nin kendi `agency_id`'sine yazılır; sahip seçimi istenmez | S1-251 · `contract-import.integration.test.ts:115` | #1265 | BEKLİYOR |
| **S223** | DMC yüklemesinde yabancı sahip yok sayılır (S1-251) | DMCA oturumu (S222 ile aynı veri) | 1) Aynı yüklemeyi `ownerAgencyId = <başka DMC>` ile gönder. 2) Sahibi oku. 3) Başka DMC oturumuyla oteli açmayı dene | Kayıt yine çağıranın DMC'sine yazılır; yabancı DMC aynı otelde **404** alır | S1-251 · `contract-import.integration.test.ts:115` | #1265 | BEKLİYOR |
| **S224** | `can load products` kapalı alt acente ürün yazamaz (S1-347a) | SA oturumu, `agencies.can_load_products = false` | 1) Stop-sale yaz. 2) SPO teklifi yaz. 3) Kontrat import confirm. 4) Milliyet kuralı yaz | Dördü de **403**; hiçbir satır yazılmaz | S1-347a · `prod-perm.integration.test.ts:89` | #1257 | BEKLİYOR |
| **S225** | Bayrak açık alt acente üst DMC'nin oteline yazar (S1-347b) | SA oturumu, `can_load_products = true`; üst DMC'nin oteli hazır | 1) Üst DMC oteline stop-sale yaz. 2) SPO yaz. 3) Import confirm. 4) Sahibi oku | Hepsi **201**; kayıt üst DMC'nin otelinde görünür | S1-347b · `prod-perm.integration.test.ts:100` | #1257 | BEKLİYOR |
| **S226** | Bayrak açık alt acente yabancı DMC otelinde 404 alır (S1-347c) | S225 ile aynı oturum; başka DMC'nin oteli hazır | 1) Yabancı otelde stop-sale yaz. 2) SPO yaz | **404**; varlık sızdırılmaz (403 değil) | S1-347c · `prod-perm.integration.test.ts:120` | #1257 | BEKLİYOR |
| **S227** | DMC yöneticisi regresyonu: kendi oteli 201, yabancı 404 (S1-347d) | DMCA1 ve DMCA2 oturumları | 1) DMCA1 kendi otelinde stop-sale/SPO/milliyet kuralı/otel yaz. 2) DMCA1 DMCA2 otelinde stop-sale dene. 3) DMCA2 DMCA1 otelinde aynısını dene | 1. adım **201**; 2. ve 3. adım **404** (bayrak değişikliği DMC yöneticisini etkilemez) | S1-347d · `prod-perm.integration.test.ts:131` | #1257 | BEKLİYOR |
| **S228** | Bayrak açık alt acente BED4BOOK oteline dokunamaz (S1-344a) | SA oturumu `can_load_products = true`; platform sahipli otel hazır | 1) Platform otelinde stop-sale yaz. 2) SPO yaz. 3) `hotel_stop_sales` sayısını oku | **404**; tabloda o otel için **0 satır** | S1-344a · `prod-perm.integration.test.ts:142` | #1257 | BEKLİYOR |
| **S229** | SPO net fiyata, markup ve platform payından önce uygulanır (S1-345) | Otel + %20 SPO + %30 SPO aynı gecelerde; iade edilemez fiyat planı | 1) Arama yap. 2) Teklif al. 3) Rezervasyon oluştur. 4) Fiyat anlık görüntüsünü oku | Üç yol da aynı fonksiyonu kullanır: indirim **net** fiyata uygulanır, **en yüksek yüzde** kazanır, indirimler üst üste binmez, iade edilemez planda da uygulanır; anlık görüntü uygulanan teklifi taşır | S1-345 · `server/quotes.ts` + `occupancy-pricing` | #863 | BEKLİYOR |
| **S230** | Stop-sale oda × tarih kapatır, otel açık kalır (S1-346) | HAZIR: taban `ae098cda`, `084_hotel_stop_sales.sql` | 1) Oda A için 10-12 Aralık stop-sale yaz. 2) 10-12 Aralık ara. 3) 13 Aralık ara. 4) Oda B'yi 10-12 Aralık ara. 5) Otel detayını aç | 1) **201**. 2) Oda A teklifi yok. 3) Oda A görünür (aralık dışı gece etkilenmez). 4) Oda B görünür. 5) Otel **açık** kalır | S1-346 · `084_hotel_stop_sales.sql`, `server/admin-routes.ts` | taban | HAZIR |
| **S231** | MARKET hücresi tek ISO-2 ülke kodu (S1-30 §2b kalem 1, Q4) | Import dosyası, `MARKET = DE`; aynı kodda pazar grubu da tanımlı | 1) Import et. 2) Yazılan pazar kuralını oku. 3) DE dışı bir pazardan ara | Tek **include** kuralı yazılır; **ülke kodu aynı kodlu pazar grubunu yener**; fiyatı yalnız DE görür | S1-30 §2b · `contract-import-market.integration.test.ts` Q4-T1/T6 | #1250 | BEKLİYOR |
| **S232** | MARKET'te ayırıcı → `MARKET_MULTI`; harf/aksan/boşluk katlanır (Q4-T7) | Import dosyası; dört varyant: `DE,FR` · `DE;FR` · `DE/FR` · `DE\|FR`; ayrıca `de` ve `De ` | 1) Her varyantı ayrı dosyada import et. 2) İstisna kuyruğunu oku. 3) `de` ve `De ` varyantlarını dene | Ayırıcılı dört hücre satır hatası **`MARKET_MULTI`** alır ve satır yayınlanmaz; `de`/`De ` katlanır ve **DE ülke kuralı** yazılır (`plan.ts:26-35` `resolveMarket`); tanınmayan değer `MARKET_UNKNOWN` | S1-30 §2b · Q4-T7 + `resolveMarket` | #1250 | BEKLİYOR |

## 2. Özet

| Durum | Adet | ID'ler |
| --- | --- | --- |
| HAZIR (bugün koşturulabilir) | 1 | S230 |
| BEKLİYOR (PR açık) | 11 | S221-S229, S231, S232 |

Blokaj sahipleri: S221-S223 → #1265, S224-S228 → #1257, S229 → #863, S231-S232 → #1250.
Dördü de bu dosyanın yazıldığı anda **açık**; birleşme sırası bu senaryoların sırasını değiştirmez.

## 3. Davranış → kanıt tablosu

| Davranış | Kod / tablo | Test | PR |
| --- | --- | --- | --- |
| Operatör yüklemesinde sahip BED4BOOK, `ownerAgencyId` yok sayılır | `server/contract-import-routes.ts` | `S1-250` (`contract-import.integration.test.ts:101`) | #1265 |
| DMC yüklemesinde sahip çağıranın DMC'si | `server/contract-import-routes.ts` | `S1-251` (`:115`) | #1265 |
| Bayrak kapalı → ürün yazımı 403 | `prod-perm` kapısı (`server/contract-import-routes.ts`, `server/admin-routes.ts`) | `S1-347a` (`:89`) | #1257 |
| Bayrak açık → üst DMC oteli 201 / yabancı 404 | aynı kapı | `S1-347b` (`:100`), `S1-347c` (`:120`) | #1257 |
| DMC yöneticisi regresyonu | aynı kapı | `S1-347d` (`:131`) | #1257 |
| Bayrak açık alt acente platform otelinde 404 + 0 satır | aynı kapı + `hotel_stop_sales` | `S1-344a` (`:142`) | #1257 |
| SPO net fiyata, en yüksek yüzde, iade edilemezde de | `085_special_offers.sql` (tablo var, fiyat zinciri yok) | SPO fiyat testleri | #863 |
| Stop-sale oda × tarih | `084_hotel_stop_sales.sql`, `hotel_stop_sales` | stop-sale testleri | taban |
| MARKET tek hedef, ayırıcı → `MARKET_MULTI`, katlama | `server/contract-import/plan.ts:26-35` `resolveMarket` | Q4-T1..T8, Q4-T1b | #1250 |

## 4. Notlar (senaryoyu koşturan için)

1. **S221'de "sahip seçimi yok" bir gözlem değil, kabul ölçütüdür.** Formda alan yoksa ve API dolu
   alanı yok sayıyorsa geçer; alanı reddetmesi (400) beklenmez.
2. **S223/S226/S228'de 404 ile 403 karıştırılmamalı.** S1.30 §2b kalem 4: yetkisiz çağrı reddedilir
   (403), **yabancı kayıt 404 döner**. 403 dönen yabancı kayıt kusurdur.
3. **S229 fiyat zinciri sırası test edilir**, yalnız indirim varlığı değil: net → SPO → markup →
   platform payı. İade edilemez planda indirimin uygulanması ayrı bir kabul ölçütüdür.
4. **S230 bugün koşturulabilir**; diğer on bir satır için gerekli PR birleşmeden sonuç "kusur"
   olarak yazılmamalıdır.
5. Pilot verisi: stop-sale ve SPO için iki oda, bir iade edilemez fiyat planı ve iki DMC gerekir;
   pazar kuralı için en az bir pazar grubu (`BALKAN` gibi) tanımlı olmalıdır.
