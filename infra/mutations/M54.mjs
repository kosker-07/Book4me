// Mutation M54 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M54",
  "what": "J24 proforma issued with incomplete issuer data",
  "expect": [
    "J24-2",
    "J24-6"
  ],
  "tests": [
    "tests/server/j24-proforma-issuer.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  if (missing.length) throw httpError(409, \"PROFORMA_ISSUER_INCOMPLETE\", { missing });",
      ""
    ]
  ]
};
