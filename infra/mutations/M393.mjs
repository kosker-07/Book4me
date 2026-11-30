export default {
  id: "M393",
  what: "The merge accepts a target departure of another tour, so bookings cross tours (S1-307m-c)",
  expect: ["S1-307m-c"],
  tests: ["tests/server/s1-307m-tour-merge.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  if (target.tourId !== dep.tourId) throw httpError(409, \"INVALID_TARGET\", { reason: \"other_tour\" });",
      "  if (false) throw httpError(409, \"INVALID_TARGET\", { reason: \"other_tour\" });"
    ]
  ]
};
