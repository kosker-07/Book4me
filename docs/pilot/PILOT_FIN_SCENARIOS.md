# PILOT-FIN — Finans pilot senaryoları S48–S60 (S1.9, S1.11, S1.2b / S1-019, S1-102, S1-104..109, S1-115..117)

Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26). Yalnız doküman: kod yok, spec
düzenlemesi yok, migration yok. Kardeş dokümanlar: `docs/pilot/PILOT_TRF_SCENARIOS.md` (PR #945, aynı
satır biçimi), `docs/pilot/PILOT_OWN_SCENARIOS.md` (PR #955) ve `docs/analysis/PILOT-CRM-SCENARIOS.md`
(PR #870).

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md`
- §S1.9 Operasyon, uçuş ve finans ayrıntıları — başlık satır **126**. Finans ID bloğu satır **134**: `S1-102` ödeme planı, `S1-104..107`
  tahsilat/ödeme defteri, `S1-108` hesap ekstresi, `S1-109` ekstre PDF, `S1-115..117` dışa aktarma.
- §S1.11 Ortak çalışma alanı ve müdahale yetkileri — başlık satır **153**, ID listeleri satır **157** (`S1-110..114`) ve satır **160** (`S1-115..117` dışa aktarma).
- Ticari duyurular — `S1-019`, spec satır **58** ("Test ID (duyuru)"): duyuru yalnız hedef kitleye
  görünür, okundu bilgisi tutulur, DMC yalnız kendi alt acentelerine gönderir. Ayrı bir "S1.2b"
  bölümü yoktur; kural §S1.2 duyuru satırında durur.

**Spec-ID notu (doğrulama).** Bu görevde verilen üç aralık da bölüm başlıklarıyla uyuşuyor
(`S1.9` → `S1-104..107`, `S1-108/109`, `S1-102`; `S1.11` → `S1-115..117`; `S1-019` → satır 58).
Doküman yeni ID önermiyor. **Bir kayma var, onu gizlemiyorum:** `feature/fin-pay-1-collections`
dalındaki testler `S1-105b` adını "yanlış ödeme ters kayıtla düzeltilir" için kullanıyor, oysa spec
satır 134'te değiştirilemezlik/ters kayıt **S1-106**, kapsam + eşik **S1-107**. Aşağıda spec satırı
esas alındı, test eşlemesi iki adla (spec ID + dal test adı) verildi; düzeltme dalın işi, bu dokümanın değil.

**Bugünkü durum (26 Kasım 2026, 10:20 UTC).** Finans V1'in hiçbir parçası base'de yok:

| İş | Issue | Dal | PR | Base'de |
| --- | --- | --- | --- | --- |
| FIN-PAY-1 tahsilat/ödeme | #880 | `feature/fin-pay-1-collections` @ `87c263d` | **#913** (açık) | yok |
| FIN-STMT-1 ekstre | #885 | `feature/fin-stmt-1-statement` @ `70f7e09` | **yok** (yalnız dal) | yok |
| REP-EXPORT-1 dışa aktarma | #888 | `feature/rep-export-1` @ `43594cb` | **#920** (açık) | yalnız `sales.csv` |
| ANN-1 duyurular | #886 | `feature/ann-1-announcements` @ `7c7b4f5` | **#901** (açık) | yok |
| PAYSCHED-1/2 ödeme planı | #765 / #766 | yok | yok | yalnız kullanılmayan yardımcı |

Base'de bugün ne var: iki okuma ucu, `GET /api/finance/ledger` (`server/finance-routes.ts:33`) ve
`GET /api/finance/balances` (`:53`), ikisi de `managers` = `system_admin` + `back_office` +
`master_agency` (`server/admin-routes.ts:19`); bir CSV indirme, `GET /api/reports/sales.csv`
(`server/report-routes.ts:81`). Başka finans ucu, ekstre, duyuru, ödeme planı ve dışa aktarma katmanı yok
(`grep -c "finance/payments" server/*.ts` = 0, `grep -rc announcement server/*.ts web/*.js` = 0).
Yani S48–S60 bugün koşulursa dürüst sonuç çoğunlukla **BLOCKED-NOT-BUILT**, **FAIL** değil. Tek istisna
S57/S58: `sales.csv` gerçekten var, o iki senaryo bugün **PARTIAL** ve kısmen PASS ölçer.

## 1. Koşuya başlamadan — altı önkoşul

1. **Dört PR birleşsin.** #913 (ödeme), #901 (duyuru), #920 (dışa aktarma) açık; #885'in PR'ı hiç yok.
   Birleşmeyen bir parçanın senaryosu BLOCKED yazılır, "test edildi" denmez.
2. **Migration sırası.** Ödeme dalı `143_finance_payments.sql` + `150_payment_rejected_state.sql`,
   duyuru dalı `142_announcements.sql` taşır. PaySCHED-2 (#766) numarayı **138** olarak rezerve etmiş
   görünüyor; base'de en yüksek numara `112_ai_budget_caps.sql`. Numara çakışması çıkarsa pilot durur,
   birleştiren taraf çözer (worker çözmez).
3. **`platform_settings.payout_approval_threshold_eur`.** Varsayılan **1000 EUR**
   (`143_finance_payments.sql:14`). S52'nin eşik adımı bu değere bağlı; pilotta değiştirilecekse
   *sadece* pilot penceresinde ve kayda geçerek değiştirilir.
4. **Pilot hesapları.** `PILOT_DATA_V1.md` §5.7 (PR #755) yedi giriş verir; bu senaryolar altısını
   kullanır. Veri setinde **operatörün açtığı alt acente yok**; S60 onu kendi adımında açar.
5. **Bakiye tohumu.** Tahsilat senaryoları açık bakiyeye yazar. Bakiyesi olmayan bir çiftle koşmak
   `409 PAYMENT_EXCEEDS_BALANCE` verir ve senaryo yanlış yere "FAIL" yazılır. Önce
   `GET /api/finance/balances` ile borç/credit satırını oku, tutarı ona göre seç.
6. **Postgres ve `CI=true`.** Entegrasyon testleri `DATABASE_URL` ister. `CI=true` olmadan FX önbelleği
   (60 s, `server/fx.ts:33`) ikinci koşuda farklı sonuç üretir; eşik hesabı EUR'ya çeviriye bağlı.

## 2. Roller

| Etiket | Giriş (PILOT_DATA §5.7) | Rol | Bu senaryolardaki işi |
| --- | --- | --- | --- |
| OP | `pilot.ops@demo.bed4book.test` | `back_office` | operatör defteri, tahsilat, ekstre indirme, dışa aktarma, duyuru |
| ADM | `pilot.operator@demo.bed4book.test` | `system_admin` | **eşik üstü ödeme onayı** (başka rol 403 alır), eski duyuru, migration |
| DMCA | `admin@aegean.demo.bed4book.test` | `master_agency` | kendi defteri, alt acentesinden tahsilat, kendi ekstresi, alt acenteye duyuru |
| DMCL | `admin@levant.demo.bed4book.test` | `master_agency` | yabancı defter; DMCA kaydı 404 |
| A1 | `a1@aegean.demo.bed4book.test` | `sub_agency` | borçlu alıcı; kendi ekstresini görür, DMCA defterini yalnız kendi satırıyla |
| L1 | `l1@levant.demo.bed4book.test` | `sub_agency` | DMCL'in alıcısı; DMCA verisini göremez |

İki rol ayrımı kritik: **ödeme onayı `system_admin`'dir** (`feature/fin-pay-1-collections`
`server/finance-routes.ts:204`, başka rol `403 FORBIDDEN`). Yani "DMC kendi ödemesini onaylar"
beklentisi yanlıştır; DMCA'ya eşik üstü ödeme *oluşturur*, onayı ADM verir.

## 3. Senaryo dizini

| # | Alan | Rol | Spec ID | Bugün | ID'li otomatik test | Base'de |
| --- | --- | --- | --- | --- | --- | --- |
| S48 | DMC kendi alt acentesinden tahsil eder, alacak kapanır | DMCA, A1 | S1-104 | BLOCKED-NOT-BUILT | #913 `finance-payments...` S1-104a | yok |
| S49 | Operatör alıcı DMC'den tahsil eder, satıcı DMC'ye öder | OP, DMCA, DMCL | S1-104 | BLOCKED-NOT-BUILT | #913 S1-104b | yok |
| S50 | Bakiye üstü reddedilir; ön ödeme kredi olarak kabul | DMCA, A1 | S1-105 | BLOCKED-NOT-BUILT | #913 S1-105a | yok |
| S51 | Yanlış ödeme ters kayıtla düzeltilir, iki kez ters çevrilemez | DMCA, ADM | S1-106 | BLOCKED-NOT-BUILT | #913 S1-105b (ad kayması) | yok |
| S52 | Yabancı defter/alıcı 404; eşik üstü ödeme owner onayı bekler | DMCA, DMCL, ADM, L1 | S1-107 | BLOCKED-NOT-BUILT | #913 S1-106, S1-107 | okuma tarafı PARTIAL |
| S53 | Ekstre toplamları defterle ve yürüyen bakiyeyle aynı | DMCA, A1 | S1-108 | BLOCKED-NOT-BUILT | #885 `finance-statement...` | yok |
| S54 | Ekstre kapsamı: kendi / alt acente / yabancı 404 | DMCA, A1, DMCL | S1-109 | BLOCKED-NOT-BUILT | #885 (kapsam testi) | 404 kuralı PARTIAL |
| S55 | Ekstre PDF/CSV JSON ile aynı, indirme denetim kaydı yazar | DMCA, A1 | S1-109 | BLOCKED-NOT-BUILT | #885 PDF/CSV testi | yok |
| S56 | Ödeme planı: çıkıştan iki hafta sonraki ilk cuma | OP, DMCA | S1-102 | BLOCKED-NOT-BUILT | yok (#765/#766) | ölü yardımcı |
| S57 | Rapor ve liste indirmeleri ekrandaki satırları verir | OP, DMCA | S1-115 | PARTIAL | #920 `export...` S1-115a-f | yalnız `sales.csv` |
| S58 | Dışa aktarımda sızıntı yok: maske, net/marj kolonu, yabancı satır | OP, DMCA, DMCL | S1-116 | PARTIAL | #920 S1-116a-c | kolon tarafı PASS |
| S59 | Yetkisiz rol dosya üretilmeden reddedilir; her indirme denetlenir | OP, A1 | S1-117 | BLOCKED-NOT-BUILT | #920 S1-117a-c | yok |
| S60 | Duyuru hedef kitle kesinliği, okundu bilgisi, arşiv, dil | DMCA, A1, L1, OP | S1-019 | BLOCKED-NOT-BUILT | #901 `announcements...` | yok |

On üç senaryo on bir ID'yi kapsar: S48–S49 → S1-104, S50 → S1-105, S51 → S1-106, S52 → S1-107,
S53 → S1-108, S54–S55 → S1-109, S56 → S1-102, S57 → S1-115, S58 → S1-116, S59 → S1-117, S60 → S1-019.

## 4. Senaryolar (TR)

### S48 — DMC kendi alt acentesinden tahsil eder, alacak kapanır
- **Amaç:** S1.9 satır 134, S1-104. DMC defterinde (book = DMCA) A1'in borcu nakit tahsilatıyla düşer.
- **Başlangıç:** DMCA defterinde A1'in açık bakiyesi > 0 (`GET /api/finance/balances` ile oku).
- **Adımlar:**
  1. DMCA: `POST /api/finance/payments` gövde `{ partyId: <A1>, direction: "in", amount: 100, currency: "EUR", method: "transfer", reference: "PILOT-S48" }` (#913 `finance-routes.ts:153`).
  2. Aynı çağrıyı `book` parametresi olmadan yap — DMC kendi defterine yazar; `book` başka bir değer isterse `404 NOT_FOUND` (`:90`, "no cross-book writes").
  3. `GET /api/finance/payments` (`:279`) ile kaydı `state: "posted"` olarak doğrula.
  4. `GET /api/finance/ledger` ve `GET /api/finance/balances` tekrar oku.
- **Beklenen:** Defterde bir `kind: "payment"` kaydı ve iki satır: `party_kind: "cash"` borç, A1 alacak (`143_finance_payments.sql:61-67` `kind`/`party_kind` CHECK genişlemesi). A1'in bakiyesi tam 100 azalır; toplam borç = toplam alacak.
- **Bugün:** BLOCKED-NOT-BUILT. Base'de `/api/finance/payments` yok; yalnız okuma uçları var.
- **Test:** #913 `tests/server/finance-payments.integration.test.ts:84` (S1-104a).

### S49 — Operatör alıcı DMC'den tahsil eder, satıcı DMC'ye öder
- **Amaç:** S1-104. Pazaryeri satışında operatör defteri zinciri kapatır, marj BED4BOOK'ta kalır.
- **Başlangıç:** Onaylanmış ve deftere düşmüş bir pazaryeri rezervasyonu (DMCA satıcı, DMCL alıcı). Defter kaydı rezervasyon onayında atılır (`050_finance_ledger.sql` başlık, satır 1-13).
- **Adımlar:**
  1. OP: alıcı DMC'den tahsilat — `POST /api/finance/payments` `{ partyId: <DMCL>, direction: "in", amount: <satış tutarı> }`.
  2. OP: satıcı DMC'ye ödeme — `POST /api/finance/payments` `{ partyId: <DMCA>, direction: "out", amount: <net> }`.
  3. `GET /api/finance/balances` operatör defterinde (`book` boş) her iki tarafı oku.
  4. `GET /api/finance/ledger` satırlarında `party_kind: "platform_revenue"` kalemini doğrula.
- **Beklenen:** Alıcı borcu kapanır, satıcıya net ödenir, fark `platform_revenue` satırı olarak durur; iki ödeme de `posted`. Nakit satırı iki kayıtta zıt yönde görünür.
- **Bugün:** BLOCKED-NOT-BUILT (aynı sebep).
- **Test:** #913 `:101` (S1-104b).

### S50 — Bakiye üstü ödeme reddedilir, ön ödeme kredi olarak kabul edilir
- **Amaç:** S1-105. Fazla tahsilat engellenir; "prepayment" bilinçli istisnadır.
- **Adımlar:**
  1. DMCA: A1'in açık bakiyesinden **1 EUR fazla** tahsilat dene → `409 PAYMENT_EXCEEDS_BALANCE` (`finance-routes.ts:171`).
  2. Aynı tutarı `prepayment: true` ile gönder → kabul, `state: "posted"`.
  3. `GET /api/finance/balances` ile A1'in bakiyesinin **negatife** (kredi) döndüğünü doğrula.
  4. İki eşzamanlı tahsilatla aynı bakiyeyi iki kez kapatmayı dene (kilit testi, elle koşulmaz; otomatikte var).
- **Beklenen:** Adım 1 reddedilir ve defter değişmez; adım 2 posted olur ve kredi bakiyesi görünür. Hiçbir durumda tek bakiyeden iki kez tahsilat olmaz.
- **Bugün:** BLOCKED-NOT-BUILT.
- **Test:** #913 `:117` (S1-105a), eşzamanlılık `:180` (S1-105c), para birimi hassasiyeti `:204` (S1-105e).

### S51 — Yanlış ödeme ters kayıtla düzeltilir; kayıt silinemez
- **Amaç:** S1-106 (spec satır 134). Defter satırı güncellenmez/silinmez (`050_finance_ledger.sql:11`), düzeltme ters kayıttır.
- **Adımlar:**
  1. S48'deki ödemeyi bilerek yanlış tutarla tekrarla.
  2. DMCA: `POST /api/finance/payments/:id/reverse` (`finance-routes.ts:250`).
  3. Aynı kaydı ikinci kez ters çevirmeyi dene → reddedilir (tek ters kayıt indeksi).
  4. `PATCH`/`DELETE /api/finance/payments/:id` dene → uç yok, `404`.
  5. Defteri oku: orijinal `kind: "payment"`, düzeltme `kind: "reversal"` ve `reverses_id` dolu.
- **Beklenen:** Net bakiye sıfıra döner; hiçbir satır güncellenmemiş veya silinmemiş; ikinci ters kayıt `409`/`404` ile durur. DMC, **operatör defterindeki** bir ödemeyi ters çeviremez (`:218`, S1-106b).
- **Bugün:** BLOCKED-NOT-BUILT.
- **Test:** #913 `:130` — dalda **S1-105b** adıyla, spec'te S1-106.

### S52 — Yabancı defter 404; eşik üstü ödeme owner onayı bekler
- **Amaç:** S1-107. Kapsam dışı kayıt "yok" gibi cevaplanır; eşik üstü para onaysız hareket etmez.
- **Adımlar:**
  1. DMCL: DMCA defterini `GET /api/finance/ledger?book=<DMCA>` ile okumayı dene → `404 NOT_FOUND` (base'de de böyle, `finance-routes.ts:18-24`).
  2. DMCA: L1'i kendi defterine taraf olarak eklemeyi dene → `404 NOT_FOUND` (`:96`, yabancı taraf).
  3. OP: eşiğin **üstünde** bir `direction: "out"` ödemesi oluştur (`amount` > `payout_approval_threshold_eur`, varsayılan 1000).
  4. Yanıt `state: "pending_approval"` olmalı; `GET /api/finance/balances` ile **para hareket etmediğini** doğrula.
  5. DMCA olarak `POST /api/finance/payments/:id/approve` dene → `403 FORBIDDEN` (`:205`).
  6. ADM (`system_admin`) ile onayla → `200`; iki defterde tek kayıt oluşur. Aynı kaydı ikinci kez onayla → `409 NOT_PENDING_APPROVAL`.
- **Beklenen:** 1-2 kapsam sızıntısı yok, 4'te para durur, 5 yetkisiz reddedilir, 6'da tek hareket. Kur yoksa tutar "eşik üstü" sayılır (`:108`, `:176`) — bu bilinçli, FAIL değil.
- **Bugün:** BLOCKED-NOT-BUILT; okuma tarafındaki 404 kuralı base'de **PARTIAL** olarak PASS.
- **Test:** #913 `:145` (S1-106), `:162` (S1-107), eşzamanlı onay `:228` (S1-107b), `:241` (S1-107d).

### S53 — Ekstre toplamları defterle ve yürüyen bakiyeyle aynı
- **Amaç:** S1-108. Ekstre bağımsız bir hesap değil, defterin okunabilir hâlidir.
- **Adımlar:**
  1. DMCA: `GET /api/finance/statement?book=own&party=<A1>&from=<ay başı>&to=<bugün>` (#885 `finance-routes.ts:147`).
  2. Aynı aralıkta `GET /api/finance/ledger` ve `GET /api/finance/balances` oku.
  3. Ekstredeki açılış + hareketler = kapanış bakiyesini elle doğrula; satır toplamı defter satır toplamına eşit mi bak.
- **Beklenen:** Hareket sayısı, borç/alacak toplamı ve kapanış bakiyesi üç uçta aynı. Para birimi karışırsa ekstre **para birimi başına** ayrı blok verir, tek toplam uydurmaz.
- **Bugün:** BLOCKED-NOT-BUILT — dal var (`70f7e09`), PR yok.
- **Test:** #885 `tests/server/finance-statement.integration.test.ts` (dalda; base'de dosya yok).

### S54 — Ekstre kapsamı: kendi, alt acente, yabancı
- **Amaç:** S1-109 (kapsam yarısı). Ekstre, defter kapsamından daha geniş olamaz.
- **Adımlar:**
  1. DMCA: kendi alt acentesi A1'in ekstresini `party=<A1>` ile al → görünür.
  2. DMCL: `party=<A1>` veya `book=<DMCA>` ile al → `404 NOT_FOUND`.
  3. A1 (`sub_agency`): yalnız kendi ekstresi; `book` verirse yalnız `own`, `party` verirse yalnız kendi id'si kabul (`:138-145` dalda). Başka değer → `404`.
  4. L1: DMCA ekstresi → `404`.
- **Beklenen:** Alt acente üst defteri yalnız **kendi satırıyla** görür; yabancı DMC'ye "yetkisiz" değil **"yok"** denir (tenant-404 kuralı). `403` sızıntı sayılır.
- **Bugün:** BLOCKED-NOT-BUILT; aynı tenant-404 mantığı `ledger` ucunda base'de **PARTIAL** çalışıyor.
- **Test:** #885 dalı (kapsam testi); base'de karşılığı yok.

### S55 — Ekstre PDF/CSV indirmesi JSON ile aynı, indirme denetlenir
- **Amaç:** S1-109 (belge yarısı). İndirilen dosya ekrandaki ekstrenin aynısıdır ve iz bırakır.
- **Adımlar:**
  1. S53'teki ekstreyi `&format=csv` ile indir (`finance-routes.ts:147-165` dalda).
  2. Aynı sorguyu `&format=pdf` ile indir; PDF açılır, Türkçe karakterler bozulmaz (`server/statement.ts:67` pdfkit).
  3. `&format=xlsx` dene → `400 INVALID_FORMAT` (ekstrede yalnız csv/pdf).
  4. Birden çok para birimi dönen sorguda `format` ver → `404 NOT_FOUND` (tek ekstre seçilemez).
  5. `GET /api/admin/audit` ile `finance.statement_downloaded` kaydını ve `format` alanını doğrula.
- **Beklenen:** CSV/PDF satırları JSON ile birebir; indirme başına bir denetim satırı; bilinmeyen format sessizce CSV olmaz.
- **Bugün:** BLOCKED-NOT-BUILT (dal var, PR yok).
- **Test:** #885 `finance-statement.integration.test.ts` (indirme + denetim satırı).

### S56 — Ödeme planı: çıkıştan iki hafta sonraki ilk cuma
- **Amaç:** S1-102. DMC'ye ödeme tarihi satış anında belirlenir ve ekranda görünür.
- **Adımlar:**
  1. Onaylanmış bir rezervasyonun detayını aç; cari/ödeme planı alanını ara.
  2. Beklenen kural: `firstFridayTwoWeeksAfter(check_out)` — çıkıştan **14 gün sonraki ilk cuma** (`server/payment-schedule.ts:16`).
  3. Sözleşme bazlı sapma varsa (PAYSCHED-2, migration **138**) o tarihin kazandığını doğrula (#766).
  4. Tarihi `GET /api/agency/bookings/:id` (SA, `server/app.ts:1100`) veya `GET /api/backoffice/bookings/:id`
     (OP, `:1160`) yanıtında ve ekstre/rapor satırında ara.
- **Beklenen:** Rezervasyonda hesaplanmış ödeme tarihi görünür; sözleşme sapması varsa o tarih geçerlidir.
- **Bugün:** BLOCKED-NOT-BUILT. `payment-schedule.ts:16` fonksiyonu base'de **hiçbir yerden çağrılmıyor** (`grep -rn "payment-schedule" server/*.ts` yalnız dosyanın kendisini bulur), uç yok, dal yok. Ekranda tarih arayan pilot "yok" sonucunu **FAIL değil BLOCKED** yazar.
- **Test:** yok (#765 PAYSCHED-1, #766 PAYSCHED-2 kuyrukta).

### S57 — Rapor ve liste indirmeleri ekrandaki satırları verir
- **Amaç:** S1-115. İndirme, ekranın filtrelenmiş hâlidir; ayrı bir hesap değildir.
- **Adımlar:**
  1. OP: `GET /api/reports/sales` sayfalı listeyi al, sonra `?format=csv` ve `?format=xlsx` indir (#920 `server/export.ts`).
  2. Aynı filtre setiyle satır sayısını ve toplamı karşılaştır.
  3. Aynı deneyi `GET /api/finance/ledger`, `GET /api/finance/balances`, `GET /api/dmc/subagencies`, `GET /api/admin/query-log`, CRM fırsat listesi için tekrarla (`?format=` altı uca bağlı).
  4. `?format=pdf` yalnız raporlarda çalışır; defterde `400 INVALID_EXPORT_FORMAT` beklenir.
- **Beklenen:** CSV/XLSX satır kümesi JSON ile aynı (filtre, sıra, kapsam); PDF raporlarda tablo olarak açılır. 5000 satır üstü `413 EXPORT_TOO_LARGE`.
- **Bugün:** PARTIAL. Base'de yalnız `GET /api/reports/sales.csv` var (`server/report-routes.ts:81`), xlsx/pdf ve diğer uçlar #920'de.
- **Test:** #920 `tests/server/export.integration.test.ts:117-186` (S1-115a-f).

### S58 — Dışa aktarımda sızıntı yok: maske, net/marj, yabancı satır
- **Amaç:** S1-116. Dosya, ekranın maskelediğini açığa çıkarmaz.
- **Adımlar:**
  1. DMCA: satış raporunu CSV indir; yabancı alıcı/satıcı **adı** dosyada geçiyor mu bak.
  2. Rezervasyon listesi indirmesinde ekrandaki maskeli acente adının aynısı mı doğrula.
  3. Başlık satırını oku: `net`, `margin`, `platform_fee` kolonu **olmamalı** (`export.ts` kolon listeleri).
  4. DMCL ile aynı indirmeyi dene; DMCA satırı dosyada olmamalı.
- **Beklenen:** Maske korunur, marj kolonu yoktur, kapsam dışı satır yoktur. Bugün base'de `sales.csv` kolonlarında net/marj yok (`report-routes.ts:83`) — yani **S1-116c bugün de PASS**; maskeleme ve kapsam #920 + #469 ile gelir.
- **Bugün:** PARTIAL. Maskeleme base'de yok (`grep -rln mask server/` = 0); #469 (`feature/sec1-field-masking`) hâlâ **CONFLICTING**.
- **Test:** #920 `:196` (S1-116a), `:207` (S1-116b), `:216` (S1-116c).

### S59 — Yetkisiz rol dosya üretilmeden reddedilir; her indirme denetlenir
- **Amaç:** S1-117. Dışa aktarma bir yetkidir ve iz bırakır.
- **Adımlar:**
  1. A1 (`sub_agency`): satış raporu indirmeyi dene → `403` (uç `supportManagers`, `server/report-routes.ts:81`; `managers` listesi `server/admin-routes.ts:19`).
  2. `?format=nonsense` dene → `400 INVALID_EXPORT_FORMAT`, sessiz CSV yok (`export.ts:20`).
  3. Yetkili bir indirme yap, sonra `GET /api/admin/audit` içinde **tek** `export.downloaded` satırı ve `format` alanını doğrula.
- **Beklenen:** Reddedilen istek dosya üretmez ve denetim satırı yazmaz; başarılı indirme tam bir satır yazar (çift satır yok).
- **Bugün:** BLOCKED-NOT-BUILT. Base'de `sales.csv` var ama indirme denetimi yazmıyor (`report-routes.ts:81-87` içinde `audit` çağrısı yok) — bu **küçük ama gerçek** bir S1-117 boşluğu.
- **Test:** #920 `:226` (S1-117a), `:234` (S1-117b), `:245` (S1-117c).

### S60 — Duyuru hedef kitle kesinliği, okundu bilgisi, arşiv, dil
- **Amaç:** S1-019 (§S1.2b). Duyuru hedefini aşmaz; alıcı okundu bırakır, kendi dilinde okur.
- **Adımlar:**
  1. DMCA: `POST /api/announcements` gövde `{ audience_type: "dmc_subs", audience_dmc_id: <DMCA>, title/body: dört dilde en az biri }` → kabul (#901 `announcement-routes.ts:128`).
  2. A1: `GET /api/announcements` → duyuru görünür; L1 → görünmez.
  3. DMCA: `audience_type` = `all_dmc` veya `agency_list` (kendi alt acentesi olmayan) → `403 AUDIENCE_OUTSIDE_SCOPE` (`:158-166`).
  4. A1: `POST /api/announcements/:id/read` → `GET` yanıtında `readAt` dolu (`:254`).
  5. DMCA: `POST /api/announcements/:id/archive` → A1 listesinden düşer (`:269`).
  6. A1 dilini RU yap, duyuruyu tekrar aç: gövde RU alanından gelir, yoksa EN'e düşer.
- **Beklenen:** `dmc_subs` yalnız o DMC'nin alt acentelerine gider; alt acente `all_dmc` duyurusunu **görmez** (kalıtım yok, `:73-77`); okundu kişi başıdır; arşiv canlılığı kapatır (`:24`). Duyuru metni dört dilde saklanır (`142_announcements.sql:29-30`) ama İngilizcesi boş bir duyuru da geçerlidir — bu FAIL değil.
- **Bugün:** BLOCKED-NOT-BUILT. Base'de duyuru kodu yok (`grep -rc announcement server/*.ts web/*.js` = 0).
- **Test:** #901 `tests/server/announcements.integration.test.ts`.

## 5. Kanıt tablosu (iddia → kod → test)

| ID | İddia | Base kod | Dal / PR | Test | Bugün |
| --- | --- | --- | --- | --- | --- |
| S1-104 | Tahsilat bakiyeyi düşürür, defter dengeli kalır | yok | #913 `finance-routes.ts:153` | `finance-payments...:84,101` | BLOCKED |
| S1-105 | Bakiye üstü reddedilir, ön ödeme kredi olur | yok | #913 `:171` | `:117,180,204` | BLOCKED |
| S1-106 | Kayıt değişmez, ters kayıtla düzelir | `050_finance_ledger.sql:11` (kural) | #913 `:250` | `:130` (ad: S1-105b) | BLOCKED |
| S1-107 | Kapsam dışı 404, eşik üstü owner onayı | `finance-routes.ts:18-24` (okuma) | #913 `:174-187`, `:204` | `:145,162,228,241` | BLOCKED / PARTIAL |
| S1-108 | Ekstre = defter görünümü | yok | #885 @ `70f7e09` (PR yok) | `finance-statement...` | BLOCKED |
| S1-109 | Ekstre kapsamı + PDF/CSV + denetim | yok | #885 `:147` | aynı dosya | BLOCKED |
| S1-102 | Çıkış + 14 gün, ilk cuma | `payment-schedule.ts:16` (çağrısız) | yok (#765/#766) | yok | BLOCKED |
| S1-115 | İndirme = ekran satırları | `report-routes.ts:81` (yalnız CSV) | #920 `export.ts` | `export...:117-186` | PARTIAL |
| S1-116 | Maske korunur, marj kolonu yok | `report-routes.ts:83` (kolonlar) | #920 (+#469 mask) | `:196,207,216` | PARTIAL |
| S1-117 | Yetki + `export.downloaded` denetimi | yok (CSV denetimsiz) | #920 `export.ts:182` | `:226,234,245` | BLOCKED |
| S1-019 | Duyuru hedef kesinliği, okundu, arşiv, dil | yok | #901 `announcement-routes.ts` | `announcements...` | BLOCKED |

## 6. Bloke sırası — hangi iş önce birleşmeli

1. **#913 FIN-PAY-1 (S48–S52).** Ödeme olmadan ekstre ve bakiye hikâyesi boş kalır. Dal migration
   `143` + `150` taşır; numaraları birleşme anında doğrulanmalı.
2. **#885 FIN-STMT-1 (S53–S55).** PR'ı yok. PR açılmadan bu üç senaryo pilot kapsamına alınmaz.
3. **#765 / #766 PAYSCHED (S56).** Dal yok; S1-102 bu hâliyle pilot blokeridir.
4. **#920 REP-EXPORT-1 (S57–S59).** #469 maskeleme PR'ı CONFLICTING olduğu için S58 tam yeşile
   dönmez; S1-116a/b yalnız maskeleme birleşince PASS olur.
5. **#901 ANN-1 (S60).** Bağımsız; duyuru tek başına birleşebilir.

## 7. Koşu listesi ve kayıt biçimi

1. Her senaryo için: başlangıç bakiyesini/fixture'ı yaz, adımları sırayla uygula, her adımın HTTP
   kodunu ve `{ error }` gövdesini kaydet.
2. Sonuç etiketleri: `PASS` (beklenen davranış gözlendi), `FAIL` (davranış var, yanlış), `BLOCKED-AUTH`
   (hesap/dil yok), `BLOCKED-NOT-BUILT` (uç/kolon yok), `BLOCKED-DATA` (fixture eksik).
3. `BLOCKED-NOT-BUILT` yazarken **kanıt** zorunlu: `grep` çıktısı ya da `404` yanıtı. "Uç yok" demek
   için adı verilir.
4. Bir senaryo para hareketi yarattıysa geri alınmaz: defter değişmez bir kayıttır (`050_finance_ledger.sql:11`).
   Pilot için ayrı bir veritabanı kullan, ters kayıtla temizle.
5. S52'de eşiği değiştirdiysen koşu sonunda `1000` EUR'ya döndür ve bunu rapora yaz.

## 8. English reference (condensed)

Purpose: run the finance pilot scenarios S48–S60 on staging and record honest results. Base
`93b06085` has only `GET /api/finance/ledger`, `GET /api/finance/balances` and
`GET /api/reports/sales.csv`. Everything else in this document depends on open work: #913 payments,
#885 statements (branch only, no PR), #920 export layer, #901 announcements, and #765/#766 for the
payment schedule. Result legend: PASS, FAIL, BLOCKED-AUTH, BLOCKED-NOT-BUILT, BLOCKED-DATA.

Scenario map: S48/S49 (S1-104 collection chain), S50 (S1-105 balance and prepayment), S51 (S1-106
immutability and reversal), S52 (S1-107 tenant 404 and the payout threshold, approved by
`system_admin` only), S53/S54/S55 (S1-108/S1-109 statement totals, scope and PDF/CSV download),
S56 (S1-102 first Friday two weeks after check-out; helper `firstFridayTwoWeeksAfter` has no caller
today), S57/S58/S59 (S1-115/S1-116/S1-117 export parity, no leakage, rights and audit),
S60 (S1-019 announcement targeting, read receipt, archive, language).

Two facts a reader must not misread: (1) an over-threshold payout is approved by `system_admin`, not
by the paying DMC; (2) an export above 5000 rows is `413 EXPORT_TOO_LARGE`, not a truncated file.
A cross-book or foreign-agency request answers `404 NOT_FOUND`, never `403`.

## 9. Notlar ve açık noktalar

- **Test adı kayması.** #913 dalı `S1-105b` adını ters kayıt için kullanıyor; spec satır 134 bu
  davranışı S1-106 sayıyor. Dal birleşmeden ad düzeltilirse pilot tablosu daha kolay okunur; bu
  doküman iki adı da veriyor.
- **#885'in PR'ı yok.** S53–S55 için "dal var" demek yeterli değil; birleşme olmadan staging'de
  ölçülemez.
- **Maskeleme.** S58'in iki alt iddiası #469'a (CONFLICTING) bağlı. #469 birleşmeden S58 `PARTIAL`
  kalır; bu bir pilot FAIL'i değil, sıralama sorunudur.
- **Duyuru dilleri.** `142_announcements.sql:29-30` dört dilden **en az birini** zorunlu kılar; üç dilin
  boş olması geçerli bir duyurudur. Pilot, alıcı diline düşüşü (RU yoksa EN) ölçer, tam çeviri beklemez.
- Spec düzenlemesi önerilmedi; bu doküman yalnız mevcut satırlara atıf yapar.
