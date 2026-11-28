# OWNER PREVIEW PACKAGE 2 — numaralı inceleme sayfası (TR)

Nasıl cevaplanır: her maddenin sonundaki kutuya `n ✓` (onay) veya `n ✗ <eksik>` yaz.
Durum 2026-11-26 16:32 UTC, base `a39becf4`. Kaynak: #1025 `PKG2_READINESS.md`. Paket 2 hedefi 21 Aralık.
Kapsam: izinler, audit, ekstre + duyurular, dışa aktarım, OTP/2FA, sahiplik, CRM. Önizlemesi olmayan maddede tek satır: "henüz önizleme yok — PR bekleniyor".

## 1. İzinler: departman üyeliği, şablon, kişiye özel izin
Henüz önizleme yok — PR bekleniyor (#883). Sunucu PR #985 26 Kas 16:30 UTC'de `3871c52a` head'ine kadar KABUL EDİLDİ (zincir: `3b522127` reddi -> `16c27df5` -> `3871c52a`, son fark e2e fixture'da back_office'e izin veriyor); birleşme için bu head'de yeşil server + web ve ChatGPT VERIFY gerekiyor. 16:05 itibarıyla web kırmızı (tarayıcı kontrolleri: giriş, admin sayfaları, mobil menü), server koşuyor.
Spec S1.2b: "Etkili izin = sözleşme kapsamı ∩ paket ∩ operatör anahtarı ∩ ((departman şablonu ∪ kişiye özel ek izinler) − kişiye özel kaldırmalar)". Test S1-014, S1-016, S1-018.

## 2. Audit log ekranı — PR #909
Ekran: `docs/ui-reference/audit-log-1/after/tr-1440-dark.jpg` · web yeşil; bugünkü head `80eb7963`, base'e 5 birleştirme uzakta.
Spec S1.2b: "Management → **Audit log** ekranı operatör kapsamındaki kayıtları filtreyle gösterir". Test S1-017.
Bak: kim / ne zaman / önce–sonra sütunları var mı, filtre çalışıyor mu, DMC yalnız kendi kaydını mı görüyor?
Cevap: 2 ✓ / 2 ✗ <neden>

## 3. Hesap ekstresi + B2B duyurular
Henüz önizleme yok — PR bekleniyor (#887). Ekstre sunucusunun PR'ı yok; duyuru PR #901 reddedildi (`7bbf8c38`, 26 Kas 03:28 UTC); bugünkü head `7c7b4f54` için yeni karar yok.
Spec S1.9: "Finance: Tahsilatlar, tek fatura, ön ödeme ve bakiye blokajı … bankalar/ekstreler …"; duyuru kuralı S1-019: hedef kitle, okundu bilgisi, DMC yalnız kendi alt acentelerine. Test S1-108, S1-109, S1-019.

## 4. Dışa aktarım (Excel / CSV / PDF)
Henüz önizleme yok — PR bekleniyor (#889). Sunucu PR #920 kabul edildi, birleşme bekliyor.
Spec S1.11: "Her rapor ve her liste ekranı indirilebilir … Biçimler: **Excel (.xlsx) ve CSV** her listede; **PDF** raporlarda ve belgelerde." Test S1-115, S1-116, S1-117.

## 5. OTP giriş adımı ve 2FA yöntemi
Henüz önizleme yok — PR bekleniyor (#891). Sunucu PR #928 (`785ddf07`) ve #932 (`4b36c86f`) kabul edildi; ikisi de birleşme bekliyor (#928 çakışıyor, birleşmeden önce çakışma çözümü gerekir).
Spec S1.12: "İki adımlı doğrulama (2FA) her kullanıcı için zorunludur … 6 haneli kod, 10 dakika geçerli, tek kullanımlık … 72 saat cihaz güveni". Test S1-127, S1-128, S1-129.

## 6. Ürün sahipliği ve satışa açma
Henüz önizleme yok — PR bekleniyor (#898). Sunucu PR #961 kabul edildi (`ec21a95c`, 26 Kas 15:29 UTC); 16:05 itibarıyla CI tamamen yeşil (server + web + Graphify). Açık kalan tek koşul ChatGPT VERIFY (migration 154 defter değişikliği).
Spec S1.26: "Ürünü kim yüklediyse sahibi odur; yükleme sırasında sahip seçilmez" ve "DMC kendi ürünü için iki tür hedef görür: BED4BOOK ve kendi açtığı alt acenteler". Test S1-250..S1-257.

## 7. CRM: müşteri kaydı ve rezervasyon üzerinde — PR #959
Ekran görüntüsü yok (PR #959 henüz eklemedi) · web yeşil; bugünkü head `4b2b7c49`, base'e 5 birleştirme uzakta, ayrıca reddedilmiş durumda.
Spec S1.21: "CRM ilk ticari sürümde (V1) yer alır; önce arayüz (Commercial → CRM: satış hattı, hatırlatma kuralları), sunucusu olmayan bölümler (müşteri 360, vakalar, memnuniyet) sunucu uçları gelene kadar 'yakında' olarak gösterilir."
Bak (ekran gelince): "yakında" etiketi doğru bölümlerde mi, müşteri 360 kartı doğru veriyi mi gösteriyor? Test S1-180..S1-187.
Cevap: 7 ✓ / 7 ✗ <neden>

## Cevap biçimi
Tek satır yeterli. Örnek:
`1 ✗ önizleme yok · 2 ✓ · 3 ✗ önizleme yok · 4 ✗ önizleme yok · 5 ✗ önizleme yok · 6 ✗ önizleme yok · 7 ✗ ekran görüntüsü yok`

Not: 21 Aralık'ta gerçekçi önizleme dışa aktarım + OTP + (PR #985 düzeltmesi, head `3871c52a`) izinler. Ekstre, duyuru ve CRM-2 düzeltme turu ya da birleştirme treni bekliyor; sahiplik sunucusu (#961) kabul edildi ama önizleme PR'ı yok.
