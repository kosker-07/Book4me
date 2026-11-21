import test from "node:test";
import assert from "node:assert/strict";
import { requiresApproval, approverFor, canApprove, MONEY_OUT_ACTIONS } from "../../server/crm-approval";

const owner = { role: "system_admin", agencyId: null };
const dmcAdminA = { role: "master_agency", agencyId: "dmc-a" };
const dmcAdminB = { role: "master_agency", agencyId: "dmc-b" };
const subAgent = { role: "sub_agency", agencyId: "sub-a" };

test("S1-189 money-out and loss-making resolutions always need approval, on both books", () => {
  for (const action of ["refund", "compensation", "loss_making"] as const) {
    assert.equal(MONEY_OUT_ACTIONS.has(action), true, action);
    assert.equal(requiresApproval(action, "operator"), true, `${action} operator`);
    assert.equal(requiresApproval(action, "dmc"), true, `${action} dmc`);
  }
});

test("S1-189 every other resolution step runs automatically and is audited", () => {
  for (const action of ["note", "stage_change", "assignment", "escalation", "reminder", "survey"] as const) {
    assert.equal(requiresApproval(action, "operator"), false, action);
    assert.equal(requiresApproval(action, "dmc"), false, action);
  }
});

test("S1-189 operator book escalates to the owner, DMC book to that DMC's admin", () => {
  assert.equal(approverFor("operator"), "owner");
  assert.equal(approverFor("dmc"), "dmc_admin");
});

test("S1-189 only the owner approves an operator-book money resolution", () => {
  assert.equal(canApprove(owner, "operator", null), true);
  assert.equal(canApprove(dmcAdminA, "operator", null), false);
  assert.equal(canApprove(subAgent, "operator", null), false);
});

test("S1-189 only the owning DMC admin approves a DMC-book money resolution", () => {
  assert.equal(canApprove(dmcAdminA, "dmc", "dmc-a"), true);
  assert.equal(canApprove(dmcAdminB, "dmc", "dmc-a"), false);
  assert.equal(canApprove(subAgent, "dmc", "dmc-a"), false);
  assert.equal(canApprove(owner, "dmc", "dmc-a"), false);
});

test("S1-189 the AI refund approval path reads the guard and stays owner-only on the operator book", async () => {
  const { platformTools } = await import("../../server/ai/tools/platform");
  const refund = platformTools({ query: async () => ({ rows: [] }) } as any).find(t => t.name === "requestRefund");
  assert.ok(refund, "requestRefund tool must exist");
  assert.equal(await refund!.ownerOnly?.({ amount: 900 }), true, "operator-book refund is owner-only");
});
