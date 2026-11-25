/* u010b · DEMO-1 showcase v2 (Issue #163) — offline demo, bağlayıcı şartnameye göre:
   - Başlık: www.bed4book.com ile aynı (header-unified.svg, logo çizimin içinde), 144 / 106 / 84 px, kaydırınca 72 px, kırmızı #ED101D düğmeler.
   - Menüler: S1.2 operatör departmanları + bağımsız Reports / Management; S1.3 DMC paneli; operatörün DMC bazında açtığı modüller (CRM, Rebooking,
     benchmark, HR, Flight, AI) demoda anahtarlarla gösterilir. Satış hesapları ve "alt DMC" menüden kalkar (S1.3).
   - Alt acente paneli (S1.1 / S1.3): arama, rezervasyonlarım, voucher ve proforma (satıcı BED4BOOK), cari hesap, destek.
   - AI paneli (S1.22): her ekranda kırmızı "AI asistan" düğmesi (owner onaylı ikon, srcset 2x/3x), Sor / Gelen kutusu / Raporlar.
   - Paketler araması (S1.16 / S1.24, docs/ui-reference/paketler-arama-v1).
   Gerçek sistemde olmayan ekranlar "Demo örnek ekran" olarak işaretlenir; gerçek görünecek veri uydurulmaz. */
const UI = B4M.ui, A = UI.A, S = UI.S, SH = B4M.shell, NV = B4M.vNav, VH = B4M.vHQ, VM = B4M.vDMC, VL = B4M.vLay, VC = B4M.vCommon,
  P = B4M.parties, AU = B4M.auth, SR = B4M.search, PF = B4M.pref, db = () => B4M.db;
const SC = B4M.sc2 = B4M.sc2 || {};
const me = () => B4M.app.user();
const isAdm = () => (me() || {}).role == "admin";
const chipDemo = () => `<span class="sc2demo">${t("Demo örnek ekran")}</span>`;

/* ================= operatör menüsü — S1.2 ================= */
NV.H.splice(0, NV.H.length,
  ["Dashboard", [["Dashboard", [["o"]]]]],
  ["Product & Contracts", [["Oteller ve odalar", [["e"]]], ["Otel kontratları", [["hk"]]], ["Allotment ve stop-sale", [["xalt"]]], ["Yükleme istisna kuyruğu", [["xupq"]]]]],
  ["Distribution & Pricing", [["Pazar yeri dağıtımı", [["r"]]], ["Marjlar", [["pr"]]], ["Fiyat analizi", [["fa"]]], ["Fiyat benchmark", [["xbm"]]]]],
  ["Reservations", [["Rezervasyonlar", [["res"]]], ["Support — vakalar ve SLA", [["xsup"]]], ["Rebooking ve RateRelay", [["rbo"]]]]],
  ["Operations", [["Transferler ve uçuş takibi", [["xtr"]]], ["Turlar ve rehberlik", [["gs"]]], ["Misafir listeleri", [["xgl"]]], ["Hatırlatmalar", [["xrem"]]]]],
  ["Flight", [["Uçuş sözleşmeleri ve net fare", [["xfc"]]], ["Satış, PNR ve yolcu listesi", [["xpnr"]]], ["Flight analizleri", [["xfa"]]], ["Rakip uçuş analizi", [["xfca"]]]]],
  ["Finance", [["Genel", [["acc", { acT: "o" }]]], ["Ödemeler", [["acc", { acT: "pay" }, "Ödeme onayları"], ["acc", { acT: "dp" }, "DMC ödemeleri"], ["acc", { acT: "cm" }, "Komisyonlar"]]],
    ["Banka ve cari", [["acc", { acT: "bk" }, "Banka ve ekstre"], ["acc", { acT: "l" }, "Cari hareketler"]]], ["Para birimleri ve FX", [["acc", { acT: "fx" }, "Kurlar"]]],
    ["Kredi limitleri ve onaylar", [["xcl"]]], ["Giderler ve AI maliyeti", [["acc", { acT: "fx2" }, "Giderler"], ["xaic", null, "AI maliyeti"]]]]],
  ["Commercial", [["DMC Yönetimi", [["lic", null, "Müşteriler ve lisanslar"], ["s", null, "DMC'ler"], ["k", null, "Sözleşmeler"], ["cm", { cmT: "kt" }, "Sözleşme takibi"]]],
    ["Modül anahtarları", [["xtog"]]], ["CRM", [["xcrm"]]], ["Satış ve pazarlama", [["cm", { cmT: "cs" }, "Satış"], ["cm", { cmT: "mkt" }, "Pazarlama"]]], ["Legal", [["cm", { cmT: "legal" }]]]]],
  ["HR", [["Personel, maaş ve prim", [["acc", { acT: "fsal" }, "Maaşlar ve talepler"], ["acc", { acT: "fbon" }, "Prim"]]]]],
  ["Integrations", [["Tedarikçi bağlantıları", [["int"]]], ["API müşterileri", [["xapi"]]], ["Otel eşleştirme kuyruğu", [["xmap"]]], ["Önbellek ve sorgu kayıtları", [["xql"]]]]],
  ["Reports", [["Satış ve kârlılık", [["xrs"]]], ["Finans raporu", [["acc", { acT: "fr" }]]], ["Bütçe", [["acc", { acT: "fbud" }]]], ["Tanıtım gelirleri", [["acc", { acT: "fpro" }]]]]],
  ["Management", [["Kullanıcılar ve yetki şablonları", [["us"]]], ["Platform ayarları", [["acc", { acT: "fprm" }]]], ["Marka ve logo", [["br"]]], ["AI Merkezi", [["ag"]]], ["İşlem kaydı", [["log"]]]]]);

/* ================= DMC menüsü — S1.3 ================= */
NV.S.splice(0, NV.S.length,
  ["Dashboard", [["Dashboard", [["db"]]]]],
  ["My Products", [["Oteller, fiyat ve allotment", [["h"]]], ["Otel kontratları", [["hk"]]], ["Pazar yerine açma", [["ch"]]], ["Fiyat analizi", [["fa"]]], ["Fiyat benchmark", [["xbm"]]]]],
  ["Reservations", [["Rezervasyonlar ve profit", [["rs"]]], ["Rezervasyon işlemleri", [["r"]]], ["Satış ekranı", [["by"]]], ["Paket arama", [["xpkg"]]],
    ["Rebooking ve RateRelay", [["rb", null, "Rebooking teklifleri"], ["rbt", null, "Fiyat takibi"]]], ["Mesajlar", [["om", null, "Giden e-postalar"], ["m", null, "Gelen bildirimler"]]]]],
  ["Operations", [["Transfer ve güzergahlar", [["t"]]], ["Turlar", [["u"]]],
    ["Rehber", [["gp", null, "Rehber ürünleri"], ["gd", null, "Rehberler"], ["gs", null, "Rehber satış ekranı"], ["g", null, "Rehber ve acente satışları"], ["orp", null, "Satış raporu"]]], ["Hizmet tedarikçileri", [["os"]]]]],
  ["Flight", [["Uçuşlar", [["f"]]], ["Uçuş sözleşmeleri", [["xfc"]]]]],
  ["Finance", [["Finans özeti", [["ma", null, "Finans dashboard"], ["mfr", null, "Finans raporu"]]], ["Cariler", [["mp", null, "Platform alacakları"], ["mc", null, "Acente carileri"], ["mt", null, "Tedarikçi borçları"]]],
    ["Alt acente kredi limitleri", [["xcl"]]], ["Giderler ve bütçe", [["mx", null, "Giderler"], ["mbd", null, "Bütçe"]]], ["Rehber kasası", [["mk"]]], ["API komisyonları", [["mcm"]]], ["Tanıtım faturaları", [["mtn"]]]]],
  ["My Sub-agencies", [["Alt acentelerim", [["oa"]]]]],
  ["CRM", [["CRM", [["xcrm"]]]]],
  ["HR", [["Maaş ve prim", [["msl", null, "Maaşlar"], ["mbn", null, "Prim"]]]]],
  ["Reports", [["Satış ve kârlılık", [["xrs"]]]]],
  ["Management", [["Sözleşme", [["k"]]], ["Kullanıcılar", [["us"]]], ["Marka ve alan adı", [["br"]]], ["Entegrasyonlar", [["int"]]], ["AI Merkezi", [["ag"]]], ["İşlem kaydı", [["log"]]]]]);

