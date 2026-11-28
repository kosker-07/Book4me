# DMC kendi alan adı — operatör ve DMC kılavuzu (S1-048)

Durum: **v1, 2026-11-26**. Kapsam: `docs/guides/` altında yeni dosya; `server/`, `web/` ve şartname dosyalarına dokunulmadı.
Kaynak kod: PR **#937** (`feature/dmc-domain-1`, head `3757a6e6`). Bu özellik base `93b06085` üzerinde **yoktur**;
kılavuz PR #937 birleşmeden sahada uygulanamaz.

Şartname: §S1.5 (satır 93), test ID satırı 103, **S1-048**: "kendi alan adı hakkı yalnız sözleşmede varsa ve
operatör açtıysa kullanılır, doğrulanmamış alan adı etkinleşmez, hak yoksa standart adres, askı iki adresi de kapatır."
Sahip kararı: 26 Kasım 2026, #881.

## 1. Bugün ne var, ne yok

| Konu | Durum |
|---|---|
| Sunucu API'si (hak, anahtar, TXT doğrulama, adres seçimi) | Var, PR #937 |
| `web/` panel ekranı | **Yok.** `grep -rn "own-domain\|ownDomain" web/` = 0 satır |
| DNS / TLS / vhost kurulumu | Repo dışı, operatör/owner yapar (PR #937 migration notu, "ruling 5") |
| `dmcDomain.*` i18n anahtarları | Yok (sözlük 285 anahtar/dil). Öneri tablo §7'de |

Panel ekranı olmadığı için bugün adımlar **API çağrısıyla** yürür. Kılavuz her adımda çağrıyı ve beklenen
yanıtı verir; ekran geldiğinde aynı sıra geçerli olacak.

## 2. Adres zinciri: üç şart birlikte

`chooseAddress()` (`server/onboarding-routes.ts:342`) tek bir karar verir:

```ts
if (!active) return null;                                   // askıda adres yok
if (right && enabled && verified && domain) return domain;   // kendi alan adı
return subdomain + ".bed4book.com";                         // standart adres
```

1. **right** — sözleşmenin **en son sürümünde** `own_domain_right = true` (`:319` `ownDomainRightOfLatest`,
   `ORDER BY version DESC LIMIT 1`). Hak sürümle taşınır: haksız yeni sürüm imzalanınca anahtar açık kalsa bile
   adres standart adrese döner (S1-048f).
2. **enabled** — operatör anahtarı (`dmc_onboarding.own_domain_enabled`).
3. **verified** — `dmc_onboarding.own_domain_verified_at` dolu, yani TXT kaydı okundu.

Üçünden biri eksikse adres `<slug>.bed4book.com` olarak kalır; kısmi durum "yarı etkin" sayılmaz (S1-048b).

## 3. Operatör adımları

### 3.1 Sözleşmeye hakkı koy

Yeni sözleşme sürümü, gövdede `ownDomainRight: true` ile (`POST /api/operator/dmcs/:id/contracts`,
`server/onboarding-routes.ts:185`; alan doğrulaması `:175-181` — boolean olmayan değer `INVALID` döner,
`"true"` gibi bir metin sessizce kabul edilmez).

- Hak, **sözleşme sürümünün** alanıdır (`server/migrations/151_dmc_own_domain.sql:12`,
  `dmc_contracts.own_domain_right boolean NOT NULL DEFAULT false`). Mevcut sürümü düzenleyip "eklemek" yok;
  yeni sürüm gerekir.
- Yanlış sürüme koyduysanız çözüm yeni sürümdür, `UPDATE` değil: sürüm imzaları ve denetim izi bozulmamalı.

### 3.2 Anahtarı aç

```
POST /api/operator/dmcs/<dmcId>/own-domain/enable
```

`system_admin` (`:502`). Gövde yok. Yanıt: `{ enabled, domain, verified }`.
Denetim kaydı: `dmc.own_domain.enabled` (`:511`).

- Hak yoksa **409 `OWN_DOMAIN_NOT_IN_CONTRACT`** (`:507`). Bu, sıralamanın kanıtı: anahtar haktan önce açılamaz.
- DMC kaydı yoksa 404 `NOT_FOUND`.

`POST .../own-domain/disable` (`:517`) anahtarı kapatır, denetim `dmc.own_domain.disabled`.
**Anahtarı kapatmak kanıtı silmez**: alan adı, token ve `verified_at` yerinde kalır, dolayısıyla yeniden
`enable` edildiğinde TXT yeniden sorulmadan eski doğrulama geçerli olur. Bu tasarım gereğidir; kanıtı tazelemek
istiyorsanız DMC alan adını yeniden kaydetmeli (§4.1) ya da kaydı DNS'ten kaldırıp `verify` çağırmalıdır.

### 3.3 Adresi oku

```
GET /api/operator/dmcs/<dmcId>
```

`:459`, `system_admin` + `master_agency` (kendi çocuğu). Yanıtta `address` (verilen adres, askıda `null`) ve
`ownDomain: { right, enabled, domain, verified }`. Destek sorusunda tek bakılacak yer burasıdır: dört alanı
okuyunca hangi şartın eksik olduğu görülür.

## 4. DMC adımları

### 4.1 Alan adını gir

```
PUT /api/dmc/own-domain
{ "domain": "panel.firma.com" }
```

`:529`. Yanıt kaydın **tamamını** verir, DMC kopyalayıp DNS'e girer:

```json
{ "domain": "panel.firma.com", "verified": false, "token": "b4b-<32 hex>",
  "record": { "name": "_bed4book.panel.firma.com",
              "value": "bed4book-domain-verification=b4b-<32 hex>" } }
```

Kurallar (`normaliseOwnDomain`, `:330`; `HOSTNAME_RE` `:327`):

- Giriş küçük harfe çevrilir, baş/son boşluk atılır.
- Geçerli biçim: en az iki etiket, toplam 4-253 karakter, son etiket 2-63 harf (`[a-z]{2,63}`). `panel.firma.com` olur,
  `firma` olmaz, `panel.firma.c0m` olmaz, `http://panel.firma.com/` olmaz.
- `bed4book.com` ve `*.bed4book.com` **reddedilir** (400 `INVALID_DOMAIN`): marka alanı kendi müşterisine
  devredilmez (S1.7).
- Aynı alan adı ikinci bir DMC'ye verilemez: benzersiz indeks (`151:20`) → **409 `DOMAIN_TAKEN`** (`:541`).
  Kontrol veritabanındadır, ön sorgu değildir; iki DMC aynı anda dener, biri kazanır.
- Kaydetmek doğrulamayı **sıfırlar** (`own_domain_verified_at=NULL`, `:538`). Alan adını her değiştirmek yeni
  TXT kanıtı ister. Aynı adı yeniden kaydetmek de yeni token üretir ve eski kaydı geçersiz kılar.

Rol notu: yol `master_agency` + `sub_agency` (`:529`) ama `requireOwnDmc()` (`:493`) yalnız `agencies.type='master'`
kaydını kabul eder. **Alt acente çağırırsa 404 `NOT_FOUND`** alır; bu bir yetki hatası değil, "sen DMC değilsin"
cevabıdır. Alt acentenin adresi ana DMC'nin adresinden türer, kendi alan adı yoktur.

### 4.2 TXT kaydını ekle

| Tür | Ad | Değer | TTL |
|---|---|---|---|
| TXT | `_bed4book.panel.firma.com` | `bed4book-domain-verification=b4b-<32 hex>` | 300-3600 sn |

- Kayıt **adı** `_bed4book.` önekiyle birlikte yazılır (`:489`); bazı sağlayıcılar alan adını kendisi ekler,
  o durumda panelde tam adı bir kez kontrol edin.
- Değer tek parça olmalı (`:568` birebir karşılaştırır). Sağlayıcı uzun değeri iki TXT parçasına bölerse
  kod parçaları birleştirir, ama araya tırnak/boşluk girerse eşleşmez.
- Alt alan adı kullanılıyorsa (`panel.firma.com`) TXT kaydı o ad altına yazılır, kök alan adına değil.

### 4.3 Doğrula

```
POST /api/dmc/own-domain/verify
```

`:556`. Gövde yok; sunucu **kayıtlı** alan adının TXT kaydını okur, gövdeden alan adı kabul etmez.

| Durum | Yanıt |
|---|---|
| Kayıtlı alan adı ya da token yok | 409 `OWN_DOMAIN_NOT_SET` (`:558`) |
| TXT yok, farklı, ya da DNS hatası | 409 `OWN_DOMAIN_NOT_VERIFIED` (`:568`) |
| Eşleşti | `{ verified: true, domain, verifiedAt }`, denetim `dmc.own_domain.verified` |

Doğrulama **tek atımdır**, kuyruk yok: başarısızsa TXT yayıldıktan sonra çağrıyı yeniden yapın. Kod DNS
yayılımını beklemez (bekleme yok, yeniden deneme yok); 5-60 dakika normaldir. Sunucuda periyodik yeniden
kontrol yoktur, bu yüzden bir kez doğrulanan alan adı DNS'ten kaydı silseniz bile doğrulanmış kalır; iptal
yolu `disable` ya da yeni bir alan adı kaydetmektir.

## 5. Hata kodları ve yapılacak iş

| Kod | HTTP | Kim görür | Ne yapar |
|---|---|---|---|
| `OWN_DOMAIN_NOT_IN_CONTRACT` | 409 | Operatör (enable) | Son sözleşme sürümüne `ownDomainRight: true` ekleyip imzalatın; sonra anahtarı açın |
| `INVALID_DOMAIN` | 400 | DMC (PUT) | Tam alan adını girin: `panel.firma.com`; protokol, yol, alt çizgi, `bed4book.com` alt alanı olmaz |
| `DOMAIN_TAKEN` | 409 | DMC (PUT) | Alan adı başka DMC'de. DMC'den yazılı sahiplik kanıtı isteyin, sonra operatör eski kaydı kapatır |
| `OWN_DOMAIN_NOT_SET` | 409 | DMC (verify) | Önce `PUT /api/dmc/own-domain`; kayıt yokken doğrulama anlamsız |
| `OWN_DOMAIN_NOT_VERIFIED` | 409 | DMC (verify) | Ad/değer birebir eşleşmiyor ya da DNS yayılmadı: kaydı düzeltin, 15-30 dk sonra yeniden doğrulayın |
| `NOT_FOUND` | 404 | Herkes | DMC kimliği yanlış, ya da çağıran DMC değil (alt acente) |
| `FORBIDDEN` | 403 | DMC (enable/disable) | Anahtar uçları yalnız `system_admin`; DMC kendi anahtarını açamaz |

## 6. Kenar durumlar (sahada en çok sorulan)

1. **Askı iki adresi de kapatır** (S1-048d): `active=false` iken `chooseAddress` `null` döner — standart adres de
   kendi alan adı da verilmez. Askı kalkınca doğrulanmış alan adı **yeniden doğrulama istemeden** döner.
2. **Hak sürümle düşer** (S1-048f): yeni sürümde hak yoksa adres standart adrese döner; anahtar açık kalır ama
   etkisizdir. Tekrar açmak için yeni sürümde hak + `enable` gerekir (anahtar zaten açıksa `enable` yeniden
   çağrılabilir, yan etkisi yok).
3. **Disable kanıtı silmez** (§3.2): yeniden açmak TXT istemez.
4. **Alan adını değiştirmek kanıtı sıfırlar** (§4.1): yeni token, yeni TXT.
5. **Başka kiracı dokunamaz** (S1-048e): `requireOwnDmc` oturumun ajansına bakar; başka DMC'nin alan adını
   ne yazabilir ne doğrulayabilir.
6. **TXT kaydı tek doğruluk kaynağıdır**: operatörün "açtım" demesi yeterli değil; `verified` alanı boşsa adres
   değişmez.
7. **Panel ekranı yok** (§1): destek ekibine "ekranda görmüyorum" diyen DMC'ye doğru cevap budur; çağrı örnekleri
   bu kılavuzda.

## 7. i18n: `dmcDomain.*` anahtarları (öneri)

Sözlük base `93b06085` üzerinde **285 anahtar/dil** (en/tr/ar/ru, dört dilde de aynı küme). `web/i18n.js`'de
`dmcDomain` öneki **yok** (0 satır). Aşağıdaki 8 anahtar 285 → **293** yapar. Bu tablo öneridir; `web/i18n.js`
bu görevde değiştirilmedi.

| Anahtar | TR | EN | AR | RU |
|---|---|---|---|---|
| `dmcDomain.notInContract` | Bu DMC'nin sözleşmesinde kendi alan adı hakkı yok. Önce sözleşmeye ekleyin. | This DMC's contract does not grant an own domain. Add it to the contract first. | لا يمنح عقد هذا الوكيل حق النطاق الخاص. أضفه إلى العقد أولاً. | В договоре этого DMC нет права на собственный домен. Сначала добавьте его в договор. |
| `dmcDomain.invalidDomain` | Geçerli bir alan adı girin, örnek: panel.firma.com | Enter a valid domain, for example panel.firma.com | أدخل نطاقاً صالحاً، مثال: panel.firma.com | Укажите корректный домен, например panel.firma.com |
| `dmcDomain.domainTaken` | Bu alan adı başka bir DMC'de kayıtlı. | This domain is already registered to another DMC. | هذا النطاق مسجل بالفعل لوكيل آخر. | Этот домен уже зарегистрирован за другим DMC. |
| `dmcDomain.notSet` | Önce alan adını kaydedin, sonra doğrulayın. | Save the domain first, then verify it. | احفظ النطاق أولاً ثم تحقق منه. | Сначала сохраните домен, затем проверьте его. |
| `dmcDomain.notVerified` | TXT kaydı bulunamadı ya da eşleşmiyor. Kaydı kontrol edip yeniden doğrulayın. | The TXT record was not found or does not match. Check it and verify again. | لم يتم العثور على سجل TXT أو أنه غير مطابق. تحقق منه وأعد المحاولة. | Запись TXT не найдена или не совпадает. Проверьте её и повторите проверку. |
| `dmcDomain.recordHint` | TXT kaydı: ad {name}, değer {value} | TXT record: name {name}, value {value} | سجل TXT: الاسم {name}، القيمة {value} | Запись TXT: имя {name}, значение {value} |
| `dmcDomain.verified` | Alan adı doğrulandı. | Domain verified. | تم التحقق من النطاق. | Домен подтверждён. |
| `dmcDomain.standardAddress` | Bu DMC standart adresi kullanıyor: {address} | This DMC uses the standard address: {address} | يستخدم هذا الوكيل العنوان القياسي: {address} | Этот DMC использует стандартный адрес: {address} |

Not: `{name}`/`{value}`/`{address}` bugün `t()` tarafından doldurulmaz (`web/i18n.js` düz harita, yer tutucu
yardımcısı yok; #752/#757 notları). Çağıran yer `.replace()` yapmalı ya da `fmt()` eklenmeli; aksi hâlde
kullanıcı süslü parantezi ekranda görür.

## 8. Kapsam dışı: kim ne yapar

| İş | Kim |
|---|---|
| Sözleşmede hak, anahtar | Operatör (`system_admin`) |
| Alan adı + TXT + doğrulama çağrısı | DMC (`master_agency`) |
| DNS bölgesi, TLS sertifikası, vhost/reverse proxy | **Operatör/owner**, repo dışı (PR #937 migration notu) |
| Panel ekranı | Yapılmadı; `web/` işi, bu kılavuzun kapsamı dışı |

Sunucu bugün yalnız **veriyi** tutar (`151_dmc_own_domain.sql:10-31`): hak, anahtar, alan adı, token, doğrulama
zamanı ve iki CHECK (token/doğrulama alan adı olmadan olamaz). Sertifika ya da yönlendirme yazmaz.

## 9. Kanıt tablosu

| Davranış | Kod | Test | Durum |
|---|---|---|---|
| Hak yokken anahtar reddedilir, adres standart kalır | `onboarding-routes.ts:507` | S1-048a (`tests/server/dmc-own-domain.integration.test.ts:129`) | PR #937 |
| Hak + anahtar var, doğrulama yok → standart adres | `:348` | S1-048b (`:150`) | PR #937 |
| Doğrulanmış TXT → kendi alan adı verilir | `:568`, `:348` | S1-048c (`:190`) | PR #937 |
| Askı iki adresi kapatır, geri açılışta doğrulanmış alan adı döner | `:347` | S1-048d (`:231`) | PR #937 |
| Başka kiracı yazamaz/doğrulayamaz | `:493` | S1-048e (`:265`) | PR #937 |
| Haksız yeni sürüm → standart adres | `:319` | S1-048f (`:295`) | PR #937 |
| Alt acente kendi alan adı yok (404) | `:493` | S1-048e ile aynı guard | PR #937 |
| `bed4book.com` reddi, biçim kuralları | `:330` | Test yok | **Boşluk** |
| `DOMAIN_TAKEN` yarışı (benzersiz indeks) | `:541`, `151:20` | Test yok | **Boşluk** |
| Askı sırasında `enable`/`disable` davranışı | `:502`/`:517` | Test yok | **Boşluk** |

Şartname ID'leri: §S1.5 satır 93 (S1-048 tanımı), test ID satırı 103. S1-048'in altı harfi (a-f) test
başlıklarında birebir geçer.

## 10. Short English summary

A DMC gets its own domain (`panel.firma.com`) only when three independent things agree: the **latest** contract
version grants the right (`own_domain_right`), the operator switched it on, and the DMC proved control of the
hostname with a `_bed4book.<domain>` TXT record. Any missing item keeps the standard `<slug>.bed4book.com`
address; a suspended DMC has no address at all.

Operator: put `ownDomainRight: true` into a new contract version, then `POST /api/operator/dmcs/<id>/own-domain/enable`.
A refused enable is `409 OWN_DOMAIN_NOT_IN_CONTRACT`, which is the ordering rule, not a bug. `disable` keeps the
stored proof, so re-enabling needs no new TXT.

DMC: `PUT /api/dmc/own-domain {domain}` returns the token and the exact record to publish; `POST /api/dmc/own-domain/verify`
reads DNS once and either stamps `verified_at` or answers `409 OWN_DOMAIN_NOT_VERIFIED`. Setting a new domain
always clears the proof. `bed4book.com` and its subdomains are refused (`INVALID_DOMAIN`); a second owner gets
`DOMAIN_TAKEN` from the unique index.

Error codes: `OWN_DOMAIN_NOT_IN_CONTRACT`, `INVALID_DOMAIN`, `DOMAIN_TAKEN`, `OWN_DOMAIN_NOT_SET`,
`OWN_DOMAIN_NOT_VERIFIED`, plus `404 NOT_FOUND` for a non-DMC caller and `403 FORBIDDEN` for a DMC on the
operator switch. Eight proposed `dmcDomain.*` keys (dictionary 285 to 293) are in section 7; `web/i18n.js` was
not modified here.

DNS, TLS and vhost provisioning are outside the repository; the operator/owner does them. No panel screen exists
at this base, so today every step is an API call. Code and tests: PR #937 (`feature/dmc-domain-1`, `3757a6e6`);
nothing in this guide exists on base `93b06085` yet.
