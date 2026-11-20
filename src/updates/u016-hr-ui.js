/* u016 · DEMO-2 HR (S1.2 HR · S1-095) — Issue #183, adım 6.
   HR menüsündeki personel / maaş / prim ekranları DEMO-1'de vardı; şartnamenin saydığı
   "sosyal güvenlik" ekranı yoktu. Bu modül SGK bildirgesi ekranını (xsg) demo verisiyle ekler.
   Tüm tutarlar örnek maaş kayıtlarından hesaplanır; canlı SGK/e-Devlet çağrısı yapılmaz. */
const UI6 = B4M.ui, I6 = B4M.i18n, U6 = B4M.util, VY6 = B4M.vY1, FN6 = B4M.fin, Y6 = B4M.y1;
const SC6 = B4M.sc2 || (B4M.sc2 = {});
const t6 = B4M.t;

const chip6 = () => `<span class="sc2demo">${t6("Demo örnek ekran")}</span>`;

/* SGK çalışan payları: şartnamede sabit değil, prim oranları mali müşavir parametresi.
   Demo ekranında 2026 örnek oranları gösterilir ve ekranda "demo oran" olarak işaretlenir. */
const R6 = { sgkEe: 14, unempEe: 1, income: 15, stamp: 0.759 };

SC6.sgk = tid => {
  const m = VY6.thisM(), L = FN6.salOf(tid, m), er = Y6.prm("sgkEr"), unEmp = Y6.prm("unempEr");
  const row = s => {
    const g = +s.gross || 0, sgk = g * R6.sgkEe / 100, un = g * R6.unempEe / 100, gel = g * R6.income / 100, dm = g * R6.stamp / 100;
    return { s, g, sgk, un, gel, dm, net: g - sgk - un - gel - dm, erc: g * (er + unEmp) / 100 };
  };
  const X = L.map(row), tr = X.filter(x => (x.s.cur || "TRY") == "TRY"), sum = k => tr.reduce((a, x) => a + x[k], 0);
  return UI6.box(t6("Sosyal güvenlik (SGK) bildirgesi · {m}", { m }) + " · " + chip6(),
    `<p class="mu" style="margin-top:0">${t6("Personel, maaş, prim ve sosyal güvenlik aynı HR departmanında durur; DMC yalnız kendi şirketini görür ve yalnız operatör HR'ı açtıysa erişir (S1.2, S1-095). Aşağıdaki oranlar demo örneğidir; gerçek oranlar Parametreler'den gelir.")}</p>` +
    UI6.cards([
      UI6.card(t6("Bildirilen personel"), String(X.length)),
      UI6.card(t6("Brüt taban"), I6.fm(sum("g"), "TRY")),
      UI6.card(t6("SGK işçi + işsizlik"), I6.fm(sum("sgk") + sum("un"), "TRY"), t6("Çalışan payı")),
      UI6.card(t6("SGK işveren + işsizlik"), I6.fm(sum("erc"), "TRY"), t6("İşveren payı (Parametreler)"))
    ]) +
    UI6.tbl([t6("Çalışan"), t6("Departman"), [t6("Brüt"), "num"], [t6("SGK işçi %{p}", { p: R6.sgkEe }), "num"], [t6("İşsizlik %{p}", { p: R6.unempEe }), "num"],
      [t6("Gelir vergisi (demo)"), "num"], [t6("Damga (demo)"), "num"], [t6("Net"), "num"], [t6("İşveren maliyeti"), "num"]],
      X.map(x => `<tr><td>${U6.esc(x.s.name)}</td><td>${U6.esc(t6(x.s.dept || "—"))}</td><td class="num">${I6.fm(x.g, x.s.cur)}</td><td class="num">${I6.fm(x.sgk, x.s.cur)}</td><td class="num">${I6.fm(x.un, x.s.cur)}</td><td class="num">${I6.fm(x.gel, x.s.cur)}</td><td class="num">${I6.fm(x.dm, x.s.cur)}</td><td class="num">${I6.fm(x.net, x.s.cur)}</td><td class="num">${I6.fm(x.erc, x.s.cur)}</td></tr>`),
      t6("Bu ay maaş kaydı yok."))) +
    UI6.box(t6("Aylık beyan özeti · {m}", { m }), UI6.tbl([t6("Kalem"), [t6("Tutar"), "num"]], [
      `<tr><td>${t6("Brüt ücret toplamı")}</td><td class="num">${I6.fm(sum("g"), "TRY")}</td></tr>`,
      `<tr><td>${t6("SGK matrahı (brüt)")}</td><td class="num">${I6.fm(sum("g"), "TRY")}</td></tr>`,
      `<tr><td>${t6("Çalışan payı kesintisi")}</td><td class="num">${I6.fm(sum("sgk") + sum("un"), "TRY")}</td></tr>`,
      `<tr><td>${t6("İşveren payı")}</td><td class="num">${I6.fm(sum("erc"), "TRY")}</td></tr>`,
      `<tr><td><b>${t6("Ödenecek toplam prim")}</b></td><td class="num"><b>${I6.fm(sum("sgk") + sum("un") + sum("erc"), "TRY")}</b></td></tr>`
    ], "") + `<p class="mu" style="margin:8px 0 0">${t6("Demo: bildirim ve ödeme gerçek SGK sistemine gönderilmez; tutarlar örnek maaş kayıtlarından hesaplanır.")}</p>`);
};

