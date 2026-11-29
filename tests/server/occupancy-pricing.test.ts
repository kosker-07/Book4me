import test from "node:test";
import assert from "node:assert/strict";
import { parseOccupancyKey, priceForOccupancy, combinationPrices } from "../../server/occupancy-pricing";
import { priceCandidate } from "../../server/pricing";

const crystal = { pp_dbl: 60, dbl: 120, sgl: 90, dbl_exb: 162, child_1_adl_1_chd_2_11_99: 90, child_1_adl_2_chd_2_11_99: 120, child_2_adl_1_chd_2_11_99: 120, child_2_adl_2_chd_2_11_99: 150 };

test("O1 occupancy keys from real price lists parse to adults, children and age ranges", () => {
  assert.deepEqual(parseOccupancyKey("child_2_adl_1_chd_2_11_99"), { adults: 2, children: 1, ranges: [[2, 11.99]] });
  assert.deepEqual(parseOccupancyKey("child_3ad_1_chd_00_11_99"), { adults: 3, children: 1, ranges: [[0, 11.99]] });
  assert.deepEqual(parseOccupancyKey("child_2_ad_3_chd_00_11_99_00_11_99_00_01_99"), { adults: 2, children: 3, ranges: [[0, 11.99], [0, 11.99], [0, 1.99]] });
  assert.deepEqual(parseOccupancyKey("pax3"), { adults: 3, children: 0, ranges: [] });
  for (const k of ["room", "pp_dbl", "child_x", "child_2_adl_2_chd_2_11", "child_0_adl_1_chd_2_11_99"]) assert.equal(parseOccupancyKey(k), null, k);
});

test("O2 a room is priced only for an occupancy the contract prices; never a guess from the double price", () => {
  assert.deepEqual([priceForOccupancy(crystal, 2, []), priceForOccupancy(crystal, 1, []), priceForOccupancy(crystal, 3, [])], [120, 90, 162]);
  assert.deepEqual([priceForOccupancy(crystal, 2, [5]), priceForOccupancy(crystal, 1, [5]), priceForOccupancy(crystal, 2, [5, 8])], [120, 90, 150]);
  assert.equal(priceForOccupancy(crystal, 2, [1]), null, "infant below the contract's child range");
  assert.equal(priceForOccupancy(crystal, 2, [12]), null, "12 is not a child in a 2-11.99 range");
  assert.equal(priceForOccupancy(crystal, 4, []), null);
  assert.equal(priceForOccupancy({ pp_dbl: 61.5 }, 2, []), 123);
  assert.equal(priceForOccupancy({ dbl: 0 }, 2, []), null, "zero is not a price");
  const multi = { child_2_ad_3_chd_00_11_99_00_11_99_00_01_99: 700 };
  assert.equal(priceForOccupancy(multi, 2, [1, 5, 9]), 700);
  assert.equal(priceForOccupancy(multi, 2, [5, 6, 9]), null, "one of the three must be an infant");
  assert.equal(priceForOccupancy(null, 2, []), null);
});

test("S1-214 each hotel's own age bands price the child; band limits are inclusive", () => {
  const hotelA = { dbl: 100, child_2_adl_1_chd_2_11_99: 100 };
  const hotelB = { dbl: 100, child_2_adl_1_chd_00_05_99: 130, child_2_adl_1_chd_06_11_99: 170 };
  assert.equal(priceForOccupancy(hotelA, 2, [5]), 100);
  assert.equal(priceForOccupancy(hotelB, 2, [5]), 130, "same age, other hotel's band: other price");
  assert.equal(priceForOccupancy(hotelB, 2, [6]), 170);
  assert.equal(priceForOccupancy(hotelA, 2, [2]), 100, "band minimum is inclusive");
  assert.equal(priceForOccupancy(hotelA, 2, [11]), 100, "band 11.99 upper edge is inclusive");
  assert.equal(priceForOccupancy(hotelB, 2, [0]), 130);
  assert.equal(priceForOccupancy(hotelB, 2, [11]), 170);
  assert.equal(priceForOccupancy(hotelA, 2, [1]), null, "below hotel A's band: not sold, not adult-priced");
  assert.equal(priceForOccupancy(hotelA, 2, [12]), null);
  assert.equal(priceForOccupancy(hotelB, 2, [12]), null, "outside both of hotel B's bands");
});

