// S1.36 / S1.35: the five reference hotel contracts are read as they are written.
// Golden values come from the Excel cached values; docs/analysis/CONTRACT_FORMATS_1.md is the
// expected table. Every price must name the cell it was read from, an absent field must stay
// absent (not_in_contract), and an ambiguous one must become a question.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { contractToGrid, entries, isSejourLayout, parseSheets, questionAnswerType, readContract, type ContractFile, type ContractHotel, type ContractPeriod, type GridPrice } from "../../server/contract-import/grid-reader";
import { validAnswerValue } from "../../server/contract-import-routes";
import { planHotel } from "../../server/contract-import/plan";
import { priceForOccupancy } from "../../server/occupancy-pricing";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "contract-formats");
const cache = new Map<string, ReturnType<typeof parseSheets>>();

function sheets(file: string) {
  const hit = cache.get(file);
  if (hit) return hit;
  const parsed = parseSheets(readFileSync(join(DIR, file)));
  cache.set(file, parsed);
  return parsed;
}

function sheetCell(file: string, sheetName: string, a1: string): string {
  const sheet = sheets(file).find(s => s.name === sheetName);
  assert.ok(sheet, `${file}: sheet ${sheetName} missing`);
  const m = /^([A-Z]+)(\d+)$/.exec(a1);
  assert.ok(m, `bad cell ${a1}`);
  let col = 0;
  for (const ch of m![1]!) col = col * 26 + ch.charCodeAt(0) - 64;
  return sheet!.rows.get(Number(m![2]))?.get(col) ?? "";
}

const amount = (raw: string) => Math.round(Number(raw.replace(",", ".")) * 100) / 100;
const read = (file: string): ContractFile => readContract(readFileSync(join(DIR, file)));

function one(ctx: ContractFile, why: string): ContractHotel {
  assert.equal(ctx.skipped.length, 0, `${why}: ${JSON.stringify(ctx.skipped)}`);
  assert.equal(ctx.hotels.length, 1, why);
  return ctx.hotels[0]!;
}

/** The reader must report the contract cell and its cached value, not a recomputed price. */
function assertCellPrice(file: string, hotel: ContractHotel, period: ContractPeriod & { prices: Record<string, GridPrice> }, cell: string) {
  const raw = sheetCell(file, hotel.sheet, cell);
  assert.notEqual(raw, "", `${cell} is empty`);
  const got = Object.values(period.prices).find(p => p.cell === cell);
  assert.ok(got, `no price read from ${cell} (${raw})`);
  assert.equal(got!.amount, amount(raw), `${cell} amount`);
  assert.equal(got!.sheet, hotel.sheet, `${cell} sheet`);
}

function assertAllPricesSourced(file: string, hotel: ContractHotel) {
  for (const room of hotel.rooms) {
    for (const p of room.periods) {
      for (const [key, price] of Object.entries(p.prices)) {
        const raw = sheetCell(file, hotel.sheet, price.cell);
        assert.notEqual(raw, "", `${room.name} ${key} @ ${price.cell} is empty`);
        assert.equal(price.amount, amount(raw), `${room.name} ${key} @ ${price.cell}`);
      }
    }
  }
}

function assertPeriods(
  actual: { from: string; to: string; header_cells: string[] }[],
  expected: [string, string, string[]][],
) {
  assert.equal(actual.length, expected.length, `periods: ${actual.map(p => p.from).join(",")}`);
  expected.forEach(([from, to, cells], i) => {
    assert.equal(actual[i]!.from, from, `period ${i} from`);
    assert.equal(actual[i]!.to, to, `period ${i} to`);
    assert.deepEqual(actual[i]!.header_cells, cells, `period ${i} cells`);
  });
}

const lower = (v: string) => v.toLocaleLowerCase("tr");
// The board concept is an English term inside a Turkish sheet: fold it ASCII, never Turkic.
const fold = (v: string) => v.toLowerCase();

