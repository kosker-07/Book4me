// RR3 (S1-133): Rebooking revenue share, pure core.
// Owner rule: rebooking revenue belongs to the operator. When a DMC triggers the rebooking the
// revenue is split 50% DMC / 50% operator; an operator's own action keeps 100%. An odd minor unit
// goes to the operator, so operatorMinor + dmcMinor always equals amountMinor — no money is lost.
//
// Contract implemented by server/rateRelay/revenueShare.ts in step 2:
//   splitRebookingRevenue({ amountMinor, currency, actor }) -> { operatorMinor, dmcMinor }
//   actor: "OPERATOR" | "DMC"; invalid amounts and unknown actors throw a typed RevenueShareError.
// This module must not import server/rateRelay/bidRules.ts (RR1), so the two slices never stack.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  splitRebookingRevenue,
  RevenueShareError,
  type RevenueShareActor,
} from "../../server/rateRelay/revenueShare";

const OPERATOR: RevenueShareActor = "OPERATOR";
const DMC: RevenueShareActor = "DMC";
const eur = (amountMinor: number, actor: RevenueShareActor) =>
  splitRebookingRevenue({ amountMinor, currency: "EUR", actor });

test("S1-133 operator's own rebooking keeps 100% of the revenue", () => {
  assert.deepEqual(eur(100000, OPERATOR), { operatorMinor: 100000, dmcMinor: 0 });
  assert.deepEqual(eur(0, OPERATOR), { operatorMinor: 0, dmcMinor: 0 });
  assert.deepEqual(eur(1, OPERATOR), { operatorMinor: 1, dmcMinor: 0 });
  assert.deepEqual(eur(99999, OPERATOR), { operatorMinor: 99999, dmcMinor: 0 });
});

test("S1-133 DMC-triggered rebooking splits an even amount 50/50", () => {
  assert.deepEqual(eur(100000, DMC), { operatorMinor: 50000, dmcMinor: 50000 });
  assert.deepEqual(eur(0, DMC), { operatorMinor: 0, dmcMinor: 0 });
  assert.deepEqual(eur(2, DMC), { operatorMinor: 1, dmcMinor: 1 });
  assert.deepEqual(eur(12345678, DMC), { operatorMinor: 6172839, dmcMinor: 6172839 });
});

test("S1-133 an odd minor unit goes to the operator on a DMC rebooking", () => {
  assert.deepEqual(eur(101, DMC), { operatorMinor: 51, dmcMinor: 50 });
  assert.deepEqual(eur(1, DMC), { operatorMinor: 1, dmcMinor: 0 });
  assert.deepEqual(eur(99999, DMC), { operatorMinor: 50000, dmcMinor: 49999 });
});

test("S1-133 the split always sums back to the original amount (1000 random amounts)", () => {
  let seed = 133;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 1000; i++) {
    const amountMinor = Math.floor(next() * 100_000_000);
    const actor: RevenueShareActor = next() < 0.5 ? OPERATOR : DMC;
    const split = splitRebookingRevenue({ amountMinor, currency: "TRY", actor });
    assert.equal(split.operatorMinor + split.dmcMinor, amountMinor, `amount ${amountMinor} (${actor})`);
    assert.ok(Number.isSafeInteger(split.operatorMinor) && split.operatorMinor >= 0);
    assert.ok(Number.isSafeInteger(split.dmcMinor) && split.dmcMinor >= 0);
    if (actor === OPERATOR) assert.equal(split.dmcMinor, 0);
    else assert.ok(split.operatorMinor >= split.dmcMinor, `operator keeps the odd unit (${amountMinor})`);
  }
});

test("S1-133 invalid amounts throw a typed error", () => {
  const bad = [1.5, -1, -100000, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (const amountMinor of bad) {
    assert.throws(() => eur(amountMinor, DMC), (err: unknown) => {
      assert.ok(err instanceof RevenueShareError, `${String(amountMinor)} must throw RevenueShareError`);
      assert.equal(err.code, "INVALID_AMOUNT");
      return true;
    });
  }
  assert.throws(() => eur(Number.MAX_SAFE_INTEGER + 1, DMC), RevenueShareError);
  assert.throws(() => splitRebookingRevenue({ amountMinor: "1000" as unknown as number, currency: "EUR", actor: DMC }),
    (err: unknown) => err instanceof RevenueShareError && err.code === "INVALID_AMOUNT");
});

test("S1-133 an unknown actor throws a typed error", () => {
  for (const actor of ["AGENCY", "dmc", "", "SYSTEM"] as unknown as RevenueShareActor[]) {
    assert.throws(() => splitRebookingRevenue({ amountMinor: 1000, currency: "EUR", actor }), (err: unknown) => {
      assert.ok(err instanceof RevenueShareError, `${String(actor)} must throw RevenueShareError`);
      assert.equal(err.code, "UNKNOWN_ACTOR");
      return true;
    });
  }
});

test("S1-133 a missing or empty currency throws a typed error", () => {
  for (const currency of ["", "  ", undefined] as unknown as string[]) {
    assert.throws(() => splitRebookingRevenue({ amountMinor: 1000, currency, actor: DMC }), (err: unknown) => {
      assert.ok(err instanceof RevenueShareError);
      assert.equal(err.code, "INVALID_CURRENCY");
      return true;
    });
  }
});

test("S1-133 the module does not import the RR1 bid rules (no stacking)", () => {
  const source = readFileSync(join(process.cwd(), "server/rateRelay/revenueShare.ts"), "utf8");
  assert.ok(!/from\s+["'][^"']*bidRules["']/.test(source), "revenueShare must not import bidRules");
});
