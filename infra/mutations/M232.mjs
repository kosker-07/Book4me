// Mutation M232 — approval bypass: a money-out resolution runs at once, no approval queued
export default {
  "id": "M232",
  "what": "Para çıkışı çözümü onay kuyruğuna girmeden doğrudan uygulanır",
  "expect": [
    "S1-189a: a money-out request stays pending and changes nothing",
    "S1-189b: the DMC admin approves on its own book; the operator owner approves the operator book",
    "S1-189c: another DMC's request is invisible — 404 on approve and absent from the list"
  ],
  "tests": [
    "tests/server/crm-approvals.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/approvals.ts",
      "  const needsApproval = requiresApproval(action, book);",
      "  const needsApproval = false;"
    ]
  ]
};
