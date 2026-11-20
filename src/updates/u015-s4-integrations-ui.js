/* u015 · DEMO-2 Entegrasyon (S4) — operatör tarafı (Issue #183, S4.2 / S4.5 / S4.6 / S4.7).
   Yönetim → Entegrasyonlar (int) ekranına tedarikçi bağlantı listesi eklenir; "Otel eşleştirme kuyruğu" (xmap)
   ve "Önbellek ve sorgu kayıtları" (xql) yer tutucuları demo verisiyle çizilir. Tüm değerler örnektir;
   canlı tedarikçi çağrısı yapılmaz, gerçek firma adı kullanılmaz. */
const UI = B4M.ui, A = UI.A, S = UI.S, U3 = B4M.util, I3 = B4M.i18n, P3 = B4M.parties, db4 = () => B4M.db;
const SC3 = B4M.sc2 || (B4M.sc2 = {});
const INT = SC3.INT = SC3.INT || {};

/* S4.7 owner kararı: arama 2–3 sn ile sınırlı, tedarikçi geç kalırsa atlanır; %20 eşik bildirime girer */
INT.SLOW_MS = 2500;
INT.ALERT = 20;
INT.KEEP = 90; /* ham sorgu kaydı saklama (gün), S4.6 */

INT.q = () => { if (!S.intq) S.intq = { sup: {}, map: {} }; return S.intq; };

/* ---------- S4.2 tedarikçi bağlantı katmanı (demo adapter'lar) ---------- */
INT.SUP = () => [
  { id: "ta", name: t("Demo Tedarikçi A"), kind: t("Otel API"), on: true, ms: 820, worst: 2350, to: 4, err: 1, calls: 1284 },
  { id: "tb", name: t("Demo Tedarikçi B"), kind: t("Otel API"), on: true, ms: 1610, worst: 2900, to: 11, err: 3, calls: 968 },
  { id: "gb", name: t("Demo GDS B"), kind: t("Uçuş · GDS"), on: true, ms: 2180, worst: 3150, to: 23, err: 2, calls: 302 },
  { id: "kc", name: t("Demo Konsolidatör C"), kind: t("Uçuş · NDC"), on: false, ms: 0, worst: 0, to: 0, err: 0, calls: 0 }
];

A.intSup = id => { const q = INT.q(), x = INT.SUP().find(y => y.id == id);
  if (!x) return { ok: false, msg: t("Tedarikçi bulunamadı.") };
  q.sup[id] = !(q.sup[id] != null ? q.sup[id] : x.on);
  return { ok: true, msg: t("{n} {s}. Yeni tedarikçi yalnız adapter eklentisidir; çekirdek kod değişmez, operatör açar/kapatır.", { n: x.name, s: t(q.sup[id] ? "açıldı" : "kapatıldı") }) }; };

INT.suppliers = () => {
  const q = INT.q();
  const rows = INT.SUP().map(x => {
    const on = q.sup[x.id] != null ? q.sup[x.id] : x.on;
    const alert = on && x.to >= INT.ALERT;
    return `<tr><td><b>${U3.esc(x.name)}</b><div class="mu">${U3.esc(x.kind)} · ${t("adapter sözleşmesi")}: ${t("arama, fiyat kontrolü, rezervasyon, iptal")}</div></td>
      <td>${on ? `<span class="ok">${t("Açık")}</span>` : `<span class="mu">${t("Kapalı")}</span>`}</td>
      <td class="num">${on ? x.ms + " ms" : "—"}</td><td class="num">${on ? x.worst + " ms" : "—"}</td>
      <td class="num">${on ? "%" + x.to : "—"}${alert ? ` <span class="bad">${t("eşik aşıldı")}</span>` : ""}</td>
      <td class="num">${on ? "%" + x.err : "—"}</td><td class="num">${on ? x.calls : "—"}</td>
      <td>${UI.btn(t(on ? "Kapat" : "Aç"), "intSup", x.id)}</td></tr>`; });
  return UI.box(t("Tedarikçi bağlantıları (demo)"), `<div class="sc2xh"><span class="sc2demo">${t("Demo örnek ekran")}</span><span class="mu">${t("Şartname")}: S4.2 · S4-001 … S4-004, S4-019, S4-020</span></div>
    <p class="mu" style="margin:6px 0 10px">${t("Tedarikçinin API'si sabittir; biz uyarız. Tedarikçi fiyatı net alınır, satış fiyatı marj zinciriyle oluşur; tedarikçi adı alt acenteye gösterilmez.")}</p>` +
    UI.tbl([t("Tedarikçi"), t("Durum"), [t("Ort. yanıt"), "num"], [t("En kötü"), "num"], [t("Zaman aşımı"), "num"], [t("Hata"), "num"], [t("Çağrı"), "num"], ""], rows) +
    `<ul class="sc2f" style="margin:10px 0 0"><li>${t("Süre sınırı {n} ms; geç kalan tedarikçi o aramada atlanır, kendi ürünlerimiz beklemez.", { n: INT.SLOW_MS })}</li>
      <li>${t("Zaman aşımı oranı günün aramalarının %{n}'ini geçince operatöre bildirim gider.", { n: INT.ALERT })}</li>
      <li>${t("Kod değişmez: her yeni tedarikçi yalnız yeni bir adapter eklentisidir.")}</li></ul>`);
};

