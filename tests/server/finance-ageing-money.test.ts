// S1-094 receivables ageing: amount formatting for every currency minor-unit width.
// The report and the reminder e-mails both print the string `money()` returns, so a zero-decimal
// currency (JPY, minor_units = 0) must not grow a fractional part ("220", never "220.").
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.MAIL_SECRET_KEY ||= randomBytes(32).toString("base64");

let money: (cents: bigint, minorUnits: number) => string;
before(async () => { ({ money } = await import("../../server/finance-ageing")); });

test("S1-094a money: two-decimal currency keeps both places", () => {
  assert.equal(money(22000n, 2), "220.00");
  assert.equal(money(5n, 2), "0.05");
  assert.equal(money(0n, 2), "0.00");
  assert.equal(money(-12345n, 2), "-123.45");
});

test("S1-094b money: zero-decimal currency has no fractional part (JPY)", () => {
  assert.equal(money(220n, 0), "220");
  assert.equal(money(1500n, 0), "1500");
  assert.equal(money(0n, 0), "0");
  assert.equal(money(-220n, 0), "-220");
});

test("S1-094c money: three-decimal currency pads to three places (KWD)", () => {
  assert.equal(money(1n, 3), "0.001");
  assert.equal(money(1234567n, 3), "1234.567");
});
