import test from "node:test";
import assert from "node:assert/strict";
import { detectPriceAnomalies } from "../../server/contract-import/price-review";
import type { ContractPriceCell } from "../../server/contract-import/grid-reader";
import type { HotelPlan } from "../../server/contract-import/plan";
const cell = (amount: number, id: string, label = "DOUBLE"): ContractPriceCell => ({
  amount: amount.toFixed(2), from: "2027-04-01", to: "2027-04-03", currency: "EUR", combination: { label }, source: { sheet: "Rates", cell: id },
});
const plan = (...rooms: Array<[string, ContractPriceCell]>): HotelPlan =>
  ({ name: "Test", currency: "EUR", concept: "AI", rooms: rooms.map(([name, price]) => ({ name, priceCells: [price] })) } as HotelPlan);
test("S1.41 peer reference detects an isolated low amount, not the ordinary peers", () => {
  const a = detectPriceAnomalies([plan(["STANDARD ROOM",cell(200,"B7")],["STANDARD ROOM GARDEN VIEW",cell(990,"B10")],["STANDARD ROOM POOL VIEW",cell(1000,"B13")],["STANDARD ROOM SEA VIEW",cell(1010,"B16")])]);
  assert.deepEqual(a.map(x=>[x.room,x.reference,x.deviationPercent,x.price.source.cell]), [["STANDARD ROOM",1000,-80,"B7"]]);
});
test("S1.41 different combination, thin or dispersed peer groups do not invent a reference", () => {
  const sample = plan(["STANDARD ROOM",cell(200,"B7","SINGLE")],["STANDARD ROOM GARDEN VIEW",cell(990,"B10")],["STANDARD ROOM POOL VIEW",cell(1000,"B13")],["STANDARD ROOM SEA VIEW",cell(1010,"B16")]);
  assert.deepEqual(detectPriceAnomalies([sample]), []);
  assert.deepEqual(detectPriceAnomalies([plan(["STANDARD ROOM",cell(200,"B7")],["STANDARD ROOM GARDEN VIEW",cell(510,"B10")],["STANDARD ROOM POOL VIEW",cell(1000,"B13")],["STANDARD ROOM SEA VIEW",cell(1010,"B16")])]), []);
});
test("S1.41 room categories, unrecognized names and room qualifiers do not create peer references", () => {
  const peers = [
    ["STANDARD ROOM GARDEN VIEW",cell(990,"B10")],
    ["STANDARD ROOM POOL VIEW",cell(1000,"B13")],
    ["STANDARD ROOM SEA VIEW",cell(1010,"B16")],
  ] as Array<[string, ContractPriceCell]>;
  for (const name of ["JUNIOR SUITE", "DELUXE ROOM", "FAMILY ROOM", "STANDARD ROOM SWIM UP", "GARDEN ROOM"]) {
    assert.deepEqual(detectPriceAnomalies([plan([name,cell(200,"B7")], ...peers)]), [], name);
  }
  assert.deepEqual(detectPriceAnomalies([plan(["JUNIOR SUITE GARDEN VIEW",cell(1250,"B7")],
    ["JUNIOR SUITE SEA VIEW",cell(1270,"B8")], ...peers)]), []);
});
test("S1.41 peer prices stay within the same hotel, period, currency and rate basis", () => {
  const low = plan(["STANDARD ROOM",cell(200,"B7")]);
  const peers = plan(["STANDARD ROOM GARDEN VIEW",cell(990,"B10")],["STANDARD ROOM POOL VIEW",cell(1000,"B13")],
    ["STANDARD ROOM SEA VIEW",cell(1010,"B16")]);
  assert.deepEqual(detectPriceAnomalies([low, {...peers, name: "Another hotel"}]), []);
  assert.deepEqual(detectPriceAnomalies([plan(["STANDARD ROOM", {...cell(200,"B7"), to: "2027-04-04"}], ...peers.rooms.map(r => [r.name,r.priceCells![0]!] as [string, ContractPriceCell]))]), []);
  assert.deepEqual(detectPriceAnomalies([plan(["STANDARD ROOM", {...cell(200,"B7"), currency: "USD"}], ...peers.rooms.map(r => [r.name,r.priceCells![0]!] as [string, ContractPriceCell]))]), []);
});
test("S1.41 exact approved room rate can be the reference without any peer rooms", () => {
  const previous = new Map([[0,[{ room: "A", cell: cell(1000,"B8") }]]]);
  const a = detectPriceAnomalies([plan(["A",cell(200,"B7")])], previous);
  assert.deepEqual(a.map(x=>[x.method,x.reference,x.deviationPercent]), [["approved",1000,-80]]);
});

test("S1.41 a difference of exactly 10% either way requires the second approval", () => {
  const previous = new Map([[0,[{ room: "A", cell: cell(1000,"B8") }]]]);
  const result = (amount: number) => detectPriceAnomalies([plan(["A",cell(amount,"B7")])], previous).map(a=>a.deviationPercent);
  assert.deepEqual(result(900), [-10]);
  assert.deepEqual(result(1100), [10]);
  assert.deepEqual(result(900.01), []);
  assert.deepEqual(result(1099.99), []);
  assert.deepEqual(result(1000), []);
});
