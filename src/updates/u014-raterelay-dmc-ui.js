/* u014 · DEMO-2 RateRelay — DMC tarafı (Issue #183, S1.13).
   DMC → Rezervasyon → "Rebooking ve RateRelay" (rb) ekranının altına kapalı teklif (blind bid) bölümü ve
   DMC → My Products → "Fiyat benchmark" (xbm) ekranı eklenir. Kurallar S1.13 kesin kararlarıdır:
   en az 10 USD net avantaj, eşit teklif kabul edilmez, verilmiş teklif değişmez, kimlik gizliliği,
   DMC rebooking gelirinde %50/%50 pay, alıcı satış fiyatı/rezervasyon no/voucher sabit, fiyat 1 saatte canlı,
   aynı otel gruplama, hatırlatmalar yalnız e-posta, benchmark'ta yalnız kendi sıra ve en iyi fiyat.
   Tüm sayılar demo örneğidir; ekranda "Demo örnek ekran" yazılır, canlı bağlantı taklit edilmez. */
const UI = B4M.ui, A = UI.A, S = UI.S, U2 = B4M.util, I2 = B4M.i18n, P2 = B4M.parties, db3 = () => B4M.db;
const SC = B4M.sc2 = B4M.sc2 || {};
const RRD = SC.RRD = SC.RRD || {};

/* ---------- S1.13 sabitleri ---------- */
RRD.TH = 10;       /* net avantaj eşiği (USD) */
RRD.SHARE = 50;    /* DMC payı (%) */
RRD.LIVE = 60;     /* fiyat canlılığı (dk) */

/* teklif tutarları oturum içinde tutulur; gerçek sistemde teklif kaydı sunucuda değişmez olarak saklanır */
RRD.q = () => { if (!S.rrd) S.rrd = { bid: {}, disc: {} }; return S.rrd; };

/* demo müzayedeleri: _best yalnız doğrulamada kullanılır, ekranda gösterilmez (S1-132 anonimlik) */
const H = () => { const L = db3().where("hotels", x => x.sup == B4M.ctx.dmc); return L.length ? L : db3().all("hotels"); };
RRD.AUC = () => { const h = H(), g = i => (h[i] || h[0] || {}).name || t("Demo otel {n}", { n: i + 1 }),
  c = i => (h[i] || h[0] || {}).city || "Antalya";
  return [
    { id: "RA1", hotel: g(0), city: c(0), room: t("Standart oda"), board: t("Her şey dahil"), occ: t("2 yetişkin"), cost: 420, _best: 402, a: U2.addD(U2.today(), 12), b: U2.addD(U2.today(), 16), end: U2.addD(U2.today(), 1) + " 17:00" },
    { id: "RA2", hotel: g(1), city: c(1), room: t("Aile odası"), board: t("Yarım pansiyon"), occ: t("2 yetişkin + 1 çocuk"), cost: 560, _best: 548, a: U2.addD(U2.today(), 20), b: U2.addD(U2.today(), 27), end: U2.addD(U2.today(), 2) + " 17:00" },
    { id: "RA3", hotel: g(2), city: c(2), room: t("Deluxe oda"), board: t("Oda kahvaltı"), occ: t("2 yetişkin"), cost: 310, _best: null, a: U2.addD(U2.today(), 30), b: U2.addD(U2.today(), 33), end: U2.addD(U2.today(), 3) + " 17:00" }
  ]; };

