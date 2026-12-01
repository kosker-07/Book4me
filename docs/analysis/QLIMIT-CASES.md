# QLIMIT-CASES — S4.15 sorgu sınırları: işlenmiş vakalar ve 4 dilli metinler

Ölçüm: S4.15 metni **tabanda yok** (`docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md` 122 satır, S4.14'te
bitiyor). Metin PR #1120 head `f539f477` satır 123-128'de. Uygulama PR #1225
(`feature/query-limit-1`, ACCEPTED `32142ef3`), UI #1195. Taban `ae098cda`.
Kod okunmadı; vakalar S4.15 metni + PR #1225 açıklamasından türetildi (görev adımı 2).

## 1. Kural özeti (S4.15)

| Katman | Kural | Kaynak |
| --- | --- | --- |
| Tedarikçi (giden) | tedarikçi başına dakikalık ve günlük azami sorgu | S4.15 satır 125 |
| Tedarikçi | bölge / otel izin veya hariç listesi | satır 125 |
| Tedarikçi | "önce önbellek" modu; rezervasyon öncesi canlı doğrulama (S4-022) değişmez | satır 125 |
| Tedarikçi | sınıra gelince o tedarikçi atlanır, kendi ürünlerimiz dönmeye devam eder (S4.7) | satır 125 |
| Yönetim | Integrations altında ayar; her değişiklik kim / eski → yeni olarak denetime yazılır | satır 127 |
| Yönetim | günlük kullanım ve %80 uyarısı owner + ATLAS'a | satır 127 |
| Yönetim | değerler kodda sabit değil; Postgres'te, yeniden başlatmaya dayanıklı | satır 127 + PR #1225 |
| Müşteri (gelen) | hesap başına dakikalık/günlük arama, look-to-book eşiği, 429 + tekrar deneme süresi | satır 126 |

