// Mutation M339 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M339",
  "what": "Başarısız koşu iki kez sayılır: çağrı satırları varken sonuç satırı koşu toplamını kopyalar (S2-A2)",
  "expect": [
    "A2-T08 a failed run after two calls counts the calls only, never the run total twice"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/store.ts",
      "CASE WHEN ${calls} OR NOT ${reported} THEN NULL ELSE r.input_tokens END,",
      "CASE WHEN NOT ${reported} THEN NULL ELSE r.input_tokens END,"
    ]
  ]
};
