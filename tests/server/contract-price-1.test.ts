// CONTRACT-PRICE-1 (S1.36 items 5-7, S1-378..380): guest combination pricing,
// market/excluded markets, discount order.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { priceForOccupancy } from "../../server/occupancy-pricing";
import { evaluateContract, NationalityRule } from "../../server/eligibility";
import { applyDiscounts, eligibleOffers, type SpecialOffer } from "../../server/special-offer-pricing";

const TODAY = "2027-02-01";
const CHECK_IN = "2027-06-02";
const CHECK_OUT = "2027-06-07"; // 5 nights

const offer = (overrides: Partial<SpecialOffer> = {}): SpecialOffer => ({
  id: "offer-1",
  type: "early_booking",
  pct: 10,
  combinable: false,
  minNights: 1,
  stayFrom: "2027-06-01",
  stayTo: "2027-06-30",
  saleFrom: "2027-01-01",
  saleTo: "2027-03-01",
  active: true,
  roomIds: [],
  ...overrides,
});

const rixosRules: NationalityRule[] = [
  { id: "r1", contractId: "c", type: "exclude", countryCode: null, marketGroupId: "mg-me", marketGroupCode: "MIDDLE_EAST", members: ["AE", "SA", "EG", "JO", "LB"] },
  { id: "r2", contractId: "c", type: "exclude", countryCode: "IR", marketGroupId: null, marketGroupCode: null, members: [] },
  { id: "r3", contractId: "c", type: "exclude", countryCode: "IL", marketGroupId: null, marketGroupCode: null, members: [] },
];

const granadaRules: NationalityRule[] = [
  { id: "g1", contractId: "c", type: "include", countryCode: null, marketGroupId: "mg-me", marketGroupCode: "MIDDLE_EAST", members: ["AE", "SA", "EG"] },
  { id: "g2", contractId: "c", type: "exclude", countryCode: "IR", marketGroupId: null, marketGroupCode: null, members: [] },
  { id: "g3", contractId: "c", type: "exclude", countryCode: "IL", marketGroupId: null, marketGroupCode: null, members: [] },
];

describe("S1-378 guest combination pricing", () => {
  const crystal = {
    dbl: 120,
    sgl: 90,
    dbl_exb: 162,
    child_1_adl_1_chd_2_11_99: 90,
    child_1_adl_2_chd_2_11_99: 120,
    child_2_adl_1_chd_00_02_99: 120,
    child_2_adl_1_chd_2_11_99: 120,
    child_2_adl_2_chd_2_11_99: 150,
  };

  it("2 ADL + 1 CHD (age 5) returns the contract row price for that combination", () => {
    assert.equal(priceForOccupancy(crystal, 2, [5]), 120);
  });

  it("combination not in the contract is not sold (returns null)", () => {
    assert.equal(priceForOccupancy(crystal, 2, [12]), null, "12 not in child band 2-11.99");
    assert.equal(priceForOccupancy(crystal, 4, []), null, "4 adults not priced");
    assert.equal(priceForOccupancy(crystal, 2, [5, 5, 5]), null, "3 children not priced");
    assert.equal(priceForOccupancy(crystal, 2, [5, 1]), null, "2 children with different ranges not priced by one key");
  });

  it("infants inside max capacity where the contract says so", () => {
    // Contract prices child_2_adl_1_chd_00_02_99 = 120 for 2 adults + 1 infant (0-2.99)
    assert.equal(priceForOccupancy(crystal, 2, [0]), 120, "infant 0 year old priced");
    assert.equal(priceForOccupancy(crystal, 2, [1]), 120, "infant 1 year old priced");
    assert.equal(priceForOccupancy(crystal, 2, [2]), 120, "infant 2.99 priced (inclusive upper edge)");
    assert.equal(priceForOccupancy(crystal, 2, [20]), null, "age 20 not in any child band");
  });
});

