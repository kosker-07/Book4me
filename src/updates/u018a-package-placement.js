/* u018a · Paket yolcu–oda eşleşmesi — S1-163 (saf kural, arayüz dışı).
   Şartname (docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md, S1.16): paket rezervasyonunda seçili uçuştaki
   yolcu sayısı, odalara yerleştirilen toplam misafir sayısıyla tam eşleşmelidir. Eksik yerleşim rezervasyonu
   kapatır, fazla yerleşim reddedilir; eşleşme olmadan rezervasyon yapılamaz. Demo arama ekranı bu kuralı kullanır. */
const PK = B4M.pk = B4M.pk || {};
const count = v => typeof v == "number" && Number.isInteger(v) && v >= 0 ? v : null;
PK.match = (flightPax, guests) => {
  const p = count(flightPax), g = count(guests);
  if (p == null || g == null) return { ok: false, code: "INVALID", delta: 0 };
  if (p > g) return { ok: false, code: "PASSENGERS_UNPLACED", delta: p - g };
  if (p < g) return { ok: false, code: "GUESTS_EXCEED_PAX", delta: g - p };
  return { ok: true, code: "OK", delta: 0 };
};
