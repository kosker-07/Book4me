import test from "node:test";
import assert from "node:assert/strict";
import { firstFridayTwoWeeksAfter, payoutDate } from "../../server/payment-schedule";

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

test("S1-102c a contract override uses the first chosen weekday on/after check-out + offset", () => {
  // 2027-03-10 is a Wednesday: offset 0, weekday 3 (Wednesday) is the check-out day itself.
  assert.equal(payoutDate("2027-03-10", 0, 3), "2027-03-10");
  // Offset 30 from Friday 2027-04-09 is Sunday 2027-05-09; the first Monday is the next day.
  assert.equal(payoutDate("2027-04-09", 30, 1), "2027-05-10");
  // Offset 30 lands on Sunday 2027-05-09; the next Friday is 2027-05-14.
  assert.equal(payoutDate("2027-04-09", 30, 5), "2027-05-14");
  // Upper offset boundary: 2027-03-10 + 180 is Monday 2027-09-06.
  assert.equal(payoutDate("2027-03-10", 180, 1), "2027-09-06");
});

test("S1-102c both payout fields NULL keeps the default Friday +14 rule", () => {
  assert.equal(payoutDate("2027-03-10", null, null), firstFridayTwoWeeksAfter("2027-03-10"));
  assert.equal(payoutDate("2027-12-20", null, null), "2028-01-07");
});

test("S1-102c a half-set or out-of-range override throws", () => {
  assert.throws(() => payoutDate("2027-03-10", 3, null));
  assert.throws(() => payoutDate("2027-03-10", null, 5));
  assert.throws(() => payoutDate("2027-03-10", -1, 5));
  assert.throws(() => payoutDate("2027-03-10", 181, 5));
  assert.throws(() => payoutDate("2027-03-10", 3, 0));
  assert.throws(() => payoutDate("2027-03-10", 3, 8));
  assert.throws(() => payoutDate("2027-03-10", 2.5, 5));
});