/* ================= operatörün DMC bazında açtığı modüller (demo anahtarları) ================= */
SC.MODS = [["crm", "CRM"], ["rb", "Rebooking / RateRelay"], ["bm", "Fiyat benchmark"], ["hr", "HR"], ["flight", "Flight"], ["ai", "AI asistan"]];
SC.GATE = { xcrm: "crm", rb: "rb", rbt: "rb", xbm: "bm", msl: "hr", mbn: "hr", f: "flight", xfc: "flight" };
/* varsayılan: demoda Akdeniz Turizm'de hepsi açık, diğer DMC'lerde kapalı (şartnamede varsayılan kapalı; operatör açar). Okurken yazılmaz. */
SC.togAll = () => { const d = db(), m = JSON.parse(JSON.stringify(d.cfg("sc2tog") || {})); d.all("dmcs").forEach(x => { if (!m[x.id]) m[x.id] = Object.fromEntries(SC.MODS.map(([k]) => [k, x.id == 1])); }); return m; };
SC.on = (dmc, k) => !!((SC.togAll()[dmc] || {})[k]);
A.sc2Tog = ([dmc, k], el) => { const m = SC.togAll(); m[dmc] = m[dmc] || {}; m[dmc][k] = !!el.checked; db().cfg("sc2tog", m);
  return { ok: true, msg: "{n}: {m} {s}.", p: { n: P.dmcName(dmc), m: t(SC.MODS.find(x => x[0] == k)[1]), s: t(el.checked ? "açıldı" : "kapatıldı") } }; };

/* ================= örnek (yakında) ekranlar ================= */
const X = (title, spec, desc, feats, cols) => ({ title, spec, desc, feats, cols });
SC.XS = {
  xalt: X("Allotment ve stop-sale", "S1.2 · S1.3", "Oda bazında kontenjan, release günleri ve stop-sale takvimi. Kritik seviyeye düşen allotment yönetim asistanına uyarı olarak gider.", ["Takvim görünümünde oda × gün kontenjanı", "Toplu stop-sale ve geri açma", "Release günü dolan kontenjanlar için otomatik uyarı (panel + e-posta)"], ["Otel", "Oda tipi", "Tarih", "Kontenjan", "Satılan", "Durum"]),
  xupq: X("Yükleme istisna kuyruğu", "S1.2 · kontrat yükleyici", "Excel kontrat yükleyicinin otomatik eşleyemediği satırlar burada bekler; kullanıcı düzeltip onaylar.", ["Satır bazında hata nedeni", "Düzelt ve yeniden işle", "Hangi kontrattan geldiği"], ["Dosya", "Satır", "Alan", "Hata", "Durum"]),
  xbm: X("Fiyat benchmark", "S1.13", "Aynı otel aynı otelle karşılaştırılır (ör. Rixos ile Rixos), operatör marjı eklenmiş haliyle. DMC kendi sırasını ve en iyi fiyatı görür, indirimi yüzde olarak orada verir. Yalnız operatörün yetki verdiği DMC'ler kullanır.", ["Ürününüzün sırası (1., 2., 5.)", "En iyi fiyat tutarı", "Tek tıkla yüzde indirim"], ["Otel", "Oda", "Sizin fiyatınız", "En iyi fiyat", "Sıranız"]),
  xsup: X("Support — vakalar ve SLA", "S1.21", "Rezervasyon sorunları vaka olarak açılır, SLA süresi işler, sistemin agent'ları takip eder; memnuniyet ölçülür.", ["Rezervasyona bağlı vaka", "SLA sayacı ve gecikme uyarısı", "İade / tazminat onayı Finance'e gider"], ["Vaka", "Rezervasyon", "Konu", "SLA", "Sorumlu", "Durum"]),
  xtr: X("Transferler ve uçuş takibi", "S1.9 · S1.17 F4", "Transferler uçuş saatleriyle planlanır; rötar veya değişiklikte operasyona uyarı gelir, tedarikçiye otomatik e-posta gider.", ["Uçuş saatine bağlı karşılama", "Rötar uyarısı", "Tedarikçiye otomatik e-posta"], ["Tarih", "Uçuş", "Güzergah", "Pax", "Tedarikçi", "Durum"]),
  xgl: X("Misafir listeleri", "S1.2 Operations", "Otel, transfer ve tur bazında günlük misafir listeleri; tedarikçiye tek tıkla gönderilir.", ["Günlük liste", "Tedarikçiye e-posta", "Değişiklik geçmişi"], ["Tarih", "Hizmet", "Misafir", "Rezervasyon", "Not"]),
  xrem: X("Hatırlatmalar", "S1.2 Operations", "Ödeme, release, sözleşme bitişi ve operasyon hatırlatmaları e-postayla gider; e-postada \"okundu\" tıklaması vardır.", ["E-posta hatırlatma", "Okundu takibi", "Tekrar gönderim kuralı"], ["Konu", "Kime", "Gönderim", "Okundu"]),
  xfc: X("Uçuş sözleşmeleri ve net fare", "S1.16 · S1.17", "Charter blok ve tarifeli uçuşlar sözleşmeden tanımlanır (form veya standart Excel şablonu). Release ve iptal koşullarını fiyatı yükleyen belirler.", ["Uçak bilgisi, bagaj kg", "Release ve iptal tipi (no-show / iptal edilebilir / kısmi)", "Yükleme agent'ı istisna kuyruğu", "DMC yalnız operatör izniyle yükler"], ["Sözleşme", "Havayolu", "Güzergah", "Koltuk", "Release", "Durum"]),
  xpnr: X("Satış, PNR ve yolcu listesi", "S1.17", "Satılan koltuklar, PNR'ler ve uçuş bazında yolcu listesi.", ["PNR bazında yolcu", "Uçuş manifestosu", "Değişiklik ve iptal izi"], ["PNR", "Uçuş", "Yolcu", "Acente", "Durum"]),
  xfa: X("Flight analizleri", "S1.17", "Doluluk, satış hızı ve koltuk başı kâr.", ["Doluluk eğrisi", "Satış hızı", "Koltuk başı kâr"], ["Uçuş", "Kapasite", "Satılan", "Doluluk", "Koltuk başı kâr"]),
  xfca: X("Rakip uçuş analizi", "S1.17 · ayrı eklenti", "Rakip firmaların uçuşlarının analiz ekranı. Operatöre ait satılabilir modül; operatör DMC'lere açabilir.", ["Rakip fiyat ve doluluk karşılaştırması", "Ayrı anahtar ile açılır"], ["Güzergah", "Tarih", "Rakip", "Fiyat", "Fark"]),
  xcl: X("Kredi limitleri ve onaylar", "S1.4", "Operatör DMC'ye, DMC kendi alt acentesine kredi verir. Limit aşımı hiçbir zaman otomatik onaylanmaz; onaydan önce cari kaydı oluşmaz.", ["Limit, kullanılabilir bakiye, vade", "Limit aşımı onay kuyruğu", "Kur ve onaylayan kayıt altında"], ["Firma", "Limit", "Kullanılan", "Kullanılabilir", "Bekleyen onay"]),
  xaic: X("AI maliyeti", "S1.19", "Sistemin gerçek aylık AI maliyeti Giderler içinde gösterilir; maliyeti yalnız operatör görür. DMC'ler AI paketini satın alır ve faturalanır.", ["Model ve agent bazında maliyet", "DMC paket gelirleri", "Aylık trend"], ["Ay", "Agent", "Model", "İstek", "Maliyet"]),
  xcrm: X("CRM", "S1.21", "Müşteri 360, satış hattı, otomatik takip ve hatırlatma, vaka ve memnuniyet, firmalar arası ilişki zaman çizelgesi. Sistemin agent'ları yönetir, raporlar her an hazırdır.", ["Acente kârlılığı ve sorgu analizi", "İş takibi: hangi aşamada, neden olmadı", "Rezervasyon sorunları ve memnuniyet", "Otomatik takip e-postaları"], ["Firma", "Aşama", "Son temas", "Sonraki adım", "Sorumlu"]),
  xapi: X("API müşterileri", "S4.3", "BED4BOOK'tan ürün alan firmalar için çıkış API'si: anahtar, limit, sandbox, ürün ve markup.", ["API anahtarı ve limit", "Sandbox", "Ürün ve markup kuralları", "Eşleştirme kontrolü: alıcı tarafında eşlenmeyen oteller"], ["Müşteri", "Anahtar", "Limit", "Ortam", "Durum"]),
  xql: X("Önbellek ve sorgu kayıtları", "S4.6 · S4.7", "Önbellek analizle çalışır: bölge bazında en çok aranan ve satılan otellerin en iyi fiyatı tutulur. Yavaş veya hatalı tedarikçi aramayı bekletmez, her olay raporlanır.", ["Sorgu kayıtları ve look-to-book", "Önbellek kuralları", "Tedarikçi hata ve gecikme raporu"], ["Zaman", "Arama", "Sonuç", "Süre", "Tedarikçi"])
};
/* gerçek demo verisinden çizilen ekranlar */
SC.XS.xmap = { title: "Otel eşleştirme kuyruğu", spec: "S4.5", desc: "GIATA ve JP (Juniper) kodlarıyla eşleştirme. Doğru eşleşmeyen otel satışa açılmaz; operatöre sorun çözülene kadar sürekli \"eşleşmedi\" bildirimi gider.", feats: [], render: () => {
  const L = db().all("hotels"); return UI.tbl([t("Otel"), t("Şehir / bölge"), t("Tedarikçi DMC"), "GIATA", "JP", t("Durum")], L.map(h => `<tr><td>${U.esc(h.name)}</td><td>${U.esc(h.city)} · ${U.esc(h.zone || "")}</td><td>${U.esc(P.dmcName(h.sup))}</td><td class="mu">—</td><td class="mu">—</td><td><span class="bad">${t("Eşleşmedi — operatöre bildirildi")}</span></td></tr>`)) +
    `<p class="mu" style="margin:8px 0 0">${t("Demoda otellerin GIATA / JP kodu yoktur; bu yüzden hepsi eşleşmedi görünür. Gerçek sistemde kodlar eşleşince otel satışa açılır.")}</p>`; } };
