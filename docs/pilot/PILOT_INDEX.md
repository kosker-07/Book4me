# PILOT_INDEX — tüm pilot senaryolarının tek indeksi (S26–S180)

Kapsam: base `a39becf4` (2026-11-26). Bu dosya yalnız indekstir: senaryo metinlerini kopyalamaz, her satırı kaynak dosyaya ve o dosyayı taşıyan PR'a bağlar. Yeni görev/PR üretmez.

Yöntem: her kaynak dosya `git show origin/<branch>:<path>` ile okunup senaryo kimlikleri ve `durum` hücreleri sayıldı; karar hücresi olmayan satır, dosyanın kendi özet tablosundan okundu. Sayaçlar 26 Kasım 2026 18:03Z'de altı satır için düzeltildi (FIN, CRM2 görünüm, BOOK, DEPT, ANN, CRM2); eski toplam 41/30/69/1/10 yanlıştı. Dört kanonik karar: **PASS-READY** (kod + test var), **PARTIAL** (kod var, test ya da zincir halkası eksik), **BLOCKED-NOT-BUILT** (kod yok), **OWNER** (ürün/sahip kararı gerekir). Türkçe "yok" hücreleri BLOCKED-NOT-BUILT sayıldı; kararı yazılmamış satırlar "belirtilmemiş" kolonunda.

## 1. Senaryo setleri

| Aralık | Dosya | PR (açık) | n | PASS-READY | PARTIAL | BLOCKED | OWNER | belirtilmemiş |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S26–S32 | `docs/pilot/PILOT_TRF_SCENARIOS.md` | #979 | 7 | 0 | 0 | 7 | 0 | 0 |
| S33–S39 | `docs/pilot/PILOT_2FA_SCENARIOS.md` | #979 | 7 | 0 | 0 | 7 | 0 | 0 |
| S40–S47 | `docs/pilot/PILOT_OWN_SCENARIOS.md` | #979 | 8 | 0 | 5 | 3 | 0 | 0 |
| S48–S60 | `docs/pilot/PILOT_FIN_SCENARIOS.md` | #979 | 13 | 0 | 2 | 11 | 0 | 0 |
| S61–S72 | `docs/pilot/PILOT_ONB_SCENARIOS.md` | #979 | 12 | 7 | 2 | 3 | 0 | 0 |
| S73–S82 | `docs/pilot/PILOT_PERM_SCENARIOS.md` | #979 | 10 | 1 | 4 | 5 | 0 | 0 |
| S83–S94 | `docs/pilot/PILOT_CONTRACT_SCENARIOS.md` | #979 | 12 | 2 | 9 | 1 | 0 | 0 |
| S95–S104 | `docs/pilot/PILOT_CRM2_SCENARIOS.md` | #979 | 10 | 0 | 1 | 9 | 0 | 0 |
| S109–S122 | `docs/pilot/PILOT_BOOK_SCENARIOS.md` | #979 | 14 | 8 | 5 | 1 | 0 | 0 |
| S123–S133 | `docs/pilot/PILOT_DEPT_SCENARIOS.md` | #992 | 11 | 0 | 1 | 10 | 0 | 0 |
| S134–S139 | `docs/analysis/SEARCH_FLEX_PILOT.md` | #1041 | 6 | 0 | 0 | 0 | 0 | 6 |
| S140–S147 | `docs/analysis/PILOT_ANN.md` | #1051 | 8 | 0 | 0 | 8 | 0 | 0 |
| S148–S160 | `docs/pilot/PILOT_SEC.md` | #1061 | 13 | 10 | 0 | 2 | 1 | 0 |
| S161–S170 | `docs/pilot/PILOT_CREDIT.md` | #1060 | 10 | 7 | 2 | 1 | 0 | 0 |
| S171–S180 | `docs/pilot/PILOT_CRM2.md` | #1062 | 10 | 2 | 2 | 6 | 0 | 0 |
| **Toplam** | 15 dosya | — | **151** | **37** | **33** | **74** | **1** | **6** |

Sayılar 26 Kasım 2026 hâlidir; kaynak PR'lardaki kararlar değişirse bu tablo da değişir. Senaryo blokları çakışmaz: S26–S32 transfer, S33–S39 2FA, S40–S47 sahiplik, S48–S60 finans, S61–S72 onboarding, S73–S82 yetki, S83–S94 kontrat, S95–S104 CRM2, S109–S122 rezervasyon, S123–S133 departman, S134–S139 arama esnekliği, S140–S147 duyuru, S148–S160 güvenlik, S161–S170 kredi, S171–S180 CRM2 kabul. S105–S108 ve S181+ kullanılmıyor.

## 2. BLOCKED listesi — senaryo → açacak PR/görev

