/* u013 · DEMO-2 Rebooking / RateRelay — operatör tarafı (Issue #183, S1.13).
   Reservations → "Rebooking ve RateRelay" (rbo) ekranına: DMC bazında modül anahtarları (u010b xtog ile aynı veri),
   RateRelay kuralları (10 USD eşikleri, gelir paylaşımı %50/%50 ve %100, alıcı sabitliği, fiyat canlılığı 1 saat,
   aynı otel gruplama, e-posta hatırlatma) ve fiyat benchmark yetkisi.
   DMC tarafı (teklif ekranları) ayrı bir adımda gelir. Tüm sayılar demo örneğidir; ekranda "Demo örnek ekran" yazılır,
   gerçek veri ya da canlı bağlantı taklit edilmez. */
const UI = B4M.ui, A = UI.A, S = UI.S, U2 = B4M.util, I2 = B4M.i18n, P2 = B4M.parties, db2 = () => B4M.db;
const SC = B4M.sc2 = B4M.sc2 || {};
const RR = SC.RR = SC.RR || {};

/* ---------- kurallar (S1.13 kesin kararlar; u002e referans değildir) ---------- */
RR.TH = 10;          /* kazanmak için gerekli net avantaj (USD veya kur eşdeğeri) */
RR.SHARE = 50;       /* DMC üzerinden gelen rebooking gelirinde DMC payı (%) */
RR.LIVE = 60;        /* fiyat değişikliğinin canlıya yansıma süresi (dk) */

/* per-DMC RateRelay eşik ayarı (operatör; en az 10 USD, şartnameden düşmez) */
RR.q = () => { if (!S.rr) S.rr = { min: {}, bm: {} }; return S.rr; };
RR.minOf = id => RR.q().min[id] || RR.TH;

/* ---------- operatör ekranı ---------- */
const chip = (s) => `<span class="chip">${s}</span>`;

/* anahtarlar: u010b SC.togAll() ile aynı depo (cfg "sc2tog") — xtog ile çift kayıt olmaz */
RR.render = () => {
  const m = SC.togAll(), q = RR.q(), D = db2().where("dmcs", d => !d.parent);
  const rows = D.map(d => {
    const on = !!(m[d.id] || {}).rb, bm = !!(m[d.id] || {}).bm;
    return `<tr><td><b>${U2.esc(P2.dmcName(d.id))}</b></td>
      <td><label class="rl"><input type="checkbox" ${on ? "checked" : ""} ${UI.c("sc2Tog", [d.id, "rb"])} aria-label="${U2.esc(P2.dmcName(d.id) + " · Rebooking / RateRelay")}"></label></td>
      <td><label class="rl"><input type="checkbox" ${bm ? "checked" : ""} ${UI.c("sc2Tog", [d.id, "bm"])} aria-label="${U2.esc(P2.dmcName(d.id) + " · Fiyat benchmark")}"></label></td>
      <td><input type="number" min="10" max="1000" step="1" value="${RR.minOf(d.id)}" style="max-width:110px" ${UI.c("rrMin", [d.id])}></td></tr>`;
  });
  const tog = UI.tbl([t("DMC"), t("Rebooking / RateRelay"), t("Fiyat benchmark"), [t("RateRelay eşiği (USD)"), "num"]], rows);
  const rules = UI.tbl([t("Kural"), t("Değer")], [
    `<tr><td>${t("Teklifin kazanması için net avantaj (güncel maliyete göre)")}</td><td class="num">${t("{n} USD veya kur eşdeğeri", { n: RR.TH })}</td></tr>`,
    `<tr><td>${t("Yeni teklifin mevcut en iyi teklifi geçmesi")}</td><td class="num">${t("en az {n} USD eşdeğeri", { n: RR.TH })} · ${t("eşit teklif kabul edilmez")}</td></tr>`,
    `<tr><td>${t("Verilmiş teklif")}</td><td>${t("Geri çekilemez ve değiştirilemez; yalnız operatör müdahale edebilir.")}</td></tr>`,
    `<tr><td>${t("DMC üzerinden kullanılan rebooking gelir paylaşımı")}</td><td class="num">${t("DMC %50 · operatör %50")}</td></tr>`,
    `<tr><td>${t("Operatörün kendi yaptığı işlemde pay")}</td><td class="num">${t("%100 operatör")}</td></tr>`,
    `<tr><td>${t("Alıcı için değişmeyenler")}</td><td>${t("Satış fiyatı, rezervasyon numarası ve voucher")}</td></tr>`,
    `<tr><td>${t("Fiyat değişikliğinin canlıya yansıması")}</td><td class="num">${t("en geç {n} dakika", { n: RR.LIVE })}</td></tr>`,
    `<tr><td>${t("Aynı otel rezervasyonları")}</td><td>${t("Otomatik gruplanır")}</td></tr>`,
    `<tr><td>${t("Hatırlatmalar")}</td><td>${t("Yalnız e-posta ile gönderilir")}</td></tr>`
  ]);
  const priv = `<p class="mu" style="margin:8px 0 0">${t("Katılımcı; kaynak acenteyi, mevcut tedarikçiyi, diğer DMC'leri, teklifleri, teklif sayısını ve sıralamayı göremez. Gizlilik arayüzde, API'de, dışa aktarımda, bildirimde ve işlem kaydında korunur.")}</p>`;
  return UI.box("", `<div class="sc2xh"><span class="sc2demo">${t("Demo örnek ekran")}</span><span class="mu">${t("Şartname")}: S1.13 · S1-130 … S1-138</span></div>` +
    `<p class="mu" style="margin:6px 0 10px">${t("Rebooking ve RateRelay tam otomatik çalışır; kontrol her zaman operatördedir. Bu ekrandan DMC bazında açıp kapatır, RateRelay eşik ve benchmark yetkilerini belirlersiniz.")}</p>` + tog +
    `<h3 style="margin:14px 0 6px">${t("RateRelay kuralları (tüm DMC'ler için sabit)")}</h3>` + rules + priv);
};

/* eşik değişikliği: en az 10 USD (şartname alt sınırı), tam sayı */
A.rrMin = ([id], el) => { const v = Math.round(+el.value);
  if (!(v >= RR.TH && v <= 1000)) return { ok: false, msg: t("Eşik en az {n} USD olmalı (şartname sınırı).", { n: RR.TH }) };
  RR.q().min[id] = v; return { ok: true, msg: t("{n} için RateRelay eşiği {v} USD olarak kaydedildi (demo).", { n: P2.dmcName(id), v }) }; };

/* rbo u002g/u002j'de operatör sekmesidir (VY.HTAB, V.h_rbo — açık artırma, sonuçlananlar, firmalar ve risk).
   Şartname ekranı mevcut dashboard'ın KAYBOLMAMASI için onun altına eklenir (u005e'nin baseRbo kalıbıyla aynı). */
const baseRbo2 = B4M.vY1.V.h_rbo; B4M.vY1.V.h_rbo = () => baseRbo2() + RR.render();
