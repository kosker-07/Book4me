# DMC paneli envanteri — şartname, kod, ekran ve test karşılaştırması (2 Aralık 2026)

**Hazırlayan:** teknik lider (Claude), owner isteğiyle. **Kapsam:** ChatGPT'nin "Proje lideri değerlendirmesi" belgesindeki Aşama 0 (teknik envanter) ve 10 soru. **Kod yazılmadı, hiçbir şey silinmedi.**
**Kaynaklar:** ana dal `claude/clever-thompson-awnwcc` @ b8757bcf, önizleme dalı `ui/preview` @ e06d714b, açık 230 PR'ın başları, şartname dosyaları (`docs/BED4BOOK_Sartname_Ek_*.md`).

## 1. Ana bulgu

**DMC paneli zayıf görünüyor, çünkü yapılmış işlerin çoğu ana dala girmemiş.** Altyapı büyük ölçüde yazıldı; birleştirme kuyruğu tıkalı.

| Açık PR | Sayı |
|---|---|
| Sunucu özellikleri (`feature/`, `fix/`, `perf/`) | 138 |
| Arayüz ve site (`ui/`, `site/`) — tek zincir | 47 |
| Test PR'ları (`test/`) | 28 |
| Doküman / analiz | 10 |
| Toplam (25 taslak dahil) | 230 |

- **Transfer, tur, cari ekstre, tahsilat / ödeme kaydı, AI paketi ve ölçüm, DMC'nin kendi alan adı, operatör departman yetkileri** sunucu tarafında yazılmış ama **açık PR'larda** bekliyor (ayrıntı §3).
- Önizleme (`ui/preview`) transfer ve tur ekranlarını gösteriyor ama bu ekranların çağırdığı API'ler (`/api/tours/*`, `/api/tour-ops/*`, `/api/admin/tours`) **ana dalda yok** → staging'de bu ekranlar veri getiremez.
- Ana dal: 69 migration (son: 201), 184 API ucu; DMC'ye özel uçlar yalnız 14 (`/api/dmc/*`): denetim, kontrat, kredi onayları, yetkiler, alt acenteler, kullanıcı listesi.
- **Gerçek eksikler** (hiç yazılmamış) daha az ama önemli: §4.

## 2. Yöntem ve sınırlar