Müşteri tarafı bu sürümde **yok**: `api_clients` tablosu yok, `429 RATE_LIMITED` yolu yok (PR #1225
"Deferred", #1196 §6 kararı bekliyor). Bu dosyadaki müşteri vakaları "WAITS #1196 §6" işaretlidir.

## 2. İşlenmiş vakalar (26)

| # | Girdi / işlem | Beklenen sonuç | S4.15 / test |
| --- | --- | --- | --- |
| K01 | dakikalık sınır 60, aynı dakikada 61. arama | hotelbeds atlanır, kendi ürünler döner, `supplier.limit_skipped` yazılır | S4-050a |
| K02 | günlük sınır 1000, 1001. arama | aynı: atlanır + denetim satırı | S4-050b |
| K03 | sınır dolduktan sonra servis yeniden başlar | sayaç Postgres'te kalır, arama yine atlanır | satır 127 |
| K04 | dakika penceresi döner (yeni dakika) | tedarikçi yeniden sorgulanır | S4-050 |
| K05 | UTC günü döner (00:00) | günlük sayaç sıfırlanır, arama serbest | S4-050 |
| K06 | hariç bölge listesinde `BELEK` var, arama BELEK | canlı sorgu atılmaz, kendi ürünler döner | S4-051a |
| K07 | izin listesi `LARA`, arama `KUNDU` | izin listesinde yok → atlanır | S4-051b |
| K08 | izin listesi boş | tüm bölgeler serbest (varsayılan) | S4-051 |
| K09 | otel hariç listesinde H-03, bölge izinli | yalnız H-03 için canlı sorgu atılmaz | S4-051c |
| K10 | otel izin listesi dolu, listede olmayan otel | o otel için sorgu atılmaz, diğerleri sorgulanır | S4-051 |
| K11 | hem dakikalık hem günlük sınır dolu | tek atlama, tek denetim satırı | S4-050 |
| K12 | iki tedarikçi, biri sınırda | sınırdaki atlanır, diğeri sorgulanır | S4-050 |
| K13 | tedarikçi atlandı, müşteri araması sürüyor | yanıt hatasız; yalnız kendi ürünler listelenir | S4.7 / satır 125 |
| K14 | `cacheFirst` açık, önbellekte sonuç yok | canlı sorgu yine atılır (davranış #624'e ertelendi) → **WAITS #624** | S4-052 |
| K15 | `cacheFirst` açık, rezervasyon öncesi doğrulama | canlı doğrulama yine yapılır (S4-022 değişmez) | S4-052 |
| K16 | GET `/api/operator/integrations/limits` (`system_admin`) | 200, camelCase gövde, tüm tedarikçi satırları | S4-055a |
| K17 | aynı GET, `back_office` oturumu | 403 (yalnız `system_admin`) | S4-055a |
| K18 | PUT geçerli gövde | 200; `integration.limits_updated` eski → yeni ile yazılır | S4-055a |
| K19 | PUT negatif veya sayısal olmayan sınır | 400 `VALIDATION_FAILED`, yazma yok, denetim yok | S4-055a |
| K20 | PUT `cacheFirst: true` | değer saklanır ve döner; çağrı yolu değişmez | S4-052 (ertelenmiş) |
| K21 | günlük sınırın %80'ine ulaşılır | `supplier.limit_warning`, tek owner bildirimi | S4-055b |
| K22 | aynı gün %81 ve üstü, aynı tedarikçi | ikinci uyarı yok (günde bir) | S4-055b |
| K23 | ertesi UTC günü %80 yeniden | yeni uyarı yazılabilir | S4-055b |
| K24 | API istemcisi dakikalık sınırı aşar | 429 `RATE_LIMITED` + `Retry-After` → **WAITS #1196 §6** | S4-053 |
| K25 | look-to-book eşiği aşılır | seçilen davranış (yavaşlat / önbellek / durdur) → **WAITS #1196 §6** | S4-054 |
| K26 | panel kullanıcısı aynı anda arama yapar | panel aramasi bu sınırdan etkilenmez; müşteri sınırı gelince de etkilenmemeli | satır 126 |

ATLAS'ın ayarı owner komutuyla değiştirmesi (S2 A3a 2b) bugün yok: denetim aktörü yalnız kullanıcı.
O yol #1193 + #1120 head'i ile gelir; o zaman K18'in aktörü "ATLAS" olur.

## 3. Ekran ve uyarı metinleri — `integrations.queryLimit.*`

Taban `ae098cda`'da `integrations.queryLimit` öneki **yok**, yani tümü yeni anahtar (10 adet).

| Anahtar | TR | EN |
| --- | --- | --- |
| `integrations.queryLimit.title` | Sorgu sınırları | Query limits |
| `integrations.queryLimit.supplier` | Tedarikçi | Supplier |
| `integrations.queryLimit.perMinute` | Dakikalık sınır | Per minute |
| `integrations.queryLimit.perDay` | Günlük sınır | Per day |
| `integrations.queryLimit.regions` | Bölgeler (izin / hariç) | Regions (allow / deny) |
| `integrations.queryLimit.cacheFirst` | Önce önbellek | Cache first |
| `integrations.queryLimit.usage` | Bugünkü kullanım: {used} / {cap} | Usage today: {used} / {cap} |
| `integrations.queryLimit.warning` | Günlük sınırın %80'ine ulaşıldı | 80% of the daily limit reached |
| `integrations.queryLimit.blocked` | Sınıra ulaşıldı; bu tedarikçi atlanıyor | Limit reached; this supplier is skipped |
| `integrations.queryLimit.retryAfter` | {seconds} saniye sonra tekrar deneyin | Retry in {seconds} seconds |

| Anahtar | AR | RU |
| --- | --- | --- |
| `integrations.queryLimit.title` | حدود الاستعلام | Лимиты запросов |
| `integrations.queryLimit.supplier` | المورد | Поставщик |
| `integrations.queryLimit.perMinute` | الحد لكل دقيقة | Лимит в минуту |
| `integrations.queryLimit.perDay` | الحد اليومي | Лимит в день |
| `integrations.queryLimit.regions` | المناطق (سماح / استثناء) | Регионы (разрешить / исключить) |
| `integrations.queryLimit.cacheFirst` | من الذاكرة المؤقتة أولًا | Сначала кэш |
| `integrations.queryLimit.usage` | استخدام اليوم: {used} / {cap} | Использовано сегодня: {used} / {cap} |
| `integrations.queryLimit.warning` | تم بلوغ 80% من الحد اليومي | Достигнуто 80% дневного лимита |
| `integrations.queryLimit.blocked` | تم بلوغ الحد؛ يتم تخطي هذا المورد | Лимит достигнут; поставщик пропускается |
| `integrations.queryLimit.retryAfter` | أعد المحاولة بعد {seconds} ثانية | Повторите через {seconds} секунд |

Not: `{used}`, `{cap}`, `{seconds}` düz harita ile gelir; `t()` (`web/i18n.js`) enterpolasyon yapmaz,
çağıran `replace` etmelidir (mevcut desen: `hs.*` anahtarları). AR kolonu `dir=rtl` bağlamda
gösterilir; içindeki sayı ve `{...}` yer tutucuları LTR kalmalı.

## 4. Kapsam, boşluklar, kararlar

Testli (PR #1225, `tests/server/supplier-query-limits.integration.test.ts`, 7 test):
K01 (S4-050a), K02 (S4-050b), K06 (S4-051a), K07 (S4-051b), K09 (S4-051c), K16-K19 (S4-055a),
K21 (S4-055b). Testi yok: K03, K04, K05, K08, K10-K15, K20, K22, K23, K26 (13 vaka).

Açık kararlar (bu dosya çözmez, kaydeder):
1. **S4-052 önbellek.** `cacheFirst` saklanıyor ama çağrı yolunu değiştirmiyor; `S4-052` testi yok.
   #624 (S4.7 sonuç önbelleği) birleşmeden S4.15 "tamam" sayılmamalı.
2. **Müşteri tarafı.** S4-053/S4-054, #1196 §6 kararına (V1'de minimal API istemci hesabı mı, V2 mi)
   bağlı; `429 RATE_LIMITED` bugün hiçbir yolda dönmez.
3. **Pencere tanımı.** "Dakikalık" pencerenin takvim dakikası mı kayan pencere mi olduğu S4.15'te
   yazmıyor (K04 bu yüzden iki okumaya da açık); gün penceresi UTC (K05).
4. **Uyarı alıcısı.** "%80 uyarısı owner'a ve ATLAS'a" — ATLAS bildirimi #1193 ile gelir; bugün yalnız
   owner bildirimi yazılıyor.
