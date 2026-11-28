# PILOT-2FA — Giriş güvenliği pilot senaryoları S33–S39 (S1.12, S1-127..S1-129)

Base: `claude/clever-thompson-awnwcc` @ `93b06085` (2026-11-26). Yalnız doküman: kod yok, spec düzenlemesi yok.
Kardeş dosyalar: `docs/pilot/PILOT_TRF_SCENARIOS.md` (S26–S32, PR #945), `docs/analysis/PILOT-CRM-SCENARIOS.md`
(PR #870), `docs/analysis/PILOT-ACCEPT.md` (PR #764). Aynı satır biçimi.

Spec: `docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md` §S1.12, satır 162; gövde 164–168; test ID satırı 168.
Kapsam ID'leri: **S1-127** e-posta OTP kuralları, **S1-128** her rol için zorunlu 2FA, **S1-129** 72 saat cihaz güveni.
Komşu ID'ler bu dokümanda geçer ama konu dışı: S1-122 (TOTP), S1-123 (reset yetkisi), S1-126 (1 saat idle).

## 0. Durum: bugün koşulursa sonuç BLOCKED-NOT-MERGED

| Katman | Nerede | Durum (2026-11-26 10:00Z) |
|---|---|---|
| E-posta OTP sunucu (S1-127/S1-128) | PR **#928** `feature/otp-1-email` | **OPEN, birleşmedi**, head `4d408992`; bir tur REJECTED (tek küçük madde), düzeltme sonrası re-review bekliyor |
| Her rol + 72 saat cihaz (S1-128/S1-129) | PR **#932** `feature/2fa-all-trusted-device` | **OPEN, birleşmedi**, head `bf62106d`; #928'in üzerine kurulu |
| Giriş ekranı ve Hesap → Güvenlik | #891 UI-OTP-1 (Claude-PC) | **Yazılmadı** |

Sonuç: bugün base üzerinde S33–S39 koşulursa dürüst puan **BLOCKED-NOT-MERGED** (S33–S38) ve ekran adımları için
**BLOCKED-NOT-BUILT** (hepsi), **FAIL** değil. API adımları #928 + #932 birleştiği gün aynen koşulur.
**Birleşme sırası #928 → #932**; ters sıra #932'yi bozar (aynı dosyalar: `server/totp-routes.ts`, `server/app.ts`).

## 1. Koşuya başlamadan — beş önkoşul

1. **İki PR yayında.** #928 (OTP) önce, #932 (her rol + cihaz güveni) sonra. Migration'lar #928'da `140`-serisi,
   #932'de **147** (`trusted_devices`); mutantlar M260–M261 (#932).
2. **`TOTP_ENFORCE=true`.** Üretimde zaten açık (Claude, 26 Kasım). Test ortamında açık değilse S33/S39
   "2FA sorulmadı" diye FAIL görünür; bu bir ürün hatası değil, konfigürasyon eksikliğidir.
3. **Kullanıcı hazırlığı.** S33 için 2FA yöntemi **seçmemiş** bir kullanıcı gerekir (yeni açılmış alt acente
   kullanıcısı en kolayı). Diğer senaryolar için TOTP ve e-posta OTP seçmiş birer kullanıcı.
4. **Posta.** E-posta OTP kodu kullanıcının arayüz dilinde gider; DMC kullanıcısı için **DMC'nin kendi SMTP
   ayarı** kullanılır (S1.12, S1.21 kuralı). DMC'de posta ayarı yoksa kod hiç gitmez: bu senaryolarda FAIL değil,
   **BLOCKED-MAIL-SETTINGS** olarak işaretlenir.
5. **Ekran.** #891 yazılmadı. Ekran adımları "UI yok" notuyla işaretlenir; her adımın API karşılığı yazıldı,
   böylece sunucu bugün de doğrulanabilir.

Pilot hesaplar: `docs/analysis/PILOT_DATA_V1.md` §5.7'deki yedi giriş (operatör, DMC admin, DMC kullanıcıları,
alt acente). Şifreler yüklenirken verilir, repoda yoktur. Roller: OP = `system_admin` (operatör), DMCA =
`master_agency` yöneticisi, DMCC = DMC kullanıcısı, A1 = `sub_agency`.

## 2. API sözleşmesi (L2, #753 05:05Z STATUS — UI için yazıldı)

| Çağrı | Gövde | Yanıt |
|---|---|---|
| `POST /api/auth/login` | `{email, password}` | 2FA açıksa `challenge` (oturum **yok**) |
| `POST /api/auth/2fa/email/send` | `{challenge}` | `{ok:true, expiresIn:600}`; 429 `OTP_RESEND_TOO_SOON` (<60 s), 429 `OTP_HOURLY_LIMIT` (>5/saat) |
| `POST /api/auth/2fa/email/verify` | `{challenge, code}` | oturum `{token, user{… secondFactor}}`; 401 `INVALID_OTP_CODE` (5 hatalı denemeden sonra kod ölür) |
| `POST /api/auth/2fa/email/challenge` | `{challenge}` | `{challenge, methods:["email","totp"], secondFactor}` — yöntem seçimi ekranı için |
| `PUT /api/auth/2fa/method` | `{method, challenge?, code?}` | yöntem değişir; mevcut 2FA doğrulaması şart |

TOTP uçları değişmedi: `/api/auth/2fa/challenge`, `/verify`, `/recover` (`server/totp-routes.ts:26/32/38`).
Cihaz güveni **çerez** ile taşınır: `HttpOnly`, `Secure`, `SameSite=Strict`, 72 saat, yalnız cihaz token'ının
özeti `trusted_devices` tablosunda (migration 147). Token ne log'a ne API gövdesine yazılır.

Hata kodları tek tabloda:

| Kod | HTTP | Anlamı |
|---|---|---|
| `OTP_RESEND_TOO_SOON` | 429 | Son gönderimden 60 s geçmedi |
| `OTP_HOURLY_LIMIT` | 429 | Son 1 saatte 5 gönderim doldu |
| `INVALID_OTP_CODE` | 401 | Kod yanlış, süresi geçmiş, kullanılmış ya da deneme hakkı bitti |
| `TWO_FACTOR_REQUIRED` | 401 | İkinci adım geçilmeden korumalı uca erişim |
| `FORBIDDEN` | 403 | Rol yetmiyor (ör. alt acentenin admin reset denemesi) |
| `NOT_FOUND` | 404 | Kapsam dışı kullanıcı (başka DMC'nin kullanıcısı) |

## 3. Senaryolar

### S33 — Yöntem seçmemiş kullanıcı: varsayılan e-posta OTP, sonra TOTP seçimi
- **Amaç:** S1-128 "2FA'sız giriş reddedilir" + S1.12 "yöntem seçmemiş kullanıcı ilk girişte e-posta OTP ile doğrulanır".
- **Rol:** A1 (yeni kullanıcı, `second_factor` boş).
- **Başlangıç verisi:** Yeni açılmış alt acente kullanıcısı; DMC'nin SMTP ayarı dolu; `TOTP_ENFORCE=true`.
- **Ekran:** #891 giriş ekranı — **yok**. API ile koşulur.
- **Adımlar:**
  1. `POST /api/auth/login {email, password}` → `200`, gövdede `challenge`, **oturum çerezi yok**.
  2. `GET /api/agency/bookings` bu çerezle → `401` (ikinci adım geçilmedi; `server/app.ts:992`).
  3. `POST /api/auth/2fa/email/challenge {challenge}` → `methods:["email","totp"]`, `secondFactor` boş.
  4. `POST /api/auth/2fa/email/send {challenge}` → `{ok:true, expiresIn:600}`; posta kullanıcının dilinde gelir
     (TR kullanıcıya TR konu/gövde).
  5. Kodu `verify` et → oturum açılır (`secondFactor:"email"`).
  6. `PUT /api/auth/2fa/method {method:"totp", …}` → TOTP kurulumu başlar; **mevcut 2FA doğrulaması** istenir
     (adım 5'teki oturum yeterli değil, taze kod istenir).
  7. TOTP kurulumunu tamamla, çıkış yap, yeniden gir → bu kez TOTP sorulur, e-posta kodu gönderilmez.
- **Beklenen sonuç:** 2FA'sız hiçbir korumalı uç açılmaz; yöntem seçmemiş kullanıcının varsayılanı e-posta OTP;
  seçim sonrası ikinci adım kullanıcının seçtiği yöntemle gelir.
- **Spec:** §S1.12 satır 164 (e-posta OTP paragrafı), satır 168 (S1-127/S1-128).
- **Otomatik:** `email-otp.integration.test.ts` (S1-127/S1-128), `s1-128-129-2fa-all-trusted-device.integration.test.ts`
  S1-128a–c. Mutant M260 (süre kontrolü kaldırıldı) S1-129c'yi kırmızıya çevirir.

### S34 — E-posta kodunun kuralları: 10 dk, tek kullanım, 5 deneme, yeniden gönderme sınırı
- **Amaç:** S1-127'nin beş sayısını tek tek ölçmek.
- **Rol:** DMCC (yöntem: e-posta).
- **Başlangıç verisi:** 2FA yöntemi e-posta; DMC SMTP dolu; saat kayması olmayan ortam.
- **Ekran:** #891 "a•••@domain" ekranı — **yok**.
- **Adımlar:**
  1. `login` → `challenge`; `send` → `expiresIn:600`.
  2. **10 dakika:** kodu 9. dakikada `verify` et → geçer. Yeni `challenge` al, kodu 11. dakikada dene → `401 INVALID_OTP_CODE`.
  3. **Tek kullanım:** aynı kodla ikinci `verify` → `401`. (Aynı kod iki oturum açmaz.)
  4. **5 hatalı deneme:** yeni kod al, 5 kez yanlış gir → 5. yanlıştan sonra **doğru kod da** reddedilir (`401`).
     Yeni kod istemek gerekir.
  5. **60 saniye:** `send`, hemen ardından `send` → `429 OTP_RESEND_TOO_SOON`. 61. saniyede → `200`.
  6. **Saatte 5:** bir saat içinde 6. gönderim → `429 OTP_HOURLY_LIMIT`.
  7. **Yalnız özet:** veritabanında `email_otp_challenges.code_hash` dolu, kodu düz metin olarak arayan sorgu boş
     döner; API gövdesinde, sunucu log'unda ve posta dışında kod geçmez.
  8. **Dil:** TR kullanıcıya TR, AR kullanıcıya AR posta (kullanıcı `language` alanı); DMC kullanıcısına DMC'nin
     SMTP hesabından gider.
- **Beklenen sonuç:** Beş kural da ayrı ayrı ölçülebilir; hiçbiri "yaklaşık" değil. 6. yanlış deneme diye bir şey
  yok — 5. yanlışta kod ölür.
- **Spec:** §S1.12 satır 166 (OTP paragrafı: 10 dakika, tek kullanımlık, 5 hatalı deneme, 60 s / 5 saat).
- **Otomatik:** S1-127 başlıkları (`email-otp.integration.test.ts`).

### S35 — Yöntem değişikliği taze kod ister ve audit'e yazılır
- **Amaç:** S1-127 "yöntemi yalnız kullanıcı (mevcut 2FA ile doğrulanmışken) veya yetkili admin sıfırlar".
- **Rol:** DMCC.
- **Başlangıç verisi:** Yöntem TOTP; kullanıcının TOTP uygulaması elinde.
- **Ekran:** #891 Hesap → Güvenlik — **yok**.
- **Adımlar:**
  1. Oturum aç (TOTP ile) → `PUT /api/auth/2fa/method {method:"email"}` **taze kod olmadan** → `401`/`403`
     (mevcut doğrulama istenir).
  2. Aynı çağrı `code` ile → `200`, `secondFactor:"email"`.
  3. Audit: `auth.2fa_method_changed` kaydı kullanıcı ve eski/yeni yöntemle yazılmış olmalı.
  4. Çıkış, yeniden giriş → ikinci adım e-posta kodu.
  5. **Cihaz güveni sıfırlanır:** değişiklikten önce güvenilen cihaz, değişiklikten sonra ikinci adımı **yeniden**
     ister (S1-129). Aynı cihazda bunu doğrula.
  6. Başka kullanıcının `challenge`'ı ile `verify` → `401`; kod kullanıcıya bağlıdır.
- **Beklenen sonuç:** Yöntem değişikliği tek başına yetmez; taze doğrulama şart. Değişiklik tüm cihaz güvenlerini
  iptal eder ve audit'e yazılır.
- **Spec:** §S1.12 satır 166 (yöntem değişikliği + audit), satır 168 (S1-128/S1-129).
- **Otomatik:** S1-128 (yöntem değişikliği audited), S1-129 (method change → yeni adım).

### S36 — Kurtarma kodu her iki yöntemde de çalışır
- **Amaç:** S1.12 "kurtarma kodları her iki yöntemde geçerlidir".
- **Rol:** DMCC (TOTP) ve A1 (e-posta).
- **Başlangıç verisi:** İki kullanıcının kurtarma kodları yazdırılmış/alınmış.
- **Ekran:** giriş ekranı kurtarma bağlantısı — #891, **yok**.
- **Adımlar:**
  1. TOTP kullanıcısı: `POST /api/auth/2fa/recover {challenge, recoveryCode}` → oturum açılır.
  2. Aynı kurtarma kodunu ikinci kez kullan → reddedilir (tek kullanımlık).
  3. E-posta yöntemli kullanıcı: aynı uç kurtarma kodu ile → oturum açılır. (Yöntem farkı kurtarma kodunu
     değiştirmez.)
  4. Kurtarma kodu kullanımı audit'te görünür.
- **Beklenen sonuç:** Kurtarma kodu yöntemden bağımsızdır, tek kullanımlıktır, postaya bağımlı değildir (SMTP
  çökükken de çalışır).
- **Spec:** §S1.12 satır 166 (son cümle: kurtarma kodları her iki yöntemde geçerli).
- **Otomatik:** S1-128 (recovery codes work for both methods), mevcut `f4-totp.integration.test.ts` regresyon.

### S37 — 72 saat cihaz güveni: ne zaman atlanır, ne zaman biter
- **Amaç:** S1-129'un tamamı. Bu senaryo pilotun en değerli kısmı: yanlış anlaşılırsa destek yükü olur.
- **Rol:** DMCA (DMC yöneticisi).
- **Başlangıç verisi:** TOTP kurulu; iki tarayıcı (A = Chrome, B = Firefox) aynı makinede.
- **Ekran:** #891 yok; çerez gözlemi tarayıcı geliştirici araçlarıyla yapılır.
- **Adımlar:**
  1. Tarayıcı A: giriş + TOTP → oturum. `Set-Cookie` içinde güven çerezi: `HttpOnly`, `Secure`, `SameSite=Strict`,
     ~72 saat.
  2. Tarayıcı A: çıkış, yeniden giriş → **yalnız şifre** istenir, ikinci adım atlanır.
  3. Tarayıcı B (aynı makine, farklı tarayıcı): giriş → ikinci adım **istenir** (güven cihaza+tarayıcıya bağlı,
     makineye değil).
  4. Tarayıcı A'da çerezi sil, yeniden giriş → ikinci adım istenir.
  5. 72 saat sonrası (test ortamında saat enjeksiyonu): tarayıcı A → ikinci adım **yeniden** istenir.
  6. **İptal eden olaylar, her biri ayrı koşu:** (a) şifre değişikliği, (b) 2FA yöntem değişikliği,
     (c) "tüm oturumlardan çık", (d) admin 2FA sıfırlaması, (e) kullanıcının pasifleştirilmesi,
     (f) acentenin askıya alınması. Her birinden sonra tarayıcı A ikinci adımı **yeniden** ister.
  7. **1 saat idle kuralı ayrı kalır:** güven çerezi olsa bile 1 saat hareketsizlikte oturum kapanır (S1-126).
     Güven çerezi oturumu uzatmaz.
  8. Cihaz token'ı log'da ve API gövdesinde görünmez (`trusted_devices` yalnız özet saklar).
- **Beklenen sonuç:** Aynı cihaz+tarayıcı 72 saat atlar; başka tarayıcı atlamaz; altı iptal olayının her biri
  güveni anında bitirir; güven çerezi idle kuralını değiştirmez.
- **Spec:** §S1.12 satır 168 (S1-129 cümlesi: 72 saat, iptal listesi, çerez nitelikleri).
- **Otomatik:** S1-129a–j (`s1-128-129-2fa-all-trusted-device.integration.test.ts`); mutant M261 (cihaz hiç kabul
  edilmez) S1-129b/e/f/i'yi kırmızıya çevirir — yani testin gerçekten ölçtüğü kanıtlanmış.

### S38 — Hiyerarşik admin sıfırlaması: operatör → DMC admini → kendi kullanıcıları
- **Amaç:** S1-123 reset yetkisi + S1.12 "şifre sıfırlama yalnız yetkili admin üzerinden, e-posta reset akışı yok".
- **Rol:** OP, DMCA, DMCC.
- **Başlangıç verisi:** DMCA'nın bir kullanıcısı 2FA'sını kaybetti (telefon değişti).
- **Ekran:** yönetim ekranları; 2FA sıfırlama düğmesi bugün yalnız operatör panelinde var (mevcut).
- **Adımlar:**
  1. **Şifre sıfırlama zinciri (bugün var):** DMCA kendi kullanıcısının şifresini sıfırlar → `200`, audit'e
     yazılır, kullanıcının `token_version`'ı artar (`server/password-reset-routes.ts:12`; DMC yolu `:44`, operatör yolu `:43`).
  2. DMCA, **başka DMC'nin** kullanıcısını sıfırlamayı dener → `404` (kapsam dışı "yok" gibi).
  3. DMCC (DMC kullanıcısı) admin ucunu dener → `403` (rol).
  4. OP → herhangi bir DMC kullanıcısının şifresini sıfırlar → `200`; audit operatör kimliğiyle yazılır.
  5. **2FA sıfırlama (bugün yalnız operatör):** `POST /api/admin/users/:id/2fa/disable` rol listesi base'de
     `system_admin` (`server/totp-routes.ts:57`); gizli anahtar + kurtarma kodları silinir, `token_version` artar,
     audit `auth.2fa_disabled`, yanıt `{ok:true, sessionsRevoked:true}`.
  6. Sıfırlanan kullanıcı giriş yapar → 2FA yöntemi **boş**; S33 akışı yeniden başlar (varsayılan e-posta OTP).
  7. **DMC admininin kendi kullanıcısının 2FA'sını sıfırlaması bugün yok** (rol listesinde `master_agency` yok).
     S1.12'nin reset zinciri şifre için tanımlı; 2FA için DMC ayağı bu görevlerde kapsanmadı → **boşluk**,
     §4 madde 2. Senaryoda bu adım BLOCKED-NOT-BUILT olarak işaretlenir.
  8. **E-posta ile şifre sıfırlama akışı yok:** `grep -rn "forgot" server/` = 0 satır; böyle bir uç istemek
     404 döner (spec: bu aşamada e-posta reset akışı yoktur).
  9. Sıfırlama, o kullanıcının tüm güvenilen cihazlarını iptal eder (S37 adım 6d ile aynı sonuç).
- **Beklenen sonuç:** Sıfırlama zinciri katı: operatör herkesi, DMC admini yalnız kendi kullanıcılarını, kullanıcı
  kimseyi. Kapsam dışı istek 404, yetkisiz istek 403. Her sıfırlama audit'te ve cihaz güvenlerini bitirir.
- **Spec:** §S1.12 satır 164 (reset yetkisi cümlesi), satır 168 (S1-123).
- **Otomatik:** `f4-totp.integration.test.ts` (admin disable), `password-reset-routes.test.ts` (reset zinciri),
  `f5b-dmc-user-list.integration.test.ts` (DMC kapsamı).

### S39 — Rol başına bir negatif vaka: operatör, DMC, alt acente
- **Amaç:** S1-128 "her rol için 2FA zorunlu" — üç rolde de atlatma yolunun **kapalı** olduğunu göstermek.
- **Rol:** OP, DMCA/DMCC, A1.
- **Başlangıç verisi:** Üç rolden birer kullanıcı, 2FA kurulu.
- **Ekran:** #891 yok.
- **Bugünkü kod farkı:** `POST /api/auth/2fa/challenge` rol listesi base'de
  `system_admin, back_office, master_agency` (`server/totp-routes.ts:26`) — **alt acente yok**. S1-128'in
  "her rol" kuralı #932 ile geliyor; bu senaryo o farkı ölçer.
- **Adımlar:**
  1. **Operatör:** `login` → `challenge` döner, oturum verilmez. `challenge` olmadan korumalı uç → `401`.
     Eski "operatör 2FA'yı atlar" davranışı **yok** (S1-128 kapsamı genişledi).
  2. **DMC:** ikinci adımı yanlış kodla 5 kez dene → kod ölür; doğru kodla devam etmek için yeni kod gerekir.
  3. **Alt acente:** 2FA'sı olmayan A1 kullanıcısı `login` → yine `challenge`; **hiçbir** panel ucuna erişemez.
     (Eski kural yalnız operatör + DMC adminiydi; bu satır o kuralın kapandığını kanıtlar.)
  4. Üç rolde de `verify` başarısızsa `401`; başarılıysa oturum `user.secondFactor` alanıyla döner.
  5. Oturum çerezi olmadan `GET /api/me` → `401` (üç rolde de).
- **Beklenen sonuç:** Üç rolde de 2FA atlanamaz; alt acente artık istisna değil. Atlatma denemesi `401` ile
  reddedilir, "boş panel" ile değil.
- **Spec:** §S1.12 satır 164 (owner kararı: her kullanıcı), satır 168 (S1-128).
- **Otomatik:** S1-128a (sub_agency 2FA'sız reddedilir), S1-128b/c; mevcut `f2-package-matrix` regresyon
  (rol kapıları 2FA ile birlikte bozulmamalı).

## 4. Bu pilotun kapsamadığı şeyler (dürüst liste)

1. **Ekran adımları.** #891 yazılmadı; her senaryonun "Ekran" satırı bunu söyler. API karşılıkları verildi.
2. **Hesap → Güvenlik ekranında güvenilen cihaz listesi ve kaldırma** (S1-129 son cümlesi) — ekran yok, API
   ucu da bu görevlerde tanımlanmadı. Pilot satırı yok; açık boşluk olarak kaydedildi.
2b. **DMC admininin kendi kullanıcısının 2FA'sını sıfırlaması** — `2fa/disable` bugün yalnız `system_admin`
   (`server/totp-routes.ts:57`). S1.12 reset zincirinin DMC ayağı 2FA için yazılmadı (S38 adım 7).
   Ürün açığı; pilot FAIL'i değil, iş kalemi: ya rol listesi genişletilir ya kapsam spec'te netleşir.
3. **E-posta OTP'nin AR/RU posta metni.** #939 (`docs/otp-i18n`) o metinleri hazırlıyor, birleşmedi. S34 adım 8
   TR/EN ile koşulur; AR/RU o PR birleşince eklenir.
4. **72 saatlik pencerenin gerçek zamanla ölçümü.** Test ortamında saat enjeksiyonu kullanılır (S1-129c başlığı);
   gerçek 72 saat beklemek pilot takvimine sığmaz.
5. **SMS / yedek ikinci yöntem.** Spec'te yok; sorulmasın.
6. **2FA'sız girişin log'da görünmesi.** Audit'te var (`auth.otp_sent`, `auth.otp_verified`,
   `auth.2fa_method_changed`, `auth.2fa_disabled`); "reddedilen giriş" kaydı bu görevlerde tanımlanmadı —
   istenirse ayrı iş.

## 5. Kanıt haritası

| Senaryo | Spec | Test (bugün nerede) |
|---|---|---|
| S33 varsayılan e-posta OTP, sonra TOTP | S1-128 | `email-otp.integration.test.ts` (PR #928) |
| S34 OTP kuralları (10 dk / tek / 5 / 60 s / 5 saat / hash / dil) | S1-127 | aynı dosya; M260 süre mutantı S1-129c |
| S35 yöntem değişikliği taze kod + audit | S1-127/S1-129 | `email-otp` + S1-129 (PR #932) |
| S36 kurtarma kodu iki yöntemde | S1-128 | `f4-totp` + S1-128 (PR #928) |
| S37 72 saat + altı iptal olayı | S1-129 | S1-129a–j (PR #932); M261 |
| S38 hiyerarşik sıfırlama | S1-123 | `f4-totp`, `password-reset-routes.test.ts`, `f5b-dmc-user-list` |
| S39 üç rolde atlatma kapalı | S1-128 | S1-128a–c (PR #928/#932) |

Hiçbir satır bu dokümanda "geçti" olarak işaretlenmedi: #928 ve #932 birleşmeden puanlanamaz.

## 6. Short English summary

Seven scenarios (S33–S39) for §S1.12 / S1-127..S1-129. **Nothing is runnable on base today**: the e-mail OTP
server is PR #928 (open, one rejected item fixed, head `4d408992`), the "2FA for every role + 72 h trusted
device" work is PR #932 stacked on it (head `bf62106d`), and the login/security screen (#891) is not built. So a
run now scores BLOCKED-NOT-MERGED (API steps) and BLOCKED-NOT-BUILT (screen steps), never FAIL. Merge order
#928 then #932; migrations 140-series then 147; mutants M260/M261.

The API contract used here is L2's 05:05Z post on #753: `login` returns a `challenge`, `POST /api/auth/2fa/email/send`
gives `{ok, expiresIn:600}` with 429 `OTP_RESEND_TOO_SOON` / `OTP_HOURLY_LIMIT`, `.../verify` gives the session or
401 `INVALID_OTP_CODE` (five wrong tries kill the code), `.../challenge` lists the available methods, and
`PUT /api/auth/2fa/method` switches only after a fresh verification.

Scenario spine: S33 first login defaults to the e-mail code and then picks TOTP; S34 measures the five OTP rules
one by one (10 min, single use, 5 tries, 60 s resend, 5 per hour, hash-only storage, mail in the user language
from the DMC's own SMTP); S35 forbids a method switch without a fresh code and wipes device trust; S36 proves
recovery codes work for both methods; S37 is the 72-hour trusted device, including all six revoke events and the
fact that trust never breaks the 1-hour idle rule; S38 walks the reset hierarchy operator -> DMC admin -> own
users with 404 for out-of-scope and 403 for a plain user; S39 closes the three-role negative case, including the
new part that a sub-agency is no exception any more.

Known gaps written down instead of hidden: no trusted-device list screen or API yet (last sentence of S1-129),
AR/RU OTP mail copy waits on PR #939, and a "rejected login" audit record is not defined in these tasks.
