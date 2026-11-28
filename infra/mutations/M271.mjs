// Mutation M271 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M271",
  "what": "Süresi geçen ödeme onayı ödemeyi kapatmaz: ödeme pending_approval kalır ve sonradan onaylanabilir",
  "expect": [
    "S1-107f: an expired pay-out approval closes the payment from the AI approvals path too"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/approvals.ts",
      "      await closePaymentApproval(q, a, \"expired\", voter);\n",
      ""
    ]
  ]
};
