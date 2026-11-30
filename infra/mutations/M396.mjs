export default {
  id: "M396",
  what: "The merge accepts a source departure that is not in planned or guide_assigned (S1-307m-g)",
  expect: ["S1-307m-g"],
  tests: ["tests/server/s1-307m-tour-merge.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  const dep = await departureOr404(db, opts.departureId, opts.owner);\n  const from = dep.status as TourOpsStatus;\n  if (from !== \"planned\" && from !== \"guide_assigned\") throw httpError(409, \"INVALID_STATUS\", { status: from });\n  const target = await departureOr404(db, opts.targetDepartureId, opts.owner);",
      "  const dep = await departureOr404(db, opts.departureId, opts.owner);\n  const from = dep.status as TourOpsStatus;\n  if (false) throw httpError(409, \"INVALID_STATUS\", { status: from });\n  const target = await departureOr404(db, opts.targetDepartureId, opts.owner);"
    ]
  ]
};