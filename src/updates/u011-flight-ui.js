/* u011 · DEMO-2 uçuş araması (Issue #183, S1.17 F3/F5).
   Arama formu → sonuç listesi → fare detayı. Uçuşlar demo uçuşudur (SC.FLIGHTS) ve ekranda "demo" yazılır;
   gerçek uçuş verisi ya da API bağlantısı taklit edilmez. Operatör ve DMC Flight gruplarından açılır (S1.2 / S1.3). */
const UI = B4M.ui, A = UI.A, S = UI.S, NV = B4M.vNav, U2 = B4M.util, I2 = B4M.i18n;
const SC = B4M.sc2 = B4M.sc2 || {};
SC.FL = SC.FL || {};

/* fare aileleri: net fare + operatör/DMC markup zinciri (S1.17 F3, S1-155) */
SC.FL.FARES = [
  { k: "basic", n: "Basic", mul: 1, bag: 15, chg: 45, ref: 35, cx: "Tam no-show (iadesiz)" },
  { k: "flex", n: "Flex", mul: 1.12, bag: 20, chg: 25, ref: 0, cx: "İptal edilebilir" },
  { k: "flexplus", n: "Flex Plus", mul: 1.3, bag: 30, chg: 10, ref: 0, cx: "Kısmen iptal edilebilir" }
];
SC.FL.mk = 8; /* demo markup; şartnamede varsayılan %0 — S1-155 */
SC.FL.q = () => { if (!S.fl) S.fl = { fid: SC.FLIGHTS()[0].id, pax: 2, fare: "flex", seen: null, sel: 0 }; return S.fl; };
SC.FL.f = () => SC.FLIGHTS().find(x => x.id == SC.FL.q().fid) || SC.FLIGHTS()[0];
SC.FL.row = (f, fa) => { const net = f.price * ((fa && fa.mul) || 1) * (+SC.FL.q().pax || 1), mk = net * SC.FL.mk / 100; return { net: U2.r2(net), mk: U2.r2(mk), sale: U2.r2(net + mk), cur: f.cur }; };

A.sc2fl = ([k], el) => { const q = SC.FL.q(); q[k] = el.value; if (k == "fid") { q.seen = null; q.sel = 0; } };
A.sc2flGo = () => { const q = SC.FL.q(), f = SC.FL.f(); if (!(+q.pax > 0)) return { ok: false, msg: "Yolcu sayısı en az 1 olmalı." }; if (+q.pax > f.pax) return { ok: false, msg: "Demo uçuşta yalnız {n} koltuk var.", p: { n: f.pax } }; q.seen = f.id; q.sel = 0; };
A.sc2flSel = i => { SC.FL.q().sel = +i; };

