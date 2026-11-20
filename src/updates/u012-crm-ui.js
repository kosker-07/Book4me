/* u012 · DEMO-2 CRM (Issue #183, S1.21). Commercial → CRM (xcrm) ve Reservations → Support (xsup) ekranları.
   Sekmeler: müşteri 360, satış hattı, otomatik takip, memnuniyet, ilişkiler, onay sınırı; vakalar Support altında.
   Operatör CRM'inde müşteri hesapları DMC'lerdir; DMC yalnız kendi alt acentelerini görür (S1-180).
   Tüm sayılar demo örneğidir ve ekranda "Demo örnek ekran" yazılır; gerçek veri, gerçek e-posta ya da canlı bağlantı taklit edilmez. */
const UI = B4M.ui, A = UI.A, S = UI.S, U2 = B4M.util, I2 = B4M.i18n, P2 = B4M.parties, db2 = () => B4M.db;
const SC = B4M.sc2 = B4M.sc2 || {};
const CR = SC.CRM = SC.CRM || {};
const me2 = () => B4M.app.user() || {};
const isAdm2 = () => me2().role == "admin";

/* ---------- kapsam: kim hangi hesapları görür (S1.21 değişmez kurallar, S1-180 / S1-187) ---------- */
CR.isOp = () => B4M.ctx.org == "h";
CR.accts = () => {
  if (CR.isOp()) return P2.list("s").map(d => ({ id: "s" + d.id, name: d.name, kind: "DMC" }));
  const dmc = B4M.ctx.dmc;
  return P2.list("a").filter(a => a.buyer == dmc || a.owner == dmc).map(a => ({ id: "a" + a.id, name: a.name, kind: "Alt acente" }));
};
/* tedarikçi ve oteller yalnız operatörde ilişki kaydıdır; adları demo olduğu açıkça yazılır */
CR.rels = () => CR.isOp() ? [{ id: "x1", name: "Demo Otel A", kind: "Otel" }, { id: "x2", name: "Demo Tedarikçi B", kind: "Tedarikçi" }] : [];

/* sabit örnek sayılar: hesap kimliğinden türetilir, her açılışta aynıdır (rastgele değil) */
CR.h = (s, n) => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) % 100003; return x % n; };
CR.m360 = a => { const h = k => CR.h(a.id + k, 1000);
  const rev = 20000 + h("r") * 90, prof = U2.r2(rev * (0.06 + h("p") / 10000)), bk = 8 + h("b") % 60, srch = bk * (20 + h("s") % 40);
  const prev = Math.round(srch * (0.7 + h("t") / 1000)); /* önceki dönem araması */
  return { rev, prof, bk, cx: U2.r2(2 + h("c") / 100), srch, l2b: U2.r2(bk * 100 / srch), lost: h("l") % 25, bal: U2.r2(h("o") * 12.5), crd: 20 + h("k") % 75,
    cases: h("v") % 4, sat: U2.r2(3 + (h("m") % 21) / 10), last: U2.addD(U2.today(), -(h("d") % 30)), prev,
    /* kayıp riski: arama ya da satış belirgin düştüyse (S1-181) */
    risk: srch < prev * 0.8 };
};

/* ---------- durum (oturum içi, demo) ---------- */
CR.STAGES = [["lead", "Aday"], ["talk", "Görüşme"], ["offer", "Teklif"], ["deal", "Anlaşma"], ["active", "Aktif müşteri"], ["lost", "Kaybedildi"]];
CR.LOST = [["price", "Fiyat"], ["noprod", "Ürün yok"], ["rival", "Rakip"], ["noans", "Cevap yok"], ["other", "Diğer"]];
CR.q = () => {
  if (S.crm && S.crm.org == B4M.ctx.org + B4M.ctx.dmc) return S.crm;
  const L = CR.accts().concat(CR.rels()).slice(0, 6), today = U2.today();
  const opps = L.map((a, i) => ({ id: i + 1, acc: a.id, name: a.name, st: CR.STAGES[i % 5][0], who: i % 2 ? "Satış 1" : "Satış 2",
    since: U2.addD(today, -(i == 2 ? 21 : 3 + i)), next: ["Fiyat listesi gönder", "Toplantı planla", "Sözleşme taslağı", "Kontenjan teyidi"][i % 4], reason: "", note: "" }));
  const rules = [
    { k: "offer", n: "Teklif {d} gün cevapsız", d: 3, on: true },
    { k: "drop", n: "Satış veya arama %20'den fazla düştü", d: 7, on: true },
    { k: "renew", n: "Sözleşme bitişine {d} gün kaldı", d: 30, on: true },
    { k: "pay", n: "Ödeme tarihine {d} gün kaldı", d: 5, on: false }];
  return S.crm = { org: B4M.ctx.org + B4M.ctx.dmc, tab: "360", stall: 14, opps, rules, err: "", appr: {} };
};
/* aynı aşamada operatörün (DMC'de DMC'nin) belirlediği süreden uzun bekleyen iş (S1-183) */
CR.age = o => Math.max(0, Math.round((Date.parse(U2.today()) - Date.parse(o.since)) / 864e5));
CR.stalled = o => !["active", "lost"].includes(o.st) && CR.age(o) > +CR.q().stall;

