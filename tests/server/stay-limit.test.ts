import test from "node:test";
import assert from "node:assert/strict";
import { ABSOLUTE_MAX_STAY_NIGHTS, DEFAULT_MAX_STAY_NIGHTS, effectiveMaxStayNights } from "../../server/stay-limit";

test("S1-213 one stay limit: 21-night default and 60-night absolute ceiling", () => {
  assert.equal(DEFAULT_MAX_STAY_NIGHTS, 21);
  assert.equal(ABSOLUTE_MAX_STAY_NIGHTS, 60);
});

test("S1-213 no contract override falls back to the 21-night default", () => {
  for (const value of [null, undefined, "", " ", NaN, "not-a-number", 0, -5])
    assert.equal(effectiveMaxStayNights(value), 21, `contract maximum ${JSON.stringify(value)}`);
});

test("S1-213 a contract maximum stay in force is used as is", () => {
  for (const [value, expected] of [[1, 1], ["1", 1], [21, 21], [28, 28], ["28", 28], [60, 60], [7.9, 7]] as const)
    assert.equal(effectiveMaxStayNights(value), expected, `contract maximum ${JSON.stringify(value)}`);
});

test("S1-213 the 60-night absolute ceiling wins over a longer contract maximum", () => {
  for (const value of [61, 90, "75", 365])
    assert.equal(effectiveMaxStayNights(value), 60, `contract maximum ${JSON.stringify(value)}`);
});