- API uçları: `server/**/*.ts` içindeki `.get/.post/.put/.patch/.delete("/api/...")` tanımları.
- Şartname kapsamı: her bölümde geçen Test ID'leri (S1-xxx, S4-xxx, S2-Axx-Tnn) aranarak ölçüldü: ana daldaki testler, önizlemedeki testler, açık PR'ların eklediği testler.
- **Sınır:** bir bölüm başka bölümlerin ID'lerine atıf yapabilir (ör. S1-115 Download) ve bazı testler şartname ID'si taşımaz; sayılar yön gösterir, kesin denetim değildir. S1.41 (#1651) henüz ana dalda olmadığı için tabloda yok.

## 3. DMC modülleri — şartname (S1.3, S1.30) ↔ sunucu ↔ DMC ekranı

| Modül | Şartname | Sunucu | DMC ekranı | Durum |
|---|---|---|---|---|
| Menü ve departmanlar | S1.3, S1.30 §2 | `/api/dmc/permissions` (`server/dmc-routes.ts`) | ana dal: eski 9 grup (`web/app.js` `dmcDepartments`); önizleme: S1.30 menüsü (#1550, onaylı, zincirde) | **zincirde bekliyor** |
| Modül yetkisi (operatör → DMC) | S1.6, S1.7 | paket × modül matrisi, `/api/admin/packages`; DMC'ye paket ve hizmet atama #902 (açık) | DMC menüsü modüle göre süzülür (`dmcRouteModules`); modül fiyatları ekranı #1202 (zincirde) | **çalışıyor, atama PR'ı açık** |
| DMC personeli ve yetkileri | S1.3 Management, S1.30 §3-3 | yalnız liste + şifre sıfırlama (`server/password-reset-routes.ts:27,44`); **oluşturma / düzenleme / departman yetkisi yok** | **yok** (`web/users-permissions.js` yalnız operatör uçlarını çağırır) | **EKSİK (sunucu + ekran)** |
| Şirket bilgileri, marka, alan adı, banka | S1.3 Management, S1-048 | onboarding belgeleri (`server/onboarding-routes.ts`); alan adı #937 (açık); **DMC banka hesapları yok** | onboarding ekranları var; şirket / banka ekranı yok | **kısmi** |
| Otel, oda, pansiyon, fiyat planı | S1.26, S1.30 §2b | ana dalda; DMC sahiplikle (`productReaders` / `productWriters`, `server/admin-routes.ts:40,52`) | ana dal: otel listesi; önizleme: otel detayı, oda adı, yoğun liste | **ekran zincirde** |
| Kontrat yükleme (Excel) | S1.35, S1.36 | ana dalda eski içe aktarma; yeni okuyucu #1590, fiyat #1594 / #1581 (açık) | önizleme #1587 (zincirde) | **açık PR + zincir** |
| Envanter: kontenjan, release, stop-sale, SPO / EB | S1-344…347 | ana dalda (`special_offers`, `hotel_stop_sales`, takvim); takvim API eki #1542 (açık) | önizleme `web/inventory.js` (#1197, zincirde) | **ekran zincirde** |
| Satışa açma / pazar yeri | S1.26 | ana dalda (`/api/admin/publications`, dağıtım kuralları) | OWN-1 #1119 (taslak), #1297 (zincirde) | **ekran taslakta** |
| Kontrat kontrolü, non-refundable | S1.41 | **yok** | **yok** | **EKSİK** (şartname #1651) |
| Transfer (yükleme, satış, operasyon) | S1.23, S1.27 | **tamamı açık PR'da**: #369, #933, #1011, #1019, #1020, #1058, #1128, #1148 | #1059, #1116 (zincirde) | **yazıldı, birleşmedi** |
| Tur (yükleme, satış, operasyon) | S1.29 | **tamamı açık PR'da**: #1221, #1241, #1273 | #1206, #1317, #1324 (zincirde) | **yazıldı, birleşmedi** |
| Paket ürün | S1.16 | arama tarafı sınırlı; #707 yalnız test | yok | **kısmi** |
| Ek hizmet, servis tedarikçileri | S1.30 §2 Operasyon | **yok** | **yok** | **EKSİK** |
| Rezervasyon, arama, voucher, proforma | S1.3, S1.24 | ana dalda | ana dalda | **çalışıyor** |
| Alt acenteler (açma, markup, ürün yükleme izni) | S1.3, S1.26 | ana dalda (`/api/dmc/subagencies`, markup alanları `server/dmc-routes.ts:103–134`) | ana dalda (`web/dmc-panel.js`) | **çalışıyor** |
| Müşteri markup'ı | S1.24b | #1203 (açık) | #1219 (zincirde) | **açık PR + zincir** |
| Kredi ve onaylar | S1.4 | ana dalda | ana dalda | **çalışıyor** |
| Cari ekstre, tahsilat / ödeme, ödeme planı | S1.9, S1-102, S1-108 | #1093, #913, #772 (açık) | #1140 (zincirde) | **yazıldı, birleşmedi** |
| CRM | S1.21 | ana dalda | ana dalda (modül açıksa) | **çalışıyor** |
| AI paketi, kota, ölçüm | S2 A1 / A2 | #1230 (açık) | #1200 (zincirde) | **açık PR + zincir** |
| Raporlar | S1.3 Reports, S1-023 | ana dalda; DMC kapsam testi #625 (açık) | ana dalda | **çalışıyor, test açık** |
| İK (HR) | S1.3 HR | yok (yalnız test #657) | yok | **EKSİK** (V1 kapsamında yazmıyor — owner kararı gerekli) |
| Posta, Bekleyenler, işlem ağacı, Otel Extranet | S1.37–S1.40 | yok | yok | **EKSİK** (yeni şartname) |
| Charter / uçuş, Rebooking / RateRelay | S1.17, S1.13 | açık PR'lar | — | **V2** |

## 4. Gerçek eksikler (yazılmamış)

1. **DMC personel ve yetki yönetimi:** DMC kendi kullanıcısını açamıyor, departman / sayfa yetkisi veremiyor (S1.3, S1.30 §3-3). Sunucu + ekran.
2. **DMC şirket bilgileri ve banka hesapları** ekranı ve kaydı.
3. **Kontrat kontrolü ve non-refundable** (S1.41).
4. **Ek hizmetler ve servis tedarikçileri** (Operasyon).
5. **Paket ürün** satışının tamamı (S1.16).
6. **Yeni bölümler:** Posta (S1.37), sözleşme kuralları / Bekleyenler (S1.38), işlem ağacı (S1.39), Otel Extranet (S1.40), e-posta işlemleri (S2 A10), Juniper eksikleri (S4.16).
7. **İK:** S1.3'te var, V1 kapsam listesinde yok → owner kararı.

## 5. Şartname bölümlerinin test kapsamı (Test ID sayısı)

Sütunlar: bölümdeki ID sayısı · ana dalda testi olan · önizlemede testi olan · yalnız açık PR'da testi olan · hiçbir yerde testi olmayan.

| Bölüm | Başlık | ID | Ana dal | Önizleme | Açık PR | Yok |
|---|---|---|---|---|---|---|
| S1.1 | Üç panel ve görünürlük sınırları | 5 | 2 | 2 | 2 | 1 |
| S1.2 | Operatör departmanları ve menü | 9 | 3 | 5 | 5 | 1 |
| S1.3 | DMC paneli | 6 | 4 | 4 | 2 | 0 |
| S1.4 | Kredi zinciri ve rezervasyon onayı | 6 | 6 | 2 | 0 | 0 |
| S1.5 | DMC onboarding ve sözleşme yaşam döngüsü | 9 | 8 | 8 | 1 | 0 |
| S1.6 | Paket × modül matrisi | 7 | 4 | 5 | 3 | 0 |
| S1.7 | Demo düzeltmeleri ve destek modu | 5 | 3 | 3 | 2 | 0 |
| S1.8 | Değişmez ürün sahibi kuralları ve dil | 4 | 2 | 2 | 2 | 0 |
| S1.9 | Operasyon, uçuş ve finans ayrıntıları | 16 | 1 | 2 | 12 | 3 |
| S1.10 | Ticari oranlar ve ödeme koşulları | 4 | 2 | 2 | 2 | 0 |
| S1.11 | Ortak çalışma alanı ve müdahale yetkileri | 12 | 8 | 9 | 4 | 0 |
| S1.12 | Güvenlik, gizlilik ve üretim | 10 | 3 | 3 | 6 | 1 |
| S1.13 | Rebooking ve RateRelay (11 Kasım 2026 kesin kararları) | 9 | 0 | 0 | 7 | 2 |
| S1.14 | Sonraki faz ve teslim | 3 | 0 | 0 | 1 | 2 |
| S1.15 | Doğrulama ve teslim sınırı | 5 | 0 | 0 | 2 | 3 |
| S1.16 | Paketler arama motoru — 16 Kasım karar kaydı, 18 Kasım karar | 4 | 1 | 1 | 1 | 2 |
| S1.17 | Flight paketi — uçuş sözleşmesi, net fare, satış ve analiz ( | 10 | 0 | 0 | 4 | 6 |
| S1.18 | Yönetim asistanı (owner kararları, 16 Kasım 2026) | 4 | 3 | 3 | 1 | 0 |
| S1.19 | Giderler içinde AI maliyeti (owner kararları, 16 ve 18 Kasım | 4 | 0 | 0 | 4 | 0 |
| S1.20 | Kişisel AI asistanı (owner kararı, 18 Kasım 2026) | 10 | 0 | 0 | 8 | 2 |
| S1.21 | CRM — satış, hizmet ve ilişki yönetimi, sistem denetiminde ( | 11 | 6 | 6 | 5 | 0 |
| S1.22 | Menü güncellemesi ve AI paneli (owner kararı, 18 Kasım 2026) | 10 | 1 | 2 | 9 | 0 |
| S1.23 | Transfer sözleşmesi yükleme (owner kararı, 16 Kasım 2026; 18 | 4 | 0 | 0 | 4 | 0 |
| S1.24 | Arama kuralları (owner kararları, 16 Kasım 2026) | 6 | 3 | 3 | 3 | 0 |
| S1.24b | Misafir satışında acente kârı (owner kararı, 26 Kasım 2026) | 8 | 0 | 2 | 7 | 1 |
| S1.25 | Kurumsal site (owner kararları, 25–26 Kasım 2026) | 3 | 0 | 0 | 3 | 0 |
| S1.26 | Ürün sahipliği ve satışa açma (owner kararı, 26 Kasım 2026) | 10 | 8 | 9 | 2 | 0 |
| S1.27 | Transfer satışı ve transfer operasyon paneli — V1 (owner kar | 11 | 1 | 2 | 10 | 0 |
| S1.29 | Tur ürünü, tur satışı ve tur operasyonu — V1 (owner kararı,  | 13 | 1 | 1 | 12 | 0 |
| S1.28 | WhatsApp satış kanalı — DMC modülü, V2 (owner kararı, 27 Kas | 21 | 1 | 1 | 0 | 20 |
| S1.30 | Menü, departman, yetki ve arayüz kuralları (owner kararı, 27 | 35 | 3 | 9 | 9 | 23 |
| S1.31 | Otel etkinlik ekleri — özel gün, gala yemeği ve diğer organi | 4 | 0 | 0 | 2 | 2 |
| S1.32 | Otel arama sonuçları — otel bazında liste, oda seçenekleri o | 5 | 0 | 3 | 3 | 2 |
| S1.33 | Otel içeriği — otel ve oda fotoğrafları, adres ve iletişim ( | 5 | 1 | 1 | 3 | 1 |
| S1.34 | Sade ve yoğun ekran — ölçü standardı (owner kararı, 29 Kasım | 8 | 0 | 8 | 8 | 0 |
| S1.35 | Sözleşme yüklemede oda kapasitesi (owner kararı, 29 Kasım 20 | 2 | 0 | 0 | 2 | 0 |
| S1.36 | Kontrat Excel'leri olduğu gibi okunur — hiçbir şey atlanmaz, | 5 | 0 | 1 | 5 | 0 |
| S1.37 | Sistem içi e-posta (Posta) — departman ve kişisel kutular (o | 22 | 1 | 5 | 4 | 17 |
| S1.38 | Sözleşme hizmet kuralları — cevap süreleri, teyit, itiraz: o | 18 | 1 | 5 | 4 | 13 |
| S1.39 | İletişim ve işlem ağacı — misafir, acente / müşteri, DMC, op | 8 | 1 | 1 | 0 | 7 |
| S1.40 | Otel Extranet — otelin kendi paneli (owner kararı, 1 Aralık  | 17 | 1 | 5 | 5 | 11 |
| A1 | — DMC AI yetkilendirme, paket, kota, kademe ve fiyat | 10 | 1 | 1 | 0 | 9 |
| A2 | — Kullanım ölçümü, idempotent ledger, kota ve uyarılar | 11 | 0 | 0 | 0 | 11 |
| A3 | — Mevcut runtime üzerinde DMC'ye izole agent'lar ve onay kuy | 10 | 0 | 0 | 0 | 10 |
| A3a | — Operatör ATLAS'ı: bulup getirme ve kendi inisiyatifiyle iş | 13 | 7 | 8 | 3 | 3 |
| A3b | — AI yönetim hiyerarşisi ve departman yetki sınırı (owner ka | 10 | 1 | 1 | 0 | 9 |
| A10 | — E-postayla gelen otel bildirimleri: stop-sale, kontenjan,  | 21 | 1 | 1 | 0 | 20 |
| A4 | — Sağlayıcıdan bağımsız, ücretli Model Router | 16 | 4 | 0 | 3 | 9 |
| S4.4 | Test ID | 23 | 5 | 5 | 15 | 3 |
| S4.14 | Hotelbeds test bağlantısı (owner kararı, 20 Kasım 2026) | 6 | 6 | 6 | 0 | 0 |
| S4.15 | Sorgu sınırları — tedarikçi ve müşteri (owner kararı, 27 Kas | 7 | 3 | 3 | 0 | 4 |
| S4.16 | Juniper karşılaştırması — V1'e alınan eksikler (owner kararı | 1 | 0 | 0 | 0 | 1 |
## 6. ChatGPT'nin 10 sorusu

1. **Sıra doğru mu?** Büyük ölçüde evet. Fark: owner kararıyla (1 Aralık) önce **Ürün**; şirket / yetki altyapısı (ChatGPT Aşama 1) çoğunlukla var, eksik olan DMC personel yetkisi Ürün aşamasına eklenir. ChatGPT Aşama 2–3 = bizim Ürün aşaması.
2. **Şartnameyle çelişen / eksik:** §4. Ayrıca belgedeki "owner görmeden arayüz kapanmasın" kuralı, owner'ın 27 Kasım kararıyla (önizleme onayı birleştirme şartı değil) çelişir → owner kararı.
3. **Gerçekten tamamlanan:** rezervasyon / arama / voucher / proforma, alt acenteler ve markup, kredi zinciri ve onaylar, CRM, raporlar, ürün sahipliği ve yetki kapıları, DMC onboarding, Hotelbeds test bağlantısı (§3 "çalışıyor").
4. **Sunucusu hazır, ekranı eksik:** envanter / stop-sale / SPO, satışa açma, kullanıcı listesi (DMC), sorgu sınırları; ekranlar arayüz zincirinde bekliyor.
5. **Demo / prototip:** önizlemedeki transfer ve tur ekranları staging'de sunucusuz (API'leri açık PR'da); `soon-*` menü öğeleri; Charter.
6. **Transfer, tur, paket, şirket:** transfer ve tur sunucuda yazıldı, birleşmedi; paket kısmi; şirket yönetimi DMC tarafında kısmi (personel, banka yok).
7. **Modül bazlı yetki:** var (paket × modül matrisi, `/api/dmc/permissions`, menü süzme). Operatörün DMC'ye paket ve hizmet ataması #902'de açık.
8. **Mevcut işleri koruyarak sıra:** §7.
9. **ChatGPT'nin arayüz görevleri:** arayüz tek zincir halinde ilerliyor; üçüncü bir işçi aynı zincirde çakışma yaratır. ChatGPT'nin en yüksek katkısı: (a) açık sunucu PR'larının doğrulaması (VERIFY) ve ikinci birleştirici olarak kuyruğu eritmek; (b) önizlemede ekranları şartname ID'lerine göre kodsuz kontrol etmek. Zincirden bağımsız yeni bir ekran (ör. DMC personel yetkileri) owner isterse ChatGPT'ye verilebilir.
10. **Teknik liderin görevleri:** şartname, inceleme (ACCEPTED / REJECTED), birleştirme sırası, kod haritaları, bu envanterin güncel tutulması. Teknik lider ürün kodu yazmaz.

## 7. Önerilen sıra (Ürün aşamasının içinde, DMC odaklı)

1. **Birleştirme dalgaları (yeni iş açmadan önce):** her dalga tek tek, BASE GREEN ile.
   - Dalga A — arayüz zincirinin altı (#959 → … → S1.30 menüsü #1550): DMC menüsünü ve envanter ekranlarını ana dala getirir.
   - Dalga B — Ürün: #1590 → #1581 / #1594 → #1542 → #1203.
   - Dalga C — Transfer hattı (#369 → #933 → #1011 → #1019 → #1020 → #1058 → #1128 → #1148) ve UI #1059 / #1116.
   - Dalga D — Tur hattı (#1221 → #1241 → #1273) ve UI #1206 / #1317 / #1324.
   - Dalga E — Finans (#913 → #772 → #1093) ve UI #1140; AI paketi #1230 → UI #1200.
2. **Yeni işler (§4) Ürün aşamasına:** DMC personel ve yetkileri → S1.41 sağlık kontrolü ve non-ref → kontrat görünümü ve onaylı yükleme → satışa açma ekranı (#1119'u bitirmek) → DMC şirket / banka.
3. **Her modülün bitiş şartı** (ChatGPT §4 ile aynı): migration, API, yetki ve izolasyon testi, ekran ve gerçek API bağlantısı, testler, staging, owner'ın önizlemede kontrolü.
