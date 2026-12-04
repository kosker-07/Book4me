export default {
  id: "M391",
  what: "Below-minimum cancel charges no fee, so the uploader's condition is ignored (S1-307d)",
  expect: ["S1-307d"],
  tests: ["tests/server/s1-307-tour-below-min.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  const feePercent = Number(tour?.below_min_fee_percent ?? 0);",
      "  const feePercent = 0;"
    ]
  ]
};