SC.XS.xrs = { title: "Satış ve kârlılık", spec: "S1.2 Reports", desc: "Demo verisindeki siparişlerden hesaplanır.", feats: [], render: () => {
  const dmc = B4M.ctx.org == "s" ? B4M.ctx.dmc : 0, m = {};
  db().all("orders").filter(o => !dmc || (db().get("accounts", o.ag) || {}).owner == dmc || (db().get("accounts", o.ag) || {}).buyer == dmc).forEach(o => { const k = o.ag; (m[k] = m[k] || { n: 0, c: {} }).n++; m[k].c[o.cur] = (m[k].c[o.cur] || 0) + (+o.total || 0); });
  const rows = Object.entries(m).sort((a, b) => b[1].n - a[1].n).map(([ag, x]) => `<tr><td>${U.esc(P.accName(+ag) || "#" + ag)}</td><td class="num">${x.n}</td><td class="num">${UI.sumC(x.c)}</td></tr>`);
  return UI.tbl([t("Acente"), [t("Sipariş"), "num"], [t("Ciro"), "num"]], rows, t("Henüz sipariş yok.")); } };
SC.XS.xtog = { title: "Modül anahtarları", spec: "S1.7 · S1.13 · S1.21 · S1.22", desc: "Operatör her DMC için modülleri tek tıkla açar veya kapatır; kontrol her zaman operatördedir. Kapalı modül DMC menüsünde görünmez.", feats: [], render: () => {
  const m = SC.togAll(); return UI.tbl([t("DMC"), ...SC.MODS.map(x => t(x[1]))], db().all("dmcs").map(d => `<tr><td>${U.esc(d.name)}</td>${SC.MODS.map(([k, l]) => `<td><label class="rl"><input type="checkbox" ${(m[d.id] || {})[k] ? "checked" : ""} ${UI.c("sc2Tog", [d.id, k])} aria-label="${U.esc(d.name + " · " + t(l))}"></label></td>`).join("")}</tr>`)) +
    `<p class="mu" style="margin:8px 0 0">${t("Demo: değişikliği görmek için ilgili DMC kullanıcısıyla giriş yapın.")}</p>`; } };
SC.XS.xpkg = { title: "Paket arama", spec: "S1.16 · S1.24", desc: "", feats: [], render: () => SC.pkg() };
SC.x = k => SC.XS[k];
SC.xRender = k => { const x = SC.x(k); if (!x) return "";
  if (k == "xpkg") return x.render();
  const head = `<div class="sc2xh">${chipDemo()}<span class="mu">${t("Şartname")}: ${U.esc(x.spec)}</span></div>${x.desc ? `<p style="margin:6px 0 10px">${U.esc(t(x.desc))}</p>` : ""}`;
  if (x.render) return UI.box("", head + x.render());
  return UI.box("", head + (x.feats.length ? `<ul class="sc2f">${x.feats.map(f => `<li>${U.esc(t(f))}</li>`).join("")}</ul>` : "") + UI.tbl(x.cols.map(c => t(c)), [], t("Bu ekranın verisi gerçek sistemde oluşur; demoda örnek kayıt gösterilmez."))); };

/* operatör: örnek ekranlar sekme listesine eklenir (yalnız yönetici; departman kullanıcısının yetkisi değişmez) */
const baseHTabs = VH.tabs; VH.tabs = () => { const L = baseHTabs(); if (!isAdm()) return L; const have = new Set(L.map(x => x[0])); return L.concat(Object.keys(SC.XS).filter(k => k != "xpkg" && !have.has(k)).map(k => [k, SC.XS[k].title])); };
const baseHBody = VH.body; VH.body = k => SC.x(k) ? SC.xRender(k) : baseHBody(k);
/* DMC: anahtarlar ve örnek ekranlar */
const baseCan = VM.can; VM.can = k => { const g = SC.GATE[k]; if (g && !SC.on(B4M.ctx.dmc, g)) return false; if (SC.x(k)) return k == "xpkg" ? (isAdm() || AU.can("by")) : (["xmap", "xtog"].includes(k) ? false : isAdm()); return baseCan(k); };
const baseMBody = VM.body; VM.body = k => SC.x(k) ? SC.xRender(k) : baseMBody(k);
/* açık ekranın adı: AI paneli bağlamı için */
const baseBuild = NV.build; NV.build = (T, act, badge) => { const uid = B4M.ctx.uid; if (uid && T.length > 4 && !PF.get(uid, "sc2nav", 0)) { PF.set(uid, "navC", T.map(g => g[0])); PF.set(uid, "sc2nav", 1); } /* uzun menü: başta yalnız açık departman genişler */ const r = baseBuild(T, act, badge); SC.cur = { g: r.g, title: r.title }; return r; };

