// Mutation M233 — tenant scope dropped on decide: any DMC can approve any other DMC's request
export default {
  "id": "M233",
  "what": "Onay ucu tenant filtresi olmadan çalışır: başka DMC'nin talebi onaylanabilir",
  "expect": [
    "S1-189b: the DMC admin approves on its own book; the operator owner approves the operator book",
    "S1-189c: another DMC's request is invisible — 404 on approve and absent from the list"
  ],
  "tests": [
    "tests/server/crm-approvals.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/approvals.ts",
      "    const row = await visibleRequest(client, req, uuidParam(req), true);",
      "    const row = (await client.query(\"SELECT * FROM crm_approvals WHERE id=$1 FOR UPDATE\", [uuidParam(req)])).rows[0];"
    ]
  ]
};
