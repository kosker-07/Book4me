import test from "node:test";
import assert from "node:assert/strict";
import { firstFridayTwoWeeksAfter } from "../../server/payment-schedule";

test("S1-102a default DMC payment date is the first Friday on/after check-out +14 days", () => {
  assert.equal(firstFridayTwoWeeksAfter("2027-03-10"), "2027-03-26");
  assert.equal(firstFridayTwoWeeksAfter("2027-03-12"), "2027-03-26");
  assert.equal(firstFridayTwoWeeksAfter("2027-03-13"), "2027-04-02");
});

test("S1-102b payment date crosses the year boundary in UTC", () => {
  assert.equal(firstFridayTwoWeeksAfter("2027-12-20"), "2028-01-07");
});

test("S1-102b invalid check-out date throws", () => {
  assert.throws(() => firstFridayTwoWeeksAfter("2027-02-30"));
  assert.throws(() => firstFridayTwoWeeksAfter("not-a-date"));
  assert.throws(() => firstFridayTwoWeeksAfter(""));
});