test("S1-376 rixos-premium: 8 periods, 10 rooms, every combination price with its cell", () => {
  const file = "rixos-premium-belek-s26.xlsx";
  const hotel = one(read(file), "premium");
  assert.equal(hotel.sheet, "RHBLK ALL MARKET S26");
  assert.match(hotel.name.toUpperCase(), /^RIXOS PREMIUM BELEK/);
  assert.equal(hotel.concept.toUpperCase(), "ALL EXCLUSIVE ALL INCLUSIVE");
  assert.equal(hotel.currency, "EUR");
  assertPeriods(hotel.periods, [
    ["2026-04-01", "2026-04-23", ["C5", "D5"]],
    ["2026-04-24", "2026-05-22", ["E5", "F5"]],
    ["2026-05-23", "2026-06-07", ["G5", "H5"]],
    ["2026-06-08", "2026-06-25", ["I5", "J5"]],
    ["2026-06-26", "2026-07-31", ["K5", "L5"]],
    ["2026-08-01", "2026-08-31", ["M5", "N5"]],
    ["2026-09-01", "2026-09-30", ["O5", "P5"]],
    ["2026-10-01", "2026-11-22", ["Q5", "R5"]],
  ]);
  assert.deepEqual(hotel.rooms.map(r => r.name), [
    "DELUXE ROOM GARDEN VIEW", "DELUXE ROOM SEA VIEW", "DELUXE FAMILY ROOM",
    "LEGENDARY POOL SUITE GARDEN-VIEW", "LEGENDARY POOL SUITE SWIM-UP", "FAMILY ROOM",
    "DELUXE SUITE", "SUPERIOR SUITE", "QUEEN SUITE", "ROYAL PREMIUM SUITE",
  ]);
  const garden = hotel.rooms[0]!;
  assert.equal(garden.raw_name, "DELUXE ROOM GARDEN VIEW (Nr.of 334, 37m²)");
  assert.equal(garden.count, 334);
  assert.equal(garden.area_m2, 37);
  assertCellPrice(file, hotel, garden.periods[0]!, "C8"); // Per person
  assertCellPrice(file, hotel, garden.periods[0]!, "C9"); // Dbl Room
  assertCellPrice(file, hotel, garden.periods[0]!, "C10"); // Sng Room
  assertCellPrice(file, hotel, garden.periods[0]!, "C11"); // Dbl+Ex.Bed
  assertCellPrice(file, hotel, garden.periods[0]!, "C13"); // 1 Adl + 1 Chd
  assertCellPrice(file, hotel, garden.periods[1]!, "E9");
  assert.equal(Object.values(garden.periods[0]!.prices).find(p => p.cell === "C9")!.amount, 420);
  // The workbook merges C30:D30. D30 contains a cached formula but is not a displayed rate.
  const archivedSheet = entries(readFileSync(join(DIR,file))).get("xl/worksheets/sheet1.xml")!.toString();
  assert.match(archivedSheet, /<mergeCell ref="C30:D30"/);
  assert.match(archivedSheet, /<c\b[^>]*\br="D30"/, "the original hidden formula remains in the source bytes");
  assert.equal(sheetCell(file, hotel.sheet, "D30"), "");
  assertCellPrice(file, hotel, hotel.rooms[2]!.periods[0]!, "C30");
  const suite = hotel.rooms.find(r=>r.name==="LEGENDARY POOL SUITE GARDEN-VIEW")!;
  assertCellPrice(file, hotel, suite.periods[0]!, "C45");
  assert.equal(sheetCell(file, hotel.sheet, "D45"), "");
  assert.ok(!Object.values(suite.periods[0]!.prices).some(p=>p.cell==="D45"));
  assert.ok(sheetCell(file, hotel.sheet, "D5"), "the date boundary is visible and must be retained");
  assert.deepEqual(garden.periods.map(p => p.release_days), [7, 7, 7, 7, 10, 10, 10, 10]);
  assert.deepEqual(garden.periods.map(p => p.min_stay), [3, 3, 3, 3, 3, 3, 3, 3]);
  // B85 CLOSE-OUT on every period of the Royal Premium Suite.
  assert.ok(hotel.rooms[9]!.periods.every(p => p.status === "close_out"));
  // B82 / B84 say ASK&SALE: the room is not sold on request-free terms.
  assert.equal(hotel.rooms[8]!.sales_status, "ask_and_sale");
  assert.equal(hotel.rooms[9]!.sales_status, "ask_and_sale");
  assertAllPricesSourced(file, hotel);
  assert.ok(hotel.promotions.length >= 3);
  const promo = hotel.promotions.map(p => p.text.toUpperCase()).join(" | ");
  assert.match(promo, /LONG STAY/);
  assert.match(promo, /HONEYMOON/);
  assert.match(promo, /EXPEDIENT/);
  assert.ok(Array.isArray(hotel.unread));
});

