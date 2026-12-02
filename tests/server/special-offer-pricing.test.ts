// S1 SPO a..h — pure rules for special offers (SPO/EB) before markup and platform fee.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyOfferToNet, bestOffer, type SpecialOffer } from "../../server/special-offer-pricing";

const offer = (overrides: Partial<SpecialOffer> = {}): SpecialOffer => ({
  id: "offer-1",
  type: "early_booking",
  pct: 10,
  minNights: 1,
  stayFrom: "2027-06-01",
  stayTo: "2027-06-30",
  saleFrom: "2027-01-01",
  saleTo: "2027-03-01",
  active: true,
  roomIds: [],
  ...overrides,
});

const TODAY = "2027-02-01";
const NP = (n: number) => Array.from({ length: n }, () => 10000);

describe("S1 SPO special offer rules", () => {
  it("S1 SPO a — a sale window that already closed is ignored", () => {
    assert.equal(bestOffer([offer({ saleTo: "2027-01-31" })], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3)), null);
    assert.equal(bestOffer([offer({ saleFrom: "2027-02-02" })], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3)), null);
    // Both ends are inclusive.
    assert.equal(bestOffer([offer({ saleFrom: TODAY, saleTo: TODAY })], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
  });

  it("S1 SPO b — a stay shorter than min_nights gets no offer", () => {
    const offerMin3 = offer({ minNights: 3 });
    // 2027-06-02 → 2027-06-04 is two nights.
    assert.equal(bestOffer([offerMin3], "room-1", "2027-06-02", "2027-06-04", TODAY, NP(2)), null);
    assert.equal(bestOffer([offerMin3], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
  });

  it("S1 SPO c — a partial stay window discounts only the nights inside stay_from..stay_to", () => {
    const partial = offer({ stayFrom: "2027-06-02", stayTo: "2027-06-03", pct: 10 });
    const picked = bestOffer([partial], "room-1", "2027-06-01", "2027-06-04", TODAY, NP(3));
    assert.ok(picked);
    assert.equal(applyOfferToNet(10000, "2027-06-01", picked), 10000);
    assert.equal(applyOfferToNet(10000, "2027-06-02", picked), 9000);
    assert.equal(applyOfferToNet(10000, "2027-06-03", picked), 9000);
    assert.equal(applyOfferToNet(10000, "2027-06-04", picked), 10000);
    // No night inside the stay window means the offer cannot discount anything.
    assert.equal(bestOffer([partial], "room-1", "2027-06-10", "2027-06-12", TODAY, NP(2)), null);
  });

  it("S1 SPO d — a room link restricts the offer; no linked room covers every room", () => {
    const linked = offer({ roomIds: ["room-1"] });
    assert.equal(bestOffer([linked], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
    assert.equal(bestOffer([linked], "room-2", "2027-06-02", "2027-06-05", TODAY, NP(3)), null);
    assert.equal(bestOffer([offer({ roomIds: [] })], "room-2", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
    assert.equal(bestOffer([offer({ roomIds: undefined })], "room-2", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
  });

  it("S1 SPO e — the highest pct wins and a tie goes to the lowest id", () => {
    const small = offer({ id: "offer-a", pct: 5 });
    const big = offer({ id: "offer-z", pct: 20 });
    const picked = bestOffer([small, big], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3));
    assert.equal(picked?.[0]?.id, "offer-z");
    // The winner keeps its own pct: offers never add up.
    assert.equal(Number(picked?.[0]?.pct), 20);
    const tieLow = offer({ id: "offer-b", pct: 20 });
    const tied = bestOffer([big, tieLow], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3));
    assert.equal(tied?.[0]?.id, "offer-b");
    assert.equal(Number(tied?.[0]?.pct), 20);
  });

  it("S1 SPO f — inactive offers are ignored", () => {
    assert.equal(bestOffer([offer({ active: false })], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3)), null);
    assert.equal(bestOffer([offer({ active: false }), offer({ id: "offer-2", pct: 5 })], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-2");
  });

  it("S1 SPO g — the discount is rounded to the minor unit per night and cannot go below zero", () => {
    const pct33 = offer({ pct: 33 });
    // 10001 × 0.67 = 6700.67 → 6701
    assert.equal(applyOfferToNet(10001, "2027-06-10", pct33), 6701);
    // 10 × 0.67 = 6.7 → 7
    assert.equal(applyOfferToNet(10, "2027-06-10", pct33), 7);
    assert.equal(applyOfferToNet(999, "2027-06-10", offer({ pct: 100 })), 0);
    assert.equal(applyOfferToNet(12345, "2027-06-10", offer({ pct: 0.5 })), 12283);
  });

  it("S1 SPO h — decimal pct strings from numeric columns discount exactly", () => {
    const pctString = offer({ pct: "12.5" });
    assert.equal(applyOfferToNet(10000, "2027-06-10", pctString), 8750);
    assert.equal(bestOffer([pctString], "room-1", "2027-06-02", "2027-06-05", TODAY, NP(3))?.[0]?.id, "offer-1");
  });
});
