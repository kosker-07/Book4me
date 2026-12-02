# PROD-MKT-CASES - MARKET kolonu is kurallari, 4 dilli hata metinleri, pilot verisi

Olcum: PR #1250 (`feature/prod-mkt-1` @ `623c96cd`), taban `ae098cda`.
Kaynak: PR #1250 aciklamasi + test basliklari (`tests/server/contract-import-market.integration.test.ts`,
Q4-T1..Q4-T8 + Q4-T1b). Kod okunmadi (gorev adimi 2).
Spec: S1-021 Q4 (contract import MARKET), S1.30 §2b kalem 1 (Pazarlar), is #1249.
Onemli: MARKET okuma kodu taban `ae098cda`'da **yok**; davranis yalniz #1250 birlesince gecerli.

## 1. Kural onceligi (PR #1250, Q4)

| MARKET hucresi | Sonuc |
| --- | --- |
| bos | kural yazilmaz; kural yok = genel pazar (Q4-T3) |
| ISO-2 ulke kodu (`DE`) | o ulke icin tek include kurali; ayni kodlu pazar grubunu yener (Q4-T1, Q4-T6) |
| pazar grubu kodu veya adi (`BALKAN`) | o grup icin tek include kurali (Q4-T2) |
| hucre icinde ayirici (`DE,FR`) | satir hatasi `MARKET_MULTI`, mesaj izinli bicimi soyler (Q4-T7) |
| taninmayan deger (`XX`) | satir hatasi `MARKET_UNKNOWN`, mesaj izinli bicimi soyler (Q4-T4) |

Ek kurallar: import fiyat yazmaz, yalnizca uygunluk (eligibility) yazar; operatorun elle yazdigi
kurali silmez/degistirmez; ayni include kurali yeniden kullanilir, ciftlenmez. Confirm gecersiz
satiri `INVALID_MARKET` nedeniyle atlar, ayni dosyanin gecerli satirlarini yayinlar.

## 2. Islenmis vakalar (18)

"Kim gorur" kolonu, kural yazildiktan sonra fiyati hangi pazar gorur sorusunu yanitlar.

| # | MARKET hucresi | Beklenen kural / hata | Hata kodu | Kim gorur |
| --- | --- | --- | --- | --- |
| C01 | `DE` | ulke include kurali DE | - | yalniz DE |
| C02 | `TR` | ulke include kurali TR | - | yalniz TR |
| C03 | `de` (kucuk harf) | karar yok: normalizasyon mu, `MARKET_UNKNOWN` mu? | belirsiz | belirsiz |
| C04 | bos | kural yok | - | tum pazarlar (genel) |
| C05 | `BALKAN` (grup kodu) | grup include kurali | - | grup uyeleri |
| C06 | `Balkan` (grup adi, karisik harf) | grup kodu veya adi cozulur; ad eslesmesi harf duyarli mi? | belirsiz | grup uyeleri (cozulurse) |
| C07 | `BALKAN ` (sonda bosluk) | kirpma (trim) beklenir, dogrulanmadi | belirsiz | grup uyeleri (kirpiliyorsa) |
| C08 | `DE` + ayni kodda `DE` grubu var | ulke kazanir, grup yok sayilir (Q4-T6) | - | yalniz DE |
| C09 | `DE,FR` | satir reddedilir, mesaj izinli bicimi soyler (Q4-T7) | `MARKET_MULTI` | satir yayinlanmaz |
| C10 | `DE;FR` (noktali virgul) | ayirici sayilir mi? Q4-T7 yalniz virgulu test eder | belirsiz | belirsiz |
| C11 | `XX` (taninmayan) | satir reddedilir, izinli bicim soylenir (Q4-T4) | `MARKET_UNKNOWN` | satir yayinlanmaz |
| C12 | `123` (grup kodunda serbest, ulkede degil) | grup varsa grup, yoksa `MARKET_UNKNOWN` | `MARKET_UNKNOWN` | gruba gore |
| C13 | ikinci MARKET satiri bos | ilk deger korunur (Q4-T8) | - | ilk degerin pazari |
| C14 | ayni otel yeniden import, MARKET `DE` -> `FR` | tek FR kurali kalmali (Q4-T1b); PR govdesi "ikinci kural eklenir" diyor, §6 | karar gerekli | yalniz FR (hedef) |
| C15 | MARKET gecerli, oda/fiyat satiri bozuk | MARKET kurali sorunsuz; satir baska hata koduyla atlanir | diger kod | diger gecerli satirlar yayinlanir |
| C16 | operator ayni ulke kuralini elle eklemis | ayni include kurali yeniden kullanilir, ciftlenmez | - | yalniz DE |
| C17 | iki DMC ayni dosyayi import eder | her DMC kendi kuralini yazar, digerinin sozlesmesini okumaz (Q4-T5) | - | her DMC kendi pazari |
| C18 | alt acente ust DMC'nin sozlesmesini satar | DMC kurali alt acenteye miras kalir; alt acente kendi kuralini yazamaz | - | DMC'nin pazari |

