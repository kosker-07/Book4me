export default {
  id: "M397",
  what: "The merge accepts a target departure in closed status (cancelled/started/completed/no_show) (S1-307m-h)",
  expect: ["S1-307m-h"],
  tests: ["tests/server/s1-307m-tour-merge.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  if (target.tourId !== dep.tourId) throw httpError(409, \"INVALID_TARGET\", { reason: \"other_tour\" });\n  if ([\"cancelled\", \"started\", \"completed\", \"no_show\"].includes(String(target.status)))\n    throw httpError(409, \"INVALID_TARGET\", { reason: \"target_closed\", status: target.status });",
      "  if (target.tourId !== dep.tourId) throw httpError(409, \"INVALID_TARGET\", { reason: \"other_tour\" });\n  if (false) throw httpError(409, \"INVALID_TARGET\", { reason: \"target_closed\", status: target.status });"
    ]
  ]
};