/* ================= alt acente paneli (org "a") — S1.1 / S1.3 ================= */
SC.SUBACC = 15; /* Kemer Holiday Travel: Akdeniz Turizm'in alt acentesi (demo verisi) */
B4M.y1.hooks.push({ ready() { const d = db(); if (!d || !d.get("accounts", SC.SUBACC)) return; if (!d.find("users", u => u.org == "a" && u.oid == SC.SUBACC))
  AU.addUserRaw({ org: "a", oid: SC.SUBACC, name: "Kemer Holiday Travel · alt acente", email: "acente@kemerholiday.example", role: "admin", perms: [], unit: "", tid: P.tidFor("a", SC.SUBACC) }); } });
SC.SUBT = [["Arama", [["Arama", [["aq"]]]]], ["Rezervasyonlarım", [["Rezervasyonlarım", [["ar"]]], ["Voucher ve proforma", [["av"]]]]], ["Finance", [["Cari hesap", [["ac"]]]]], ["Destek", [["Destek", [["as"]]]]]];
A.aTab = k => { Object.assign(S, { tab: k }); };
SC.myOrders = () => db().where("orders", o => o.ag == B4M.ctx.acct).reverse();
SC.subBody = k => {
  const L = SC.myOrders();
  if (k == "aq") return SC.pkg();
  if (k == "ar") return UI.box(t("Rezervasyonlarım"), UI.tbl([t("Rezervasyon no"), t("Oluşturma"), [t("Toplam"), "num"], t("Ödeme")], L.map(o => `<tr><td>${U.esc(o.no)}</td><td>${I.fd((o.at || "").slice(0, 10))}</td><td class="num">${I.fm(o.total, o.cur)}</td><td>${o.paid >= o.total - .01 ? UI.st("Ödendi", 1) : UI.st("Açık", 0)}</td></tr>`), t("Henüz rezervasyon yok.")));
  if (k == "av") return UI.box(t("Voucher ve proforma"), `<p class="mu" style="margin-top:0">${t("Belgelerde satıcı olarak yalnız BED4BOOK görünür; DMC adı yer almaz.")}</p>` + UI.tbl([t("Rezervasyon no"), t("Satıcı"), t("Alıcı"), t("Belgeler")], L.map(o => `<tr><td>${U.esc(o.no)}</td><td>BED4BOOK</td><td>${U.esc(P.accName(o.ag))}</td><td>${t("Voucher")} · ${t("Proforma")}</td></tr>`), t("Henüz rezervasyon yok.")));
  if (k == "ac") { const tot = {}, paid = {}; L.forEach(o => { tot[o.cur] = (tot[o.cur] || 0) + (+o.total || 0); paid[o.cur] = (paid[o.cur] || 0) + (+o.paid || 0); }); const bal = {}; Object.keys(tot).forEach(c => bal[c] = tot[c] - (paid[c] || 0));
    return UI.cards([UI.card(t("Toplam alım"), UI.sumC(tot)), UI.card(t("Ödenen"), UI.sumC(paid)), UI.card(t("Bakiye"), UI.sumC(bal), t("Kredi limitinizi DMC'niz belirler."))]); }
  if (k == "as") return UI.box(t("Destek"), `<div class="sc2xh">${chipDemo()}<span class="mu">S1.21</span></div><p>${t("Bir rezervasyonla ilgili sorununuzu yazın; vaka açılır ve SLA süresi işlemeye başlar.")}</p><div class="row"><label>${t("Rezervasyon")}<select id="sc2_cr">${L.map(o => `<option>${U.esc(o.no)}</option>`).join("")}</select></label></div><div class="row"><label>${t("Konu")}<textarea id="sc2_cs" rows="3"></textarea></label></div><button class="p" ${UI.a("sc2Case")}>${t("Vaka aç")}</button>`);
  if (k == "pw") return VC.account();
  return "";
};
A.sc2Case = () => UI.val("sc2_cs").trim() ? { ok: true, msg: "Demo: vaka kaydedildi (gerçek sistemde SLA sayacı başlar)." } : { ok: false, msg: "Konuyu yazın." };
SC.subRender = () => { const T = SC.SUBT, keys = T.flatMap(g => g[1].map(l => l[1][0][0])); if (!keys.includes(S.tab) && S.tab != "pw") S.tab = keys[0];
  const nav = NV.build(T, "aTab"), acc = db().get("accounts", B4M.ctx.acct) || {}, title = S.tab == "pw" ? "Hesabım" : nav.title;
  return VL.page(nav, VL.pre + NV.head(title, `${U.esc(acc.name || "")} · ${t("alt acente")} · ${t("üst firma")}: ${U.esc(P.dmcName(acc.owner) || "—")}`) + SC.subBody(S.tab)); };
const baseMain = SH.main; SH.main = () => { const c = B4M.ctx; const h = c.uid && c.org == "a" ? (VL.pre = "", SC.subRender()) : baseMain(); return h.replace(/book4me ai/gi, "BED4BOOK").replace(/book4me-ai\.com/g, "bed4book.com"); };
const baseLogin = SH.login; SH.login = () => baseLogin().replace(/book4me-ai\.com/g, "bed4book.com").replace(/<optgroup label="">/, `<optgroup label="${U.esc(t("Alt acente") + " · " + (P.accName(SC.SUBACC) || ""))}">`);

/* ================= Paketler araması — S1.16 / S1.24 ================= */
/* demo uçuşu: gerçek uçuş verisi değildir, ekranda "demo" olarak yazılır */
SC.FLIGHTS = () => { const a = U.addD(U.today(), 10), b = U.addD(U.today(), 17); return [
  { id: "D1", no: "DEMO 101 / 102", from: "İstanbul (IST)", to: "Antalya (AYT)", city: "Antalya", a, b, ta: "09:40", tb: "18:15", pax: 2, price: 95, cur: "EUR" },
  { id: "D2", no: "DEMO 205 / 206", from: "Frankfurt (FRA)", to: "Antalya (AYT)", city: "Antalya", a: U.addD(a, 3), b: U.addD(b, 3), ta: "07:10", tb: "12:30", pax: 4, price: 180, cur: "EUR" }]; };
SC.pkQ = () => { if (!S.pk) { const f = SC.FLIGHTS()[0]; S.pk = { fid: f.id, rooms: [{ ad: 2, ch: 0 }], nat: "", res: "", board: "", cur: "EUR", go: false, sort: "p", fx: { max: "", stars: 0, cx: "", board: "" } }; } return S.pk; };
SC.pkF = () => SC.FLIGHTS().find(f => f.id == SC.pkQ().fid) || SC.FLIGHTS()[0];
SC.placed = () => SC.pkQ().rooms.reduce((s, r) => s + (+r.ad || 0) + (+r.ch || 0), 0);
A.sc2pk = ([k, i], el) => { const q = SC.pkQ(), v = el.type == "checkbox" ? el.checked : el.value;
  if (k == "fid") { q.fid = v; q.go = false; } else if (k == "ad" || k == "ch") q.rooms[i][k] = Math.max(0, Math.min(k == "ad" ? 4 : 3, +v || 0)); else if (k in q.fx) q.fx[k] = v; else q[k] = v; };
A.sc2pkRoom = d => { const q = SC.pkQ(); if (d > 0 && q.rooms.length < 5) q.rooms.push({ ad: 1, ch: 0 }); if (d < 0 && q.rooms.length > 1) q.rooms.pop(); };
A.sc2pkGo = () => { const q = SC.pkQ(), f = SC.pkF(), m = B4M.pk.match(f.pax, SC.placed()); if (!q.nat || !q.res) return { ok: false, msg: "Milliyet ve ikamet ülkesini seçin." };
  if (!m.ok) return { ok: false, msg: m.code == "PASSENGERS_UNPLACED" ? t("{n} yolcu odalara yerleştirilmedi.", { n: m.delta }) + " " + t("Rezervasyon için odalar uçuştaki yolcu sayısıyla tam eşleşmeli.") : m.code == "GUESTS_EXCEED_PAX" ? t("Odalarda uçuştaki yolcudan {n} kişi fazla.", { n: m.delta }) + " " + t("Rezervasyon için odalar uçuştaki yolcu sayısıyla tam eşleşmeli.") : t("Rezervasyon için odalar uçuştaki yolcu sayısıyla tam eşleşmeli.") };
  q.go = true; };
