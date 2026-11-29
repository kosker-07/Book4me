# WEB-I18N-PARITY — what is left to translate, per language

Issue #849. Base `86bb4331`. Static reading only: no login, no staging run.
Code read: `web/i18n.js`, `web/app.js`, `web/index.html`, `web/header.js`, `web/ai-center.js`,
`web/contract-import.js`, `web/reports.js`, `web/service.js`.
Delivery target: the Claude-PC LANGUAGE block ("all four languages complete on every built screen,
no mixed language, AR right-to-left"). This document is the work list for that block.

**Headline.** The dictionary is not the problem. `web/i18n.js` is complete in all four languages
(283 keys each). The mixed language on screen comes from three places instead:

1. **No `department.*` keys exist**, and `navLabel()` prefixes `nav.` to an id that already carries
   `department.` — so every menu group label misses and falls back to the English literal (§2).
2. **370 hardcoded Turkish strings** bypass `t()` in `web/*.js` / `web/index.html` (§3).
3. **`t()` is a flat map with no interpolation and no plural** — `{n}` reaches the DOM literally
   unless the caller replaces it (§1.3).

## 1. Dictionary parity (`web/i18n.js`)

### 1.1 Counts

| Language | Keys present | Missing vs EN | Equal to EN (copy) |
|---|---|---|---|
| en | 283 | — | — |
| tr | 283 | 0 | — |
| ar | 283 | 0 | 1 (`queryLog.dmc`, value `DMC`) |
| ru | 283 | 0 | 1 (`queryLog.dmc`, value `DMC`) |

So **0 missing keys and 0 real copies**. `queryLog.dmc` is the brand token `DMC` in every language;
it should stay as it is, not be "translated".

### 1.2 The static HTML ships without a language or direction

`web/index.html:2` is `<html lang="en">` with no `dir`. `setLanguage()` does set both
(`web/i18n.js:1095`: `document.documentElement.lang = language` and
`.dir = language === "ar" ? "rtl" : "ltr"`), but only after the module runs and only for the
languages it is called with. So the first paint of an Arabic session is an LTR English document.
Fix: set `lang`/`dir` before first paint (inline in `theme-init.js` or by writing the correct
attributes per language), not only on switch. Details in §5.

### 1.3 `t()` has no formatter

`t(key)` returns `dictionaries[locale]?.[key] ?? dictionaries.en[key] ?? key`. There is no
interpolation and no plural form. Strings that carry counts (`{n}`, `{total}`, `{shown}`) only work
when the caller does `.replace()`. Any new key that needs a count must ship with that replace call,
or `i18n.js` needs a `fmt(key, vars)` helper. Plural is the bigger gap: RU needs three forms and AR
needs dual/plural, so a single `{n}` template cannot be correct in all four languages.

## 2. Menu and department labels (spec S1.2 order)

### 2.1 Root cause

```js
// web/app.js:664
function navLabel(id, fallback) {
  const key = "nav." + id;
  const label = t(key);
  return label === key ? fallback : label;
}
```

Callers pass ids that are already namespaced: `navLabel("department." + id, label)` at
`web/app.js:695` and `:741`. The lookup therefore becomes `nav.department.reservations`, which does
not exist. `grep -c '"department\.' web/i18n.js` is **0**. Result: every department header shows the
English literal from `operatorDepartments` / `dmcDepartments`, in all four languages.

Fix options: (a) add `department.*` keys and pass `department.<id>` through unchanged, or (b) rename
the keys to `nav.department.<id>`. Option (a) is smaller: 20 keys, no caller change beyond dropping
the prefix at `:695`/`:741`.

### 2.2 Operator menu — proposed four-language labels

Order follows the canonical department order agreed on #756. TR values marked *new* are proposals;
the English column is today's literal from `web/app.js:127-139`.

| # | id | EN (today) | TR | AR | RU |
|---|---|---|---|---|---|
| 1 | dashboard | Panel | Panel | لوحة التحكم | Панель |
| 2 | management | Management | Yönetim | الإدارة | Управление |
| 3 | product-contracts | Product & Contracts | Ürün ve Sözleşmeler | المنتجات والعقود | Продукты и договоры |
| 4 | distribution-pricing | Distribution & Pricing | Dağıtım ve Fiyatlama | التوزيع والتسعير | Дистрибуция и ценообразование |
| 5 | reservations | Reservations | Rezervasyonlar | الحجوزات | Бронирования |
| 6 | operations | Operations | Operasyon | العمليات | Операции |
| 7 | soon-flight | Flight | Uçuş | الطيران | Авиарейсы |
| 8 | finance | Finance | Finans | المالية | Финансы |
| 9 | commercial | Commercial | Ticari | التجاري | Коммерция |
| 10 | soon-hr | HR | İK | الموارد البشرية | Кадры |
| 11 | integrations | Integrations | Entegrasyonlar | التكاملات | Интеграции |
| 12 | reports | Reports | Raporlar | التقارير | Отчёты |

### 2.3 DMC menu — proposed four-language labels

Source literals: `web/app.js:141-150`. Only rows whose module is in the DMC package render.

| # | id | EN (today) | TR | AR | RU |
|---|---|---|---|---|---|
| 1 | dashboard | Dashboard | Panel | لوحة التحكم | Панель |
| 2 | my-products | My Products | Ürünlerim | منتجاتي | Мои продукты |
| 3 | reservations | Reservations | Rezervasyonlar | الحجوزات | Бронирования |
| 4 | operations | Operations | Operasyon | العمليات | Операции |
| 5 | finance | Finance | Finans | المالية | Финансы |
| 6 | dmc-subagencies | My Sub-agencies | Alt acentelerim | وكالاتي الفرعية | Мои суб-агентства |
| 7 | management | Management | Yönetim | الإدارة | Управление |
| 8 | reports | Reports | Raporlar | التقارير | Отчёты |

### 2.4 Labels injected outside the department arrays

These are the strings that make the sidebar look Turkish on an English screen. Each is a literal in
`adminNav()`, so the fix is a key, not a translation.

| File:line | Current | Proposed key | TR | EN | AR | RU |
|---|---|---|---|---|---|---|
| `web/app.js:609` | Şirket bilgileri | `nav.platformSettings` | Şirket bilgileri | Company details | بيانات الشركة | Данные компании |
| `web/app.js:610` | Sorgu kayıtları | `nav.queryLog` | Sorgu kayıtları | Query log | سجل الاستعلامات | Журнал запросов |
| `web/app.js:611` | Entegrasyonlar | `nav.integrations` (exists) | Entegrasyonlar | Integrations | التكاملات | Интеграции |
| `web/app.js:615` | Pazar yeri dağıtımı | `nav.marketplace` | Pazar yeri dağıtımı | Marketplace distribution | التوزيع في السوق | Дистрибуция на маркетплейсе |
| `web/app.js:617` | AI Center | `nav.aiCenter` | AI Merkezi | AI Center | مركز الذكاء الاصطناعي | AI-центр |
| `web/app.js:620` | Alt acentelerim | `nav.dmcSubagencies` | Alt acentelerim | My Sub-agencies | وكالاتي الفرعية | Мои суб-агентства |
| `web/app.js:621` | Kredi onayları | `nav.dmcApprovals` | Kredi onayları | Credit approvals | موافقات الائتمان | Кредитные согласования |

Note: `nav.integrations` already exists and is used for the route button, so line 611 only needs the
literal replaced by `t('nav.integrations')`. `AI Center` is English-only today, which is a mixed-language
seam on a Turkish screen — the TR value needs the owner's wording (`AI Merkezi` is the literal
translation; `AI Center` may be a brand decision, so flag it).