SC6.XS = SC6.XS || {};
SC6.XS.xprs = { title: t6("Personel"), spec: "S1.2 HR", desc: t6("Personel kayıtları: departman, hesap kodu, brüt ücret ve işe başlangıç. Demo: yalnız okunur."), feats: [], render: () => SC6.staff(VY6.tid()) };
SC6.XS.xsg = { title: t6("Sosyal güvenlik (SGK)"), spec: "S1.2 HR · S1-095", desc: t6("Personel, maaş, sosyal güvenlik ve prim. Yalnız operatör HR'ı açtıysa ve yalnız DMC'nin kendi şirketi için."), feats: [], render: () => SC6.sgk(VY6.tid()) };

SC6.staff = tid => {
  const L = FN6.staff(tid), S2 = FN6.salOf(tid, VY6.thisM()), sal = Object.fromEntries(S2.map(s => [s.id, s]));
  return UI6.box(t6("Personel") + " · " + chip6(),
    `<p class="mu" style="margin-top:0">${t6("Operatörün kendi şirket personeli. Maaş ve prim kayıtları aynı kişilerden gelir; DMC yalnız kendi şirketini görür (S1.2, S1.3).")}</p>` +
    UI6.tbl([t6("Çalışan"), t6("Departman"), t6("Hesap kodu"), [t6("Brüt (bu ay)"), "num"], t6("İşe başlangıç"), t6("Durum")],
      L.map(u => `<tr><td>${U6.esc(u.name)}</td><td>${U6.esc(t6(u.dept || "—"))}</td><td>${U6.esc(u.code || "—")}</td><td class="num">${sal[u.id] ? I6.fm(sal[u.id].gross, sal[u.id].cur) : t6("Maaş kaydı yok")}</td><td>${U6.esc(sal[u.id] && sal[u.id].from || "—")}</td><td class="ok">${t6("Aktif")}</td></tr>`),
      t6("Personel kaydı yok.")) +
    `<p class="mu" style="margin:8px 0 0">${t6("Demo: kayıt ekleme/düzenleme kapalı; gerçek sistemde personel kaydı yetkiyle açılır.")}</p>`);
};

/* menü: operatör ve DMC HR gruplarına eklenir (S1.2 / S1.3) */
const push6 = (NVx, gname, item) => {
  const g = (NVx || []).find(x => x[0] == gname); if (!g) return;
  if (g[1].some(x => x[1] && x[1].some(y => y[0] == item[1][0][0]))) return;
  g[1].push(item);
};
[["Sosyal güvenlik (SGK)", [["xsg"]]], ["Personel", [["xprs"]]]].forEach(it => { push6(B4M.vNav && B4M.vNav.H, "HR", it); push6(B4M.vNav && B4M.vNav.S, "HR", it); });

/* DMC tarafı: HR ekranları yalnız "hr" anahtarı açıkken görünür */
if (SC6.GATE) { SC6.GATE.xsg = "hr"; SC6.GATE.xprs = "hr"; }
const VM6 = B4M.vDMC;
if (VM6 && VM6.can) {
  const baseCan6 = VM6.can, HRX = ["xsg", "xprs"];
  VM6.can = k => HRX.includes(k) ? (B4M.ctx.dmc ? SC6.on(B4M.ctx.dmc, "hr") : B4M.app.user().role == "admin") : baseCan6(k);
}