test("S1-376 rixos-sungate: 13 periods, the two-range D column, all prices with their cell", () => {
  const file = "rixos-sungate-s26.xlsx";
  const hotel = one(read(file), "sungate");
  assert.equal(hotel.sheet, "RHCCR S26 ALL MARKET");
  assert.match(hotel.name.toUpperCase(), /^RIXOS SUNGATE/);
  assert.equal(hotel.concept.toUpperCase(), "ULTRA ALL INCLUSIVE");
  assert.equal(hotel.currency, "EUR");
  assertPeriods(hotel.periods, [
    ["2026-04-01", "2026-04-30", ["B3", "C3"]],
    ["2026-05-01", "2026-05-09", ["D3", "E4"]],
    ["2026-05-02", "2026-05-05", ["F3", "G3"]],
    ["2026-05-10", "2026-05-22", ["H3", "I3"]],
    ["2026-05-23", "2026-05-26", ["J3", "K3"]],
    ["2026-05-27", "2026-05-30", ["L3", "M3"]],
    ["2026-05-31", "2026-06-19", ["N3", "O3"]],
    ["2026-06-20", "2026-06-30", ["P3", "Q3"]],
    ["2026-07-01", "2026-08-31", ["R3", "S3"]],
    ["2026-09-01", "2026-09-20", ["T3", "U3"]],
    ["2026-09-21", "2026-09-26", ["V3", "W3"]],
    ["2026-09-27", "2026-09-30", ["X3", "Y3"]],
    ["2026-10-01", "2026-11-22", ["Z3", "AA3"]],
  ]);
  // D4:E4 carries a second range inside the same period column.
  assert.deepEqual(hotel.periods[1]!.extra_ranges.map(r => [r.from, r.to]), [["2026-05-06", "2026-05-09"]]);
  assert.ok(hotel.rooms.length >= 17, `rooms: ${hotel.rooms.length}`);
  assert.equal(hotel.rooms[0]!.name, "STANDART ROOM LAND VIEW");
  assert.equal(hotel.rooms[0]!.count, 214);
  assert.equal(hotel.rooms[0]!.area_m2, 38);
  const first = hotel.rooms[0]!;
  assertCellPrice(file, hotel, first.periods[0]!, "B6");
  assertCellPrice(file, hotel, first.periods[0]!, "B7");
  assertCellPrice(file, hotel, first.periods[0]!, "B8");
  assertCellPrice(file, hotel, first.periods[0]!, "B9");
  assertCellPrice(file, hotel, first.periods[1]!, "D7");
  assertCellPrice(file, hotel, first.periods[0]!, "B14"); // 2 Adl + 1 Chd
  assert.deepEqual(first.periods.map(p => p.release_days).slice(0, 8), [7, 7, 7, 7, 7, 7, 7, 10]);
  assert.equal(first.periods[2]!.min_stay, 5);
  assertAllPricesSourced(file, hotel);
});

test("S1-376 granada: 9 periods, multipliers are not dates, capacity from the max text", () => {
  const file = "granada-okurcalar-s26-middle-east.xlsx";
  const hotel = one(read(file), "granada");
  assert.match(hotel.name.toUpperCase(), /^GRANADA LUXURY OKURCALAR/);
  assert.match(lower(hotel.concept), /ultra her/);
  assert.equal(hotel.currency, "EUR");
  assertPeriods(hotel.periods, [
    ["2026-04-20", "2026-04-30", ["E3", "E5"]],
    ["2026-05-01", "2026-05-22", ["F3", "F5"]],
    ["2026-05-23", "2026-06-22", ["G3", "G5"]],
    ["2026-06-23", "2026-07-13", ["H3", "H5"]],
    ["2026-07-14", "2026-08-22", ["I3", "I5"]],
    ["2026-08-23", "2026-09-13", ["J3", "J5"]],
    ["2026-09-14", "2026-09-30", ["K3", "K5"]],
    ["2026-10-01", "2026-10-16", ["L3", "L5"]],
    ["2026-10-17", "2026-10-31", ["M3", "M5"]],
  ]);
  assert.deepEqual(hotel.rooms.map(r => r.name), [
    "STANDARD ROOM LAND VIEW", "STANDARD ROOM SEA VIEW", "FAMILY DUBLEX ROOM LAND VIEW",
    "FAMILY ROOM SEA VIEW", "JACUZZI DELUXE SIDE SEA VIEW",
  ]);
  const std = hotel.rooms[0]!;
  // C11 = 1,5 is a multiplier, never a period.
  assert.ok(std.periods.every(p => /^\d{4}-\d{2}-\d{2}$/.test(p.from)));
  assertCellPrice(file, hotel, std.periods[0]!, "E9"); // Per Person in Double
  assertCellPrice(file, hotel, std.periods[0]!, "E10"); // Double Room
  assertCellPrice(file, hotel, std.periods[0]!, "E11"); // Single Room
  assertCellPrice(file, hotel, std.periods[0]!, "E12"); // Triple Room
  assertCellPrice(file, hotel, std.periods[0]!, "E14"); // 1 Adult + 1 Child
  assertCellPrice(file, hotel, std.periods[0]!, "E17"); // 2 Adults + 1 Child
  assert.equal(Object.values(std.periods[0]!.prices).find(p => p.cell === "E10")!.amount, 160);
  assert.deepEqual(std.periods.map(p => p.release_days), [3, 5, 5, 7, 7, 7, 5, 5, 3]);
  assert.deepEqual(std.periods.map(p => p.min_stay), [4, 4, 4, 4, 4, 4, 4, 4, 4]);
  // B8 "Max 2+2 or 3+1" -> at most 3 adults and 2 children. B34 "3+1 or 4 Adults".
  assert.match(lower(std.max_text ?? ""), /max 2\+2 or 3\+1/);
  assert.deepEqual(std.capacity, { adults: 3, children: 2, infants: 0 });
  assert.deepEqual(hotel.rooms[2]!.capacity, { adults: 4, children: 1, infants: 0 });
  assertAllPricesSourced(file, hotel);
  // B62: Middle East, North Africa, Far East, Australia, Americas; Iran / Israel excluded.
  const markets = JSON.stringify(hotel.markets);
  assert.match(markets, /RAN/);
  assert.match(markets, /SRA/);
  assert.ok(hotel.promotions.some(p => /28\.02/.test(p.text)));
});

