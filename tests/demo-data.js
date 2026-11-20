/* Demo veri seti doğrulaması: src/data/demo/*.csv (tamamı kurgusal, gerçek firma/kişi yok).
   Çalıştır: node tests/demo-data.js */
const fs = require("node:fs"), path = require("node:path");
const DIR = path.join(__dirname, "..", "src", "data", "demo");

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? "✓" : "✗", m); };

/* RFC 4180'e yakın sade ayrıştırıcı: tırnaklı alan, tırnak içi virgül ve çift tırnak desteklenir */
function csv(file) {
  const text = fs.readFileSync(path.join(DIR, file), "utf8").replace(/^\uFEFF/, "");
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.some(v => v !== "")).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const HOTELS = csv("hotels.csv");
const CONTRACTS = csv("hotel-contract-sample.csv");
const CITIES = ["Antalya", "Bodrum", "Dubai", "Hurghada", "Istanbul"];
const BOARDS = new Set(["UAI", "HB", "FB", "BB", "RO"]);

/* hotels.csv */
ok(HOTELS.length === 40, `40 otel (${HOTELS.length})`);
ok(new Set(HOTELS.map(h => h.hotel_id)).size === 40, "otel kimlikleri tekil");
ok(new Set(HOTELS.map(h => h.name)).size === 40, "otel adları tekil");
ok(CITIES.every(c => HOTELS.some(h => h.city === c)), "beş şehir de var: " + CITIES.join(", "));
ok(CITIES.every(c => HOTELS.filter(h => h.city === c).length >= 4), "her şehirde en az 4 otel");
ok(HOTELS.every(h => /^\d$/.test(h.stars) && +h.stars >= 3 && +h.stars <= 5), "yıldız 3-5 arası");
ok(HOTELS.every(h => h.board_types.split("|").every(b => BOARDS.has(b))), "pansiyon tipleri UAI/HB/FB/BB/RO");
ok(HOTELS.every(h => h.room_types.split("|").filter(Boolean).length >= 2), "her otelde en az 2 oda tipi");
ok(HOTELS.every(h => /^\d+-\d+(\|\d+-\d+)*$/.test(h.child_age_bands)), "çocuk yaş bantları dolu ve biçimli");
ok(HOTELS.every(h => h.region.trim() !== ""), "bölge dolu");
ok(/demo|Demo/.test(fs.readFileSync(path.join(DIR, "README.md"), "utf8")), "README veri setini demo olarak etiketliyor");

/* hotel-contract-sample.csv: satır = bir oda × pansiyon fiyatı */
const ids = [...new Set(CONTRACTS.map(c => c.contract_id))];
const hotelById = Object.fromEntries(HOTELS.map(h => [h.hotel_id, h]));
ok(ids.length === 5, `5 sözleşme (${ids.length})`);
ok(ids.every(id => CONTRACTS.filter(c => c.contract_id === id).length >= 5), "her sözleşmede en az 5 oda × pansiyon satırı");
ok(CONTRACTS.every(c => hotelById[c.hotel_id] && hotelById[c.hotel_id].name === c.hotel_name), "sözleşme otelleri hotels.csv ile eşleşiyor");
ok(CONTRACTS.every(c => /^\d{4}-\d{2}-\d{2}$/.test(c.season_from) && /^\d{4}-\d{2}-\d{2}$/.test(c.season_to) && c.season_from < c.season_to), "sezon tarihleri geçerli ve sıralı");
ok(CONTRACTS.every(c => hotelById[c.hotel_id].room_types.split("|").includes(c.room_type)), "oda tipi otelin oda listesinde");
ok(CONTRACTS.every(c => hotelById[c.hotel_id].board_types.split("|").includes(c.board)), "pansiyon tipi otelin pansiyon listesinde");
ok(CONTRACTS.every(c => c.net_price_eur === "" || (+c.net_price_eur > 0 && +c.net_price_eur < 1000)), "net fiyat pozitif EUR (boş = satışa kapalı)");
ok(CONTRACTS.filter(c => c.net_price_eur !== "").length >= 25, "en az 25 fiyatlı satır");
ok(CONTRACTS.every(c => /^\d+$/.test(c.release_days) && +c.release_days <= 60), "release günü 0-60");
ok(CONTRACTS.every(c => /^\d+$/.test(c.min_stay) && +c.min_stay >= 1), "minimum konaklama en az 1");
ok(CONTRACTS.every(c => c.cancellation_terms.trim() !== ""), "iptal koşulu her satırda dolu");
ok(CONTRACTS.some(c => /kesin|Kesin/.test(c.cancellation_terms)), "kesin satış (iptalsiz) örneği var");
ok(CONTRACTS.filter(c => c.stop_sale.trim() !== "").length >= 3, "en az 3 stop-sale örneği");
ok(CONTRACTS.every(c => c.net_price_eur !== "" || c.stop_sale.trim() !== ""), "fiyatsız satırlar stop-sale ile açıklanmış");
ok(CONTRACTS.every(c => c.season_from >= "2027-01-01"), "sözleşmeler gelecek sezon (2027+)");

