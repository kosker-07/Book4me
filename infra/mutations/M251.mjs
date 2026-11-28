// Mutation M251 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M251",
  "what": "Eşzamanlılık korumasını kaldır: iki eşzamanlı tahsilat aynı açık bakiyeyi iki kez kapatır",
  "expect": [
    "S1-105c: two concurrent collections cannot overdraw one open balance"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "    await client.query(\"SET TRANSACTION ISOLATION LEVEL SERIALIZABLE\");\n",
      "    await client.query(\"SELECT 1\");\n"
    ]
  ]
};