describe("S1-379 market / excluded markets enforced", () => {
  it("excluded market nationalities are not eligible (Granada: Iran / Israel excluded)", () => {
    const ir = evaluateContract(granadaRules, ["IR"]);
    const il = evaluateContract(granadaRules, ["IL"]);
    const ae = evaluateContract(granadaRules, ["AE"]);
    assert.equal(ir.eligible, false);
    assert.equal(ir.matches[0]!.reason, "EXCLUDED");
    assert.equal(il.eligible, false);
    assert.equal(il.matches[0]!.reason, "EXCLUDED");
    assert.equal(ae.eligible, true);
    assert.equal(ae.matches[0]!.reason, "GROUP");
  });

  it("Rixos excludes Iran, Israel, and Middle East market group", () => {
    const ir = evaluateContract(rixosRules, ["IR"]);
    const sa = evaluateContract(rixosRules, ["SA"]);
    const us = evaluateContract(rixosRules, ["US"]);
    assert.equal(ir.eligible, false);
    assert.equal(sa.eligible, false);
    assert.equal(us.eligible, true, "US not in any exclusion rule -> eligible");
  });

  it("mixed nationality: every guest must be eligible", () => {
    const mixed = evaluateContract(granadaRules, ["AE", "IR"]);
    assert.equal(mixed.eligible, false, "one excluded nationality makes the contract ineligible");
    const allIn = evaluateContract(granadaRules, ["AE", "SA", "EG"]);
    assert.equal(allIn.eligible, true, "all in included market group -> eligible");
  });

  it("general market contract (no inclusion rules) is eligible for every nationality", () => {
    const general = evaluateContract([], ["US", "IR", "IL"]);
    assert.equal(general.eligible, true);
  });
});

describe("S1-380 discount order", () => {
  const eb = offer({ id: "eb", type: "early_booking", pct: 10, combinable: true });
  const lsd = offer({ id: "lsd", type: "long_stay", pct: 5, combinable: true });
  const hnd = offer({ id: "hnd", type: "honeymoon", pct: 10, combinable: false });
  const gala = offer({ id: "gala", type: "gala_fee", pct: 0, combinable: false });

  it("combinable offers stack in discount order: EB first, then LSD", () => {
    const order = ["early_booking", "long_stay"];
    const result = applyDiscounts(10000, "2027-06-15", [lsd, eb], order);
    // EB first: 10000 -> 9000; then LSD: 9000 -> 8550
    assert.equal(result.netMinor, 8550);
    assert.deepEqual(result.applied, ["eb", "lsd"]);
  });

  it("non-combinable offer replaces previous (only first wins)", () => {
    const order = ["early_booking", "honeymoon"];
    const result = applyDiscounts(10000, "2027-06-15", [hnd, eb], order);
    // EB (combinable) first: 10000 -> 9000; then HND (non-combinable) replaces: 9000 -> 8100
    // Actually non-combinable replaces, so HND is applied to 9000: 9000 * 0.9 = 8100
    assert.equal(result.netMinor, 8100);
    assert.deepEqual(result.applied, ["eb", "hnd"]);
  });

  it("second non-combinable offer is skipped", () => {
    const order = ["honeymoon", "early_booking"];
    const result = applyDiscounts(10000, "2027-06-15", [eb, hnd, gala], order);
    // HND (non-combinable) first: 10000 -> 9000; EB skipped (non-combinable already applied); GALA skipped
    assert.equal(result.netMinor, 9000);
    assert.deepEqual(result.applied, ["hnd"]);
  });

  it("offers not in discount order are applied after listed types", () => {
    const order = ["early_booking"];
    const result = applyDiscounts(10000, "2027-06-15", [lsd, eb], order);
    // EB first (listed): 10000 -> 9000; then LSD (not listed, after): 9000 -> 8550
    assert.equal(result.netMinor, 8550);
  });

  it("eligibleOffers filters inactive and out-of-window offers", () => {
    const offers = [
      offer({ id: "inactive", active: false }),
      offer({ id: "expired", saleTo: "2027-01-31" }),
      offer({ id: "ok", pct: 10 }),
    ];
    const eligible = eligibleOffers(offers, "room-1", CHECK_IN, CHECK_OUT, TODAY);
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0]!.id, "ok");
  });

  it("night outside stay window keeps its net", () => {
    const result = applyDiscounts(10000, "2027-05-01", [eb], null);
    assert.equal(result.netMinor, 10000, "May 1 outside stay window -> no discount");
    assert.deepEqual(result.applied, []);
  });
});