test("O3 per-room nets: the night's sell price covers all rooms and is not multiplied again", () => {
  const base: any = { ratePlanId: "p", hotelId: "h", roomId: "r", board: "BB", currency: "EUR", markup: { type: "percent", value: "10" }, platformFeePercent: "0" };
  const o = { adults: 3, children: 0, childAges: [] };
  const byRoom = priceCandidate({ ...base, nights: [{ date: "2027-01-01", netPrice: "120", roomNetPrices: ["120", "90"] }, { date: "2027-01-02", netPrice: "120", roomNetPrices: ["120", "90"] }] }, o, "a", "b", 2, new Map());
  assert.deepEqual(byRoom.nightSellMinor, [23100, 23100]);
  assert.equal(byRoom.totalMinor, 46200);
  const classic = priceCandidate({ ...base, nights: [{ date: "2027-01-01", netPrice: "120" }] }, o, "a", "b", 2, new Map());
  assert.equal(classic.totalMinor, 26400, "classic plans still multiply by rooms");
});

test("O4 combination prices: base × coefficient in minor units, half-up, unknown keys listed", () => {
  const r = combinationPrices(1999, { dbl: 1, sgl: 0.5, pax3: 1.5 }, 2);
  assert.deepEqual(r.prices, { dbl: 19.99, sgl: 10, pax3: 29.99 }, "999.5 and 2998.5 minor round half-up");
  assert.deepEqual(r.unknown, []);
  const bad = combinationPrices(1999, { dbl: 1, room: 2, pp_dbl: 3 }, 2);
  assert.deepEqual(bad.unknown, ["room", "pp_dbl"], "labels the pricing table cannot express are refused");
  assert.deepEqual(bad.prices, { dbl: 19.99 }, "valid keys still priced");
});

test("O5 combination prices follow the currency's own digits", () => {
  // JPY has 0 decimals: ¥1999 × 0.5 = ¥999.5 → ¥1000, never 10.00.
  assert.deepEqual(combinationPrices(1999, { dbl: 1, sgl: 0.5 }, 0).prices, { dbl: 1999, sgl: 1000 });
  // KWD has 3 decimals: 1.999 × 1.5 = 2.9985 → 2.999.
  assert.deepEqual(combinationPrices(1999, { dbl: 1, pax3: 1.5 }, 3).prices, { dbl: 1.999, pax3: 2.999 });
});

// S1-378: a real list names its rows ("Double Room", "2 Adults + 1 Child ( 00-12,99 )"), and the stored
// table keeps those words. Those rows must price the guest combination; the double price is not a fallback.
const granadaLand = {
  dbl: 160, double_room: 160, single_room: 120, triple_room: 216,
  "1_adult_1_child_00_12_99": 120, "1_adult_2_children_00_12_99_00_2_99": 160,
  "2_adults_1_child_00_12_99": 160, "2_adults_2_children_00_12_99_00_2_99": 200, "2_adults_2_children_00_12_99_03_12_99": 210,
  "3_adults_1_child_0_12_99": 216, "4_adults": 304,
};

test("S1-378a labelled occupancy rows price the guest combination, not the double price", () => {
  assert.equal(priceForOccupancy(granadaLand, 2, []), 160);
  assert.equal(priceForOccupancy(granadaLand, 1, []), 120, "single_room");
  assert.equal(priceForOccupancy(granadaLand, 3, []), 216, "triple_room");
  assert.equal(priceForOccupancy(granadaLand, 4, []), 304, "4_adults");
  assert.equal(priceForOccupancy(granadaLand, 2, [6]), 160);
  assert.equal(priceForOccupancy(granadaLand, 1, [6]), 120);
  assert.equal(priceForOccupancy(granadaLand, 3, [6]), 216);
});

test("S1-378b a combination the list does not price is not sold, and the age bands still apply", () => {
  assert.equal(priceForOccupancy(granadaLand, 2, [6, 10]), 210, "00-12,99 + 03-12,99 fits 6 + 10");
  assert.equal(priceForOccupancy(granadaLand, 2, [1, 6]), 200, "the youngest child takes the infant band");
  assert.equal(priceForOccupancy(granadaLand, 2, [3, 6]), 210, "both children sit in 03-12,99");
  assert.equal(priceForOccupancy(granadaLand, 2, [6, 13]), null, "13 is an adult, not a child");
  assert.equal(priceForOccupancy(granadaLand, 5, []), null);
});

test("S1-378c a label cut to the 24-character slug still answers whole-year ages", () => {
  const cut = { "2_adults_1_child_00_12_9": 160 };
  assert.equal(priceForOccupancy(cut, 2, [9]), 160);
  assert.equal(priceForOccupancy({ "3_adults_1_child_0_12": 216 }, 3, [9]), null, "a label cut before its last range end is not a price");
  assert.equal(priceForOccupancy(cut, 2, [13]), null, "13 is an adult, not a child");
});
