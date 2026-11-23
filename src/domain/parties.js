/* Taraflar ve sözleşmeler: DMC'ler (s), satış/alıcı hesapları (a), alt hesaplar, sözleşme ve belge onayı. */
const P = B4M.parties = {};
const db = () => B4M.db, today = () => U.today(), now = () => U.now();
const ok = (msg, p, x) => Object.assign({ ok: true, msg, p }, x || {}), no = (msg, p) => ({ ok: false, msg, p });
B4M.res = { ok, no };
P.PN = { s: "DMC", a: "Satış hesabı" };
P.DOCS = [["k", "İmzalı sözleşme"], ["c", "Şirket bilgileri"], ["v", "Vergi levhası"], ["b", "Banka hesap bilgileri"]];
P.coll = p => p == "s" ? "dmcs" : "accounts";
P.list = p => db().all(P.coll(p));
P.get = (p, id) => db().get(P.coll(p), id);
P.name = (p, id) => (P.get(p, id) || {}).name || "";
P.dmcName = id => P.name("s", id);
P.accName = id => P.name("a", id);
P.parentOf = (p, id) => (P.get(p, id) || {}).parent;
P.isSub = (p, id) => !!P.parentOf(p, id);
P.rootOf = (p, id) => { let x = id, q, n = 0; while ((q = P.parentOf(p, x)) && n++ < 6) x = q; return x; };
P.K = id => db().get("contracts", id);
/* ---- sözleşme durumu ---- */
P.docSt = c => { const d = c.docs || {}; if (P.DOCS.some(([k]) => !d[k])) return "Belge bekliyor"; if (P.DOCS.some(([k]) => d[k].st == "Reddedildi")) return "Belge reddedildi"; if (P.DOCS.some(([k]) => d[k].st != "Onaylandı")) return "Belge onayı bekliyor"; return ""; };
P.kSt = c => c.susp ? "Kapalı (platform)" : !c.sigM || !c.sigP ? "İmza bekliyor" : P.docSt(c) || (!c.ver ? "Admin onayı bekliyor" : today() < c.start ? "Başlamadı" : today() > c.end ? "Süresi doldu" : "Aktif");
/* lisans askıdaysa DMC'nin tüm adresleri ve sözleşmeleri kapanır */
P.licOK = p => { if (!p) return true; const L = B4M.lic && B4M.lic.of(p); return !L || L.status != "Askıda"; };
P.activeC = (p, id) => {
  const c = db().where("contracts", c => c.p == p && c.pid == id && P.kSt(c) == "Aktif").sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!c) return undefined;
  const x = P.get(p, id); if (x && x.del) return undefined; if (x && x.parent && !P.activeC(p, x.parent)) return undefined;
  if (p == "s" && !P.licOK(B4M.app.tidOf(id))) return undefined;
  if (p == "a" && x && (x.owner || x.buyer) && !P.licOK(B4M.app.tidOf(x.owner || x.buyer))) return undefined;
  return c;
};
P.subK = (p, id) => db().where("contracts", c => c.p == p && c.pid == id).sort((a, b) => b.id - a.id)[0];
P.seedRules = () => ({ s: { curs: ["EUR", "USD", "TRY"], services: ["h", "t", "f", "u"], comm: 0, cancel: 0, extra: "" }, a: { curs: ["EUR", "USD", "TRY"], services: ["h", "t", "f", "u"], comm: 10, cancel: 7, extra: "" }, cxAdj: 1 });
P.rules = () => db().cfg("rules") || db().cfg("rules", P.seedRules());
P.nextNo = () => `K-${today().slice(0, 4)}-${U.pad(db().all("contracts").length + 1, 3)}`;
P.docSvg = (title, co) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560" viewBox="0 0 420 560"><rect width="420" height="560" fill="#ffffff"/><rect x="20" y="20" width="380" height="520" fill="none" stroke="#c9d3d2"/><text x="40" y="72" font-family="sans-serif" font-size="22" font-weight="600" fill="#14262b">${U.esc(title)}</text><text x="40" y="102" font-family="sans-serif" font-size="15" fill="#5d7075">${U.esc(co)}</text>${Array.from({ length: 12 }, (_, i) => `<rect x="40" y="${140 + i * 28}" width="${340 - (i % 3) * 70}" height="8" rx="2" fill="#e3e9e8"/>`).join("")}<text x="40" y="518" font-family="sans-serif" font-size="12" fill="#5d7075">Demo</text></svg>`);
P.fullDocs = (pn, note, at) => Object.fromEntries(P.DOCS.map(([k, tt]) => [k, { name: `${U.slug(tt)}.svg`, type: "image/svg+xml", data: P.docSvg(tt, pn), at, st: "Onaylandı", note: note || "" }]));
P.mkK = (p, pid, o) => {
  const at = o.at || now();
  const c = { id: db().seq(), no: P.nextNo(), p, pid, start: o.start || today(), end: o.end || U.addD(today(), 365), curs: [...(o.curs || ["EUR"])], services: [...(o.services || ["h", "t", "f", "u"])], comm: o.comm || 0, cancel: o.cancel || 0, extra: o.extra || "", susp: false, sigM: o.sigM || null, sigP: o.sigP || null, docs: o.docs || {}, ver: o.ver || null, tid: o.tid };
  if (o.by) c.by = o.by;
  return db().add("contracts", c);
};
P.activeAll = (p, pid, pn, by, curs, svs, end, note) => {
  const at = now();
  return P.mkK(p, pid, { by, curs, services: svs, end, sigM: { name: (by ? P.name(by.p, by.id) : "Platform") + " Yetkilisi", at }, sigP: { name: pn + " Yetkilisi", at }, docs: P.fullDocs(pn, note, at), ver: { at, code: "" }, tid: P.tidFor(p, pid) });
};
P.tidFor = (p, id) => { const x = P.get(p, id); if (!x) return "P"; return x.tid || (p == "s" ? B4M.app.tidOf(id) : x.owner || x.buyer ? B4M.app.tidOf(x.owner || x.buyer) : "P"); };
/* ---- okunabilir sözleşme metni (dile göre) ---- */
P.termsText = c => {
  const pn = P.name(c.p, c.pid), sv = c.services.map(x => t(U.SVN[x])).join(", "), L = []; let n = 0; const a = (s, p) => L.push(`${++n}. ${t(s, p)}`);
  L.push(`${t("SÖZLEŞME NO")}: ${c.no}`, c.by ? t("TARAFLAR: {a} (üst firma) ile {b} (alt hesap); book4me ai (www.book4me-ai.com) platform kurallarına tabidir", { a: P.name(c.by.p, c.by.id), b: pn }) : t("TARAFLAR: book4me ai (www.book4me-ai.com) ile {b} ({r})", { b: pn, r: t(P.PN[c.p]) }), "");
  a("SÜRE: Sözleşme {a} ile {b} tarihleri arasında geçerlidir.", { a: I.fd(c.start), b: I.fd(c.end) });
  if (c.p == "s") {
    a("KAPSAM: DMC şu hizmetleri yükler ve satar: {sv}. Panelde yalnızca bu hizmetlerin ekranları açılır.", { sv });
    a("PARA BİRİMLERİ: Fiyatlar yalnızca şu para birimlerinde yüklenebilir: {c}. Anlaşma para birimi, fiyatın yüklendiği para birimidir.", { c: c.curs.join(", ") });
    a("TİCARİ MODEL: Platform, DMC'ye açtığı tüm ürünlerde varsayılan %5 markup uygular (DMC bazında değiştirilebilir). DMC'nin kendi API bağlantısından gelen ticarette alış tutarının %1'i ve satış tutarının %1'i platform komisyonudur; API/XML bağlantı ücreti alınmaz. İade edilen tutardan komisyon alınmaz; cezalı iptalde yalnızca ceza tutarından alınır.");
    a("FATURA: Platform ürünleri platformdan DMC'ye tek faturada faturalanır. DMC kendi API'sinden ve kendi ürünlerinden yaptığı satışları kendi unvanıyla faturalar; platform ay sonunda DMC'ye tek komisyon faturası keser. Komisyon, platformun DMC'ye borçlu olduğu tutarlardan veya ön ödeme bakiyesinden mahsup edilebilir.");
    a("İPTAL ŞARTLARI: Otel fiyatları sezon kontratları halinde, tarih bazlı periyotlar ve periyoda özel oda fiyatlarıyla yüklenir. DMC her ürün için son ücretsiz iptal süresini yükler ve dilerse iade edilemez (nonref) fiyat ekleyebilir. Platform, alıcıya uygulanan süreyi kısaltabilir veya uzatabilir.");
    a("ÖDEME: Platform kredi ile çalışmaz. Platform alıcılarına yapılan satışlarda DMC'ye ödemeyi platform yapar; ödeme, hizmetin çıkış tarihinden itibaren iki haftalık süre dolduktan sonra gelen ilk cuma günü, anlaşma para biriminde yapılır. İptal edilen rezervasyonlar için ödeme yapılmaz.");
    a("SORUMLULUK: Platformun tek ticari muhatabı DMC'dir. DMC'nin alt acente, tedarikçi ve müşterileriyle yaptığı anlaşmalardan doğan her sorumluluk DMC'ye aittir; platform teknoloji hizmeti sağlar.");
    a("ADİL KULLANIM: Çok sayıda arama yapıp satış getirmeyen bağlantılar için arama/rezervasyon oranı sınırı uygulanabilir.");
    a("ONAY VE İPTAL: Yönlenen rezervasyon onay beklenmeden kesinleşir. Müşterinin yaptığı iptaller DMC paneline anında yansır ve bildirilen e-posta adresine gönderilir.");
  } else {
    a("KAPSAM: Hesap şu hizmetleri satın alabilir: {sv}.", { sv });
    a("PARA BİRİMLERİ: Rezervasyon şu para birimlerinden biriyle yapılır: {c} (varsayılan {d}). Ödeme, rezervasyonun yapıldığı para biriminde yapılır.", { c: c.curs.join(", "), d: c.curs[0] });
    a("FATURALAMA: Platform hizmet bedelini net fiyat üzerinden fatura eder ve tahsilatı hesap sahibinden yapar. Hesap sahibi kendi komisyonunu ekleyerek müşterisine kendi faturasını keser.");
    a("ÖDEME: Kredi tanınmaz. Ödeme kredi kartı, havale/EFT, bakiye veya ön ödeme ile yapılır. Son ödeme tarihi, hizmetlerin son ücretsiz iptal tarihlerinin en erkenidir. İade edilemez ve iptal süresi geçmiş hizmetler anında ödenir. Süresinde ödenmeyen rezervasyon sistem tarafından iptal edilir.");
    a("İPTAL VE DEĞİŞİKLİK: İptal şartları her hizmet için tedarikçinin yüklediği son iptal süresine göre uygulanır. Son ücretsiz iptal tarihine kadar değişiklik ve iptal ücretsizdir; sonrasında ücret iade edilmez. İade edilemez rezervasyonlarda her değişiklik tedarikçi onayına tabidir. Uçak biletlerinde isim değişikliği yapılamaz.");
  }
  if (c.by) a("ALT HESAP: {a}, {b} bünyesinde ayrı bir alt hesaptır. Kapsamı üst firmanın sözleşmesindeki hizmet ve para birimleriyle sınırlıdır; üst firmanın hesabı kapanırsa alt hesap da kapanır.", { a: pn, b: P.name(c.by.p, c.by.id) });
  a("YÜRÜRLÜK: Bu sözleşme iki tarafça imzalanıp istenen dört belge (imzalı sözleşme, şirket bilgileri, vergi levhası, banka hesap bilgileri) yüklendikten ve onaylandıktan sonra yürürlüğe girer. Onaydan sonra platform hizmet kapsamını, para birimlerini, süreyi ve hesabın açık/kapalı durumunu yeniden imza gerektirmeden güncelleyebilir.");
  if ((c.extra || "").trim()) L.push("", t("EK ŞARTLAR") + ":", c.extra.trim());
  return L.join("\n");
};
P.kCode = c => { const sv = I.lang; I.set("tr"); const x = U.hsh(P.termsText(c) + "|" + (c.sigM || {}).name + "|" + (c.sigP || {}).name + "|" + P.DOCS.map(([k]) => ((c.docs || {})[k] || {}).name).join("|")); I.set(sv); return x; };
/* ---- sözleşme işlemleri ---- */
P.logK = (c, txt) => {
  (c.log = c.log || []).push({ at: now(), txt });
  B4M.events.emit("contract.admin.update", c.no, 0, "TRY", c.p == "s" ? c.pid : 0);
  if (c.p == "s") { const s = P.get("s", c.pid); B4M.mail.send({ dmc: c.pid, to: (s && s.email) || "", subj: `Sözleşme güncellemesi ${c.no}`, body: `Platform hesabınızda değişiklik yaptı:\n${txt}\nBu değişiklik yeniden imza gerektirmez.`, tid: B4M.app.tidOf(c.pid) }); }
};
P.newK = (p, pid) => { const r = P.rules()[p]; const c = P.mkK(p, pid, { curs: r.curs, services: r.services, comm: r.comm, cancel: r.cancel, extra: r.extra, tid: P.tidFor(p, pid) }); B4M.events.emit("contract.created", c.no, 0); return ok("Taslak sözleşme oluşturuldu.", null, { c }); };
P.saveK = (id, o) => {
  const c = P.K(id); if (!o.curs.length || !o.services.length) return no("En az bir hizmet ve bir para birimi seç.");
  if (!o.start || !o.end || o.end < o.start) return no("Geçerli başlangıç ve bitiş tarihi gir.");
  const old = { services: [...c.services], curs: [...c.curs], start: c.start, end: c.end, extra: c.extra || "" }, before = JSON.stringify(old);
  Object.assign(c, { curs: o.curs, services: o.services, extra: o.extra || "", start: o.start, end: o.end });
  if (JSON.stringify({ services: c.services, curs: c.curs, start: c.start, end: c.end, extra: c.extra || "" }) == before) return no("Değişiklik yok.");
  if (c.ver) {
    const ch = [], sv = x => x.map(y => U.SVN[y]).join(", ") || "—";
    if (old.services.join() != c.services.join()) ch.push(`Hizmet kapsamı: ${sv(old.services)} → ${sv(c.services)}`);
    if (old.curs.join() != c.curs.join()) ch.push(`Para birimleri: ${old.curs.join(", ")} → ${c.curs.join(", ")}`);
    if (old.start != c.start || old.end != c.end) ch.push(`Süre: ${old.start} – ${old.end} → ${c.start} – ${c.end}`);
    if (old.extra != (c.extra || "")) ch.push("Ek şartlar güncellendi");
    P.logK(c, ch.join(" · ") || "Ayarlar güncellendi");
    return ok("Değişiklik uygulandı. Sözleşme onaylı olduğu için yeniden imza veya belge istenmez.");
  }
  const had = c.sigM || c.sigP; c.sigM = c.sigP = null; if (c.docs && c.docs.k) delete c.docs.k; B4M.events.emit("contract.updated", c.no, 0);
  return ok(had ? "Şartlar onaydan önce değişti; imzalar ve imzalı sözleşme belgesi sıfırlandı." : "Şartlar kaydedildi.");
};
P.signM = (id, name) => { const c = P.K(id); if (!name) return no("Platform yetkilisinin adını gir."); c.sigM = { name, at: now() }; B4M.events.emit("contract.signed.hq", c.no, 0); return ok("Platform adına imzalandı."); };
P.signP = (id, name, accepted) => { const c = P.K(id); if (!accepted) return no("Önce şartları okuyup kabul kutusunu işaretle."); if (!name) return no("Yetkili ad soyad gir."); c.sigP = { name, at: now() }; B4M.events.emit("contract.signed.party", c.no, 0); return ok("Sözleşme imzalandı. Belgelerinizi yükleyin; admin onayından sonra paneliniz açılır."); };
P.signBy = (id, userName) => { const c = P.K(id); c.sigM = { name: `${userName} (${P.name(c.by.p, c.by.id)})`, at: now() }; B4M.events.emit("contract.signed.parent", c.no, 0); return ok("Sözleşme üst firma adına imzalandı."); };
P.verifyK = id => { const c = P.K(id); if (!(c.sigM && c.sigP) || P.docSt(c)) return no("Panel açılışı için iki imza ve dört belgenin onayı gerekli."); c.ver = { at: now(), code: P.kCode(c) }; B4M.events.emit("contract.verified", c.no, 0); return ok(today() < c.start ? "Onaylandı. {n} paneli {d} tarihinde açılacak." : "Onaylandı. {n} paneli kullanıma açıldı.", { n: P.name(c.p, c.pid), d: I.fd(c.start) }); };
P.suspK = id => { const c = P.K(id); c.susp = !c.susp; P.logK(c, c.susp ? "Hesap platform tarafından kapatıldı" : "Hesap yeniden açıldı"); return ok(c.susp ? "Hesap kapatıldı; panel ve satışlar durdu. Yeniden açmak için imza gerekmez." : "Hesap yeniden açıldı."); };
P.putDoc = (id, k, file) => { const c = P.K(id); c.docs = c.docs || {}; c.docs[k] = { name: file.name, type: file.type, data: file.data, at: now(), st: "Bekliyor", note: "" }; c.ver = null; B4M.events.emit("document.uploaded", c.no + "/" + k, 0); return ok("{d} yüklendi. Admin onayı bekleniyor.", { d: t(P.DOCS.find(x => x[0] == k)[1]) }); };
P.docOk = (id, k) => { const c = P.K(id); if (k == "k" && !(c.sigM && c.sigP)) return no("İmzalı sözleşme, iki taraf imzalamadan onaylanamaz."); c.docs[k].st = "Onaylandı"; c.docs[k].note = ""; B4M.events.emit("document.approved", c.no + "/" + k, 0); return ok("{d} onaylandı.", { d: t(P.DOCS.find(x => x[0] == k)[1]) }); };
P.docNo = (id, k, note) => { const c = P.K(id); if (!note) return no("Ret nedenini yaz."); c.docs[k].st = "Reddedildi"; c.docs[k].note = note; c.ver = null; B4M.events.emit("document.rejected", c.no + "/" + k, 0); return ok("Belge reddedildi; karşı taraf yeniden yükleyecek."); };
P.subScope = (id, k, v) => {
  const c = P.K(id), n = c[k].includes(v) ? c[k].filter(x => x != v) : [...c[k], v]; if (!n.length) return no("En az bir seçenek kalmalı.");
  const pc = P.activeC(c.by.p, c.by.id); c[k] = k == "curs" ? pc.curs.filter(x => n.includes(x)) : pc.services.filter(x => n.includes(x));
  if (c.ver) P.logK(c, k == "curs" ? "Para birimleri: " + c.curs.join(", ") : "Hizmet kapsamı: " + c.services.map(s => U.SVN[s]).join(", ")); else { c.sigP = null; if (c.docs && c.docs.k) delete c.docs.k; }
  return ok(c.ver ? "Kapsam güncellendi; yeniden imza gerekmez." : "Kapsam güncellendi; alt hesap sözleşmeyi yeniden imzalamalı.");
};
P.saveRules = (s, a) => { if (!s.curs.length || !s.services.length || !a.curs.length || !a.services.length) return no("Her iki şablonda da en az bir hizmet ve para birimi seç."); db().cfg("rules", { s, a, cxAdj: P.rules().cxAdj || 0 }); return ok("Varsayılanlar kaydedildi. Yeni sözleşmeler bu şartlarla açılır."); };
P.saveAdj = v => { v = Math.round(+v || 0); if (v < -30 || v > 30) return no("-30 ile 30 gün arasında bir değer gir."); P.rules().cxAdj = v; B4M.events.emit("rule.cancel.adjust", v, 0); return ok("İptal süresi ayarı kaydedildi; yeni sorgu ve rezervasyonlarda uygulanır."); };
/* ---- hesap açma ---- */
P.newCode = () => { const used = [...P.list("s"), ...P.list("a")].map(x => x.code); let c; do c = String(1000 + Math.floor(Math.random() * 9000)); while (used.includes(c)); return c; };
P.slugFree = base => { let s = U.slug(base).replace(/-(turizm|tur|travel|otelcilik|seyahat|tedarik)$/,"") || "dmc", i = 1, x = s; while (P.list("s").some(d => d.slug == x)) x = s + "-" + (++i); return x; };
/* Back Office yeni DMC açar: firma + yönetici + lisans + marka + standart adres */
P.newDMC = (name, email, pkg) => {
  if (!name) return no("Firma adı gir."); if (email && !U.isMail(email)) return no("Geçerli bir e-posta gir.");
  const id = db().seq(), slug = P.slugFree(name);
  const d = db().add("dmcs", { id, name, code: P.newCode(), email, slug, tid: id, mgn: { h: 10, t: 15, u: 20, f: 5 }, ch: { h: { hq: true, own: true }, t: { hq: true, own: true }, u: { hq: true, own: true } } });
  const pw = B4M.auth.tempPw();
  B4M.auth.addUserRaw({ org: "s", oid: id, name: name + " Yöneticisi", email, role: "admin", perms: [], unit: "", tid: id, pw });
  B4M.lic.create(id, pkg || "Profesyonel");
  B4M.events.emit("dmc.created", id, 0, "TRY", id);
  return ok("{n} hesabı açıldı ({u}). Panel, sözleşme ve belgeler onaylanınca açılır. Geçici şifre: {pw}", { n: name, u: B4M.brand.host(d), pw }, { d });
};
P.newAccount = (name, email) => { if (!name) return no("Firma adı gir."); const id = db().seq(); db().add("accounts", { id, name, code: P.newCode(), email, tid: "P" }); B4M.auth.addUserRaw({ org: "a", oid: id, name: name + " Yöneticisi", email, role: "admin", perms: [], unit: "", tid: "P" }); B4M.events.emit("account.created", id, 0); return ok("{n} hesabı açıldı. Panel, sözleşme ve belgeler onaylanınca açılır.", { n: name }); };
/* DMC alt DMC açar */
P.addSub = (pid, name, email) => {
  if (!name) return no("Firma adını gir."); if (email && !U.isMail(email)) return no("Geçerli bir e-posta gir."); const pc = P.activeC("s", pid); if (!pc) return no("Sözleşmeniz aktif değil.");
  const tid = B4M.app.tidOf(pid), id = db().seq(), par = P.get("s", pid);
  db().add("dmcs", { id, name, email, code: "", parent: pid, pp: { h: 0, t: 0, f: 0, u: 0 }, tid, mgn: { ...(par.mgn || {}) }, ch: U.clone(par.ch || {}) });
  B4M.auth.addUserRaw({ org: "s", oid: id, name: name + " Yöneticisi", email, role: "admin", perms: [], unit: "", tid });
  P.mkK("s", id, { by: { p: "s", id: pid }, end: pc.end, curs: pc.curs, services: pc.services, tid });
  B4M.events.emit("subdmc.created", id, 0, "TRY", pid);
  return ok("{n} alt hesabı açıldı. Sözleşmeyi imzalayın; alt hesap yöneticisi giriş yapıp imzalayacak ve belgelerini yükleyecek.", { n: name }, { id });
};
/* DMC kendi acentesini açar: acente hesabı (DMC'nin ürünlerini DMC'nin kârıyla görür) + DMC panelinde alt hesap */
P.addOwnAg = (dmc, name, email, mk) => {
  if (!name) return no("Acente adını girin."); if (email && !U.isMail(email)) return no("Geçerli bir e-posta girin."); const c = P.activeC("s", dmc); if (!c) return no("Sözleşmeniz aktif değil.");
  const tid = B4M.app.tidOf(dmc), svs = c.services.filter(x => x != "f"), aid = db().seq(), sid = db().seq();
  db().add("accounts", { id: aid, name, email, code: "", owner: dmc, buyer: sid, dmk: Object.fromEntries(svs.map(k => [k, +mk || 0])), tid });
  P.activeAll("a", aid, name, { p: "s", id: dmc }, c.curs, svs, c.end, "DMC tarafından onaylandı");
  db().add("dmcs", { id: sid, name, code: "", email, parent: dmc, tid, mgn: { h: 10, t: 15, u: 20, f: 5 }, ch: { h: { hq: true, own: true }, t: { hq: true, own: true }, u: { hq: true, own: true } } });
  P.activeAll("s", sid, name, { p: "s", id: dmc }, c.curs, ["h", "t", "f", "u"], c.end, "");
  B4M.auth.addUserRaw({ org: "s", oid: sid, name: name + " Yöneticisi", email, role: "admin", perms: [], unit: "", tid });
  B4M.events.emit("dmc.subagency.created", sid, 0, "TRY", dmc);
  return ok("{n} alt hesabınız olarak açıldı; DMC paneline kendi kullanıcısıyla girip sizin ürünlerinizi satar.", { n: name });
};
P.togOwnAg = id => { const k = P.subK("a", id); if (!k) return no("Sözleşme yok."); k.susp = !k.susp; return ok(k.susp ? "Acentenin satışı kapatıldı." : "Acente yeniden açıldı."); };
/* ---- firma silme (AGDEL1): talep açar, yalnızca platform sahibi onayıyla yürür; hard delete yok ---- */
P.delPending = (p, id) => db().find("approvals", x => x.kind == "delAgency" && x.ref == p + ":" + id && x.state == "Bekliyor");
/* platform sahibi: silme talebini yalnızca o onaylar; panel bildirimi ona gider */
P.delOwners = () => db().where("users", u => u.org == "h" && u.owner && u.active !== false);
/* sahip paneli: onay bekleyen silme talepleri (firma, talep eden, gerekçe) */
P.delOwnerQ = () => db().where("approvals", x => x.kind == "delAgency" && x.state == "Bekliyor").map(x => {
  const r = x.req || {};
  return { id: x.id, ref: x.ref, name: (x.tp || {}).t || "", by: r.by || "", at: r.at || x.at, why: r.why || "" };
});
/* işlem kaydı: bir firmaya ait silme zinciri (talep → arşiv) */
P.delAudit = ref => db().where("audit", a => a.ref == String(ref) && /^agency\.delete\./.test(a.action));
/* silme kapsamı: firma, alt hesapları ve ona bağlı satış hesapları */
P.delScope = (p, id) => {
  const subs = p == "s" ? P.list("s").filter(y => y.parent == id) : [];
  const sids = [id, ...subs.map(y => y.id)];
  const accs = P.list("a").filter(a => p == "a" ? a.id == id : sids.includes(a.owner) || sids.includes(a.buyer) || sids.includes(P.rootOf("a", a.id)));
  return { subs, sids, accs, aids: accs.map(a => a.id) };
};
/* silme engelleri: açık rezervasyon, ödenmemiş bakiye, bekleyen bakiye/ödeme onayı — hepsi listelenir */
P.delBlocks = (p, id) => {
  const S = P.delScope(p, id), L = [], BK = B4M.book;
  const open = db().where("bookings", b => (S.sids.includes(b.sup) || S.aids.includes(b.ag)) && b.status == "Onaylı" && String(b.b || b.a || "") >= today());
  if (open.length) L.push({ k: "open", msg: t("Açık rezervasyon: {n}", { n: open.length }), items: open.map(b => `${b.no || "#" + b.id} ${b.desc || ""} ${b.b || b.a || ""}`.trim()) });
  const due = db().where("orders", o => S.aids.includes(o.ag) && !o.auto && BK.oDue(o) > 0);
  if (due.length) L.push({ k: "due", msg: t("Ödenmemiş bakiye: {n}", { n: due.length }), items: due.map(o => `${o.no} · ${I.fm(BK.oDue(o), o.cur)}`) });
  const pend = [
    ...db().where("topups", x => S.aids.includes(x.ag) && x.state == "Onay bekliyor").map(x => `${x.m} · ${I.fm(x.amt, x.cur)}`),
    ...db().where("orders", o => S.aids.includes(o.ag) && o.pay && o.pay.state == "Onay bekliyor").map(o => `${o.no} · ${I.fm(o.pay.amt, o.cur)}`)
  ];
  if (pend.length) L.push({ k: "credit", msg: t("Bekleyen bakiye/ödeme onayı: {n}", { n: pend.length }), items: pend });
  return { ok: !L.length, blocks: L, ...S };
};
P.delBlockTxt = g => g.blocks.map(b => `${b.msg} — ${b.items.join(", ")}`).join("; ");
P.reqDel = (p, id, why) => {
  const u = B4M.app.user(), AU = B4M.auth;
  if (!u || u.org != "h") return no("Silme talebi yalnızca platform Back Office tarafından açılır; DMC yöneticileri kendini veya başka firmayı silemez.");
  if (!AU.can(p == "s" ? "s" : "a", u)) return no("Silme talebi için yetkiniz yok.");
  const x = P.get(p, id); if (!x) return no("Firma bulunamadı.");
  if (x.del) return no("Bu firma zaten kapatılmış.");
  if (!String(why || "").trim()) return no("Silme gerekçesini yazın.");
  if (P.delPending(p, id)) return no("Bu firma için bekleyen bir silme talebi var.");
  const g = P.delBlocks(p, id);
  if (!g.ok) return no(t("Silme engellendi: {l}. Önce bunları kapatın; hiçbir kayıt silinmedi.", { l: P.delBlockTxt(g) }));
  const subs = g.subs.map(y => y.name);
  const a = B4M.agents.propose("P", "kontrat", { key: "del:" + p + ":" + id, title: "{t} için silme talebi", tp: { t: x.name }, why: "Firma kapatma talebi; yalnızca platform sahibi onayıyla yürür. Gerekçe: {r}", wp: { r: String(why).trim() }, risk: "Yüksek", test: "Onaydan önce hiçbir kayıt silinmez; arşiv ve erişim kapatma onaydan sonra çalışır.", preview: subs.length ? t("Alt hesaplar: {n}", { n: subs.join(", ") }) : "", act: { fn: "delAgency", args: { p, id } } });
  if (!a) return no("Bu firma için bekleyen bir silme talebi var.");
  Object.assign(a, { kind: "delAgency", ref: p + ":" + id, ownerOnly: true, subs: g.subs.map(y => y.id), req: { by: u.name, uid: u.id, at: now(), why: String(why).trim() } });
  /* işlem kaydı: kim istedi, ne zaman, hangi gerekçeyle, kapsam ne */
  const names = [x.name, ...subs], us = db().where("users", v => (g.sids.includes(v.oid) || g.aids.includes(v.oid)) && v.active !== false).length, why2 = a.req.why;
  B4M.audit.log("agency.delete.requested", a.ref, t("Talep eden: {q} · Gerekçe: {r} · Kapsam: {l} · Kullanıcı: {c} · Satış hesabı: {a}", { q: u.name, r: why2, l: names.join(", "), c: us, a: g.aids.length }), "P");
  /* sahip bildirimi: panel kaydı + e-posta (yalnızca platform sahibi onaylar) */
  const own = P.delOwners(), body = `${t("Talep eden: {u}", { u: u.name })}\n${t("Gerekçe: {r}", { r: why2 })}\n${t("Kapsam: {l}. Etkilenecek kullanıcı: {c}, satış hesabı: {a}.", { l: names.join(", "), c: us, a: g.aids.length })}\n${t("Onay panelde bekliyor. Onaylanınca firma arşivlenir ve erişim kapatılır; hiçbir kayıt silinmez.")}`;
  const mails = own.map(o => B4M.mail.send({ to: o.email || "", subj: t("Silme talebi: {t}", { t: x.name }), body, tid: "P" }));
  a.notif = { at: now(), to: own.map(o => o.name), mail: mails.map(m => m.state).join(" / ") };
  return ok("Silme talebi açıldı. Firma yalnızca platform sahibi onayından sonra kapanır.", null, { a });
};
/* sahip onayından sonra çalışır: arşivle, erişimi kapat, kişisel veriyi anonimleştir; ledger, rezervasyon ve fatura kalır */
P.delAgency = (p, id, ap) => {
  const x = P.get(p, id); if (!x) return no("Firma bulunamadı.");
  if (x.del) return no("Bu firma zaten kapatılmış.");
  const g = P.delBlocks(p, id);
  if (!g.ok) return no(t("Silme engellendi: {l}. Önce bunları kapatın; hiçbir kayıt silinmedi.", { l: P.delBlockTxt(g) }));
  const rq = (ap && ap.req) || {}, arcNames = [x.name, ...g.subs.map(y => y.name)], arcN = db().where("users", u => g.sids.includes(u.oid) || g.aids.includes(u.oid)).length;
  const at = now(), by = (B4M.app.user() || {}).name || "";
  /* erişim: kullanıcılar kapanır; ad ve e-posta anonimleştirilir, şifre sıfırlanır */
  db().where("users", u => (g.sids.includes(u.oid) || g.aids.includes(u.oid)) && u.active !== false).forEach(u => {
    u.active = false; u.arc = { name: u.name, email: u.email, at }; u.name = "Kapatılmış firma kullanıcısı"; u.email = ""; u.salt = ""; u.pw = "";
  });
  /* alan adları, gönderen adresi ve iletişim e-postası kaldırılır; arşiv kopyası saklanır */
  if (p == "s") g.sids.forEach(sid => {
    const y = db().get("dmcs", sid); if (!y) return;
    y.arc = { ...(y.arc || {}), name: y.name, email: y.email || "", domain: (y.brand || {}).domain || null, sender: (y.brand || {}).sender || "", at };
    y.email = ""; y.active = false;
    if (y.brand) { y.brand.domain = null; y.brand.sender = ""; }
    /* DMC silinirse alt hesaplar da aynı onayla kapanır */
    if (sid != id) y.del = { at, by, state: "Onaylandı", parent: id };
    const l = B4M.lic.of(sid); if (l) { l.status = "Askıda"; l.log.push({ at, txt: "Firma kapatıldı (AGDEL1)" }); }
  });
  g.aids.forEach(aid => { const a = db().get("accounts", aid); if (!a) return; a.arc = { ...(a.arc || {}), name: a.name, email: a.email || "", at }; a.email = ""; a.active = false; });
  x.del = { at, by, state: "Onaylandı", ...(p == "s" ? { subs: g.subs.map(y => y.id) } : {}) };
  /* işlem kaydı: talep eden, onaylayan (kaydın who alanı) ve arşivlenen kapsam */
  B4M.audit.log("agency.delete.archived", p + ":" + id, t("Talep eden: {q} · Arşivlenen: {l} · Kullanıcı: {c} · Satış hesabı: {a}", { q: rq.by || "—", l: arcNames.join(", "), c: arcN, a: g.aids.length }), "P");
  B4M.events.emit("agency.deleted", id, 0, "TRY", p == "s" ? id : "P");
  return ok("Firma arşivlendi: erişimler kapatıldı, kişisel veriler anonimleştirildi. Rezervasyon, fatura ve cari kayıtları korunuyor.");
};
/* DMC'nin platform alıcı hesabı (satış ekranı bu hesapla çalışır); yoksa otomatik açılır */
P.buyerOf = dmc => {
  const c = P.activeC("s", dmc); if (!c) return null;
  let b = db().find("accounts", a => a.buyer == dmc); const s = P.get("s", dmc);
  if (!b) { b = db().add("accounts", { name: s.name, email: s.email || "", code: "", buyer: dmc, tid: B4M.app.tidOf(dmc) }); B4M.events.emit("dmc.buyer.created", b.id, 0, "TRY", dmc); }
  if (!P.activeC("a", b.id)) { const k = P.activeAll("a", b.id, b.name, null, U.uniq([...(c.curs || []), ...P.rules().a.curs]), ["h", "t", "f", "u"], c.end, ""); k.sigM = { name: "Platform Yetkilisi", at: k.sigM.at }; }
  return b;
};