/* ---------- S4.5 otel eşleştirme kuyruğu ---------- */
INT.MAP = () => {
  const hs = db4().all("hotels"), g = (i, f) => (hs[i] || hs[0] || {})[f] || "";
  return [
    { id: "m1", hotel: g(0, "name"), city: g(0, "city"), sup: t("Demo Tedarikçi A"), code: "DMC-" + (4400 + (hs[0] ? hs[0].id : 1)), score: 96, days: 0, kind: "code", note: t("GIATA kodu var; doğrudan eşleşti.") },
    { id: "m2", hotel: g(1, "name"), city: g(1, "city"), sup: t("Demo Tedarikçi B"), code: "EXT-" + (770 + (hs[1] ? hs[1].id : 2)), score: 78, days: 4, kind: "queue", note: t("Kod yok; isim, adres ve koordinat puanı orta. Operatör onayı bekliyor.") },
    { id: "m3", hotel: g(2, "name"), city: g(2, "city"), sup: t("Demo Tedarikçi A"), code: "JP-88213", score: 88, days: 8, kind: "queue", note: t("JP kodu iki farklı otele bağlı; kod çakışması şüphesi.") },
    { id: "m4", hotel: g(3, "name"), city: g(3, "city"), sup: t("Demo Tedarikçi B"), code: "EXT-9914", score: 54, days: 2, kind: "new", note: t("Düşük puan; yeni otel sayıldı, satışa açılmadı.") },
    { id: "m5", hotel: g(4, "name"), city: g(4, "city"), sup: t("Demo Tedarikçi A"), code: "DMC-4498", score: 81, days: 6, kind: "susp", note: t("Aynı otelde diğer tekliflerden aşırı fiyat sapması; şüpheli eşleşme uyarısı.") }
  ];
};

A.intMap = id => { const x = INT.MAP().find(y => y.id == id), q = INT.q();
  if (!x) return { ok: false, msg: t("Kayıt bulunamadı.") };
  if (!["queue", "susp"].includes(x.kind)) return { ok: false, msg: t("Bu kayıt onay kuyruğunda değil.") };
  q.map[id] = true;
  return { ok: true, msg: t("{h}: eşleşme onaylandı ve kalıcı saklandı; otel satışa açıldı (demo).", { h: x.hotel }) }; };

INT.map = () => {
  const q = INT.q(), L = INT.MAP();
  const rows = L.map(x => {
    const ok = q.map[x.id] || x.kind == "code";
    const st = ok ? `<span class="ok">${t("Eşleşti")}</span>` : x.kind == "new" ? `<span class="mu">${t("Yeni otel")}</span>` : x.kind == "susp" ? `<span class="bad">${t("Şüpheli")}</span>` : `<span class="warn">${t("Onay bekliyor")}</span>`;
    const urg = !ok && x.days >= 7 ? ` <span class="bad">${t("acil · 7 gün")}</span>` : !ok && x.days >= 3 ? ` <span class="warn">${t("3 gün")}</span>` : "";
    return `<tr><td><b>${U3.esc(x.hotel)}</b><div class="mu">${U3.esc(x.city)} · ${U3.esc(x.sup)} · ${U3.esc(x.code)}</div></td>
      <td class="num">${x.score}</td><td class="num">${x.days}</td><td>${st}${urg}<div class="mu">${U3.esc(x.note)}</div></td>
      <td>${ok ? `<span class="mu">${t("satışta")}</span>` : x.kind == "new" ? `<span class="mu">${t("satışa kapalı")}</span>` : UI.btn(t("Eşleştirmeyi onayla"), "intMap", x.id)}</td></tr>`; });
  return `<div class="sc2xh"><span class="sc2demo">${t("Demo örnek ekran")}</span><span class="mu">${t("Şartname")}: S4.5 · S4-003, S4-011 … S4-016</span></div>
    <p style="margin:6px 0 10px">${t("Eşleşmesi kesinleşmemiş otel satışa çıkmaz; aramada görünmez. Bekleyen her otel için operatöre günlük bildirim gider, 3 / 7 günde acil işaretlenir.")}</p>` +
    UI.tbl([t("Otel / kaynak"), [t("Puan"), "num"], [t("Bekleme (gün)"), "num"], t("Durum"), t("Satış kapısı")], rows) +
    `<ul class="sc2f" style="margin:10px 0 0"><li>${t("Sıra: GIATA / JP kodu varsa doğrudan; yoksa koordinat, isim, adres, yıldız, telefon ve site puanı.")}</li>
      <li>${t("Yüksek puan otomatik, orta puan operatör kuyruğu, düşük puan yeni otel. Onaylanan eşleşme kalıcıdır.")}</li>
      <li>${t("Şüpheli eşleşme: kod çakışması, adres çelişkisi veya aşırı fiyat sapması operatöre uyarı üretir.")}</li></ul>`;
};

