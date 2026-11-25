// Mutation M204 — S1-153f: the write trusts ownerAgencyId from the body for a DMC caller, so one agency's
// contract lands in another agency's book (and is then visible to it).
export default {
  id: "M204",
  what: "Flight contract write accepts ownerAgencyId from the body for a DMC caller",
  expect: ["S1-153f"],
  tests: ["tests/server/s1-153-159-flight-scope-coverage.integration.test.ts"],
  edits: [[
    "server/flight-routes.ts",
    "  const ownerId = platformActor ? text(b.ownerAgencyId) : req.auth!.agencyId!;",
    "  const ownerId = text(b.ownerAgencyId) || req.auth!.agencyId!;"
  ]]
};