A.sc2pkSel = n => ({ ok: true, msg: "Demo: {n} paketi seçildi. Gerçek sistemde fiyat ve koşullar rezervasyon anında yeniden kontrol edilir.", p: { n } });
A.sc2pkTab = k => { if (k != "pk") return { ok: true, msg: "Demo: bu ekranda yalnız Paketler sekmesi çalışır." }; };
SC.NAT = [["", "Seçin"], ["TR", "Türkiye"], ["DE", "Almanya"], ["GB", "Birleşik Krallık"], ["RU", "Rusya"], ["NL", "Hollanda"]];
SC.pkResults = () => { const q = SC.pkQ(), f = SC.pkF();
  const sq = SR.q({ ag: B4M.ctx.org == "a" ? B4M.ctx.acct : 0, a: f.a, b: f.b, nat: q.nat, cur: q.cur, occ: q.rooms.map(r => ({ ad: +r.ad, ch: +r.ch, ages: Array(+r.ch).fill(8) })), city: f.city, cityK: { k: "i", x: f.city }, stars: +q.fx.stars || 0, board: q.fx.board || q.board, sort: "p" });
  let R; try { R = SR.hotels(sq).L; } catch (e) { R = []; }
  const fl = U.r2(f.price * f.pax), tr = (() => { try { const L = SR.trList(x => x.from == U.AYT, f.pax, sq); return L[0] ? { p: L[0].price * 2, cur: L[0].cur } : null; } catch (e) { return null; } })();
  let L = R.map(o => { const r = o.rows.reduce((a, b) => a.p <= b.p ? a : b), hotel = r.tot != null ? r.tot * q.rooms.length : r.p, trp = tr ? B4M.price.cv(tr.p, tr.cur, q.cur) : 0;
    return { o, r, total: U.r2(hotel + B4M.price.cv(fl, f.cur, q.cur) + trp), cx: r.cx, hasTr: !!tr }; });
  if (q.fx.max) L = L.filter(x => x.total <= +q.fx.max);
  if (q.fx.cx == "free") L = L.filter(x => x.cx && x.cx.k == "free");
  L.sort((a, b) => q.sort == "s" ? b.o.f.stars - a.o.f.stars : q.sort == "n" ? a.o.f.name.localeCompare(b.o.f.name) : a.total - b.total);
  return L; };
SC.pkg = () => { const q = SC.pkQ(), f = SC.pkF(), m = B4M.pk.match(f.pax, SC.placed());
  const tabs = `<nav class="tabs sc2pt" aria-label="${t("Ürün")}">${[["ht", "Oteller"], ["pk", "Paketler"], ["tr", "Transfer"], ["tu", "Turlar"], ["fl", "Uçuşlar"]].map(([k, l]) => `<button class="${k == "pk" ? "on" : ""}" ${UI.a("sc2pkTab", k)}>${t(l)}</button>`).join("")}</nav>`;
  const strip = `<div class="sc2fl"><b>${U.esc(f.no)}</b> <span class="sc2demo">${t("demo uçuşu")}</span><span>${t("Gidiş")}: ${I.fd(f.a)} · ${f.ta}</span><span>${t("Dönüş")}: ${I.fd(f.b)} · ${f.tb}</span><span>${t("Havalimanı")}: ${U.esc(f.from)} → ${U.esc(f.to)}</span><span>${t("Yolcu")}: ${f.pax}</span>
    <label class="sc2inl">${t("Uçuşu değiştir")}<select ${UI.c("sc2pk", ["fid"])}>${SC.FLIGHTS().map(x => `<option value="${x.id}" ${x.id == f.id ? "selected" : ""}>${U.esc(x.no)} · ${U.esc(x.from)}</option>`).join("")}</select></label></div>`;
  const rooms = q.rooms.map((r, i) => `<div class="sc2rm"><b>${t("Oda {i}", { i: i + 1 })}</b><label>${t("Yetişkin")}<input type="number" min="0" max="4" value="${r.ad}" ${UI.c("sc2pk", ["ad", i])}></label><label>${t("Çocuk")}<input type="number" min="0" max="3" value="${r.ch}" ${UI.c("sc2pk", ["ch", i])}></label></div>`).join("");
  const card = `<div class="sc2card">
    <label>${t("Bölge / Otel")}<input value="${U.esc(f.city)}" readonly></label>
    <label>${t("Giriş – Çıkış")}<input value="${I.fd(f.a)} – ${I.fd(f.b)} · ${U.nights(f.a, f.b).length} ${t("gece")}" readonly></label>
    <div class="sc2rms"><span class="mu">${t("Misafirler ve oda")} (${t("en fazla 5 oda")})</span>${rooms}<div class="row" style="margin:4px 0 0"><button class="g" ${UI.a("sc2pkRoom", 1)} ${q.rooms.length >= 5 ? "disabled" : ""}>+ ${t("Oda")}</button><button class="g" ${UI.a("sc2pkRoom", -1)} ${q.rooms.length <= 1 ? "disabled" : ""}>− ${t("Oda")}</button></div></div>
    <label>${t("Milliyet")}<select ${UI.c("sc2pk", ["nat"])}>${UI.opt(SC.NAT, q.nat)}</select></label>
    <label>${t("İkamet ülkesi")}<select ${UI.c("sc2pk", ["res"])}>${UI.opt(SC.NAT, q.res)}</select></label>
    <label>${t("Konsept")}<select ${UI.c("sc2pk", ["board"])}>${UI.opt([["", "Tümü"], "Her şey dahil", "Yarım pansiyon", "Oda kahvaltı"], q.board)}</select></label>
    <label>${t("Para birimi")}<select ${UI.c("sc2pk", ["cur"])}>${UI.opt(["EUR", "USD", "TRY"], q.cur, false)}</select></label>
    <button class="p sc2go" ${UI.a("sc2pkGo")} ${m.ok ? "" : "disabled"}>${t("Ara")}</button></div>
    ${m.ok ? "" : `<p class="bad" role="status" style="margin:6px 0 0">${m.code == "PASSENGERS_UNPLACED" ? t("{n} yolcu odalara yerleştirilmedi.", { n: m.delta }) : m.code == "GUESTS_EXCEED_PAX" ? t("Odalarda uçuştaki yolcudan {n} kişi fazla.", { n: m.delta }) : ""} ${t("Rezervasyon için odalar uçuştaki yolcu sayısıyla tam eşleşmeli.")}</p>`}
    <p class="mu" style="margin:6px 0 0">${t("Acente tek paket fiyatı görür. Giriş saati 15:00; en fazla 21 gece (otel kontratı aksi belirtmedikçe). Çocuk fiyatı otelin kontrattaki yaş bantlarına göre.")}</p>`;
  let res = "";
  if (q.go && m.ok) { const L = SC.pkResults();
    res = `<div class="sc2res"><aside class="box sc2flt"><h2>${t("Filtreler")}</h2>
      <label>${t("En yüksek paket fiyatı")}<input type="number" value="${U.esc(q.fx.max)}" ${UI.c("sc2pk", ["max"])}></label>
      <label>${t("Yıldız")}<select ${UI.c("sc2pk", ["stars"])}>${UI.opt([[0, "Tümü"], [3, "3+"], [4, "4+"], [5, "5"]], q.fx.stars)}</select></label>
      <label>${t("Otel iptal koşulu")}<select ${UI.c("sc2pk", ["cx"])}>${UI.opt([["", "Tümü"], ["free", "Ücretsiz iptal"]], q.fx.cx)}</select></label>
      <label>${t("Konsept")}<select ${UI.c("sc2pk", ["board"])}>${UI.opt([["", "Tümü"], "Her şey dahil", "Yarım pansiyon", "Oda kahvaltı"], q.fx.board)}</select></label></aside>
      <section><div class="row" style="justify-content:space-between;align-items:center;margin:0 0 8px"><span class="mu">${t("{n} paket", { n: L.length })} · ${t("demo verisi")}</span><label class="sc2inl">${t("Sırala")}<select ${UI.c("sc2pk", ["sort"])}>${UI.opt([["p", "En iyi fiyat"], ["s", "Yıldız"], ["n", "Otel adı"]], q.sort)}</select></label></div>
      ${L.length ? L.map(x => `<div class="box sc2pc"><div><b>${U.esc(x.o.f.name)}</b> <span class="mu">${"★".repeat(x.o.f.stars || 0)}</span><div class="mu">${U.esc(x.o.f.zone || "")}, ${U.esc(x.o.f.city)} · ${U.esc(t(x.o.f.board || ""))} · ${U.esc(t(x.r.n || ""))}</div><div class="mu">${t("Uçuş + otel")}${x.hasTr ? " + " + t("transfer") : ""} · ${t("Paket iptali: en katı bileşen — uçuş varsayılanı no-show, paket iade edilmez")}<span class="mu"> · ${t("otel")}: ${x.cx && x.cx.k == "free" ? t("{d} tarihine kadar ücretsiz iptal", { d: I.fd(x.cx.d) }) : t("iade edilmez")}</span></div></div>
        <div class="sc2pp"><span class="mu">${t("Paket fiyatı")}</span><b>${I.fm(x.total, q.cur)}</b><button class="p" ${UI.a("sc2pkSel", x.o.f.name)}>${t("Seç")}</button></div></div>`).join("") : UI.box("", t("Bu kriterlere uygun paket bulunamadı."))}</section></div>`; }
  return UI.box("", tabs + strip + card) + res; };