test("S1-376 serenity: 14 periods, no currency / min stay in the contract, KONTENJAN is a question", () => {
  const file = "serenity-queen-2026.xlsx";
  const hotel = one(read(file), "serenity");
  assert.match(hotel.name.toUpperCase(), /^SERENITY QUEEN HOTEL/);
  assert.match(fold(hotel.concept), /uai|ultra all inclusive/);
  assertPeriods(hotel.periods, [
    ["2026-03-17", "2026-03-31", ["C3", "C4"]],
    ["2026-04-01", "2026-04-15", ["D3", "D4"]],
    ["2026-04-16", "2026-04-30", ["E3", "E4"]],
    ["2026-05-01", "2026-05-15", ["F3", "F4"]],
    ["2026-05-16", "2026-05-25", ["G3", "G4"]],
    ["2026-05-26", "2026-06-09", ["H3", "H4"]],
    ["2026-06-10", "2026-06-22", ["I3", "I4"]],
    ["2026-06-23", "2026-07-07", ["J3", "J4"]],
    ["2026-07-08", "2026-08-31", ["K3", "K4"]],
    ["2026-09-01", "2026-09-15", ["L3", "L4"]],
    ["2026-09-16", "2026-09-30", ["M3", "M4"]],
    ["2026-10-01", "2026-10-15", ["N3", "N4"]],
    ["2026-10-16", "2026-10-31", ["O3", "O4"]],
    ["2026-11-01", "2026-11-15", ["P3", "P4"]],
  ]);
  assert.deepEqual(hotel.rooms.map(r => r.name.replace(/\s*\((P\.P\.?|Unit)\)\s*$/i, "").trim()), [
    "Deluxe Room", "Deluxe Garden Room", "Deluxe Sea View Room",
  ]);
  const room = hotel.rooms[0]!;
  assertCellPrice(file, hotel, room.periods[0]!, "C7"); // (P.P)
  assertCellPrice(file, hotel, room.periods[0]!, "C8"); // Double
  assertCellPrice(file, hotel, room.periods[0]!, "C9"); // Single
  assertCellPrice(file, hotel, room.periods[0]!, "C10"); // Triple
  assertCellPrice(file, hotel, room.periods[1]!, "D8");
  assert.deepEqual(room.periods.map(p => p.release_days), [1, 1, 2, 3, 3, 5, 5, 7, 7, 7, 5, 3, 2, 1]);
  // No min-stay row and no currency cell exist in this file: not_in_contract, no default.
  assert.ok(hotel.not_in_contract.includes("min_stay"), JSON.stringify(hotel.not_in_contract));
  assert.ok(hotel.not_in_contract.includes("currency"), JSON.stringify(hotel.not_in_contract));
  assert.ok(hotel.not_in_contract.includes("payment_terms"), JSON.stringify(hotel.not_in_contract));
  // KONTENJAN numbers sit in O6/O15/O28 with no period -> ask, never an allotment.
  for (const cell of ["O6", "O15", "O28"]) {
    assert.equal(sheetCell(file, hotel.sheet, cell) !== "", true, `${cell} fixture`);
    assert.ok(hotel.questions.some(q => q.cell === cell), `no question for ${cell}`);
  }
  assert.equal(room.periods[0]!.allotment, null);
  assert.equal(hotel.promotions.filter(p => /EB\d/.test(p.text)).length, 3);
  assert.match(JSON.stringify(hotel.markets).toUpperCase(), /POLONYA/);
  assertAllPricesSourced(file, hotel);
});

