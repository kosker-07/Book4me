// Mutation M242 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M242",
  "what": "Ters kayıt korumasını kaldır: ters çevrilmiş bir ödeme ikinci kez ters çevrilip defter iki kez düzeltilir",
  "expect": [
    "S1-105b: a wrong payment is reversed by a mirror entry and cannot be edited or reversed twice"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "    if (p.state === \"reversed\") throw httpError(409, \"ALREADY_REVERSED\");\n",
      "    if (false) throw httpError(409, \"ALREADY_REVERSED\");\n"
    ]
  ]
};