/* ---------- teklif doğrulama ve kayıt (S1-130, S1-131) ---------- */
A.rrdBid = id => { const x = RRD.AUC().find(y => y.id == id), q = RRD.q();
  if (!x) return { ok: false, msg: t("Müzayede bulunamadı.") };
  if (q.bid[id]) return { ok: false, msg: t("Verdiğiniz teklif değiştirilemez; yalnız operatör müdahale edebilir.") };
  const amt = Math.round(+UI.val("rrd_a_" + id) * 100) / 100;
  if (!(amt > 0)) return { ok: false, msg: t("Teklif tutarını girin.") };
  if (x.cost - amt < RRD.TH) return { ok: false, msg: t("Teklif güncel maliyetin en az {n} USD altında olmalı (net avantaj kuralı).", { n: RRD.TH }) };
  if (x._best != null && x._best - amt < RRD.TH) return { ok: false, msg: t("Yeni teklif mevcut en iyi teklifi en az {n} USD geçmeli; eşit teklif kabul edilmez.", { n: RRD.TH }) };
  q.bid[id] = { amt, at: new Date().toISOString().slice(0, 16).replace("T", " ") };
  return { ok: true, msg: t("{h} için {a} USD teklifiniz kaydedildi (demo). Teklif sabittir; geri çekilemez.", { h: x.hotel, a: amt }) }; };

/* ---------- benchmark: yalnız kendi sıra ve en iyi fiyat (S1-135) ---------- */
A.rrdDisc = idx => { const p = Math.round(+UI.val("rrd_d_" + idx) * 10) / 10, q = RRD.q();
  if (!(p > 0 && p <= 30)) return { ok: false, msg: t("İndirim yüzde olarak 0–30 arasında olmalı.") };
  q.disc[idx] = p; return { ok: true, msg: t("Anlık %{p} indirim teklifi gönderildi (demo).", { p }) }; };

const chip2 = s => `<span class="chip">${s}</span>`;
const head2 = (spec, note) => `<div class="sc2xh"><span class="sc2demo">${t("Demo örnek ekran")}</span><span class="mu">${t("Şartname")}: ${spec}</span></div>` +
  (note ? `<p class="mu" style="margin:6px 0 10px">${note}</p>` : "");

/* ---------- DMC RateRelay bölümü (rb ekranının altına eklenir) ---------- */
RRD.render = () => { const q = RRD.q();
  const rows = RRD.AUC().map(x => {
    const b = q.bid[x.id];
    const bidHtml = b ? `<b>${I2.fm(b.amt, "USD")}</b> <span class="ok">${t("kaydedildi · sabit")}</span><div class="mu">${U2.esc(b.at)} UTC</div>`
      : `<input id="rrd_a_${x.id}" type="number" min="0" step="0.01" style="width:110px" inputmode="decimal" aria-label="${U2.esc(t("Teklif tutarı") + " · " + x.hotel)}"> USD ${UI.btn(t("Teklif ver"), "rrdBid", x.id, "b")}`;
    return `<tr><td><b>${U2.esc(x.hotel)}</b><div class="mu">${U2.esc(x.city)} · ${U2.esc(x.room)} · ${U2.esc(x.board)} · ${U2.esc(x.occ)}</div></td>
      <td>${I2.fdr(x.a, x.b)}</td><td class="num">${I2.fm(x.cost, "USD")}</td><td>${I2.fd(x.end.slice(0, 10))} ${U2.esc(x.end.slice(11))}</td><td>${bidHtml}</td></tr>`; });
  const rules = `<ul class="sc2f" style="margin:10px 0 0">
    <li>${t("Teklif, güncel maliyetin en az {n} USD altında olmalı; eşit teklif kabul edilmez.", { n: RRD.TH })}</li>
    <li>${t("Verdiğiniz teklif geri çekilemez ve değiştirilemez; yalnız operatör müdahale edebilir.")}</li>
    <li>${t("Kaynak acente, mevcut tedarikçi, diğer DMC'ler, teklifler, teklif sayısı ve sıralama size gösterilmez.")}</li>
    <li>${t("DMC üzerinden gelen rebooking gelirini DMC ve operatör %{d}/%{o} paylaşır.", { d: RRD.SHARE, o: 100 - RRD.SHARE })}</li>
    <li>${t("Alıcı için satış fiyatı, rezervasyon numarası ve voucher değişmez.")}</li>
    <li>${t("Fiyat değişikliği en geç {n} dakika içinde canlıya yansır; aynı otel rezervasyonları otomatik gruplanır.", { n: RRD.LIVE })}</li>
    <li>${t("Hatırlatmalar yalnız e-posta ile gönderilir.")}</li></ul>`;
  return UI.box(t("RateRelay — kapalı teklif (demo)"), head2("S1.13 · S1-130 … S1-138",
    t("Teklifleriniz kapalı zarf gibidir: diğer teklifleri, sayısını ve sıralamayı görmezsiniz. Kurallar tüm DMC'ler için sabittir.")) +
    UI.tbl([t("Otel / oda"), t("Tarih"), [t("Güncel maliyet"), "num"], t("Kapanış"), t("Teklifiniz")], rows, t("Şu an açık müzayede yok.")) + rules);
};

