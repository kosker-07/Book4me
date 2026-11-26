// Mutation M240 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M240",
  "what": "Ödeme onay eşiğini kaldır: operatör kasasından eşik üstü para çıkışı sahibin onayı olmadan ödenir",
  "expect": [
    "S1-107: an operator pay-out over the threshold waits for the owner; no money moves before the approval"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "    if (needsApproval) {\n",
      "    if (false) {\n"
    ]
  ]
};