## 3. Hardcoded strings that bypass `t()`

370 strings with at least three Turkish characters, found with
`"([^"\n]{2,})"` over `web/*.js` + `web/index.html`, excluding the dictionary file itself.

| File | Count | Note |
|---|---|---|
| `web/app.js` | 279 | screens, dialogs, toasts, table headers |
| `web/contract-import.js` | 37 | import grid + validation messages |
| `web/service.js` | 35 | error catalogue — already listed with 4-language values in `docs/analysis/I18N-ERRTEXT.md` (#823), not repeated here |
| `web/reports.js` | 14 | report titles + column headers |
| `web/index.html` | 5 | static aria-labels and the login screen |

`web/ai-center.js`, `web/finance.js`, `web/dmc-panel.js`, `web/query-log.js` contain **0** Turkish
literals: they are already keyed (`ai.*`, `finance.*`, `dmc.*`, `queryLog.*`). Their risk is not
"hardcoded" but "English-only key values", which §1 covers.

### 3.1 Inventory

Full generated table with `file:line`, the current Turkish text and a proposed key: §A.
The key names there are mechanical (`dosya.okunamadi...`), so treat them as placeholders —
Claude-PC should rename to the screen's namespace while implementing, and add the four values in the
same change.

**Why AR/RU values are not filled per row here.** 370 rows × 4 languages is ~1,480 cells of UI copy.
Generated translations for that volume would land as unreviewed text on live screens, and the reviewer
cannot tell a good row from a bad one. The order that works: §2 (menus, 27 rows, complete above) first,
then per screen in the priority order below, authoring the values screen by screen.

### 3.2 Suggested order (highest user impact first)

1. `web/index.html` (5) + login screen — first screen every user sees.
2. `web/app.js` search + result cards + filters — the pilot's main flow.
3. `web/app.js` booking form + booking detail + status labels.
4. `web/app.js` DMC panel + approvals.
5. `web/reports.js` (14), `web/contract-import.js` (37).
6. `web/app.js` toasts and admin dialogs (long tail).

## 4. Count table

| Language | Keys present | Missing | Copied | Menu labels localized today | Hardcoded strings still to key |
|---|---|---|---|---|---|
| TR | 283 | 0 | 0 | 0 of 12 operator, 0 of 8 DMC | 370 (same inventory, TR text is the source) |
| EN | 283 | 0 | 0 | 0 (English literals fall through) | — |
| AR | 283 | 0 | 1 (brand) | 0 | — |
| RU | 283 | 0 | 1 (brand) | 0 | — |

Reading the table: the dictionary is done, the wiring is not. Two code changes unlock most of it —
`department.*` keys + `navLabel` prefix (§2.1), and `dir="rtl"` on the document (§5).

## 5. AR right-to-left

Not a translation issue but part of the same LANGUAGE block. At base:

- `web/index.html:2` has no `dir` attribute; `setLanguage()` does set `dir` at runtime
  (`web/i18n.js:1095`), so the gap is first paint, not the switch.
- `web/styles.css` has **0** logical inset properties (`inset-inline-start/end`) and 2 physical
  `left:`/`right:` declarations, so an RTL document mirrors the text but not the layout.
- The `←` back glyph is a literal in the route header.

The rule: set `lang` and `dir` together from the same language switch, use logical inset properties
(`inset-inline-start`), and flip the arrow glyph by CSS, not by string replacement.

## A. Appendix — generated inventory

Key names below are mechanical placeholders (see §3.1). Line numbers are base `86bb4331`.

#### `web/contract-import.js` — 37 strings

| Line | Current text (TR) | Proposed key |
|---|---|---|
| 4 | Dosya okunamadı. Geçerli bir .xlsx sözleşme dosyası seçin. | `dosya.okunamadi.gecerli.bir.xlsx.sozlesme.dosyas` |
| 4 | Dosya 10 MB sınırını aşıyor. | `dosya.10.mb.sinirini.asiyor` |
| 4 | Dosyada otel/oda bloğu bulunamadı. | `dosyada.otel.oda.blogu.bulunamadi` |
| 5 | Bu dosya daha önce yüklenmiş. | `bu.dosya.daha.once.yuklenmis` |
| 5 | Bu önizleme zaten kaydedildi. | `bu.onizleme.zaten.kaydedildi` |
| 5 | İptal ve ödeme koşulları eksik veya geçersiz. | `i.ptal.ve.odeme.kosullari.eksik.veya.gecersiz` |
| 6 | Sözleşmenin ait olduğu DMC\ | `sozlesmenin.ait.oldugu.dmc` |
| 7 | Çift kişilik oda fiyatı yok | `cift.kisilik.oda.fiyati.yok` |
| 7 | Geçersiz tarih aralığı | `gecersiz.tarih.araligi` |
| 7 | Dönemler çakışıyor, sonraki dönem geçerli | `donemler.cakisiyor.sonraki.donem.gecerli` |
| 7 | Para birimi okunamadı | `para.birimi.okunamadi` |
| 7 | Otel adı okunamadı | `otel.adi.okunamadi` |
| 25 | Ücretsiz iptal (girişten kaç gün önceye kadar) | `ucretsiz.iptal.giristen.kac.gun.onceye.kadar` |
| 26 | İptal cezası türü | `i.ptal.cezasi.turu` |
| 26 | Yüzde | `yuzde` |
| 27 | İptal cezası değeri | `i.ptal.cezasi.degeri` |
| 28 | No-show cezası türü | `no.show.cezasi.turu` |
| 28 | Yüzde | `yuzde` |
| 29 | No-show cezası değeri | `no.show.cezasi.degeri` |
| 30 | Ödeme vadesi (girişten kaç gün önce) | `odeme.vadesi.giristen.kac.gun.once` |
| 40 | Bölge | `bolge` |
| 40 | Fiyat aralığı | `fiyat.araligi` |
| 40 | Uyarılar | `uyarilar` |
| 43 |  seç | `sec` |
| 50 |  uyarı | `uyari` |
| 62 | Sözleşme dosyası (.xlsx, en fazla 10 MB) | `sozlesme.dosyasi.xlsx.en.fazla.10.mb` |
| 64 | Seçin | `secin` |
| 65 | Önce önizleme gösterilir; onaylamadan hiçbir şey kaydedilmez. Fiyatlar çift kişilik oda fiyatıdır. | `once.onizleme.gosterilir.onaylamadan.hicbir.sey.` |
| 66 | Önizle | `onizle` |
| 71 | Sözleşme yükle (Excel) | `sozlesme.yukle.excel` |
| 79 | En az bir otel seçin. | `en.az.bir.otel.secin` |
| 82 | Önizleme ·  | `onizleme` |
| 83 | İptal ve ödeme koşulları (zorunlu, tüm fiyat planlarına uygulanır) | `i.ptal.ve.odeme.kosullari.zorunlu.tum.fiyat.plan` |
| 90 | Yeni oteller "taslak" olarak açılır; Oteller ekranından kontrol edip yayına alın. | `yeni.oteller.taslak.olarak.acilir.oteller.ekrani` |
| 98 | Sonuç | `sonuc` |
| 100 | Önizleme | `onizleme` |
| 101 | Son yüklemeler | `son.yuklemeler` |

#### `web/reports.js` — 14 strings

| Line | Current text (TR) | Proposed key |
|---|---|---|
| 5 | Onaylı | `onayli` |
| 5 | İptal | `i.ptal` |
| 5 | Kredi onayı bekliyor | `kredi.onayi.bekliyor` |
| 12 | Tümü | `tumu` |
| 13 | Giriş tarihi (başlangıç) | `giris.tarihi.baslangic` |
| 13 | Giriş tarihi (bitiş) | `giris.tarihi.bitis` |
| 16 | Filtre geçersiz. | `filtre.gecersiz` |
| 18 | Raporu göster | `raporu.goster` |
| 20 | Satış raporu | `satis.raporu` |
| 26 | Sayılan (iptal/ret hariç) | `sayilan.iptal.ret.haric` |
| 31 | Giriş | `giris` |
| 31 | Çıkış | `cikis` |
| 31 | Satıcı | `satici` |
| 31 | Alıcı | `alici` |

#### `web/index.html` — 5 strings

| Line | Current text (TR) | Proposed key |
|---|---|---|
| 3 | >Rezervasyonlarım</button><button type= | `rezervasyonlarim.button.button.type` |
| 3 | >Görünüm</span><select id= | `gorunum.span.select.id` |
| 3 | >Sistemle Aynı</option><option value= | `sistemle.ayni.option.option.value` |
| 3 | >Gündüz</option><option value= | `gunduz.option.option.value` |
| 5 | Ana menü | `ana.menu` |

#### `web/service.js` — 35 strings

| Line | Current text (TR) | Proposed key |
|---|---|---|
| 5 | Bu satıcı, alıcı ve otel için zaten bir kural var. Mevcut kuralı düzenleyin. | `bu.satici.alici.ve.otel.icin.zaten.bir.kural.var` |
| 6 | Kural bilgileri geçersiz. | `kural.bilgileri.gecersiz` |
| 7 | Satıcı bir DMC olmalıdır. | `satici.bir.dmc.olmalidir` |
| 8 | Alıcı bir DMC olmalıdır. | `alici.bir.dmc.olmalidir` |
| 9 | Satıcı ve alıcı aynı DMC olamaz. | `satici.ve.alici.ayni.dmc.olamaz` |
| 10 | Seçilen otel satıcı DMC'ye ait değil. | `secilen.otel.satici.dmc.ye.ait.degil` |
| 11 | E-posta veya şifre hatalı. | `e.posta.veya.sifre.hatali` |
| 13 | Çok fazla giriş denemesi. Daha sonra tekrar deneyin. | `cok.fazla.giris.denemesi.daha.sonra.tekrar.deney` |
| 15 | Gönderilen bilgiler geçersiz. | `gonderilen.bilgiler.gecersiz` |
| 16 | Fiyat değişti. Yeni arama yapın. | `fiyat.degisti.yeni.arama.yapin` |
| 17 | Kontenjan tükendi. Yeni arama yapın. | `kontenjan.tukendi.yeni.arama.yapin` |
| 18 | Güncel döviz kuru bulunamadı. | `guncel.doviz.kuru.bulunamadi` |
| 19 | Ödeme para birimi desteklenmiyor. | `odeme.para.birimi.desteklenmiyor` |
| 21 | Mevcut şifre hatalı. | `mevcut.sifre.hatali` |
| 22 | Şifre en az 12 karakter olmalı. | `sifre.en.az.12.karakter.olmali` |
| 23 | Teklif süresi doldu. Yeniden arayın. | `teklif.suresi.doldu.yeniden.arayin` |
| 24 | Misafir sayısı arama koşullarıyla eşleşmiyor. | `misafir.sayisi.arama.kosullariyla.eslesmiyor` |
| 26 | Ana misafirin milliyeti aile milliyetiyle eşleşmiyor. | `ana.misafirin.milliyeti.aile.milliyetiyle.eslesm` |
| 28 | Bu durum değişikliği yapılamaz. | `bu.durum.degisikligi.yapilamaz` |
| 30 | Voucher yalnızca onaylı rezervasyonda alınabilir. | `voucher.yalnizca.onayli.rezervasyonda.alinabilir` |
| 31 | Bu ürün acentenize açık değil. | `bu.urun.acentenize.acik.degil` |
| 32 | Rezervasyon bulunamadı. | `rezervasyon.bulunamadi` |
| 33 | İşlem anahtarı eksik. | `i.slem.anahtari.eksik` |
| 34 | Teklif geçersiz. | `teklif.gecersiz` |
| 35 | Oda kapasitesi aşıldı. | `oda.kapasitesi.asildi` |
| 36 | Aile için tek milliyet girilmelidir. | `aile.icin.tek.milliyet.girilmelidir` |
| 37 | Kontrat artık geçerli değil. | `kontrat.artik.gecerli.degil` |
| 38 | Aile milliyeti bu kontrata uygun değil. | `aile.milliyeti.bu.kontrata.uygun.degil` |
| 39 | Kontenjan mevcut rezervasyonlardan düşük olamaz. | `kontenjan.mevcut.rezervasyonlardan.dusuk.olamaz` |
| 40 | Yayın bilgileri geçersiz. | `yayin.bilgileri.gecersiz` |
| 41 | Oda bilgileri geçersiz. | `oda.bilgileri.gecersiz` |
| 42 | Fiyat planı bilgileri geçersiz. | `fiyat.plani.bilgileri.gecersiz` |
| 55 | İşlem başarısız:  | `i.slem.basarisiz` |
| 85 | Bağlantı hatası | `baglanti.hatasi` |
| 126 | Rol doğrulaması başarısız | `rol.dogrulamasi.basarisiz` |

#### `web/app.js` — 279 strings

| Line | Current text (TR) | Proposed key |
|---|---|---|
| 75 | Sistem yöneticisi | `sistem.yoneticisi` |
| 113 | Sözleşme yükle | `sozlesme.yukle` |
| 115 | Acenteler ve kullanıcılar | `acenteler.ve.kullanicilar` |
| 117 | Hesabım | `hesabim` |
| 118 | Transfer · Yakında | `transfer.yakinda` |
| 119 | Tur · Yakında | `tur.yakinda` |
| 120 | Uçak · Yakında | `ucak.yakinda` |
| 123 | Rebooking · Yakında | `rebooking.yakinda` |
| 124 | Entegrasyonlar / H2H · Yakında | `entegrasyonlar.h2h.yakinda` |
| 125 | Platform markası · Yakında | `platform.markasi.yakinda` |
| 196 | Nasıl çalışır? | `nasil.calisir` |
| 200 | Bir kural, satıcı DMC'nin otellerini başka bir DMC'nin alt acentelerine açar ya da kapatır. Kapalı kuralı her zaman açık kuralından üstündür. | `bir.kural.satici.dmc.nin.otellerini.baska.bir.dm` |
| 204 | Bir alt acenteye elle açılmış ya da kapatılmış yayın varsa o yayın geçerlidir; kural onu değiştirmez. Kuralla açılan satışlarda platform kârı ve alıcı DMC kârı uygulanır. Hizmet bedeli satış fiyatını değiştirmez. | `bir.alt.acenteye.elle.acilmis.ya.da.kapatilmis.y` |
| 213 | Satıcı DMC | `satici.dmc` |
| 214 | Alıcı | `alici` |
| 217 | Platform kârı % | `platform.k.ri` |
| 220 | İşlem | `i.slem` |
| 239 | Tüm DMC'ler | `tum.dmc.ler` |
| 240 | Tüm oteller | `tum.oteller` |
| 241 | Açık | `acik` |
| 241 | Kapalı | `kapali` |
| 252 | Silmek için tekrar basın | `silmek.icin.tekrar.basin` |
| 271 | Pasifleştir | `pasiflestir` |
| 271 | Etkinleştir | `etkinlestir` |
| 277 | Kapalı yap | `kapali.yap` |
| 277 | Açık yap | `acik.yap` |
| 293 | Henüz dağıtım kuralı yok. Kural eklenene kadar DMC'lerin otelleri yalnızca kendi alt acentelerine ve elle açılan yayınlara görünür. | `henuz.dagitim.kurali.yok.kural.eklenene.kadar.dm` |
| 296 | Dağıtım kuralları ( | `dagitim.kurallari` |
| 318 | Açık (satışa aç) | `acik.satisa.ac` |
| 319 | Kapalı (satışa kapat) | `kapali.satisa.kapat` |
| 355 | Satıcı DMC | `satici.dmc` |
| 356 | Alıcı DMC | `alici.dmc` |
| 359 | Platform kârı (%) | `platform.k.ri` |
| 360 | Not (isteğe bağlı) | `not.istege.bagli` |
| 362 | Kuralı kaydet | `kurali.kaydet` |
| 397 |  envanter günü | `envanter.gunu` |
| 398 |  yayın | `yayin` |
| 404 | ". Yalnızca taslak/pasif ve boş otel silinebilir. | `yalnizca.taslak.pasif.ve.bos.otel.silinebilir` |
| 406 | Otel silinemez, önce kaldırın:  | `otel.silinemez.once.kaldirin` |
| 414 | Oturum sona erdi. Yeniden giriş yapın. | `oturum.sona.erdi.yeniden.giris.yapin` |
| 609 | Şirket bilgileri | `sirket.bilgileri` |
| 610 | Sorgu kayıtları | `sorgu.kayitlari` |
| 615 | Pazar yeri dağıtımı | `pazar.yeri.dagitimi` |
| 621 | Kredi onayları | `kredi.onaylari` |
| 800 | Veri yüklenemedi. | `veri.yuklenemedi` |
| 807 | Şirket unvanı | `sirket.unvani` |
| 810 | Vergi numarası | `vergi.numarasi` |
| 836 | Şirket bilgileri kaydedildi. | `sirket.bilgileri.kaydedildi` |
| 841 | Şirket bilgileri | `sirket.bilgileri` |
| 850 | Bu modül için kullanılabilir API veya tamamlanmış arayüz henüz bulunmuyor. | `bu.modul.icin.kullanilabilir.api.veya.tamamlanmi` |
| 852 | Yakında | `yakinda` |
| 895 | Mevcut şifre | `mevcut.sifre` |
| 896 | Yeni şifre (en az 12 karakter) | `yeni.sifre.en.az.12.karakter` |
| 897 | Şifreyi değiştir | `sifreyi.degistir` |
| 903 | Yeni şifre en az 12 karakter olmalı. | `yeni.sifre.en.az.12.karakter.olmali` |
| 911 | Şifre değiştirildi. Yeniden giriş yapın. | `sifre.degistirildi.yeniden.giris.yapin` |
| 916 | Hesap güvenliği | `hesap.guvenligi` |
| 1094 | Rezervasyon kayıtları | `rezervasyon.kayitlari` |
| 1097 | Henüz rezervasyon yok. | `henuz.rezervasyon.yok` |
| 1244 |  yetişkin,  | `yetiskin` |
| 1246 |  çocuk | `cocuk` |
| 1248 |  yaş) | `yas` |
| 1275 |  · Ödeme:  | `odeme` |
| 1291 | Taslağı gönder | `taslagi.gonder` |
| 1299 | İptal et | `i.ptal.et` |
| 1312 | Durumu güncelle | `durumu.guncelle` |
| 1316 |  olarak değiştirilsin mi? | `olarak.degistirilsin.mi` |
| 1330 | Proforma yeniden düzenle | `proforma.yeniden.duzenle` |
| 1336 | Proforma yeniden düzenlendi. | `proforma.yeniden.duzenlendi` |
| 1345 | Rezervasyon detayı | `rezervasyon.detayi` |
| 1351 | Listeye dön | `listeye.don` |
| 1406 | Tümü | `tumu` |
| 1406 | Seçin | `secin` |
| 1414 | Acente tek paket fiyatı görür. Giriş saati 15:00; en fazla 21 gece (otel kontratı aksi belirtmedikçe). Çocuk fiyatı otelin kontrattaki yaş bantlarına göre. | `acente.tek.paket.fiyati.gorur.giris.saati.15.00.` |
| 1426 | Sonuçlar | `sonuclar` |
| 1432 | Fiyat aralığı | `fiyat.araligi` |
| 1439 | Tümü | `tumu` |
| 1444 | Fiyat aralığı | `fiyat.araligi` |
| 1445 | Yıldız | `yildiz` |
| 1446 | İptal koşulu | `i.ptal.kosulu` |
| 1455 | Sonuçlar arama sonrası burada aşağı doğru açılır | `sonuclar.arama.sonrasi.burada.asagi.dogru.acilir` |
| 1459 | Sırala | `sirala` |
| 1463 | Sırala | `sirala` |
| 1470 | [otel görseli] | `otel.gorseli` |
| 1473 | [Otel adı] | `otel.adi` |
| 1474 | [bölge] · [konsept] · [oda tipi] | `bolge.konsept.oda.tipi` |
| 1475 | Uçuş + otel + transfer · [iptal koşulu] | `ucus.otel.transfer.iptal.kosulu` |
| 1482 | Seç | `sec` |
| 1484 | Seçilecek paket yok | `secilecek.paket.yok` |
| 1485 | Paket fiyatı | `paket.fiyati` |
| 1494 | Giriş – Çıkış seçin | `giris.cikis.secin` |
| 1501 | Giriş ve çıkış tarihleri | `giris.ve.cikis.tarihleri` |
| 1528 | Önceki ay | `onceki.ay` |
| 1534 | Çıkış tarihini seçin | `cikis.tarihini.secin` |
| 1534 | Giriş tarihini seçin | `giris.tarihini.secin` |
| 1592 | Önceki aramalar | `onceki.aramalar` |
| 1637 | İkamet ülkesi | `i.kamet.ulkesi` |
| 1643 | İki harfli ISO ülke kodu | `i.ki.harfli.iso.ulke.kodu` |
| 1687 | Yetişkin | `yetiskin` |
| 1688 | Çocuk | `cocuk` |
| 1694 | Çocuk  | `cocuk` |
| 1694 |  yaşı | `yasi` |
| 1699 | Yaş seçin | `yas.secin` |
| 1709 | Kaldır | `kaldir` |
| 1726 |  yetişkin ·  | `yetiskin` |
| 1726 |  çocuk | `cocuk` |
| 1747 | Seçili uçuş | `secili.ucus` |
| 1757 | Uçuşu değiştir | `ucusu.degistir` |
| 1759 | Seçili uçuş yok. Uçuş listesi uydurulmaz. | `secili.ucus.yok.ucus.listesi.uydurulmaz` |
| 1765 | Bölge / Otel | `bolge.otel` |
| 1767 | Giriş – Çıkış | `giris.cikis` |
| 1769 | Uçuş tarihlerinden | `ucus.tarihlerinden` |
| 1795 | Paket arama servisi bağlı değil. Sonuç uydurulmaz. | `paket.arama.servisi.bagli.degil.sonuc.uydurulmaz` |
| 1818 | Uçuş tipi | `ucus.tipi` |
| 1819 | Gidiş-dönüş | `gidis.donus` |
| 1819 | Tek yön | `tek.yon` |
| 1860 |  yetişkin ·  | `yetiskin` |
| 1860 |  çocuk | `cocuk` |
| 1865 | Çocuk  | `cocuk` |
| 1865 |  yaşı | `yasi` |
| 1869 | Yaş seçin | `yas.secin` |
| 1884 | Yetişkin | `yetiskin` |
| 1884 | Çocuk | `cocuk` |
| 1897 | Araç tipi | `arac.tipi` |
| 1897 | Minibüs | `minibus` |
| 1897 | Tek yön | `tek.yon` |
| 1897 | Gidiş-dönüş | `gidis.donus` |
| 1899 | Özel | `ozel` |
| 1899 | Türkçe | `turkce` |
| 1900 | Aktarmasız | `aktarmasiz` |
| 1905 | : Tümü | `tumu` |
| 1920 |  araması için bağlı servis bulunmuyor. Sonuç uydurulmaz. | `aramasi.icin.bagli.servis.bulunmuyor.sonuc.uydur` |
| 1923 |  arama servisi henüz bağlı değil. Sonuç uydurulmaz. | `arama.servisi.henuz.bagli.degil.sonuc.uydurulmaz` |
| 1932 | Ürün türü | `urun.turu` |
| 1937 | Alış noktası | `alis.noktasi` |
| 1937 | Bırakış noktası | `birakis.noktasi` |
| 1938 | Bölge / Tur | `bolge.tur` |
| 1938 | Katılımcı | `katilimci` |
| 1939 | Uçuşlar | `ucuslar` |
| 1939 | Uçuşlar | `ucuslar` |
| 1939 | Kalkış | `kalkis` |
| 1939 | Varış | `varis` |
| 1939 | Gidiş | `gidis` |
| 1939 | Dönüş | `donus` |
| 1956 | Bu ürünün arama ekranı sonraki adımda. Kayıtlı veri yok. | `bu.urunun.arama.ekrani.sonraki.adimda.kayitli.ve` |
| 1982 | Lokasyon / otel adı (sonuçlarda filtrelenir) | `lokasyon.otel.adi.sonuclarda.filtrelenir` |
| 1988 | Giriş – Çıkış | `giris.cikis` |
| 2029 | Konaklama 1–60 gece olmalı; tarih geçmişte olamaz. | `konaklama.1.60.gece.olmali.tarih.gecmiste.olamaz` |
| 2040 | Her odada en az bir yetişkin olmalı; oda kapasitesi ve çocuk yaşlarını kontrol edin. | `her.odada.en.az.bir.yetiskin.olmali.oda.kapasite` |
| 2043 | Ailenin tamamı için iki harfli tek milliyet kodu girin. | `ailenin.tamami.icin.iki.harfli.tek.milliyet.kodu` |
| 2068 | Gerçek müsaitlik sorgulanıyor… | `gercek.musaitlik.sorgulaniyor` |
| 2080 | Arama başarısız. | `arama.basarisiz` |
| 2100 | Ailenin milliyeti (ISO ülke kodu) | `ailenin.milliyeti.iso.ulke.kodu` |
| 2148 | Otel adı | `otel.adi` |
| 2151 | Sıralama | `siralama` |
| 2195 | Daha fazla göster | `daha.fazla.goster` |
| 2235 | Bu koşullarda sonuç bulunamadı. | `bu.kosullarda.sonuc.bulunamadi` |
| 2245 | Belirtilmemiş | `belirtilmemis` |
| 2262 |  yetişkin ·  | `yetiskin` |
| 2264 |  çocuk | `cocuk` |
| 2277 | Ödeme:  | `odeme` |
| 2283 | Teklif detayı | `teklif.detayi` |
| 2308 | Belirtilmemiş | `belirtilmemis` |
| 2321 | İptal ve ödeme koşulları:  | `i.ptal.ve.odeme.kosullari` |
| 2333 |  (tüm odalar) | `tum.odalar` |
| 2333 |  (oda başı) | `oda.basi` |
| 2338 | Rezervasyona geç | `rezervasyona.gec` |
| 2339 | Aramaya dön | `aramaya.don` |
| 2341 | Teklif ayrıntıları | `teklif.ayrintilari` |
| 2372 | Yetişkin  | `yetiskin` |
| 2372 | Çocuk  | `cocuk` |
| 2387 | Rezervasyonu oluştur | `rezervasyonu.olustur` |
| 2393 | Taslak oluştur | `taslak.olustur` |
| 2404 | Diğer misafirler | `diger.misafirler` |
| 2435 | Aile milliyeti aramada seçilen milliyetle aynı olmalı. | `aile.milliyeti.aramada.secilen.milliyetle.ayni.o` |
| 2449 | Rezervasyon isteği alındı. | `rezervasyon.istegi.alindi` |
| 2459 | Fiyat veya kontenjan değişti. Lütfen yeniden arama yapın. | `fiyat.veya.kontenjan.degisti.lutfen.yeniden.aram` |
| 2470 | Onaylandı | `onaylandi` |
| 2472 | İptal edildi | `i.ptal.edildi` |
| 2584 | Vazgeç | `vazgec` |
| 2651 | Yönet | `yonet` |
| 2657 | Otel silinsin mi? Yalnızca boş ve taslak/pasif otel silinebilir. | `otel.silinsin.mi.yalnizca.bos.ve.taslak.pasif.ot` |
| 2696 | Yeni otel oluştur | `yeni.otel.olustur` |
| 2700 | Otel adı | `otel.adi` |
| 2720 | Otellere dön | `otellere.don` |
| 2723 | Otel bilgilerini düzenle | `otel.bilgilerini.duzenle` |
| 2727 | Otel adı | `otel.adi` |
| 2763 |  yetişkin /  | `yetiskin` |
| 2765 |  çocuk | `cocuk` |
| 2770 | Odayı düzenle | `odayi.duzenle` |
| 2775 | Oda düzenle | `oda.duzenle` |
| 2779 | Oda adı | `oda.adi` |
| 2780 | Yetişkin kapasitesi | `yetiskin.kapasitesi` |
| 2782 | Çocuk kapasitesi | `cocuk.kapasitesi` |
| 2812 | Oda silinsin mi? Yalnızca fiyat planı olmayan oda silinebilir. | `oda.silinsin.mi.yalnizca.fiyat.plani.olmayan.oda` |
| 2827 | Fiyat planı ekle | `fiyat.plani.ekle` |
| 2853 | Yayınlar | `yayinlar` |
| 2859 | Düzenle | `duzenle` |
| 2868 | Fiyat planı silinsin mi? Yalnızca rezervasyonu olmayan plan silinebilir. | `fiyat.plani.silinsin.mi.yalnizca.rezervasyonu.ol` |
| 2881 | Fiyat planı ·  | `fiyat.plani` |
| 2891 | Oda adı | `oda.adi` |
| 2892 | Açıklama | `aciklama` |
| 2893 | Yetişkin kapasitesi | `yetiskin.kapasitesi` |
| 2894 | Çocuk kapasitesi | `cocuk.kapasitesi` |
| 2910 | Kontrat yönetimi | `kontrat.yonetimi` |
| 2925 | Satıcı tüzel kişi | `satici.tuzel.kisi` |
| 2952 | Koşullar eksik – yayınlanamaz | `kosullar.eksik.yayinlanamaz` |
| 2956 | Girişe  | `girise` |
| 2958 |  gün kalana kadar ücretsiz iptal, sonrasında  | `gun.kalana.kadar.ucretsiz.iptal.sonrasinda` |
| 2962 | . Ödeme: girişten  | `odeme.giristen` |
| 2964 |  gün önce. | `gun.once` |
| 2969 | Ücretsiz iptal günü | `ucretsiz.iptal.gunu` |
| 2971 | İptal cezası türü | `i.ptal.cezasi.turu` |
| 2975 | Yüzde | `yuzde` |
| 2979 | İptal cezası değeri | `i.ptal.cezasi.degeri` |
| 2981 | No-show cezası türü | `no.show.cezasi.turu` |
| 2985 | Yüzde | `yuzde` |
| 2990 | No-show cezası değeri | `no.show.cezasi.degeri` |
| 2996 | Ödeme vadesi (girişten kaç gün önce) | `odeme.vadesi.giristen.kac.gun.once` |
| 3027 | Otele dön | `otele.don` |
| 3032 | Yeni fiyat planı ·  | `yeni.fiyat.plani` |
| 3052 | Otele dön | `otele.don` |
| 3055 | Fiyat planı düzenle | `fiyat.plani.duzenle` |
| 3064 | Hayır | `hayir` |
| 3077 | Otele dön | `otele.don` |
| 3096 | Tarih aralığı güncelle | `tarih.araligi.guncelle` |
| 3100 | Başlangıç | `baslangic` |
| 3101 | Bitiş (dahil) | `bitis.dahil` |
| 3112 | Otele dön | `otele.don` |
| 3126 | Yayını kapat | `yayini.kapat` |
| 3126 | Yayını aç | `yayini.ac` |
| 3127 | Yayın durumu değiştirilsin mi? | `yayin.durumu.degistirilsin.mi` |
| 3138 | Yayın silinsin mi? | `yayin.silinsin.mi` |
| 3160 | Acenteye yayınla | `acenteye.yayinla` |
| 3169 | Markup türü | `markup.turu` |
| 3170 | Yüzde | `yuzde` |
| 3173 | Markup değeri | `markup.degeri` |
| 3192 | Kontrat detayı | `kontrat.detayi` |
| 3197 | Milliyet kuralı | `milliyet.kurali` |
| 3209 | Kuralı sil | `kurali.sil` |
| 3210 | Milliyet kuralı silinsin mi? | `milliyet.kurali.silinsin.mi` |
| 3222 | Kontrat düzenle | `kontrat.duzenle` |
| 3228 | Satıcı tüzel kişi | `satici.tuzel.kisi` |
| 3250 | Milliyet kuralı ekle | `milliyet.kurali.ekle` |
| 3256 | Hariç tut | `haric.tut` |
| 3258 | Ülke kodu (ISO 2) | `ulke.kodu.iso.2` |
| 3266 | Pazar grubu kuralı ekle | `pazar.grubu.kurali.ekle` |
| 3272 | Hariç tut | `haric.tut` |
| 3289 |  · ülkeleri düzenle | `ulkeleri.duzenle` |
| 3294 | Ülke kodları (virgülle) | `ulke.kodlari.virgulle` |
| 3318 | Ülke kodları (virgülle) | `ulke.kodlari.virgulle` |
| 3343 | Pasifleştir | `pasiflestir` |
| 3343 | Etkinleştir | `etkinlestir` |
| 3344 | Para birimi durumu değiştirilsin mi? | `para.birimi.durumu.degistirilsin.mi` |
| 3357 | Güncel kurlar | `guncel.kurlar` |
| 3418 | Tür | `tur` |
| 3418 | Bağlı olduğu DMC | `bagli.oldugu.dmc` |
| 3418 | İşlem | `i.slem` |
| 3426 | DMC atanmamış | `dmc.atanmamis` |
| 3432 | Düzenle | `duzenle` |
| 3436 | Acente düzenle | `acente.duzenle` |
| 3445 | Hayır | `hayir` |
| 3454 | Pazar yeri DMC kârı (%) | `pazar.yeri.dmc.k.ri` |
| 3470 | Bağlı olduğu DMC | `bagli.oldugu.dmc` |
| 3500 | Pasifleştir | `pasiflestir` |
| 3500 | Etkinleştir | `etkinlestir` |
| 3527 | İşlem | `i.slem` |
| 3541 | Düzenle | `duzenle` |
| 3545 | Kullanıcı düzenle | `kullanici.duzenle` |
| 3554 | Hayır | `hayir` |
| 3582 | Kullanıcılar ( | `kullanicilar` |
| 3587 | Acente adı | `acente.adi` |
| 3589 | Acente türü | `acente.turu` |
| 3600 | Bağlı olduğu DMC | `bagli.oldugu.dmc` |
| 3610 | Acente oluştur | `acente.olustur` |
| 3631 | Şifre (en az 12 karakter) | `sifre.en.az.12.karakter` |
| 3650 | Kullanıcı oluştur | `kullanici.olustur` |
| 3657 | Bu rol için acente seçin. | `bu.rol.icin.acente.secin` |
| 3665 | Yeni kullanıcı | `yeni.kullanici` |