A.crmTab = k => { CR.q().tab = k; };
A.crmStall = (_, el) => { const v = +el.value; if (!(v >= 1 && v <= 90)) return { ok: false, msg: "Süre 1–90 gün olmalı." }; CR.q().stall = v; };
A.crmOpp = ([id, f], el) => { const q = CR.q(), o = q.opps.find(x => x.id == id); if (!o) return; o[f] = el.value; if (f == "st") { o.since = U2.today(); if (el.value != "lost") o.reason = ""; } q.err = ""; };
/* kaybedilen işte sebep seçimi zorunlu (S1-182) */
A.crmSave = id => { const q = CR.q(), o = q.opps.find(x => x.id == id); if (!o) return;
  if (o.st == "lost" && !o.reason) { q.err = id; return { ok: false, msg: "Kaybedilen iş için sebep seçin." }; }
  if (o.st == "lost" && o.reason == "other" && !o.note.trim()) { q.err = id; return { ok: false, msg: "“Diğer” sebebi için not yazın." }; }
  q.err = ""; return { ok: true, msg: "{n} kaydedildi (demo).", p: { n: o.name } }; };
A.crmRule = ([k, f], el) => { const r = CR.q().rules.find(x => x.k == k); if (!r) return; if (f == "on") r.on = !!el.checked; else { const v = +el.value; if (!(v >= 1 && v <= 120)) return { ok: false, msg: "Süre 1–120 gün olmalı." }; r.d = v; } };
A.crmAppr = id => { if (!isAdm2()) return { ok: false, msg: "Bu onayı yalnız yetkili verebilir." }; CR.q().appr[id] = true; return { ok: true, msg: "Onaylandı (demo); cari hesaba işlenir." }; };

/* ---------- sekmeler ---------- */
const chip = (s, cls) => `<span class="chip"${cls ? ` style="color:${cls}"` : ""}>${s}</span>`;
const RED = "#ED101D";

CR.v360 = () => { const L = CR.accts().concat(CR.rels().filter(x => x.kind == "Otel")), cur = "EUR";
  const rows = L.map(a => { const m = CR.m360(a);
    return `<tr><td><b>${U2.esc(a.name)}</b><br><span class="mu">${U2.esc(t(a.kind))}</span>${m.risk ? `<br>${chip(t("Kayıp riski"), RED)}` : ""}</td>
      <td class="num">${I2.fm(m.rev, cur)}</td><td class="num">${I2.fm(m.prof, cur)}</td><td class="num">${m.bk}</td><td class="num">%${I2.num(m.cx, 1)}</td>
      <td class="num">${m.srch}</td><td class="num">%${I2.num(m.l2b, 2)}</td><td class="num">${m.lost}</td>
      <td class="num">${I2.fm(m.bal, cur)}</td><td class="num">%${m.crd}</td><td class="num">${m.cases}</td>
      <td class="num">${CR.isOp() || a.kind == "Alt acente" ? I2.num(m.sat, 1) + " / 5" : "—"}</td><td>${I2.fd(m.last)}</td></tr>`; });
  return `<p class="mu" style="margin-top:0">${t(CR.isOp() ? "Müşteri hesapları DMC'lerdir. Veriler rezervasyon, cari, kredi ve sorgu kayıtlarından okunur; kopyalanmaz." : "Yalnız kendi alt acenteleriniz görünür; başka DMC'nin veya operatörün kaydı açılmaz.")}</p>` +
    UI.tbl([t("Hesap"), [t("Ciro"), "num"], [t("Kâr"), "num"], [t("Rezervasyon"), "num"], [t("İptal oranı"), "num"], [t("Arama"), "num"], [t("Look-to-book"), "num"], [t("Kaçan talep"), "num"], [t("Açık bakiye"), "num"], [t("Kredi kullanımı"), "num"], [t("Açık vaka"), "num"], [t("Memnuniyet"), "num"], t("Son etkileşim")], rows) +
    `<p class="mu" style="margin:8px 0 0">${t("Arama veya satışı önceki döneme göre %20'den fazla düşen hesapta otomatik kayıp riski uyarısı üretilir.")}</p>`; };