test("S1-376 sejour: 6 periods with extra ranges, placeholders are questions not prices", () => {
  const file = "sejour-xanadu-w2122-sample.xlsx";
  const hotel = one(read(file), "sejour");
  assert.equal(hotel.sheet, "EURO");
  assert.match(hotel.name.toUpperCase(), /^XANADU RESORT HOTEL/);
  assert.match(hotel.region.toUpperCase(), /BELEK/);
  assert.match(fold(hotel.concept), /ultra all inclusive/);
  assert.equal(hotel.currency, "EUR");
  assertPeriods(hotel.periods, [
    ["2021-11-01", "2021-11-19", ["C15", "D15"]],
    ["2021-11-20", "2021-12-24", ["E15", "F15"]],
    ["2021-12-25", "2022-01-02", ["G15", "H15"]],
    ["2022-01-03", "2022-01-09", ["I15", "J15"]],
    ["2022-01-10", "2022-02-10", ["K15", "L15"]],
    ["2022-02-11", "2022-02-28", ["M15", "N15"]],
  ]);
  assert.deepEqual(hotel.periods[0]!.extra_ranges.map(r => [r.from, r.to]), [["2022-03-16", "2022-04-07"]]);
  assert.deepEqual(hotel.periods[1]!.extra_ranges.map(r => [r.from, r.to]), [["2022-03-01", "2022-03-15"]]);
  assert.equal(hotel.rooms.length, 5);
  assert.deepEqual(hotel.rooms.map(r => r.name.split(/\s+/).slice(0, 3).join(" ").toUpperCase()), [
    "MAIN BUILDING STANDARD", "MAIN BUILDING STANDARD", "MAINBUILDING JUNIOR SUITE",
    "MAINBUILDING JUNIOR SUITE", "MAINBULDING FAMILY ROOM",
  ]);
  const room = hotel.rooms[0]!;
  assert.equal(room.periods[0]!.allotment?.amount, 10);
  assertCellPrice(file, hotel, room.periods[0]!, "C19"); // IN DBL PP
  assertCellPrice(file, hotel, room.periods[0]!, "C20"); // DOUBLE
  assertCellPrice(file, hotel, room.periods[0]!, "C21"); // SINGLE
  assertCellPrice(file, hotel, room.periods[0]!, "C22"); // DOUBLE + EXTRA BED
  assertCellPrice(file, hotel, room.periods[0]!, "C26"); // DOUBLE + 1 chd
  // Period E (K/L) holds 2000 / 1000 placeholders; B127 says the hotel is closed 10.01-10.02.
  const periodE = room.periods[4]!;
  assert.ok(Object.values(periodE.prices).every(p => p.amount !== 2000 && p.amount !== 1000), "placeholder loaded as a price");
  assert.deepEqual(room.periods.map(p => p.release_days), [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(room.periods.map(p => p.min_stay), [3, 3, 3, 3, 3, 3]);
  assert.ok(hotel.promotions.some(p => /Early Booking/i.test(p.text)));
  assertAllPricesSourced(file, hotel);
});

test("S1-377 nothing invented: EB is missing on the Rixos files, not defaulted", () => {
  for (const file of ["rixos-premium-belek-s26.xlsx", "rixos-sungate-s26.xlsx"]) {
    const hotel = one(read(file), file);
    assert.ok(hotel.not_in_contract.includes("early_booking"), `${file}: ${JSON.stringify(hotel.not_in_contract)}`);
    assert.ok(hotel.questions.some(q => /EB|EARLY|ERKEN/i.test(`${q.code} ${q.message}`)), `${file}: no EB question`);
    assert.equal(hotel.promotions.filter(p => /early booking|erken rezervasyon/i.test(p.text)).length, 0, file);
  }
});

test("S1-374 capacity: rooms that accept children get the child capacity from the contract", () => {
  const file = "sejour-xanadu-w2122-sample.xlsx";
  const hotel = one(read(file), file);
  // C17 "Maximum accomodation in room is 2 Adult + 1 CHD, 3 Adult..."
  assert.deepEqual(hotel.rooms[0]!.capacity, { adults: 3, children: 1, infants: 0 });
  assert.equal(hotel.rooms[0]!.max_text, sheetCell(file, hotel.sheet, "C17"));
});

test("S1-377g the legacy SEJOUR reference (PENINSULA) takes the same reader and the same gate as sejour-xanadu", () => {
  const legacy = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "server", "fixtures", "SEJOUR - SEJOUR KONTRAT EXCELI ORNEK FORMAT PENINSULA.xlsx"));
  assert.equal(isSejourLayout(legacy), true, "the reference workbook is the SEJOUR family");
  for (const [file, buf] of [["PENINSULA", legacy], ["sejour-xanadu", readFileSync(join(DIR, "sejour-xanadu-w2122-sample.xlsx"))]] as const) {
    const contract = readContract(buf);
    assert.ok(contract.hotels.length >= 1, `${file}: no hotel`);
    for (const hotel of contract.hotels) {
      for (const q of hotel.questions) {
        assert.ok(q.id, `${file}: question without id`);
        assert.ok(q.answerType, `${file}: question without answerType`);
        assert.ok(q.hotel, `${file}: question without hotel`);
      }
      for (const u of hotel.unread) assert.ok(u.id && u.text !== undefined, `${file}: unread without id`);
      for (const room of hotel.rooms)
        for (const p of room.periods)
          for (const price of Object.values(p.prices)) assert.equal(typeof price.amount, "number", `${file}: price without amount`);
    }
  }
});

test("S1-377h a room with only a SGL line writes no night and asks MISSING_DOUBLE_PRICE", () => {
  const file: ContractFile = { hotels: [{ name: "Test Hotel", region: "", concept: "", currency: "EUR", market: "", sheet: "S",
    periods: [{ from: "2027-01-01", to: "2027-01-02", header_cells: [], extra_ranges: [] }],
    rooms: [{ name: "Single Only", raw_name: "Single Only", source: { sheet: "S", cell: "B7" }, count: null, area_m2: null,
      max_text: null, capacity: null, sales_status: "open",
      periods: [{ from: "2027-01-01", to: "2027-01-02", header_cells: [], extra_ranges: [], release_days: null, min_stay: null,
        allotment: null, status: "open", prices: { "SGL:C": { sheet: "S", cell: "C8", amount: 50 } } }] }],
    promotions: [], markets: { included: [], excluded: [] }, payment_terms: [], cancellation_terms: [], no_show: [],
    not_in_contract: [], unread: [], questions: [] }], skipped: [], warnings: [] };
  const grid = contractToGrid(file);
  const room = (grid.hotels[0]?.rooms ?? []).find(r => r.name === "Single Only");
  assert.ok(room, "the room is kept so it can be answered");
  assert.equal(room!.periods.length, 0, "a room with no two-adult price writes no night");
  const q = (grid.hotels[0]?.questions ?? []).find(x => x.code === "MISSING_DOUBLE_PRICE");
  assert.ok(q, "the missing double price is asked, not invented");
  assert.equal(q!.cell, "B7", "the question names the room header");
  // The question belongs to the adapter's result: the reader's own list is never edited, so a
  // second preview of the same file asks once and the preview's open count stays stable.
  assert.equal(file.hotels[0]!.questions.length, 0, "contractToGrid does not push into the reader's hotel");
  const again = contractToGrid(file);
  assert.equal((again.hotels[0]?.questions ?? []).filter(x => x.code === "MISSING_DOUBLE_PRICE").length, 1);
});

