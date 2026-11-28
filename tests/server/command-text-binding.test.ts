import test from "node:test";
import assert from "node:assert/strict";
import { commandBinds, parseOwnerCommand } from "../../server/ai/command-text";

const AGENCY = "3f6b3c1e-8a4f-4c6e-9d2a-1b5c7e9f0a11";
const PLAN = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const payload = { agencyId: AGENCY, ratePlanId: PLAN, percent: 40 };
const binds = (text: string, named: string[] = [], body: Record<string, unknown> = payload) =>
  commandBinds("proposeMarginChange", body, parseOwnerCommand(text), new Set(named.map(id => id.toLowerCase())));

test("S2-A3a-T08k: a vague margin command binds no target or value", () => {
  assert.equal(binds("change the margin"), false);
  assert.equal(binds("marjı değiştir"), false);
});

test("S2-A3a-T08l: a margin command naming only the percentage does not bind", () => {
  assert.equal(binds("set margin to 40 percent"), false);
  assert.equal(binds("marjı yüzde 40 yap"), false);
});

test("S2-A3a-T08m: a margin command naming the tenant and the percentage binds", () => {
  assert.equal(binds("Sun DMC marjı yüzde 40 yap", [AGENCY], { agencyId: AGENCY, percent: 40 }), true);
  assert.equal(binds(`set margin for ${AGENCY} on ${PLAN} to 40 percent`, [AGENCY]), true);
});

test("S2-A3a-T08n: a percentage the owner did not write does not bind", () => {
  assert.equal(binds("Sun DMC marjı yüzde 30 yap", [AGENCY]), false);
});

test("S2-A3a-T08o: a rate plan the owner never typed does not bind", () => {
  assert.equal(binds("Sun DMC marjı yüzde 40 yap", [AGENCY]), false);
});