CR.vPipe = () => { const q = CR.q();
  const rows = q.opps.map(o => { const st = CR.stalled(o), err = q.err == o.id;
    return `<tr${st ? ` style="background:rgba(237,16,29,.06)"` : ""}><td><b>${U2.esc(o.name)}</b>${st ? `<br>${chip(t("Süre aştı · yöneticiye yükseltildi"), RED)}` : ""}</td>
      <td><select aria-label="${t("Aşama")}" ${UI.c("crmOpp", [o.id, "st"])}>${UI.opt(CR.STAGES, o.st)}</select></td>
      <td>${U2.esc(t(o.who))}</td><td>${I2.fd(o.since)} · ${t("{n} gün", { n: CR.age(o) })}</td>
      <td><input value="${U2.esc(t(o.next))}" aria-label="${t("Sonraki adım")}" ${UI.c("crmOpp", [o.id, "next"])}></td>
      <td>${o.st == "lost" ? `<select aria-label="${t("Kayıp sebebi")}" ${err && !o.reason ? 'aria-invalid="true"' : ""} ${UI.c("crmOpp", [o.id, "reason"])}><option value="">${t("Sebep seçin")}</option>${UI.opt(CR.LOST, o.reason)}</select>
        ${o.reason == "other" ? `<input placeholder="${t("Not")}" value="${U2.esc(o.note)}" ${UI.c("crmOpp", [o.id, "note"])}>` : ""}` : `<span class="mu">—</span>`}</td>
      <td>${UI.btn(t("Kaydet"), "crmSave", o.id)}</td></tr>`; });
  return `<div class="row" style="align-items:flex-end">${UI.fld(t("Aynı aşamada en fazla (gün)"), `<input type="number" min="1" max="90" value="${q.stall}" ${UI.c("crmStall")}>`, 200)}
      <p class="mu" style="margin:0 0 6px">${t(CR.isOp() ? "Süreyi operatör belirler; aşan iş otomatik işaretlenir, sorumluya ve gerekirse yöneticisine yükseltilir." : "Kendi CRM'inizin süresini siz belirlersiniz; aşan iş otomatik işaretlenir ve yükseltilir.")}</p></div>` +
    UI.tbl([t("Fırsat"), t("Aşama"), t("Sorumlu"), t("Aşamada"), t("Sonraki adım"), t("Kayıp sebebi"), ""], rows) +
    `<p class="mu" style="margin:8px 0 0">${t("Aşamalar: aday → görüşme → teklif → anlaşma → aktif müşteri, veya kaybedildi. Kaybedilen işte sebep seçimi zorunludur.")}</p>`; };

CR.vAuto = () => { const q = CR.q(), from = CR.isOp() ? t("BED4BOOK posta ayarı") : t("DMC'nin kendi domain ve posta ayarı");
  const rows = q.rules.map(r => `<tr><td>${t(r.n, { d: r.d })}</td>
    <td><input type="number" min="1" max="120" value="${r.d}" aria-label="${t("Gün")}" style="max-width:90px" ${UI.c("crmRule", [r.k, "d"])}></td>
    <td><label class="sc2inl"><input type="checkbox" ${r.on ? "checked" : ""} ${UI.c("crmRule", [r.k, "on"])}> ${t(r.on ? "Açık" : "Kapalı")}</label></td>
    <td>${from}</td></tr>`);
  const drafts = CR.accts().slice(0, 2).map(a => `<li>${U2.esc(a.name)} · ${t("teklif hatırlatması")} — <span class="mu">${t("onayınızı bekliyor, onaysız gönderilmez")}</span></li>`).join("");
  return `<p class="mu" style="margin-top:0">${t("Kural tabanlı e-postalar zamanı gelince otomatik gider. Demo: e-posta gönderilmez.")}</p>` +
    UI.tbl([t("Kural"), t("Gün"), t("Durum"), t("Gönderen")], rows) +
    `<h3 style="margin:14px 0 6px;display:flex;gap:8px;align-items:center">${SC.aiIcon ? SC.aiIcon(20) : ""}${t("Kişiye özel taslaklar")}</h3><ul class="sc2f">${drafts || `<li class="mu">${t("Kayıt yok.")}</li>`}</ul>`; };

