// Mutation M297 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M297",
  "what": "G9 karşılama görevlisi çakışması çakışma sorgusundan çıkarılır (S1-264)",
  "expect": [
    "S1-264-veh-c a double-booked greeter raises a warning inside the two-hour window"
  ],
  "tests": [
    "tests/server/trf-ops-3.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "              OR ($6::uuid IS NOT NULL AND x.greeter_id = $6::uuid))",
      "              OR ($6::uuid IS NOT NULL AND false))"
    ]
  ]
};
