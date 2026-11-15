import test from "node:test";
import assert from "node:assert/strict";

// ---- F1 permission engine (S1-011 role permissions, S1-052 intersection, S1-053 session revocation)
import { effectiveModules, effectivePermission, fromRow, MODULES } from "../../server/permissions";

const perm = (over: Partial<Parameters<typeof effectivePermission>[1]> = {}) => ({
  contractServices: ["hotel", "transfer"], packageModuleEnabled: true, roleTemplate: ["hotel"],
  userPermission: undefined as boolean | undefined, agencyToggleEnabled: true, ...over
});

test("F1 permissions: contract intersection drops modules outside the signed contract", () => {
  assert.equal(effectivePermission("hotel", perm()), true);
  assert.equal(effectivePermission("flight", perm()), false, "flight is not in the contract");
  assert.equal(effectivePermission("hotel", perm({ contractServices: [] })), false, "empty contract grants nothing");
});

test("F1 permissions: package module off closes an otherwise allowed module", () => {
  assert.equal(effectivePermission("hotel", perm({ packageModuleEnabled: false })), false);
});

test("F1 permissions: role template bounds the user and a denial always wins", () => {
  assert.equal(effectivePermission("hotel", perm({ roleTemplate: [] })), false, "no template row means no access");
  assert.equal(effectivePermission("hotel", perm({ roleTemplate: [], userPermission: true })), false, "a grant cannot exceed the role template");
  assert.equal(effectivePermission("hotel", perm({ userPermission: false })), false, "a denial narrows it");
});

test("F1 permissions: operator per-agency toggle is required", () => {
  assert.equal(effectivePermission("hotel", perm({ agencyToggleEnabled: false })), false);
});

test("F1 permissions: effective list follows spec order and skips missing inputs", () => {
  assert.deepStrictEqual(effectiveModules(perm()), ["hotel"]);
  assert.deepStrictEqual(effectiveModules(perm({ contractServices: MODULES })), ["hotel"]);
});

test("F1 permissions: fromRow fails closed and keeps Flight toggle-gated off by default", () => {
  const base = { in_contract: true, package_enabled: true, role_allows: true, user_permission: null };
  assert.equal(fromRow({ ...base, module: "hotel", agency_toggle: null }), true, "a non-gated module defaults open");
  assert.equal(fromRow({ ...base, module: "flight", agency_toggle: null }), false, "Flight defaults off");
  assert.equal(fromRow({ ...base, module: "flight", agency_toggle: true }), true);
  assert.equal(fromRow({ ...base, module: "hotel", agency_toggle: null, user_permission: false }), false);
  assert.equal(fromRow({ ...base, module: "hotel", agency_toggle: null, in_contract: false }), false);
  assert.equal(fromRow({ ...base, module: "hotel", agency_toggle: null, role_allows: false, user_permission: true }), false, "a grant cannot exceed the role template");
});
