// Mutation M234 — decision without the approver check: any user with the route role can approve any request
export default {
  "id": "M234",
  "what": "Onay kararı canApprove kontrolü olmadan verilir: yanlış onaycı talebi karara bağlar",
  "expect": [
    "S1-189b: the DMC admin approves on its own book; the operator owner approves the operator book"
  ],
  "tests": [
    "tests/server/crm-approvals.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/approvals.ts",
      "    if (!canApprove(req.auth!, row.book as Book, row.book_id)) throw httpError(403, \"NOT_APPROVER\");",
      "    if (false) throw httpError(403, \"NOT_APPROVER\");"
    ]
  ]
};
