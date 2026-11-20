/* DEMO-2 adım 7 — S1.9 TCMB kurları paneli (offline demo)
   Kurlar sekmesine TCMB gösterge kurları tablosu ekler: tarih + kaynak satırı, demo etiketi.
   Canlı TCMB çağrısı yoktur; değerler örnek demo verisidir (S1-096/S1-097 notu metin olarak). */
const UI7 = B4M.ui, S7 = UI7.S, U7 = B4M.util, I7 = B4M.i18n, db7 = () => B4M.db, PR7 = B4M.price, VA7 = B4M.vAcc, t7 = I7.t, esc7 = U7.esc;

const FX_SPREAD = 0.003;
const fxSample = c => { const m = +PR7.rates()[c] || 1; return { buy: m * (1 - FX_SPREAD), sell: m * (1 + FX_SPREAD) }; };
const fxDate = () => I7.fd(db7().cfg("ratesAt") || U7.today());

UI7.fxTcmb = () => {
  const R = PR7.rates(), CUR = U7.CUR.filter(c => c != "TRY");
  return UI7.box(t7("TCMB gösterge kurları") + ` <span class="chip demo">${t7("Demo örnek ekran")}</span>`,
    `<p class="mu" style="margin-top:0">${t7("Kaynak: TCMB gösterge kurları · {d} · saatlik arka plan görevi (demo: canlı çekim yok, değerler örnektir).", { d: fxDate() })}</p>` +
    UI7.tbl([t7("Para birimi"), [t7("TCMB alış"), "num"], [t7("TCMB satış"), "num"], [t7("Sistem kuru (1 birim = ₺)"), "num"], t7("Kaynak")],
      CUR.map(c => { const s = fxSample(c); return `<tr><td>${c}</td><td class="num">${s.buy.toFixed(4)}</td><td class="num">${s.sell.toFixed(4)}</td><td class="num">${(+R[c]).toFixed(4)}</td><td>${t7("TCMB")}</td></tr>`; })) +
    `<p class="mu" style="margin:8px 0 0">${t7("Kur saatte bir kontrol edilir, yeni kur yayımlandığında yazılır; hafta sonu ve tatilde son kur geçerli kalır. Arama ve fiyatlama kuru her istekte dış kaynaktan okumaz. Elle sabitleme (geçerlilik süreli, audit kayıtlı) gerçek sistemde yetkili finans kullanıcısına açıktır; demo'da kapalıdır.")}</p>`);
};

const base7 = VA7.hq;
VA7.hq = () => { const h = base7(); return S7.acT == "fx" ? h + UI7.fxTcmb() : h; };