CR.vSat = () => { const L = CR.isOp() ? CR.accts().concat(CR.rels()) : CR.accts();
  const rows = L.map(a => { const m = CR.m360(a), low = m.sat < 3.5;
    return `<tr><td><b>${U2.esc(a.name)}</b></td><td>${U2.esc(t(a.kind))}</td><td class="num">${I2.num(m.sat, 1)} / 5</td><td class="num">${5 + CR.h(a.id + "n", 40)}</td><td>${low ? chip(t("Düşük puan uyarısı"), RED) : `<span class="ok">${t("Normal")}</span>`}</td></tr>`; });
  return `<p class="mu" style="margin-top:0">${t("Konaklama bitince acenteye kısa anket otomatik gider; misafire anket yalnız satan tarafın izni ve kendi kanalıyla gönderilir.")}</p>` +
    UI.tbl([t("Hesap"), t("Tür"), [t("Ortalama puan"), "num"], [t("Anket"), "num"], t("Uyarı")], rows) +
    `<p class="mu" style="margin:8px 0 0">${t(CR.isOp() ? "Tedarikçi ve DMC puanları yalnız operatöre görünür." : "Yalnız kendi alt acentelerinizin puanları görünür; tedarikçi ve DMC puanları gösterilmez.")}</p>`; };

CR.vRel = () => { const L = CR.accts().concat(CR.rels()), q = CR.q(); const sel = L.find(x => x.id == q.rel) || L[0];
  if (!sel) return `<p class="mu">${t("Kayıt yok.")}</p>`;
  const m = CR.m360(sel), health = Math.max(0, Math.min(100, Math.round(50 + (m.sat - 3) * 20 - m.cases * 8 + (m.risk ? -20 : 10) - (m.bal > 8000 ? 10 : 0))));
  const ev = [[0, "Görüşme", "Sezon fiyatları konuşuldu"], [4, "E-posta", "Teklif gönderildi"], [9, "Vaka", "Transfer gecikmesi — çözüldü"], [15, "Ödeme", "Fatura ödendi"], [40, "Sözleşme", "Yeni versiyon imzalandı"]];
  const tl = ev.map(([d, k, n]) => `<li><span class="mu">${I2.fd(U2.addD(m.last, -d))}</span> · <b>${t(k)}</b> — ${t(n)}</li>`).join("");
  return `<div class="row" style="align-items:flex-end">${UI.fld(t("Şirket"), `<select ${UI.c("crmRel")}>${L.map(x => `<option value="${x.id}" ${x.id == sel.id ? "selected" : ""}>${U2.esc(x.name)} · ${U2.esc(t(x.kind))}</option>`).join("")}</select>`, 340)}
      <div><p class="mu" style="margin:0">${t("İlişki sağlığı")}</p><b style="font-size:22px;color:${health < 50 ? RED : "inherit"}">${health} / 100</b>${health < 50 ? ` ${chip(t("Erken uyarı"), RED)}` : ""}</div></div>
    <p class="mu">${t("Sağlık; satış trendi, açık vakalar, gecikmiş ödemeler ve memnuniyetten hesaplanır.")}</p><ul class="sc2f">${tl}</ul>`; };
A.crmRel = (_, el) => { CR.q().rel = el.value; };

/* para çıkışı / zarar doğuran çözümler onaysız uygulanmaz (S1-189) */
CR.APPR = [{ id: 1, n: "İade · overbooking", amt: 240 }, { id: 2, n: "Tazminat · transfer gelmedi", amt: 80 }, { id: 3, n: "Ücretsiz oda yükseltme", amt: 0 }];
CR.vAppr = () => { const q = CR.q(), who = CR.isOp() ? t("Owner onayı") : t("DMC yöneticisi onayı");
  const rows = CR.APPR.map(x => { const need = x.amt > 0, done = q.appr[x.id];
    return `<tr><td>${t(x.n)}</td><td class="num">${I2.fm(x.amt, "EUR")}</td><td>${need ? (done ? `<span class="ok">${t("Onaylandı")}</span>` : chip(who + " " + t("bekliyor"), RED)) : `<span class="mu">${t("Otomatik — para çıkışı yok")}</span>`}</td>
      <td>${need && !done ? UI.btn(t("Onayla"), "crmAppr", x.id, isAdm2() ? "b" : "g", isAdm2() ? "" : "disabled") : ""}</td></tr>`; });
  return `<p class="mu" style="margin-top:0">${t("İade, tazminat ve zarar eden işlemler otomatik uygulanmaz. Diğer takip, atama, yükseltme, hatırlatma ve raporlama otomatiktir ve işlem kaydına yazılır.")}</p>` +
    UI.tbl([t("Çözüm"), [t("Tutar"), "num"], t("Durum"), ""], rows); };