/* ================= AI paneli — S1.22 ================= */
SC.aiIcon = (px = 20) => `<img class="sc2ai-ic" src="${SC.AI.x1}" srcset="${SC.AI.x2} 2x, ${SC.AI.x3} 3x" width="${px}" height="${px}" alt="" aria-hidden="true">`;
SC.aiOn = () => { const c = B4M.ctx; return !!c.uid && (c.org != "s" || SC.on(c.dmc, "ai")); };
SC.QUICK = { res: ["Bugünkü sorunlu rezervasyonları özetle", "Ödemesi gecikenleri listele"], rs: ["Bugünkü sorunlu rezervasyonları özetle"], o: ["Günlük özet", "Kritik uyarılar"], db: ["Günlük özet"],
  s: ["Bu DMC'nin 360'ını göster"], oa: ["Alt acentelerimin performansı"], aq: ["Bu arama için en uygun paketi öner"], xpkg: ["Bu arama için en uygun paketi öner"], e: ["Allotment'ı kritik oteller"], h: ["Allotment'ı kritik oteller"] };
SC.REPS = ["Günlük özet", "Haftalık satış raporu", "Hizmet raporu (vaka, SLA)"];
SC.ctxName = () => { const c = B4M.ctx; if (c.org == "a") { const L = SC.SUBT.flatMap(g => g[1]); const l = L.find(x => x[1][0][0] == S.tab); return l ? l[0] : "Arama"; } return (SC.cur && SC.cur.title) || "Dashboard"; };
A.sc2ai = tab => { if (!SC.aiOn()) return false; if (tab === 0) { S.sc2ai = null; return; } S.sc2ai = Object.assign(S.sc2ai || { msgs: [], busy: false, done: [] }, { tab: tab || (S.sc2ai || {}).tab || "ask" }); };
A.sc2aiAsk = q => { const a = S.sc2ai; if (!a) return false; const txt = (q || UI.val("sc2_aq") || "").trim(); if (!txt) return false; a.msgs.push({ me: 1, txt }); a.busy = true;
  setTimeout(() => { if (!S.sc2ai) return; a.busy = false; a.msgs.push({ txt: t("Demo örnek cevap: \"{s}\" ekranındaki kayıtlara bakarak cevap verilir; kayıt değiştiren her işlem önce önizleme ve onayla uygulanır.", { s: t(SC.ctxName()) }), src: SC.ctxName() }); UI.render(); }, 900); };
A.sc2aiDo = ([id, ok]) => { const a = S.sc2ai; if (!a) return false; a.done.push(id); return { ok: true, msg: ok ? "Demo: onaylandı (gerçek sistemde kayıt altına alınır)." : "Demo: reddedildi." }; };
A.sc2aiReq = () => ({ ok: true, msg: "Demo: geliştirme talebi operatöre gönderildi. Yeni yazılım ancak operatör karar verince yapılır." });
A.sc2aiRep = k => { const a = S.sc2ai; if (!a) return false; const d = db(), td = U.today(), O = d.all("orders"), nT = O.filter(o => (o.at || "").slice(0, 10) == td).length, open = O.filter(o => o.paid < o.total - .01).length;
  a.tab = "ask"; a.msgs.push({ me: 1, txt: t(k) }); a.msgs.push({ txt: t("{k} (demo verisinden): bugün {a} yeni sipariş, ödemesi açık {b} sipariş, toplam {c} sipariş.", { k: t(k), a: nT, b: open, c: O.length }), src: "Rezervasyonlar" }); };
SC.inbox = () => { const c = B4M.ctx, tid = c.org == "h" ? "P" : c.org == "s" ? B4M.app.tidOf(c.dmc) : null; let L = []; try { L = tid ? B4M.agents.pending(tid) : []; } catch (e) { L = []; }
  return L.filter(x => !S.sc2ai.done.includes(x.id)).slice(0, 8); };
SC.aiPanel = () => { const a = S.sc2ai; if (!a || !SC.aiOn()) return ""; const ctx = SC.ctxName(), qa = SC.QUICK[S.tab] || ["Bu ekranı özetle"];
  const tabs = [["ask", "Sor"], ["in", "Gelen kutusu"], ["rep", "Raporlar"]].map(([k, l]) => `<button role="tab" aria-selected="${a.tab == k}" class="${a.tab == k ? "on" : ""}" ${UI.a("sc2ai", k)}>${t(l)}</button>`).join("");
  let body = "";
  if (a.tab == "ask") body = `<div class="sc2qa">${qa.map(x => `<button class="g" ${UI.a(SC.REPS.includes(x) ? "sc2aiRep" : "sc2aiAsk", SC.REPS.includes(x) ? x : t(x))}>${U.esc(t(x))}</button>`).join("")}</div>
    <div class="sc2msgs" aria-live="polite">${a.msgs.length ? a.msgs.map(m => m.me ? `<div class="sc2m me">${U.esc(m.txt)}</div>` : `<div class="sc2m">${SC.aiIcon(18)}<div>${U.esc(m.txt)}${m.src ? `<div class="mu" style="font-size:12px">${t("Kaynak")}: ${U.esc(t(m.src))}</div>` : ""}</div></div>`).join("") : `<p class="mu">${t("Bu ekran hakkında soru sorun veya hazır komutlardan birini seçin.")}</p>`}${a.busy ? `<div class="sc2m mu">${SC.aiIcon(18)}<span>${t("Çalışıyor…")}</span></div>` : ""}</div>
    <div class="sc2in"><input id="sc2_aq" placeholder="${t("Sorunuzu yazın")}" data-enter="sc2aiAsk" aria-label="${t("Sorunuzu yazın")}"><button class="p" ${UI.a("sc2aiAsk")}>${t("Gönder")}</button></div>
    <button class="g sc2req" ${UI.a("sc2aiReq")}>${t("Geliştirme talebi oluştur")}</button>`;
  else if (a.tab == "in") { const L = SC.inbox(); body = L.length ? L.map(x => `<div class="box sc2ib"><b>${U.esc(t(x.title || x.kind || "Onay bekleyen işlem"))}</b><div class="mu">${U.esc(t(x.sum || x.desc || ""))}</div><div class="mu" style="font-size:12px">${t("Önizleme: onaylanmadan hiçbir kayıt değişmez.")}</div><div class="row" style="margin:6px 0 0"><button class="p" ${UI.a("sc2aiDo", [x.id, 1])}>${t("Onayla")}</button><button class="g" ${UI.a("sc2aiDo", [x.id, 0])}>${t("Reddet")}</button></div></div>`).join("") : `<p class="mu">${t("Bekleyen onay veya uyarı yok.")}</p>`; }
  else body = `<div class="sc2qa">${["Günlük özet", "Haftalık satış raporu", "Hizmet raporu (vaka, SLA)"].map(x => `<button class="g" ${UI.a("sc2aiRep", x)}>${t(x)}</button>`).join("")}</div><p class="mu">${t("Raporlar tek tıkla hazırlanır; kritik uyarılar panelde ve e-postayla gelir.")}</p>`;
  return `<aside class="sc2ai${a.busy ? " busy" : ""}" role="dialog" aria-label="${t("AI asistan")}"><header>${SC.aiIcon(28)}<div><b>${t("AI asistan")}</b><div class="mu" style="font-size:12px">${t("Bağlam")}: ${U.esc(t(ctx))}</div></div><button class="g" ${UI.a("sc2ai", 0)} aria-label="${t("Kapat")}">✕</button></header>
    <div class="sc2sc mu">${t("Yetki: okuma + taslak · onaylı işlem yalnız önizleme ve onayla")} · ${t("Kota: demo")}</div>
    <nav class="tabs sm" role="tablist">${tabs}</nav><div class="sc2body">${body}</div>
    <p class="mu sc2note">${t("Demo: cevaplar örnektir. Konuşma geçmişi yalnız size aittir.")}</p></aside>`; };
