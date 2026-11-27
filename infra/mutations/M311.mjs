// Mutation M311 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M311",
  "what": "DMC fiyat override'ı yok sayılır: her acente paket fiyatını öder",
  "expect": [
    "S1-054b: a per-DMC override wins over the package price; other DMCs keep the package price"
  ],
  "tests": [
    "tests/server/module-pricing.integration.test.ts"
  ],
  "edits": [
    [
      "server/module-pricing.ts",
      "  const byAgency = row.ag_type != null;",
      "  const byAgency = false;"
    ]
  ]
};
