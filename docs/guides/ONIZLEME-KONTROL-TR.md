# Önizleme Kontrol Listesi (TR) — M3 owner onayı

**Amaç.** Her arayüz önizlemesi için tek sayfalık evet/hayır listesi. Owner bakışta onaylar ya da tek satır gerekçeyle reddeder. Gerekçe doğrudan PR'a işlenir.

**Nasıl cevap verilir.** Önizleme linkinin altına tek satır yazın:

```
/onay<n>            → bu önizleme olduğu gibi birleşebilir
/red<n> <gerekçe>   → şu madde yanlış: <tek cümle>
```

`<n>` önizleme numarasıdır (#730 için 730). Bir maddeyi beğenmediyseniz numarasını yazın: `/red716 4 — Commercial boş, DMC Yönetimi oraya taşınmalı (S1.2)`.

**Kural.** İşaretlenmemiş madde onay sayılmaz. Spec'te karşılığı olmayan bir beklenti varsa madde değil, not olarak yazın; Claude spec metnini tek başına değiştirmez.

---

## 1) #730 — Arama filtre paneli

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 1.1 | Panel açıkken sonuç sayısı görünüyor mu ("124 otel")? | S1.16 (s.166), S1.24 (s.296) |
| 1.2 | Fiyat aralığı tek bir alt/üst alan çifti mi? | S1.24 |
| 1.3 | Yıldız, pansiyon, tesis tipi, mesafe grupları ayrı ayrı katlanıyor mu? | S1.24 |
| 1.4 | "Uygula" ve "Temizle" ikisi de var mı; temizle tüm seçimleri sıfırlıyor mu? | S1.24 |
| 1.5 | Seçim sayısı düğmede görünüyor mu (ör. "Filtre (3)")? | S1.24 |
| 1.6 | 390 px'te panel tam ekran açılıyor ve yana kaymıyor mu? | S1.22 k.1 |
| 1.7 | Boş sonuçta "filtreyi gevşet" yolu gösteriliyor mu? | S1.24 |
| 1.8 | Tüm etiketler seçili dilde mi (EN/TR/AR/RU), karışık dil yok mu? | S1.8 (s.104), S1.22 k.7 |

## 2) #716 — Uygulama kabuğu (menü, başlık, kullanıcı menüsü)

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 2.1 | Departman sırası tam olarak: Panel, Management, Product & Contracts, Distribution & Pricing, Reservations, Operations, Flight, Finance, Commercial, HR, Integrations, sonra Reports. | S1.2 (s.16), S1-190 |
| 2.2 | Commercial **boş değil**: DMC Yönetimi (onboarding, belgeler, iki imza, onay, sözleşme versiyonları) burada. | S1.2 (s.16), S1.5, S1-190 |
| 2.3 | Operations içinde Transfer ve Tour "yakında" olarak duruyor; departman tümden susturulmamış. | S1.2 |
| 2.4 | Sorgu kayıtları Integrations altında (Reports altında değil). | S4.6, S1.22 |
| 2.5 | Flight varsayılan kapalı; kapalıyken menü **ve** ekran kapalı. | S1.2 kabul (s.43), S1-013 |
| 2.6 | Kullanıcı adı/menüsü ve başlık her ekranda aynı yerde. | S1.2 |
| 2.7 | Dil düğmeleri `lang`/`dir` yazıyor; AR seçilince tüm kabuk sağdan sola dönüyor. | S1.8, S1.22 k.7, S1-196 |
| 2.8 | Her agent simgesinde "4" olmadan ad görünüyor (ATLAS, DESK…). | S1.22 k.11, `docs/analysis/NAMES-NO4.md` (PR #816) |
| 2.9 | Yetkisiz modül menüde yok ve doğrudan adresle de açılmıyor. | S1-011, S1-190 |

## 3) #721 — Tablolar (liste ekranları)

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 3.1 | Sütun başlıkları sabit; uzun listede kaydırırken kaybolmuyor. | S1.3 (s.45) |
| 3.2 | Sıralama okları var ve gerçekten sıralıyor. | S1.3 |
| 3.3 | Sayfalama: toplam kayıt ve sayfa numarası görünüyor. | S1.3 |
| 3.4 | Boş tablo "kayıt yok" diyor; boş beyaz alan bırakmıyor. | S1.3 |
| 3.5 | Satır eylemleri (aç, düzenle, iptal) role göre gizli. | S1-011 |
| 3.6 | Uzun metin taşmıyor; 390 px'te tek ve bilinçli bir yatay kaydırma var. | S1.22 k.1 |
| 3.7 | Durum rozetleri tek dilde; ham `draft`/`pending` görünmüyor. | S1.8 |

## 4) #732 — Dashboard (Panel)

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 4.1 | Kutular role göre: DMC'de maliyet/model fiyatı/marj **yok**. | S1-217 |
| 4.2 | Para birimi ve kur tarihi her tutarın yanında. | S1.9 |
| 4.3 | Kredi onayı bekleyen rezervasyon sayısı tıklanabilir ve doğru listeye gidiyor. | S1.4 (s.66) |
| 4.4 | Operatör panelinde yönetim asistanı sabit duruyor (göstergeler + soru alanı). | S1.22 k.11 |
| 4.5 | Boş veride kutu "veri yok" diyor, `0` ile karışmıyor. | S1.3 |
| 4.6 | Mobilde kutular tek sütuna iniyor, yana kaymıyor. | S1.22 k.1 |

## 5) #723 — AI Center

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 5.1 | Her agent kartı adı "4" olmadan, kendi işiyle görünüyor; yanlış eski agent'a bağlı değil. | S1.22 k.11, `docs/analysis/NAMES-NO4.md` (PR #816) |
| 5.2 | "Açık" görünen her agent gerçekten çalışıyor (menüde açık, arka uçta kayıtlı). | S1-190, S1-195 |
| 5.3 | Panel her ekranda açılıyor, açık kaydın bağlamını alıyor. | S1-191 |
| 5.4 | Panel yetki dışı kaydı göstermiyor (404). | S1-192 |
| 5.5 | Kayıt değiştiren işlem önce önizleme + onay istiyor. | S1-193 |
| 5.6 | Cevap, dayandığı kaydın bağlantısını veriyor. | S1-194 |
| 5.7 | Kota/kullanım göstergesi doğru; DMC maliyet görmüyor. | S1-195, S1-217 |
| 5.8 | Üç sekme var: Sor, Gelen kutusu, Raporlar. | S1.22 k.3 |
| 5.9 | Dil arayüzü izliyor; AR'de panel sağdan sola ve tam ekran. | S1-196, S1.22 k.1, k.7 |

## 6) #725 — Kurumsal site

| # | Kontrol | Dayanak |
| --- | --- | --- |
| 6.1 | Dil değiştirici EN/TR/AR/RU; seçim sonrası sayfa gerçekten o dilde. | S1.8 |
| 6.2 | AR'de `dir=rtl`: menü, oklar ve logo hizası aynalanıyor. | S1.8, S1-196 |
| 6.3 | Çevrilmemiş metin yok; Arapça blokta Latin kelime satır yönünü bozmuyor. | S1.8 |
| 6.4 | Ürün kartı detay sayfası seçili dilde metin veriyor; boş sayfa açılmıyor. | S1.8 |
| 6.5 | Aksiyon düğmeleri sayfanın dilinde. | S1.8 |
| 6.6 | 390 px'te yatay kaydırma yok. | S1.22 k.1 |

---

## Reddederken en sık çıkan beş sebep

Bunlar #716'da iki turda tekrar etti; önce bunlara bakın:

1. Departman sırası ve içeriği S1.2 tablosundan farklı (Commercial boş, Reservations ikinci).
2. "Yakında" kayıtları susturulmuş; spec onları menüde istiyor.
3. Arapça sağdan sola dönmüyor (dil düğmesi `dir` yazmıyor).
4. Ekrandaki ad "4ATLAS"; görünen ad "ATLAS" olmalı.
5. Mevcut test iddiası değiştirilmiş; yeni iddia eklenebilir, mevcut olan değiştirilemez.

## Kanıt beklentisi

Her önizleme PR'ında şu tablo bulunur: spec bölümü → departman → ekran(lar) → route → gösteriliyor / yakında / anahtar kapalı. Tablo yoksa önizleme okunmaz.
