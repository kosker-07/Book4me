export default {
  id: "M390",
  what: "Below-minimum cancel drops the pax check, so a departure that reached its minimum is cancelled too (S1-307b)",
  expect: ["S1-307b"],
  tests: ["tests/server/s1-307-tour-below-min.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  if (!(pax < minPax)) throw httpError(409, \"BELOW_MIN_NOT_MET\", { minPax, pax });",
      "  if (false) throw httpError(409, \"BELOW_MIN_NOT_MET\", { minPax, pax });"
    ]
  ]
};