SC.FL.render = () => {
  const q = SC.FL.q(), f = SC.FL.f(), F = SC.FL.FARES;
  const form = `<div class="row" style="align-items:flex-end">
    ${UI.fld(t("Uçuş"), `<select ${UI.c("sc2fl", ["fid"])}>${SC.FLIGHTS().map(x => `<option value="${x.id}" ${x.id == f.id ? "selected" : ""}>${U2.esc(x.no)} · ${U2.esc(x.from)} → ${U2.esc(x.to)}</option>`).join("")}</select>`, 340)}
    ${UI.fld(t("Yolcu"), `<input type="number" min="1" max="9" value="${U2.esc(q.pax)}" ${UI.c("sc2fl", ["pax"])}>`, 110)}
    ${UI.fld(t("Fare"), `<select ${UI.c("sc2fl", ["fare"])}>${UI.opt(F.map(x => [x.k, x.n]), q.fare, false)}</select>`, 150)}
    ${UI.btn(t("Uçuş ara"), "sc2flGo", null, "b")}</div>
    <p class="mu" style="margin:8px 0 0">${t("Net fareye operatör ve DMC markup zinciri eklenir (varsayılan %0; demoda %{m}).", { m: SC.FL.mk })}</p>`;
  let res = "";
  if (q.seen == f.id) {
    const L = F.map(fa => ({ fa, ...SC.FL.row(f, fa) })), sel = L[q.sel] || L[0];
    const rows = L.map((x, i) => `<tr><td><b>${U2.esc(t(x.fa.n))}</b>${i == q.sel ? ` <span class="chip">${t("seçili")}</span>` : ""}</td>
      <td>${U2.esc(f.no)}</td><td>${I2.fd(f.a)} ${U2.esc(f.ta)} → ${I2.fd(f.b)} ${U2.esc(f.tb)}</td>
      <td class="num">${I2.fm(x.net, x.cur)}</td><td class="num">${I2.fm(x.mk, x.cur)}</td><td class="num"><b>${I2.fm(x.sale, x.cur)}</b></td>
      <td>${t("{n} kg", { n: x.fa.bag })}</td><td>${U2.esc(t(x.fa.cx))}</td>
      <td>${UI.btn(t("Detay"), "sc2flSel", i)}</td></tr>`);
    res = UI.box(t("Sonuç listesi") + " · " + U2.esc(f.no), `<p class="mu" style="margin-top:0">${t("Fiyatlar {n} yolcu içindir; kişi başı {p}. Blok {b} koltuk.", { n: q.pax, p: I2.fm(f.price, f.cur), b: f.pax })}</p>` +
      UI.tbl([t("Fare"), t("Uçuş"), t("Tarih / saat"), [t("Net fare"), "num"], [t("Markup"), "num"], [t("Satış"), "num"], t("Bagaj"), t("İptal koşulu"), ""], rows));
    res += UI.box(t("Fare detayı") + " · " + U2.esc(t(sel.fa.n)), `<div class="row" style="align-items:flex-start;gap:24px">
      <div style="flex:1 1 260px"><p class="mu" style="margin:0 0 4px">${t("Uçuş")}</p><p style="margin:0"><b>${U2.esc(f.no)}</b><br>${U2.esc(f.from)} → ${U2.esc(f.to)}<br>${t("Gidiş")}: ${I2.fd(f.a)} · ${U2.esc(f.ta)}<br>${t("Dönüş")}: ${I2.fd(f.b)} · ${U2.esc(f.tb)}</p></div>
      <div style="flex:1 1 220px"><p class="mu" style="margin:0 0 4px">${t("Koşullar")}</p><p style="margin:0;display:grid;gap:4px">
        <span>${t("Bagaj")}: ${t("{n} kg", { n: sel.fa.bag })}</span>
        <span>${t("Değişiklik")}: ${I2.fm(sel.fa.chg, sel.cur)}</span>
        <span>${t("İade")}: ${I2.fm(sel.fa.ref, sel.cur)}</span>
        <span>${t("İptal tipi")}: ${U2.esc(t(sel.fa.cx))}</span></p></div>
      <div style="flex:1 1 220px"><p class="mu" style="margin:0 0 4px">${t("Fiyat zinciri")}</p>
        <p style="margin:0;display:grid;gap:4px"><span>${t("Net fare")} · ${I2.fm(sel.net, sel.cur)}</span>
        <span>${t("Markup")} %${SC.FL.mk} · ${I2.fm(sel.mk, sel.cur)}</span>
        <span class="ok">${t("Satış")} · ${I2.fm(sel.sale, sel.cur)}</span></p>
        <p class="mu" style="margin:8px 0 0">${t("Koşulları her zaman fiyatı yükleyen belirler; sistem otomatik değişiklik yapmaz.")}</p></div></div>
      <div class="row" style="margin:10px 0 0">${UI.btn(t("Bu fareyi seç"), "sc2flSel", q.sel, "b")}<span class="mu">${t("Demo: seçim kaydedilmez, gerçek sistemde paket aramasına aktarılır.")}</span></div>`);
  }
  return UI.box("", form) + res;
};

SC.XS.xfl = { title: "Uçuş araması ve fare detayı", spec: "S1.17 F3 · F5 · S1-153 · S1-155", desc: "Uçuşlar şimdilik sözleşmeden manuel yüklenir; bu ekran demo uçuşuyla arama, sonuç listesi ve fare detayını gösterir. Gerçek sistemde liste bağlı tedarikçilerden canlı sorgulanır.", feats: [], render: () => SC.FL.render() };

/* menü: operatör ve DMC Flight gruplarına eklenir (S1.2 / S1.3) */
const pushFl = (NVx, gname) => { const g = NVx.find(x => x[0] == gname); if (g && !g[1].some(x => x[0] == "Uçuş araması ve fare detayı")) g[1].push(["Uçuş araması ve fare detayı", [["xfl"]]]); };
pushFl(NV.H, "Flight");
pushFl(NV.S, "Flight");
SC.GATE.xfl = "flight";