/* flights.csv */
const FLIGHTS = csv("flights.csv");
const CANCEL = new Set(["tam no-show", "iptal edilebilir", "kısmi iptal"]);
const routeAirports = new Set(FLIGHTS.flatMap(f => f.route.split("-")));
ok(FLIGHTS.length === 20, `20 uçuş (${FLIGHTS.length})`);
ok(new Set(FLIGHTS.map(f => f.flight_id)).size === 20, "uçuş kimlikleri tekil");
ok(FLIGHTS.filter(f => f.type === "charter").length === 10 && FLIGHTS.filter(f => f.type === "scheduled").length === 10, "10 charter + 10 tarifeli");
ok(FLIGHTS.every(f => /^[A-Z]{3}-[A-Z]{3}$/.test(f.route) && f.route.slice(0, 3) !== f.route.slice(4)), "rota biçimi AAA-BBB ve farklı uçlar");
ok(routeAirports.size >= 8, `en az 8 farklı havalimanı (${routeAirports.size})`);
ok(["AYT", "IST", "DXB", "HRG"].every(a => routeAirports.has(a)), "AYT/IST/DXB/HRG rotalarda var");
ok(FLIGHTS.every(f => f.days.trim() !== ""), "sefer günleri dolu");
ok(FLIGHTS.every(f => /^[A-Z]\d{3}$|^[A-Z]\d{2}[A-Z]$/.test(f.aircraft)), "uçak tipi biçimli");
ok(FLIGHTS.every(f => /^\d+$/.test(f.baggage_kg) && +f.baggage_kg >= 15 && +f.baggage_kg <= 40), "bagaj 15-40 kg");
ok(FLIGHTS.every(f => +f.net_fare_eur > 0 && +f.net_fare_eur < 1500), "net ücret pozitif EUR");
ok(FLIGHTS.every(f => CANCEL.has(f.cancellation_type)), "iptal tipi tanımlı üç değerden biri");
ok(new Set(FLIGHTS.map(f => f.airline)).size >= 5, "en az 5 farklı (kurgusal) havayolu");

/* agencies.csv */
const AG = csv("agencies.csv");
const dmc = AG.filter(a => a.kind === "dmc"), sub = AG.filter(a => a.kind === "sub");
ok(dmc.length === 3 && sub.length === 9, `3 DMC + 9 alt acente (${dmc.length}+${sub.length})`);
ok(new Set(AG.map(a => a.agency_id)).size === AG.length, "acente kimlikleri tekil");
ok(dmc.every(a => a.parent_id === ""), "DMC'lerin üst acentesi yok");
ok(sub.every(a => dmc.some(d => d.agency_id === a.parent_id)), "her alt acentenin üstü geçerli bir DMC");
ok(dmc.every(d => sub.filter(a => a.parent_id === d.agency_id).length === 3), "her DMC'nin 3 alt acentesi var");
ok(AG.every(a => a.name.trim() !== "" && a.city.trim() !== "" && a.country.trim() !== ""), "ad/şehir/ülke dolu");
ok(AG.every(a => a.nationality_examples.split("|").every(c => /^[A-Z]{2}$/.test(c))), "uyruk örnekleri ISO2");
ok(AG.every(a => a.residence_examples.split("|").every(c => /^[A-Z]{2}$/.test(c))), "ikamet örnekleri ISO2");

console.log(`\n${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
