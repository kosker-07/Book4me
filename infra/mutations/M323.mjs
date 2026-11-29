// Mutation M323 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M323",
  "what": "Kullanım kaydı idempotent değil: aynı anahtarla yeniden deneme kaydı iki kez yazar (S2-A2)",
  "expect": [
    "A2-T04 a retried meter write is not counted twice"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/package.ts",
      "     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`",
      "     RETURNING id`"
    ]
  ]
};
