// Mutation M272 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M272",
  "what": "Onay reddi ve ödemenin kapanması tek işlemde değil: yazma arasında çökme onayı rejected, ödemeyi pending_approval bırakır",
  "expect": [
    "S1-107i: a crash while closing a rejected pay-out rolls the approval back, so both writes land together"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "    await inTransaction(db, async (q) => {\n      await vote(q);\n      await q.query(\"UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'\", [id, now]);\n      await closePaymentApproval(q, a, \"rejected_by_owner\", voter);\n    });\n",
      "    await vote(db);\n    await db.query(\"UPDATE approval_queue SET state = 'rejected', decided_at = $2 WHERE id = $1 AND state = 'pending'\", [id, now]);\n    await closePaymentApproval(db, a, \"rejected_by_owner\", voter);\n"
    ]
  ]
};
