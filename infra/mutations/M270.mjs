// Mutation M270 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M270",
  "what": "Sahibin reddettiği ödeme onayı ödemeyi kapatmaz: ödeme sonsuza dek pending_approval kalır",
  "expect": [
    "S1-107e: an owner's rejection closes the payment; no money moves and it cannot be approved or reversed"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "    await inTransaction(db, async (q) => {\n      await vote(q);\n      await q.query(\"UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'\", [id, now]);\n      await closePaymentApproval(q, a, \"rejected_by_owner\", voter);\n    });\n",
      "    await db.query(\"UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'\", [id, now]);\n"
    ]
  ]
};