const roomFile = (prices: Record<string, number>): ContractFile => ({ hotels: [{ name: "Test Hotel", region: "", concept: "", currency: "EUR", market: "", sheet: "S",
  periods: [{ from: "2027-01-01", to: "2027-01-02", header_cells: [], extra_ranges: [] }],
  rooms: [{ name: "Only Room", raw_name: "Only Room", source: { sheet: "S", cell: "B7" }, count: null, area_m2: null,
    max_text: null, capacity: null, sales_status: "open",
    periods: [{ from: "2027-01-01", to: "2027-01-02", header_cells: [], extra_ranges: [], release_days: null, min_stay: null,
      allotment: { sheet: "S", cell: "C9", amount: 2 }, status: "open",
      prices: Object.fromEntries(Object.entries(prices).map(([k, amount]) => [`${k}:C`, { sheet: "S", cell: "C8", amount }])) }] }],
  promotions: [], markets: { included: [], excluded: [] }, payment_terms: [], cancellation_terms: [], no_show: [],
  not_in_contract: [], unread: [], questions: [] }], skipped: [], warnings: [] });

test("S1-377j a three-adult line is not a two-adult price", () => {
  const grid = contractToGrid(roomFile({ "TRIPLE ROOM": 216 }));
  const room = (grid.hotels[0]?.rooms ?? []).find(r => r.name === "Only Room");
  assert.ok(room, "the room is kept so it can be answered");
  assert.equal(room!.periods.length, 0, "a TRIPLE ROOM line is not the double price");
  assert.ok((grid.hotels[0]?.questions ?? []).some(q => q.code === "MISSING_DOUBLE_PRICE"));
});

test("S1-377k a unit rate is the unit's own price and still prices its minimum occupancy", () => {
  const grid = contractToGrid(roomFile({ "PER PERSON IN UNITE RATE": 208.05, "3 ADULTS MINIMUM UNITE PRICES": 420 }));
  const room = (grid.hotels[0]?.rooms ?? []).find(r => r.name === "Only Room");
  assert.ok(room, "a unit-rate row is a price, not an invented one");
  assert.equal(room!.periods[0]!.prices.dbl, 420, "the unit's own rate is the base price");
  assert.equal(room!.periods[0]!.prices.pax3, 420, "the unit's minimum occupancy sells at the same rate");
  assert.equal(room!.periods[0]!.prices.pp_unit, 208.05, "a per-person-in-unit cell is kept as written");
});

test("S1-377i the serenity (P.P) header line is per person: Deluxe night = 2 × the cell, the Garden unit is not doubled", () => {
  const contract = read("serenity-queen-2026.xlsx");
  const grid = contractToGrid(contract);
  const hotel = grid.hotels[0]!;
  const deluxe = hotel.rooms.find(r => /Deluxe Room/i.test(r.name))!;
  const garden = hotel.rooms.find(r => /Garden/i.test(r.name))!;
  // C7 = 73 per person, C8 = 146 double; C16/C17 = 208.05 unit price for both.
  assert.equal(deluxe.periods[0]!.prices.dbl, 146);
  assert.equal(garden.periods[0]!.prices.dbl, 208.05);
});

test("S1-379 every question carries the answer type the resolve route validates", () => {
  const codes = new Map<string, string>();
  for (const file of ["rixos-premium-belek-s26.xlsx", "rixos-sungate-s26.xlsx", "granada-okurcalar-s26-middle-east.xlsx", "serenity-queen-2026.xlsx", "sejour-xanadu-w2122-sample.xlsx"]) {
    for (const q of read(file).hotels.flatMap(h => h.questions)) {
      assert.equal(q.answerType, questionAnswerType(q.code), `${file}: ${q.code}`);
      codes.set(q.code, q.answerType);
    }
  }
  // The reader's own codes must not fall through to "choice" with no choices.
  for (const code of ["PLACEHOLDER_PRICE", "ALLOTMENT_WITHOUT_PERIOD", "CLOSED_DAYS", "EARLY_BOOKING_MISSING", "MISSING_DOUBLE_PRICE"]) {
    assert.notEqual(questionAnswerType(code), "choice", code);
  }
});