const baseOv = SH.overlays; SH.overlays = () => baseOv() + SC.aiPanel();

/* ================= başlık — www.bed4book.com ile aynı ================= */
const baseHdr = SH.header;
SH.header = () => { let h = baseHdr(); const c = B4M.ctx;
  h = h.replace(/<img class="plogo"[^>]*>/, "").replace(/<svg[\s\S]*?<\/svg>/, "").replace(/<div class="bi"[\s\S]*?<\/div><div><div class="bt">[\s\S]*?<\/div><div class="mu">[\s\S]*?<\/div><\/div>/, ""); /* logo çizimin içinde: ayrıca çizilmez; firma adı sayfa başlığında görünür */
  if (c.uid) { const tab = c.org == "h" ? "hTab" : c.org == "s" ? "dTab" : "aTab";
    const ai = SC.aiOn() ? `<button class="sc2aib" ${UI.a("sc2ai", "ask")} aria-label="${t("AI asistan")}">${SC.aiIcon(20)}<span>${t("AI asistan")}</span></button>` : "";
    const mw = c.org != "a" ? `<button class="g sc2mw" ${UI.a(tab, NV.first || (c.org == "h" ? "o" : "db"))} title="${t("İşlerim")}">${t("İşlerim")}</button>` : "";
    const srch = c.org != "a" ? `<button class="g sc2sb" ${UI.a("sc2Srch")} aria-label="${t("Ara")}" aria-expanded="${!!S.sc2s}" title="${t("Ara")}">🔍</button>` : "";
    h = h.replace(/<div class="hsr">/, `<div class="hsr${S.sc2s && c.org != "a" ? " open" : ""}">`).replace('<div class="end">', `<div class="end">${srch}${mw}${ai}`); }
  h = h.replace(/<button class="g thm"[^>]*>[^<]*<\/button>/, SC.thSel("sc2th"));
  return `<span class="sc2sp" aria-hidden="true"></span>` + h.replace(/book4me-ai\.com/g, "bed4book.com"); };
A.sc2Srch = () => { S.sc2s = !S.sc2s; setTimeout(() => { const e = document.querySelector(".hsr input"); if (e && S.sc2s) e.focus(); }, 30); };
if (typeof window != "undefined") { const f = () => { const e = document.getElementById("hdr"); if (e) e.classList.toggle("cmp", window.scrollY > 40); }; window.addEventListener("scroll", f, { passive: true }); }

