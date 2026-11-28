// Mutation M351 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M351",
  "what": "DMC AI modülü kapalıyken kapsam kapısı kaldırılır (S1-20b)",
  "expect": [
    "S1-20b module off answers 404 NOT_FOUND before any model call"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/owner-routes.ts",
      "      if(gate!==\"on\") return res.status(404).json({error:\"NOT_FOUND\"});",
      "      if(false) return res.status(404).json({error:\"NOT_FOUND\"});"
    ]
  ]
};