## 3. Hata anahtarlari (import istisna kuyrugu, 4 dil)

Onek `contractImport.market.*`. Taban `ae098cda`'da `contractImport` onekli anahtar **yok**
(`grep -c '"contractImport' web/i18n.js` = 0), yani ucu de yeni.

| Anahtar | TR | EN |
| --- | --- | --- |
| `contractImport.market.multi` | MARKET hucresinde tek deger olmali (ornek: DE veya BALKAN). | MARKET must hold a single value (for example DE or BALKAN). |
| `contractImport.market.unknown` | MARKET degeri taninmadi; ulke kodu veya pazar grubu yazin (ornek: DE, BALKAN). | MARKET value not recognised; use a country code or a market group (for example DE, BALKAN). |
| `contractImport.market.invalid` | MARKET gecersiz oldugu icin satir yayinlanmadi. | The row was not published because its MARKET value is invalid. |

| Anahtar | AR | RU |
| --- | --- | --- |
| `contractImport.market.multi` | يجب أن تحتوي خلية MARKET على قيمة واحدة (مثال: DE أو BALKAN). | В ячейке MARKET должно быть одно значение (например DE или BALKAN). |
| `contractImport.market.unknown` | قيمة MARKET غير معروفة؛ استخدم رمز دولة أو مجموعة سوق (مثال DE أو BALKAN). | Значение MARKET не распознано; укажите код страны или рыночную группу (например DE или BALKAN). |
| `contractImport.market.invalid` | لم يتم نشر الصف لأن قيمة MARKET غير صالحة. | Строка не опубликована: значение MARKET недопустимо. |

Not: `DE` ve `BALKAN` ornekleri her dilde Latin kalir (ISO kodu ve grup kodu cevrilmez). AR kolonu
`dir=rtl` baglamda gosterilir; icindeki Latin ornekler paragraf yonunu bozmamali.

## 4. Pilot test verisi (3 otel)

`src/data/demo/hotels.csv` pilot otelleri kullanilir. Sozlesme calisma kitabinda MARKET kolonu
**yok** (`src/data/demo/hotel-contract-sample.csv` basligi contract_id..stop_sale), pilot Excel'e
otel basligi blogunda `MARKET` kolonu eklenmelidir.

| Otel | Bolge | MARKET | Amac |
| --- | --- | --- | --- |
| H-01 Larissa Grand Resort | Lara | `DE` | tek ulke pazari |
| H-02 Mavi Kule Hotel | Kundu | `BALKAN` | pazar grubu (uyeler: BG, RO, GR, RS, AL) |
| H-03 Sedef Palace Belek | Belek | bos | genel pazar |

Grup `BALKAN` taban veride yok (`market_groups` tablosu 006'da tanimli, seed satiri yok), pilot
oncesi operator tarafindan olusturulur: `code` deseni `^[A-Z0-9_-]{1,40}$`, uyeler
`market_group_members` (ulke kodu).

Kontrol: DE alt acentesi yalniz H-01'i, BG alt acentesi yalniz H-02'yi, RU alt acentesi yalniz H-03'u
aramada gorur. Ayni dosya iki DMC ile import edilerek C17 de ayni pilotta dogrulanabilir.

## 5. Test kapsami (PR #1250)

| Test | Satir | Kapsanan vaka |
| --- | --- | --- |
| Q4-T1 | `:106` | C01 |
| Q4-T2 | `:123` | C05 |
| Q4-T3 | `:139` | C04 |
| Q4-T4 | `:150` | C11 |
| Q4-T5 | `:167` | C17 |
| Q4-T6 | `:180` | C08 |
| Q4-T7 | `:194` | C09 |
| Q4-T1b | `:210` | C14 |
| Q4-T8 | `:232` | C13 |

Kapsanmayan: C02, C03, C06, C07, C10, C12, C15, C16, C18 (9 vaka). C16 "ayni kural yeniden
kullanilir" PR govdesinde kural olarak var, testi yok.

## 6. Acik kararlar

1. **C14 celiskisi.** Q4-T1b (`:210`) "yeniden import tek FR kurali birakir" diyor; PR #1250
   govdesi "Known limit: ikinci import ikinci include kurali ekler, kurallar tablosunda kaynak
   kolonu yok" diyor. Ikisi ayni anda dogru olamaz; hangisi gecerli ise test ya da govde duzeltilmeli.
2. **Normalizasyon.** Kucuk harf (`de`), sonda bosluk (`BALKAN `) ve noktali virgul (`DE;FR`)
   davranisi tanimsiz (C03, C07, C10). Tek kural secilip hata mesajinda yazilmali.
3. **Grup adi eslesmesi.** Grup adi ile cozum harf duyarli mi; ayni ad iki grupta olursa ne olur (C06)?
4. **Rol.** Operatorun elle yazdigi ulke kurali varken import ayni kurali yeniden kullanir (C16);
   operator kurali sonradan silinirse import kurali da silinmeli mi? Kurallar tablosunda kaynak
   kolonu yok.