| Senaryolar | Açacak PR / görev |
| --- | --- |
| S26, S27, S28, S29, S30, S31, S32 | #369 (kontrat) + #696/#933 (satış+operasyon kodu); UI issue #905/#906, PR yok |
| S33, S34, S35, S36, S37, S38, S39 | #928 (e-posta OTP) + #932 (kurallar); UI issue #891 |
| S40, S45, S46 | issue #897 (kod) + #898 (UI); açık PR yok |
| S48, S49, S50, S51, S52, S53, S54, S55, S56, S59, S60 | #913 / #920 / #885 / #901 |
| S70, S71, S72 | #947 / #908 / #958 / #955 |
| S73, S74, S75, S77, S82 | #882 / #883 (package+plan), doc #860 |
| S90 | #369 / #696 / #947 |
| S95, S96, S97, S99, S100, S101, S102, S103, S104 (S98 PARTIAL) | #926 (customer 360) / #465 (vakalar) / #671 (anket) / #959 (UI) |
| S112 | S112 (özel teklif fiyatı) - PR yok, ürün kararı |
| S123, S124, S125, S126, S127, S128, S129, S130, S131, S132 (S133 PARTIAL) | #756 (kabuk deploy) + #812 (arama F2) |
| S140, S141, S142, S143, S144, S145, S146, S147 | #901 (duyuru kodu kuyruğu) + #887; açık PR yok |
| S153, S154 | S153 -> #469 (maskeleme, CONFLICTING), S154 -> #433; S160 OWNER (saklama kararı) |
| S161 | S161 (finans kodu) - #920/#913 kuyruğu |
| S173, S174, S175, S176, S177, S180 | #926 / #465 / #671 / #944 (hesap UI) |

PARTIAL satırlar da pilot gününde FAIL üretebilir: kod var ama ya test yok ya zincirin bir halkası eksik. Gün planı yapılırken bunlar BLOCKED gibi davranılmalı, FAIL sayılmamalı.

## 3. Pilot günü sırası

**Gün 0 — erişim ve zemin (30 dk).** S33–S39 (2FA: e-posta OTP/TOTP, kurtarma, sıfırlama) → S73–S82 (yetki/menü) → S40–S47 (sahiplik). Bugün S33–S39 ve S73/S74/S75/S77/S82 BLOCKED; gün 0 en fazla 3–4 senaryo koşar, kalanı #928/#932 ve #882/#883 açılınca tekrarlanır.

**Gün 1 — otel akışı (tam gün).** S109–S122 (arama → imzalı teklif → rezervasyon → kredi onayı → voucher/proforma → iptal) → S83–S94 (kontrat yükleme, kapsam, otel yayını) → S123–S133 (departman giriş sayfaları, #756 deploy'una bağlı). En yüksek PASS-READY yoğunluğu burada (S109–S122: 8 PASS-READY, 5 PARTIAL).

**Gün 2 — finans ve kredi (tam gün).** S48–S60 (finans: defter, bakiye, mutabakat, ekstre) → S161–S170 (kredi limiti, onay zinciri, blokaj) → S61–S72 (onboarding: abonelik, imza, evrak). S48–S60 bugün 11 BLOCKED + 2 PARTIAL; gün 2'nin ilk yarısı S161–S170 ile doldurulmalı.

**Gün 3 — CRM ve transfer (tam gün).** S171–S180 (CRM2 kabul: customer 360, vakalar) → S95–S104 (CRM2 görünüm) → S26–S32 (transfer sözleşme/satış/operasyon) → S140–S147 (duyuru) ve S134–S139 (arama esnekliği) kalan sürede. Gün 3'te yalnız S171–S172 PASS-READY, gerisi BLOCKED/PARTIAL; kod PR'ları (#926, #465, #671, #369/#696/#933, #901, #1041) merge etmeden gün 3 koşmaz.

**Gün 4 — güvenlik ve kapanış (yarım gün).** S148–S160 (2FA zorunluluğu, maskeleme, saklama, audit) → S123–S133 tekrarı → FAIL/PARTIAL listesinin kapanışı. S148–S160 bugün 10 PASS-READY ile en sağlıklı blok.

## 4. PR'ı ya da görevi olmayan boşluklar

Aşağıdakiler bu indekste "açacak PR" bulamadı; görev açmayı bu lane yapmaz, sahibine bildirir:

1. **S26–S32 transfer UI** — satış/operasyon kodu PR'ları var, ekran için yalnız issue #905/#906; açık PR yok.
2. **S40–S47 sahiplik** — kod ve UI yalnız issue #897/#898; PR yok.
3. **S112 özel teklif fiyatı** — `special_offers` tabloları var, fiyatlama hiç okumuyor; ürün kararı (OWNER).
4. **S134–S139 arama esnekliği** — yalnız #1041; #1041 merge olmadan senaryo koşmaz.
5. **S153 maskeleme** — #469 CONFLICTING; S154 -> #433. İkisi de merge olmadan gün 4 eksik kalır.
6. **S160 saklama (OWNER)** — 48 ay kararı verilmeden senaryo yazılmaz (`#436` kapalı-merge'siz).

## 5. Kaynaklar ve doğrulama

| Ne | Komut |
| --- | --- |
| Dosya listesi | `git ls-tree -r --name-only origin/docs/lane-pilot docs/pilot` |
| Senaryo sayımı | her dosyada SCENARIO başlıkları ve ID ile başlayan tablo satırları; `durum` hücresi okunur |
| PR eşlemesi | `gh pr list --head docs/pilot-*` ve `docs/lane-pilot` (#979) |

Bu dosya hiçbir `server/`, `web/`, `tests/` dosyasını değiştirmez ve senaryo metni taşımaz; detay için ilgili PR'daki dosya okunmalıdır.