/* ---------- S4.6 / S4.7 sorgu kayıtları, look-to-book, önbellek ---------- */
INT.LOG = () => [
  { at: "09:42:11", ch: t("API müşterisi"), q: t("Antalya · 12–16 Ara · 2 yetişkin"), n: 24, price: 412, ms: 640, st: "ok", book: true },
  { at: "09:41:52", ch: t("Acente"), q: t("Belek · 20–27 Ara · 2 + 1 çocuk"), n: 18, price: 548, ms: 910, st: "ok", book: false },
  { at: "09:41:30", ch: t("DMC"), q: t("Kemer · 03–06 Oca · 2 yetişkin"), n: 0, price: null, ms: 1180, st: "none", book: false },
  { at: "09:40:58", ch: t("API müşterisi"), q: t("Side · 28 Ara–02 Oca · 2 yetişkin"), n: 31, price: 386, ms: 3020, st: "slow", book: false },
  { at: "09:40:12", ch: t("Alt acente"), q: t("Alanya · 15–19 Ara · 1 yetişkin"), n: 12, price: 295, ms: 780, st: "ok", book: false },
  { at: "09:39:47", ch: t("API müşterisi"), q: t("Antalya · 12–16 Ara · 2 yetişkin"), n: 24, price: 412, ms: 120, st: "cache", book: true }
];

INT.log = () => {
  const L = INT.LOG(), books = L.filter(x => x.book).length, none = L.filter(x => x.st == "none").length, cache = L.filter(x => x.st == "cache").length;
  const rows = L.map(x => `<tr><td class="num">${U3.esc(x.at)}</td><td>${U3.esc(x.ch)}</td><td>${U3.esc(x.q)}</td>
    <td class="num">${x.n}</td><td class="num">${x.price != null ? I3.fm(x.price, "EUR") : "—"}</td><td class="num">${x.ms} ms</td>
    <td>${x.st == "ok" ? `<span class="ok">${t("Sonuç var")}</span>` : x.st == "cache" ? `<span class="ok">${t("Önbellekten")}</span>` : x.st == "none" ? `<span class="warn">${t("Sonuç yok")}</span>` : `<span class="bad">${t("Süre aşıldı")}</span>`}${x.book ? ` · <b>${t("rezerve")}</b>` : ""}</td></tr>`);
  return `<div class="sc2xh"><span class="sc2demo">${t("Demo örnek ekran")}</span><span class="mu">${t("Şartname")}: S4.6 · S4.7 · S4-017 … S4-022</span></div>
    <p style="margin:6px 0 10px">${t("Her sorgu kaydedilir: kim, ne, sonuç, rezervasyona dönüş, süre ve hata. Kayıtta kişisel veri tutulmaz; ham kayıt {n} gün, günlük özet kalıcıdır.", { n: INT.KEEP })}</p>` +
    `<div class="row" style="margin:0 0 10px">${UI.card(t("Look-to-book"), "%" + Math.round(books / L.length * 100), t("API müşterisi başına"))}${UI.card(t("Kaçan talep"), none, t("aranan ama ürün yok"))}${UI.card(t("Önbellek isabeti"), "%" + Math.round(cache / L.length * 100), t("popüler otel–tarih"))}${UI.card(t("Önbellek kuralı"), t("en iyi fiyat"), t("otel + tarih + kişi"))}</div>` +
    UI.tbl([t("Zaman"), t("Kim"), t("Arama"), [t("Sonuç"), "num"], [t("Gösterilen fiyat"), "num"], [t("Süre"), "num"], t("Durum")], rows) +
    `<ul class="sc2f" style="margin:10px 0 0"><li>${t("Önbellek yalnız analizle seçilen bölge/otel–tarihlerde en iyi fiyatı tutar; listede olmayan otel canlı sorgulanır.")}</li>
      <li>${t("Önbellekten gelen fiyat rezervasyondan önce canlı doğrulanır; fark varsa onaysız rezervasyon yapılmaz.")}</li>
      <li>${t("DMC bu analizi yalnız operatörün açtığı ücretli eklentiyle ve yalnız kendi kanalı için görür.")}</li></ul>`;
};

/* ---------- bağlama ---------- */
/* Yönetim → Entegrasyonlar: mevcut ekranın altına tedarikçi bağlantı listesi (DMC ve Back Office) */
const baseIntBody = B4M.vDMC.body;
B4M.vDMC.body = k => k == "int" ? baseIntBody(k) + INT.suppliers() : baseIntBody(k);
const baseCenter = B4M.vInt.center;
B4M.vInt.center = x => baseCenter(x) + (x == "P" ? INT.suppliers() : "");
/* showcase yer tutucuları gerçek demo tablolarıyla değiştirilir */
if (SC3.XS && SC3.XS.xmap) SC3.XS.xmap = Object.assign({}, SC3.XS.xmap, { feats: [], render: () => INT.map() });
if (SC3.XS && SC3.XS.xql) SC3.XS.xql = Object.assign({}, SC3.XS.xql, { feats: [], render: () => INT.log() });
