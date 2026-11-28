import test from "node:test";
import assert from "node:assert/strict";
import { checkPaxRoomMatch } from "../../server/package-placement";

// S1-163 (S1.16 — docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md:170-171): in a package booking the
// passenger count of the selected flight must equal the guests placed in the selected rooms exactly. A shortfall
// closes the booking and names the unplaced passengers; an excess is refused with an explanatory error. The rule
// is server-side, not a UI hint. The package backend (FL1k) is not built yet; this file pins the pure rule it
// will call, so the boundary cannot drift while that flow is written.

test("S1-163a flight 5 pax / rooms 4 guests: 1 passenger unplaced and the booking stays closed", () => {
  const r = checkPaxRoomMatch(5, 4);
  assert.equal(r.ok, false);
  assert.equal(r.code, "PASSENGERS_UNPLACED");
  assert.equal(r.delta, 1);
  assert.match(r.message, /1 yolcu/);
});

test("S1-163b flight 5 pax / rooms 5 guests: the booking is open", () => {
  assert.deepEqual(checkPaxRoomMatch(5, 5), { ok: true, code: "OK", delta: 0, message: "" });
});

test("S1-163c flight 5 pax / rooms 6 guests: refused with the excess count, no partial booking", () => {
  const r = checkPaxRoomMatch(5, 6);
  assert.equal(r.ok, false);
  assert.equal(r.code, "GUESTS_EXCEED_PAX");
  assert.equal(r.delta, 1);
  assert.match(r.message, /1 kişi/);
});

test("S1-163d room guest counts are summed before the match: 2+2+1 fits 5 pax, 2+2 does not", () => {
  const guests = (rooms: number[]) => rooms.reduce((a, b) => a + b, 0);
  assert.equal(checkPaxRoomMatch(5, guests([2, 2, 1])).ok, true);
  assert.equal(checkPaxRoomMatch(5, guests([2, 2])).code, "PASSENGERS_UNPLACED");
  assert.equal(checkPaxRoomMatch(5, guests([2, 2, 1, 1])).code, "GUESTS_EXCEED_PAX");
});

test("S1-163e only an exact match is accepted, for every pair up to 8 (no half match, zero-count edges)", () => {
  for (let pax = 0; pax <= 8; pax++) {
    for (let placed = 0; placed <= 8; placed++) {
      const r = checkPaxRoomMatch(pax, placed);
      const at = `${pax}/${placed}`;
      assert.equal(r.ok, pax === placed, at);
      assert.equal(r.code, pax === placed ? "OK" : pax > placed ? "PASSENGERS_UNPLACED" : "GUESTS_EXCEED_PAX", at);
      assert.equal(r.delta, Math.abs(pax - placed), at);
    }
  }
});

test("S1-163f invalid counts are refused, never read as a match", () => {
  const bad: unknown[] = [-1, 1.5, NaN, Infinity, null, undefined, "5", {}];
  for (const v of bad) {
    assert.equal(checkPaxRoomMatch(v as number, 5).code, "INVALID", `flight pax ${String(v)}`);
    assert.equal(checkPaxRoomMatch(5, v as number).code, "INVALID", `room guests ${String(v)}`);
  }
  assert.equal(checkPaxRoomMatch(0, 0).ok, true, "an empty package is a consistent, not invalid, match");
});