/* ================= görünüm (arka plan) — gerçek sistemdeki gibi Sistem / Koyu / Açık seçimi ================= */
const TH = B4M.theme;
/* seçim yoksa marka varsayılanı: koyu (gerçek sistemin siyah + kırmızı tasarımı) */
const baseThGet = TH.get; TH.get = () => { const u = B4M.ctx.uid; let v = u && B4M.db ? PF.get(u, "theme", null) : null; if (v == null) { try { v = localStorage.getItem(TH.LS); } catch (e) { } } return v == "light" || v == "auto" ? v : "dark"; };
SC.TH = [["dark", "Koyu"], ["light", "Açık"], ["auto", "Sistem"]];
SC.thSel = cls => `<label class="${cls}"><span>${t("Görünüm")}</span><select ${UI.c("sc2Th")} aria-label="${t("Görünüm")}">${UI.opt(SC.TH, TH.get())}</select></label>`;
A.sc2Th = (a, el) => { const v = el.value, u = B4M.ctx.uid; if (u) PF.set(u, "theme", v); try { localStorage.setItem(TH.LS, v); } catch (e) { } TH.apply(); };
const baseThApply = TH.apply; TH.apply = () => { baseThApply(); try { const r = document.documentElement, v = TH.get(); if (v == "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", v); const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", "#09090c"); } catch (e) { } };
/* telefonda seçim menü çekmecesinin altında */
const baseBuild2 = NV.build; NV.build = (T, act, badge) => { const r = baseBuild2(T, act, badge); if (r.side) r.side += `<div class="sc2thd">${SC.thSel("sc2thm")}</div>`; return r; };

/* ================= stil ================= */
SC.CSS = `
:root,:root[data-theme="dark"]{--bg:#0b0d12;--sf:rgba(28,31,40,.76);--tx:#f6f6f8;--mu:#adb0ba;--ln:#35333a;--ac:#ff7782;--gd:#e30613;--on:#fff;--glass:rgba(28,31,40,.76);--glass-b:rgba(255,255,255,.14);--glass-sh:0 12px 30px rgba(0,0,0,.22);--sc2fld:#151820;--sc2fb:#50535e;--sc2side:rgba(15,17,24,.86);--sc2act:#54131e;--sc2glow:#44020d;color-scheme:dark}
:root[data-theme="light"]{--bg:#f4f5f7;--sf:rgba(255,255,255,.84);--tx:#20242d;--mu:#525b69;--ln:#d9dde4;--ac:#a50015;--glass:rgba(255,255,255,.84);--glass-b:rgba(40,46,59,.13);--glass-sh:0 12px 30px rgba(28,33,46,.08);--sc2fld:#fff;--sc2fb:#aab1be;--sc2side:rgba(248,249,251,.92);--sc2act:#f9dce0;--sc2glow:rgba(227,6,19,.10);color-scheme:light}
@media(prefers-color-scheme:light){:root:not([data-theme]){--bg:#f4f5f7;--sf:rgba(255,255,255,.84);--tx:#20242d;--mu:#525b69;--ln:#d9dde4;--ac:#a50015;--glass:rgba(255,255,255,.84);--glass-b:rgba(40,46,59,.13);--glass-sh:0 12px 30px rgba(28,33,46,.08);--sc2fld:#fff;--sc2fb:#aab1be;--sc2side:rgba(248,249,251,.92);--sc2act:#f9dce0;--sc2glow:rgba(227,6,19,.10);color-scheme:light}}
html,body{background-color:var(--bg);color:var(--tx)}
body{background:radial-gradient(ellipse at 100% 0,var(--sc2glow) 0,transparent 40%),var(--bg)!important;background-attachment:fixed!important}
.side,.sidenav{background:var(--sc2side)!important}
.side nav.tabs button.on,.sidenav button.on{background:var(--sc2act)!important;color:var(--tx)!important;border-inline-start:3px solid #e30613!important;border-radius:0 10px 10px 0!important}
.sidenav .gh.cur{color:#e30613}
input,select,textarea{background:var(--sc2fld);color:var(--tx);border-color:var(--sc2fb)}
.tabs button.on{background:linear-gradient(115deg,#e30613,#a90019);color:#fff;border-color:transparent}
.sc2th{display:flex!important;flex-direction:row;align-items:center;gap:6px;margin:0}.sc2th span{font-size:12px;color:#A9ADB8}.sc2th select{min-height:34px;width:auto;padding:5px 8px;border-radius:10px;background:rgba(255,255,255,.06);color:#F2F2F2;border:1px solid rgba(255,255,255,.14);font-size:12.5px}
.sc2th option{color:#20242d}
.sc2thd{display:none;padding:12px 10px 4px;border-top:1px solid var(--ln);margin-top:10px}.sc2thm{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--mu)}
@media(max-width:767px){#hdr .sc2th{display:none!important}.sc2thd{display:block}}
#hdr .end,#hdr .end button{white-space:nowrap}#hdr select{background:rgba(255,255,255,.06)!important;color:#F2F2F2!important;border:1px solid rgba(255,255,255,.14)!important;min-height:34px;padding:5px 8px;border-radius:10px}#hdr select option{color:#20242d}
@media(max-width:1600px){#hdr .lngw>span,#hdr .sc2th>span{display:none}}@media(max-width:1280px){#hdr .un{display:none}}
#hdr.lgo{--hh:144px;min-height:var(--hh);background:#09090c url("${SC.HDR}") left center/auto 100% no-repeat!important;border:0!important;border-bottom:1px solid rgba(255,23,40,.18)!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;padding:0 18px!important;transition:min-height .2s ease;color:#F2F2F2}
#hdr.lgo.cmp{--hh:72px}
#hdr .sc2sp{flex:none;width:calc(var(--hh) * 2.9);max-width:46vw;align-self:stretch}@media(max-width:600px){#hdr .sc2sp{max-width:62vw!important}#hdr .ntf{white-space:nowrap;padding:6px 7px}}
#hdr .end{background:rgba(9,9,12,.62);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:6px 8px;margin-inline-start:auto;color:#F2F2F2}
#hdr .end .mu,#hdr .lngw span{color:#A9ADB8}
#hdr button.g{background:rgba(255,255,255,.06);color:#F2F2F2;border:1px solid rgba(255,255,255,.12);border-radius:10px}
#hdr .navb{background:rgba(9,9,12,.62);color:#F2F2F2;border-radius:10px}
#hdr .hsr{display:none}#hdr .hsr.open{display:block;position:absolute;top:calc(var(--hh) - 6px);inset-inline-end:18px;width:min(560px,92vw);z-index:40;background:#12141A;border:1px solid #2A2D36;border-radius:12px;padding:8px}
#hdr{position:sticky;top:0;z-index:20}
.sc2aib{display:inline-flex;align-items:center;gap:6px;background:#ED101D;color:#fff;border:0;border-radius:10px;padding:7px 12px;font-weight:600;cursor:pointer;white-space:nowrap}
.sc2aib:hover{background:#ff2433}.sc2ai-ic{display:block;border-radius:5px;flex:none}
button.p,.p,button.b{background:#ED101D!important;color:#fff!important;border-color:#ED101D!important;border-radius:10px!important}
.side{top:72px;max-height:calc(100vh - 72px)}
.sc2demo{display:inline-block;font-size:11.5px;font-weight:600;color:#ED101D;border:1px solid rgba(237,16,29,.45);border-radius:999px;padding:1px 8px;margin-inline-end:6px}
.sc2xh{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.sc2f{margin:4px 0 12px;padding-inline-start:20px}
.sc2pt{margin-bottom:10px}.sc2fl{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;padding:10px 12px;border:1px solid var(--ln);border-radius:12px;margin-bottom:10px}
.sc2inl{display:flex;flex-direction:row;align-items:center;gap:6px;margin:0}.sc2inl select{width:auto;max-width:100%;min-width:0}.sc2inl{flex-wrap:wrap}
.sc2card{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;align-items:end}.sc2card label{margin:0;max-width:none}
.sc2rms{grid-column:1/-1;flex-direction:row!important;flex-wrap:wrap;align-items:end;gap:10px!important;display:flex;flex-direction:column;gap:4px}.sc2rm{display:flex;gap:8px;align-items:end}.sc2rm label{margin:0;flex:1}.sc2rm b{min-width:52px;padding-bottom:10px}
.sc2go{height:44px}.sc2go:disabled{opacity:.45;cursor:not-allowed}
.sc2res{display:grid;grid-template-columns:240px minmax(0,1fr);gap:12px;margin-top:12px}.sc2flt label{display:block;margin-bottom:8px}
.sc2pc{display:flex;justify-content:space-between;gap:12px;align-items:center}.sc2pp{display:flex;flex-direction:column;align-items:flex-end;gap:4px;white-space:nowrap}.sc2pp b{font-size:20px}.sc2pp .p{padding:8px 22px;font-size:15px}
.sc2ai{position:fixed;top:0;bottom:0;inset-inline-end:0;width:min(420px,100vw);z-index:50;background:var(--bg);border-inline-start:1px solid var(--ln);box-shadow:0 0 32px rgba(0,0,0,.35);display:flex;flex-direction:column;padding:12px 14px;gap:8px;overflow:auto}
.sc2ai header{display:flex;gap:10px;align-items:center}.sc2ai header>div{flex:1}.sc2sc{font-size:12px;border:1px dashed var(--ln);border-radius:10px;padding:6px 8px}
.sc2qa{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.sc2msgs{display:flex;flex-direction:column;gap:8px;min-height:120px}
.sc2m{display:flex;gap:8px;align-items:flex-start}.sc2m.me{align-self:flex-end;background:rgba(237,16,29,.12);border-radius:12px;padding:6px 10px;max-width:85%}
.sc2in{display:flex;gap:6px;margin-top:8px}.sc2in input{flex:1}.sc2req{margin-top:8px}.sc2note{font-size:12px;margin-top:auto}
.sc2ai.busy .sc2ai-ic{animation:sc2p 1s ease-in-out infinite}
@keyframes sc2p{50%{transform:scale(1.12);filter:drop-shadow(0 0 6px #ED101D)}}
@media(prefers-reduced-motion:reduce){.sc2ai.busy .sc2ai-ic{animation:none}#hdr.lgo{transition:none}}
@media(max-width:850px){#hdr.lgo{--hh:106px}}
@media(max-width:767px){.sc2res{grid-template-columns:1fr}.sc2rms{grid-column:auto}.sc2pc{flex-direction:column;align-items:stretch}.sc2pp{align-items:flex-start}#hdr .sc2mw{display:none}}
@media(max-width:767px){#hdr.lgo{flex-wrap:nowrap!important;padding:0 8px!important;gap:6px}#hdr .end{gap:4px}#hdr .fsb,#hdr .thm,#hdr .usr,#hdr .lngw{display:none!important}
 #hdr button[data-a="logout"]{font-size:0;padding:6px 9px}#hdr button[data-a="logout"]::before{content:"⎋";font-size:17px}}
@media(max-width:600px){#hdr.lgo{--hh:84px}#hdr .sc2sp{width:calc(var(--hh) * 2.42)}#hdr .navb{padding:5px 7px}#hdr .end button{padding:5px 7px}#hdr .end{border:0}#hdr .end{padding:3px}.sc2aib span{display:none}.sc2aib{padding:7px}#hdr .sc2sb{display:none}}
`;
if (typeof document != "undefined") { const st = document.createElement("style"); st.id = "u010b"; st.textContent = SC.CSS; (document.head || document.documentElement).appendChild(st); }