CR.TABS = [["360", "Müşteri 360"], ["pipe", "Satış hattı"], ["auto", "Otomatik takip"], ["sat", "Memnuniyet"], ["rel", "İlişkiler"], ["appr", "Onay sınırı"]];
CR.render = () => { const q = CR.q(), V = { 360: CR.v360, pipe: CR.vPipe, auto: CR.vAuto, sat: CR.vSat, rel: CR.vRel, appr: CR.vAppr };
  return UI.tabs(CR.TABS.map(([k, l]) => [k, t(l)]), q.tab, "crmTab", 'class="tabs sm" role="tablist"') + UI.box("", (V[q.tab] || CR.v360)()); };

/* ---------- Support: vakalar ve SLA (S1.21 §4, S1-185..187) ---------- */
CR.CSTG = ["Açıldı", "İnceleniyor", "Tedarikçi/otel bilgilendirildi", "Çözüldü", "Kapandı"];
CR.cases = () => { const today = U2.today(), L = CR.accts();
  const T = [["Overbooking", "Yüksek", 4], ["Yanlış oda tipi", "Orta", 24], ["Transfer gelmedi", "Yüksek", 2], ["Otel şikayeti", "Düşük", 48]];
  return T.map(([k, pr, sla], i) => { const a = L[i % Math.max(1, L.length)] || { id: "-", name: "—" }, open = 1 + CR.h(a.id + i, 60);
    return { id: "V-" + (101 + i), acc: a.name, res: "R-" + (5000 + CR.h(a.id + "r" + i, 900)), k, pr, sla, open, cin: U2.addD(today, [1, 12, 3, 30][i]),
      st: CR.CSTG[i % 4], other: i == 0 }; })
    /* giriş tarihi yakın vaka en üste (S1-185) */
    .sort((a, b) => a.cin.localeCompare(b.cin));
};
CR.renderSup = () => { const rows = CR.cases().map(c => { const late = c.open > c.sla;
  return `<tr><td><b>${c.id}</b></td><td>${c.res}<br><span class="mu">${t("Giriş")}: ${I2.fd(c.cin)}</span></td><td>${U2.esc(t(c.k))}</td><td>${t(c.pr)}</td>
    <td>${t("{n} sa hedef", { n: c.sla })} · ${t("{n} sa açık", { n: c.open })}${late ? `<br>${chip(t("SLA aşıldı · yetkiliye, sonra owner'a yükseltildi"), RED)}` : ""}</td>
    <td>${U2.esc(t(c.st))}</td><td>${c.other ? `<span class="mu">${t("Başka tarafın ürünü — süreç BED4BOOK üzerinden; taraf kimlikleri gizli")}</span>` : U2.esc(c.acc)}</td></tr>`; });
  return `<p class="mu" style="margin-top:0">${t("Her vaka bir rezervasyona bağlıdır. Gelen şikayet e-postası doğru rezervasyona bağlanarak vakaya dönüşür; benzer geçmiş vakalardan çözüm önerilir.")}</p>` +
    UI.tbl([t("Vaka"), t("Rezervasyon"), t("Konu"), t("Öncelik"), t("SLA"), t("Aşama"), t("Hesap")], rows) +
    `<p class="mu" style="margin:8px 0 0">${t("Aşamalar: açıldı → inceleniyor → tedarikçi/otel bilgilendirildi → çözüldü → kapandı. İade ve tazminat onaya düşer, sonra cari hesaba işlenir.")}</p>`; };

/* mevcut yer tutucu kartların yerine gerçek demo ekranları (menü ve kapı u010b'de: xcrm → "crm" anahtarı) */
if (SC.XS.xcrm) Object.assign(SC.XS.xcrm, { spec: "S1.21 · S1-180 … S1-189", render: () => CR.render() });
if (SC.XS.xsup) Object.assign(SC.XS.xsup, { spec: "S1.21 §4 · S1-185 · S1-186 · S1-187", render: () => CR.renderSup() });
