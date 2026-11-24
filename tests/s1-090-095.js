/* S1-090 (transfer/güzergâh uçuş saatleri) ve S1-095 (HR + ülke parametreleri) kabul testleri.
   Çalıştırma: node tests/s1-090-095.js   (çıkış kodu 0 = hepsi geçti)
   Kapsam haritası: docs/analysis/S1-090_095_coverage.md */
const fs = require("fs"), path = require("path"), load = require("../tools/load.js");
let pass = 0, fail = 0; const T = [], test = (n, f) => T.push([n, f]);
const ok = (c, m) => { if (!c) throw new Error(m || "koşul sağlanmadı"); },
  eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || "eşit değil"}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const as = (B, email) => { const u = B.db.find("users", u => u.email == email); ok(u, "kullanıcı yok " + email); B.auth.start(u); return u; };
const src = f => fs.readFileSync(path.join(__dirname, "../src/updates/", f), "utf8");
const thisM = B => B.util.today().slice(0, 7);

/* ---------------- S1-090 transfer ve güzergâhlarda uçuş saatleri ---------------- */
test("S1-090 090-a: transfer kaydı uçuş kalkış ve varış saatlerini taşır", () => {
  const B = load(), PD = B.prod;
  const r = PD.addTf(1, { z: "Test Havalimanı" }, { z: "Test Bölgesi", il: "Test İl", c: "TR" }, { Sedan: 10 }, "EUR", 1, { dep: "08:15", arr: "09:05" });
  ok(r.ok, r.msg);
  const x = B.db.find("transfers", t => t.from == "Test Havalimanı" && t.to == "Test Bölgesi" && t.veh == "Sedan");
  ok(x, "transfer kaydı yok"); eq([x.dep, x.arr], ["08:15", "09:05"], "saatler kayda geçmedi");
  ok(PD.setTfTimes(x.id, "10:30", "11:45").ok); eq([x.dep, x.arr], ["10:30", "11:45"], "düzenleme yazılmadı");
  ok(PD.setTfTimes(x.id, "", "").ok); eq([x.dep, x.arr], ["", ""], "temizleme çalışmadı");
});
test("S1-090 090-b: güzergâh (tüm il) kaydı da aynı iki saati taşır", () => {
  const B = load(), PD = B.prod;
  const r = PD.addTf(1, { z: "Rota Havalimanı" }, { t: "il", il: "Antalya", c: "TR" }, { Minivan: 20 }, "EUR", 1, { dep: "07:00", arr: "08:20" });
  ok(r.ok, r.msg);
  const rows = B.db.where("transfers", t => t.from == "Rota Havalimanı");
  ok(rows.length && rows.every(t => t.allIl == "Antalya" && t.dep == "07:00" && t.arr == "08:20"), "güzergâh satırında saat yok");
});
test("S1-090 090-c: saat biçimi SS:DD; geçersiz değer reddedilir", () => {
  const B = load(), PD = B.prod, x = B.db.get("transfers", 61);
  const r = PD.setTfTimes(61, "25:00", "09:00");
  ok(!r.ok, "geçersiz saat kabul edildi"); ok(/SS:DD|saat/i.test(r.msg || ""), "hata mesajı anlaşılmıyor: " + r.msg);
  eq([x.dep, x.arr], [undefined, undefined], "geçersiz değer yazıldı");
});
test("S1-090 090-c: transfer formu kalkış ve varış saati alanlarını gösterir", () => {
  const s = fs.readFileSync(path.join(__dirname, "../src/ui/v-ops.js"), "utf8");
  ok(/tf_dep/.test(s), "kalkış saati alanı yok"); ok(/tf_arr/.test(s), "varış saati alanı yok");
  ok(/tf_dep/.test(s.split("A.addTf")[1] || ""), "form değeri kayda geçmiyor");
});
test("S1-090 090-d: planlanan transferler saatleri gösterir", () => {
  const B = load(), PD = B.prod;
  eq(PD.tfTimeText({ dep: "08:15", arr: "09:05" }), "08:15 → 09:05");
  eq(PD.tfTimeText({ dep: "08:15", arr: "" }), "08:15 → —");
  eq(PD.tfTimeText({}), "—");
  const s = fs.readFileSync(path.join(__dirname, "../src/ui/v-ops.js"), "utf8");
  ok(/PD\.tfTimeText\(/.test(s) && /Kalkış saati/.test(s) && /Varış saati/.test(s), "transfer tablosunda saat sütunu yok");
});

/* ---------------- S1-095 HR ve ülke parametreleri ---------------- */
test("S1-095 095-a: HR gider, maaş, sosyal güvenlik ve primi kapsar", () => {
  const B = load(), m = thisM(B), x = B.fin.month("P", m), sal = x.S.reduce((a, s) => a + s.e, 0), byCode = { "622": 0, "760": 0, "770": 0, "780": 0 };
  ok(sal > 0, "maaş kaydı yok"); ok(B.fin.CATS.some(c => c[0] == "sal" && c[2] == "770"), "personel gideri hesap planında değil");
  x.X.forEach(e => byCode[e.code] += e.e); x.S.forEach(s => byCode[s.code] += s.e);
  ["622", "760", "770", "780"].forEach(c => ok(Math.abs(x.byCode[c] - byCode[c]) < 0.01, "gider + maaş (işveren maliyeti) " + c + " hesabında birleşmiyor"));
  const hr = src("u016-hr-ui.js"); ok(/SGK/.test(hr) && /SC6\.sgk/.test(hr), "sosyal güvenlik ekranı yok");
  const show = src("u010b-showcase-v2-ui.js"); ok(/msl/.test(show) && /mbn/.test(show), "maaş/prim ekranları HR'da değil");
});
test("S1-095 095-b: HR varsayılan kapalı, operatör DMC bazında açar", () => {
  const s = src("u010b-showcase-v2-ui.js");
  ok(/SC\.GATE\s*=\s*\{[^}]*msl:\s*"hr"/.test(s) && /mbn:\s*"hr"/.test(s), "maaş/prim ekranı hr anahtarına bağlı değil");
  ok(/x\.id\s*==\s*1/.test(s), "varsayılan yalnız DMC 1 açık değil");
  ok(/SC6\.GATE\.xsg\s*=\s*"hr"/.test(src("u016-hr-ui.js")), "SGK ekranı hr anahtarına bağlı değil");
});
test("S1-095 095-c: DMC yalnız kendi şirketini görür", () => {
  const B = load(), m = thisM(B); as(B, "operasyon@bogaz-otelcilik.example");
  eq(B.fin.myTid(), 2); ok(B.fin.salOf(2, m).every(s => s.tid === 2), "başka şirketin maaşı göründü");
  ok(B.fin.staff(2).every(u => B.fin.tidOf(u) === 2), "başka şirketin personeli göründü");
  ok(!B.fin.addExp(1, { cat: "rent", amt: 10, d: B.util.today() }).ok, "başka şirkete gider yazıldı");
});
test("S1-095 095-d: hesap planı ülkeye göre parametreyle tanımlanır", () => {
  const B = load(), Y = B.y1, FN = B.fin, trDef = Object.fromEntries(FN.CATS.map(c => [c[0], c[2]]));
  eq(Y.countryPlan("TR"), trDef, "Türkiye planı mevcut gider türleriyle aynı değil");
  eq(Y.countryPlan("XX"), trDef, "bilinmeyen ülke Türkiye planına düşmüyor");
  ok(Y.setCountry("EG", { plan: { rent: "622", fly: "622" } }).ok);
  eq(Y.countryPlan("EG").rent, "622", "ülke planı uygulanmadı"); eq(Y.countryPlan("EG").sal, "770", "varsayılan satır kayboldu");
  eq(Y.countryPlan("TR").rent, "770", "Türkiye planı bozuldu");
  ok(!Y.setCountry("EG", { plan: { rent: "999" } }).ok, "geçersiz hesap kodu kabul edildi");
  B.db.get("dmcs", 2).country = "EG";
  eq([FN.codeFor(2, "rent"), FN.codeFor(1, "rent")], ["622", "770"], "şirket ülkesi plana bağlanmadı");
  as(B, "operasyon@bogaz-otelcilik.example");
  const r = FN.addExp(2, { cat: "rent", amt: 100, d: B.util.today(), desc: "Ofis kirası" }); ok(r.ok, r.msg); eq(r.x.code, "622", "gider ülke planı kodunu almadı");
});
test("S1-095 095-e: vergi ve sosyal güvenlik oranları ülkeye göre parametre", () => {
  const B = load(), Y = B.y1, FN = B.fin, m = thisM(B);
  eq(FN.erRate(), 1 + (21.75 + 2) / 100, "varsayılan işveren oranı değişti");
  eq(Y.countryRate("XX", "sgkEr"), 21.75, "bilinmeyen ülke Türkiye oranına düşmüyor");
  B.db.get("dmcs", 2).country = "EG"; ok(Y.setCountry("EG", { sgkEr: 18.75, unempEr: 1 }).ok);
  eq(FN.erRate(2), 1 + (18.75 + 1) / 100, "ülke oranı uygulanmadı"); eq(FN.erRate(1), 1.2375, "Türkiye oranı bozuldu");
  B.db.add("salaries", { tid: 2, uid: 0, name: "Test Personel", dept: "", gross: 1000, cur: "TRY", from: FN.addM(m, -1), to: "", by: "test", at: B.util.now() });
  eq(FN.salOf(2, m).find(s => s.name == "Test Personel").cost, 1197.5, "maaş işveren maliyeti ülke oranını kullanmıyor");
});
test("S1-095 095-f: Türkiye varsayılan ülkedir", () => {
  const B = load(), Y = B.y1;
  eq([Y.country("P"), Y.country(1), Y.country(999)], ["TR", "TR", "TR"], "varsayılan ülke TR değil");
  eq(Y.countryRate("DE", "unempEr"), Y.countryRate("TR", "unempEr"), "ülke oranı varsayılanı TR değil");
  eq(Y.countryPlan("DE"), Y.countryPlan("TR"), "ülke planı varsayılanı TR değil");
});

(async () => { for (const [n, f] of T) { try { await f(); pass++; console.log("✓", n); } catch (e) { fail++; console.log("✗", n, "\n   ", e.message); } } console.log(`\n${pass} geçti, ${fail} kaldı`); process.exit(fail ? 1 : 0); })();
