# PILOT-BLOCKED-MAP — her BLOCKED senaryonun açacak işi

Kaynak: `docs/pilot/PILOT_INDEX.md` (PR #1066, head `16dd3e52`), base `a39becf4`, 26 Kasım 2026 18:30Z.
Bu dosya yalnız eşlemedir: yeni görev açmaz, PR yorumlamaz. Her satır "senaryoyu hangi iş açar" sorusunu cevaplar.

## 0. Sayı düzeltmesi

Görev metni 69 BLOCKED diyor; indeks 18:03Z düzeltmesinden sonra **74** diyor. Altı senaryo satırı (FIN, CRM2 görünüm, BOOK, DEPT, ANN, CRM2) düzeltildiği için 69 eski sayıdır. Bu harita 74'ü kapsar; indeksin satır toplamı 151 = 37 PASS-READY + 33 PARTIAL + 74 BLOCKED + 1 OWNER + 6 belirtilmemiş.

İndeks §1'de iki satırda PR yerine issue numarası yazılmış; doğrusu bu haritada:
- `SEARCH_FLEX_PILOT.md` → PR **#1052** (indekste #1041 = issue).
- `PILOT_ANN.md` → PR **#1054** (indekste #1051 = issue).

## 1. Blok haritası

Sınıf: **waits merge** = açacak PR açık, ACCEPTED ya da verdictsiz ve MERGEABLE; **blocked PR** = PR var ama CONFLICTING/DIRTY; **issue only** = açık PR yok, issue var; **NO TASK** = ne PR ne issue.

| Senaryolar | Spec | Eksik olan | Açacak iş (26 Kasım 18:30Z) | Lane | Sınıf |
| --- | --- | --- | --- | --- | --- |
| S26–S32 (7) | S1.23 §320, S1.27 §363; S1-200..203, S1-260..268 | Transfer sözleşmesi, satış, operasyon kodu + iki UI ekranı | #369 clean/ACCEPTED (kontrat), #696 MERGED, #933 DIRTY/ACCEPTED (satış+operasyon), UI issue #905/#906 | code | blocked PR (#933) |
| S33–S39 (7) | S1.12; S1-127..S1-129 | E-posta OTP uçları ve kuralları; UI | #928 DIRTY/ACCEPTED, #932 clean/ACCEPTED, UI issue #891 | code | blocked PR (#928) |
| S40, S45, S46 (3) | S1.26; S1-250..S1-257 | Sahiplik devri kodu ve UI | issue #897 (kod), issue #898 (UI); açık PR yok | code | issue only |
| S48–S56, S59, S60 (11) | S1.9/S1.11/S1.2b; S1-102, S1-104..109 | Defter, bakiye, mutabakat, ekstre, ödeme planı | #913 unstable/ACCEPTED, #920 clean/ACCEPTED, #901 clean/ACCEPTED, issue #885 (plan ucu) | code | waits merge |
| S70, S71, S72 (3) | S1.26; S1-250..S1-257 | Onboarding abonelik/imza/evrak zinciri | #947 clean/ACCEPTED, #908 clean (verdict yok), #958 clean (verdict yok), #955 clean/ACCEPTED | code | waits merge |
| S73, S74, S75, S77, S82 (5) | S1.2b §45, S1.6 §105; S1-010..S1-018 | Paket satırı + departman izni + plan ucu | issue #882, issue #883; PR #856/#860 doküman | code | issue only |
| S90 (1) | S1.27; S1-260..268 | Transfer sözleşmesi satırı (kontrat tarafı) | #369 clean/ACCEPTED, #947 clean/ACCEPTED | code | waits merge |
| S95–S104 (9) | S1.21 §255; S1-180..S1-189 | Customer 360, vakalar, anket, CRM UI | #926 clean/ACCEPTED, #465 DIRTY (verdict yok), #671 DIRTY (verdict yok), #959 clean/**REJECTED** | code | blocked PR (#465/#671) |
| S112 (1) | S1.27; S1-260..268 | Özel teklif fiyatı aramada/teklifte uygulanmıyor | ne PR ne issue: ürün kararı gerekir | product | **NO TASK** |
| S123–S132 (10) | S1.2b §45, S1.6 §105 | Panel kabuğu + arama filtreleri deploy edilmemiş | #756 clean/ACCEPTED (owner follow-up onayı), #812 clean/ACCEPTED | ui | waits merge |
| S140–S147 (8) | S1.2b/S1-019 | Duyuru kodu + UI | #901 clean/ACCEPTED (kod), issue #887 (UI) | code+ui | waits merge |
| S153, S154 (2) | S1.11; S1-113 | Alan maskeleme; saklama | #469 clean (VERIFY var, verdict yok); S154 → issue #433 | code | waits merge |
| S161 (1) | S1.13; S1-030..S1-035 | Finans kodu (DMC limiti/kredi zinciri) | #920 clean/ACCEPTED, #913 unstable/ACCEPTED | code | waits merge |
| S173–S177, S180 (6) | S1.21 §255 | CRM2 kabul: 360, vaka, anket, hesap UI | #926, #465, #671 (yukarıdaki durumlar), issue #944 (UI) | code | blocked PR |

Toplam eşlenen: 7+7+3+11+3+5+1+9+1+10+8+2+1+6 = **74**.

## 2. NO TASK listesi

Tek satır: **S112** — özel teklif fiyatı arama ve teklif hesabında uygulanmıyor (tablo yazılıyor, fiyat okunmuyor); ne açık PR ne açık issue var, ürün kararı bekliyor.
Pilot günü sırası: **Gün 3** (reservasyon/fiyat bloğu, S109–S122 ile aynı gün). Karar çıkmazsa S112 pilot dışı bırakılmalı, FAIL sayılmamalı.

Bunun dışında kalan 73 BLOCKED satırın hepsinde açık PR ya da açık issue var. Ayrı not: **S134–S139** (6 satır "belirtilmemiş") BLOCKED değil; kararı yazılmamış, `#1041` kontratına ve `docs/analysis/SEARCH_FLEX_PILOT.md` (PR #1052) tablosuna bağlı — görev değil, karar eksiği. S160 OWNER (saklama süresi) da bu haritanın dışında, ürün kararı.

## 3. Pilot günü sırası ve o günün kapanması

| Gün | Senaryolar | Açık iş | Gün koşar mı |
| --- | --- | --- | --- |
| Gün 0 | S33–S39, S73–S82, S40–S47 | #928+#932, #882+#883, #897+#898 | Hayır — gün 0'ın tamamı task'lı, hiçbiri bugün merge değil; en fazla 3–4 senaryo (S76, S78–S81) koşar |
| Gün 1 | S109–S122, S83–S94, S123–S133 | #756+#812 | Evet — S109–S122 PASS-READY yoğun; S123–S132 iki UI PR'ına bağlı |
| Gün 2 | S48–S60, S161–S170, S61–S72 | #913/#920/#901, #947/#908/#958/#955 | Kısmen — #920 + #913 merge ederse S48–S60'ın 11 satırı açılır |
| Gün 3 | S171–S180, S95–S104, S26–S32, S140–S147 | #926/#465/#671/#959, #369/#933, #901 | Hayır — dört blok da PR'a bağlı; #465 ve #671 DIRTY olduğu için önce çakışma çözümü gerekir |

Kural: bir blok "waits merge" ise pilot günü o blok FAIL değil **ertelenmiş** sayılır. Yalnız "blocked PR" ve "NO TASK" satırları gün planından çıkarılır.

## 4. Doğrulama

- PR/issue ayrımı ve durum: `gh api repos/kosker-07/Book4me/issues/<n>` (`.pull_request` var mı) + `pulls/<n>` (`.mergeable`, `.mergeable_state`, `.merged`), 26 Kasım 18:26–18:30Z.
- Verdict: her PR'ın son `ACCEPTED|REJECTED|HOLD` yorumu; verdict yoksa "verdict yok" yazıldı.
- Senaryo sayıları `PILOT_INDEX` §1'den; spec aralıkları kaynak dosya başlıklarından (`docs/pilot/PILOT_*.md`, `docs/analysis/PILOT_ANN.md`, `SEARCH_FLEX_PILOT.md`).
- Repo keşfi yapılmadı; yalnız GitHub listeleri ve pilot doküman başlıkları okundu.