/* ---------- DMC fiyat benchmark ekranı (xbm) — S1.13 sonraki faz ---------- */
RRD.BENCH = () => { const h = H(), g = i => (h[i] || h[0] || {}).name || t("Demo otel {n}", { n: i + 1 });
  return [
    { hotel: g(0), room: t("Standart oda"), mine: 438, best: 421, rank: 3 },
    { hotel: g(1), room: t("Aile odası"), mine: 575, best: 560, rank: 2 },
    { hotel: g(2), room: t("Deluxe oda"), mine: 322, best: 322, rank: 1 }
  ]; };

RRD.bench = () => { const q = RRD.q();
  const rows = RRD.BENCH().map((x, i) => `<tr><td><b>${U2.esc(x.hotel)}</b><div class="mu">${U2.esc(x.room)}</div></td>
    <td class="num">${I2.fm(x.mine, "USD")}</td><td class="num ${x.best < x.mine ? "ok" : ""}">${I2.fm(x.best, "USD")}</td>
    <td class="num"><b>${x.rank}.</b></td>
    <td>${q.disc[i] != null ? `<b>%${q.disc[i]}</b> <span class="ok">${t("gönderildi")}</span>`
      : `<input id="rrd_d_${i}" type="number" min="0" max="30" step="0.5" style="width:80px" inputmode="decimal" aria-label="${U2.esc(t("İndirim %") + " · " + x.hotel)}"> % ${UI.btn(t("İndirim ver"), "rrdDisc", i, "b")}`}</td></tr>`);
  return UI.box(t("Fiyat benchmark (demo)"), head2("S1.13 · S1-135",
    t("Yalnız aynı otel aynı otelle karşılaştırılır; operatör marjı dahildir. Yalnız kendi sıranızı ve en iyi fiyatı görürsünüz; rakip kimlikleri ve teklif detayları açılmaz.")) +
    UI.tbl([t("Otel / oda"), [t("Sizin fiyatınız"), "num"], [t("En iyi fiyat"), "num"], t("Sıranız"), t("Anlık indirim")], rows) +
    `<ul class="sc2f" style="margin:10px 0 0"><li>${t("Benchmark yalnız operatörün yetki verdiği DMC'lerde açılır.")}</li>
      <li>${t("İndirim yüzde olarak verilir; rakip firma adı hiçbir yüzeyde görünmez.")}</li>
      <li>${t("Fiyat değişikliği en geç {n} dakika içinde canlıya yansır.", { n: RRD.LIVE })}</li></ul>`);
};

/* ---------- bağlama: DMC rb ekranı ve DMC xbm ---------- */
const VY = B4M.vY1 && B4M.vY1.V;
if (VY && VY.s_rb) { const baseSrb = VY.s_rb; VY.s_rb = () => baseSrb() + RRD.render(); }
/* xbm, showcase (u010b) tarafından çizilir; örnek tablo yerine gerçek DMC benchmark'ı verilir */
if (SC.XS && SC.XS.xbm) SC.XS.xbm = Object.assign({}, SC.XS.xbm, { feats: [], desc: "", render: () => RRD.bench() });
