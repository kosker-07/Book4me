// Mutation M252 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M252",
  "what": "Onayda bakiye kontrolünü kaldır: bekleyen iki ödeme aynı bakiyeyi iki kez öder (negatif bakiye)",
  "expect": [
    "S1-107c: an approval re-checks the open balance and refuses an expired approval"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "    if (!p.prepayment) {\n",
      "    if (false) {\n"
    ]
  ]
};