test("S1-379b a number answer is a plain unsigned amount, never a negative or a formula", () => {
  for (const bad of ["-5", "-0.01", "+5", "", "1e3", "12.3.4", "about 5"]) {
    assert.equal(validAnswerValue("number", bad), false, bad);
  }
  for (const good of ["0", "1", "160", "160.00", "160,50"]) {
    assert.equal(validAnswerValue("number", good), true, good);
  }
  assert.equal(validAnswerValue("currency", "TRY"), true);
  assert.equal(validAnswerValue("date_range", "2027-01-01..2027-01-09"), true);
});

test("S1-376 the combination table preserves every parsed price and its workbook cell", () => {
  const cases: [string, number][] = [
    ["granada-okurcalar-s26-middle-east.xlsx", 333],
    ["rixos-premium-belek-s26.xlsx", 528], // 208 covered cells were invisible cached formulas, not contract prices.
    ["rixos-sungate-s26.xlsx", 1792],
    ["sejour-xanadu-w2122-sample.xlsx", 343],
    ["serenity-queen-2026.xlsx", 434],
  ];
  for (const [file, count] of cases) {
    const contract = read(file);
    const expected = contract.hotels.flatMap(hotel => hotel.rooms.flatMap(room => room.periods.flatMap(period =>
      Object.values(period.prices).flatMap(price => [period, ...period.extra_ranges].map(range =>
        [price.sheet, price.cell, price.amount.toFixed(2), range.from, range.to].join("|")))))).sort();
    const rendered = contractToGrid(contract).hotels.flatMap(hotel => hotel.rooms.flatMap(room =>
      (room.priceCells ?? []).map(price => [price.source.sheet, price.source.cell, price.amount, price.from, price.to].join("|")))).sort();
    assert.equal(rendered.length, count, file);
    assert.deepEqual(rendered, expected, file);
  }
});

test("S1-378 other room types retain the explicit Excel combination, never an invented double", () => {
  const cases = [
    { file: "rixos-sungate-s26.xlsx", room: "GRAND KING SUITE", expected: [[4, [], 689], [5, [], 754], [6, [], 819], [2, [], null]] },
    { file: "rixos-premium-belek-s26.xlsx", room: "LEGENDARY POOL SUITE SWIM-UP", expected: [[2, [], 735], [3, [], 840], [4, [], 945]] },
    { file: "serenity-queen-2026.xlsx", room: "Deluxe Garden Room (Unit)", expected: [[1, [7], 208.05], [2, [7], 208.05], [4, [], 259.15]] },
  ] as const;
  for (const item of cases) {
    const hotel = contractToGrid(read(item.file)).hotels[0]!;
    const room = planHotel(hotel).rooms.find(r => r.name === item.room);
    assert.ok(room, `${item.file}: ${item.room} is not discarded by a double-only requirement`);
    for (const [adults, ages, expected] of item.expected)
      assert.equal(priceForOccupancy(room.occupancy[0], adults, [...ages]), expected, `${item.room}: ${adults}/${ages}`);
  }
});

test("S1-378 Sejour's exact two-adult source row wins over the generic room amount", () => {
  const contract = read("sejour-xanadu-w2122-sample.xlsx");
  const h = contractToGrid(contract).hotels[0]!;
  const family = planHotel(h).rooms.find(r => r.name === "MAINBULDING FAMILY ROOM (1 BATHROOM)")!;
  assert.ok(family.priceCells?.some(p => p.source.cell === "C69" && p.amount === "300.00"), "the generic value is still visible with its own source");
  assert.ok(family.priceCells?.some(p => p.source.cell === "C70" && p.amount === "600.00"), "the exact adult row is still visible with its own source");
  assert.equal(priceForOccupancy(family.occupancy[0], 2, []), 600);
  assert.equal(family.prices[0], "600.00", "nightly base agrees with the exact adult row");
});

test("S1-374 Rixos capacity comes from the workbook's explicit combination rule, with its source", () => {
  for (const [file, roomName, ruleCell, expected] of [
    ["rixos-premium-belek-s26.xlsx", "DELUXE ROOM GARDEN VIEW", "B96", { adults: 3, children: 2, infants: 1 }],
    ["rixos-sungate-s26.xlsx", "GRAND KING SUITE", "A176", { adults: 6, children: 2, infants: 1 }],
  ] as const) {
    const contract = read(file);
    const room = contractToGrid(contract).hotels[0]!.rooms.find(r => r.name === roomName)!;
    assert.deepEqual(room.capacity, expected);
    assert.equal(room.header?.capacityEvidence?.rule.cell, ruleCell);
    assert.ok(room.header?.capacityEvidence?.priceCells.length);
    // Removing the contractual authority is not equivalent to setting a guessed capacity.
    const unverified = structuredClone(contract);
    delete unverified.hotels[0]!.listedCombinationsSetCapacity;
    assert.equal(contractToGrid(unverified).hotels[0]!.rooms.find(r => r.name === roomName)!.capacity, null);
  }
  const superior = contractToGrid(read("rixos-premium-belek-s26.xlsx")).hotels[0]!.rooms.find(r => r.name === "SUPERIOR SUITE");
  assert.equal(superior?.capacity, null, "the unclear up-to-pax + child unit remains unresolved");
});

test("S1-376 Serenity periodless stock questions retain their exact room and cells", () => {
  const file = "serenity-queen-2026.xlsx";
  const hotel = read(file).hotels[0]!;
  const questions = hotel.questions.filter(q => q.code === "ALLOTMENT_WITHOUT_PERIOD");
  assert.deepEqual(questions.map(q => [q.cell, q.room, sheetCell(file, hotel.sheet, q.cell)]), [
    ["O6", "Deluxe Room (P.P)", "20"],
    ["O15", "Deluxe Garden Room (Unit)", "3"],
    ["O28", "Deluxe Sea View Room (P.P.)", "15"],
  ]);
  assert.deepEqual(hotel.rooms.map(r => r.source.cell), ["B7", "B16", "B29"], "room source names the occupied cell");
  for (const room of hotel.rooms) assert.ok(room.periods.every(p => p.allotment === null), "unassigned stock has never been guessed");
});

test("S1-378 Serenity Sea View reads the worksheet's literal 02-99 / 11-99 age notation", () => {
  const hotel = contractToGrid(read("serenity-queen-2026.xlsx")).hotels[0]!;
  const room = planHotel(hotel).rooms.find(r => r.name === "Deluxe Sea View Room (P.P.)")!;
  const prices = room.occupancy[0];
  assert.equal(priceForOccupancy(prices, 1, [1, 7]), 124.5, "C34: one child in the 00–02.99 band");
  assert.equal(priceForOccupancy(prices, 1, [7, 11]), 166, "C35: both children in the 03–11.99 band");
  assert.equal(priceForOccupancy(prices, 1, [7, 12]), null, "12 is outside the 11.99 age band");
});

test("Serenity periodless stock follows the resolved dates and retains the workbook quantity for each room", () => {
  const contract = read("serenity-queen-2026.xlsx");
  const grid = contractToGrid(contract).hotels[0]!;
  const picks = (grid.questions ?? []).filter(q => q.code === "ALLOTMENT_WITHOUT_PERIOD").map(q => ({
    roomSource: q.roomSource!, quantity: q.allotment!, from: "2026-03-17", to: "2026-03-31",
  }));
  assert.deepEqual(picks.map(q => q.quantity), [20, 3, 15]);
  const plan = planHotel(grid, new Map(), picks);
  assert.ok(plan.errors.every(e => e.code !== "INVALID_ALLOTMENT_RANGE"));
  assert.deepEqual(plan.rooms.map((r, i) => [r.allotments[r.dates.indexOf("2026-03-17")], r.allotments[r.dates.indexOf("2026-04-01")]]),
    [[20, 0], [3, 0], [15, 0]]);
  const wrong = planHotel(grid, new Map(), [{ ...picks[0]!, from: "2026-02-30", to: "2026-03-17" }]);
  assert.ok(wrong.errors.some(e => e.code === "INVALID_ALLOTMENT_RANGE"));
  assert.ok(wrong.rooms[0]!.allotments.every(v => v === 0));
});

test("S1-376 each reference format reads a new hotel name without changing its room, price or period rows", () => {
  const files = ["granada-okurcalar-s26-middle-east.xlsx", "rixos-premium-belek-s26.xlsx",
    "rixos-sungate-s26.xlsx", "sejour-xanadu-w2122-sample.xlsx", "serenity-queen-2026.xlsx"];
  for (const [index, file] of files.entries()) {
    const bytes = readFileSync(join(DIR, file));
    const before = contractToGrid(readContract(bytes)).hotels[0]!;
    const old = before.name.replace(/&/g, "&amp;");
    const desired = `Yeni Deneme Oteli ${index + 1}`;
    let seen = false;
    const members = [...entries(bytes)].map(([path, payload]) => {
      const fileName = Buffer.from(path), raw = payload.toString();
      const edited = raw.replaceAll(old, desired);
      if (edited !== raw) seen = true;
      const data = Buffer.from(edited), record = Buffer.alloc(30);
      record.writeUInt32LE(0x04034b50, 0); record.writeUInt16LE(20, 4);
      record.writeUInt32LE(data.length, 18); record.writeUInt32LE(data.length, 22);
      record.writeUInt16LE(fileName.length, 26);
      return Buffer.concat([record, fileName, data]);
    });
    assert.ok(seen, `${file}: replaced only workbook hotel-name text`);
    const after = contractToGrid(readContract(Buffer.concat(members))).hotels[0]!;
    assert.equal(after.name, desired, file);
    assert.deepEqual(after.rooms, before.rooms, `${file}: rooms, capacity, prices and periods unchanged`);
    assert.deepEqual(after.questions?.map(q => [q.sheet, q.cell, q.code, q.allotment]),
      before.questions?.map(q => [q.sheet, q.cell, q.code, q.allotment]), `${file}: the same unresolved cells still need answers`);
  }
});
