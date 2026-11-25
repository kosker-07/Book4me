// Mutation M203 — S1-153e: the flight gate is dropped from the contract detail route, so a DMC whose Flight
// package is closed reads its own contract through the detail API while the list and the write stay gated.
export default {
  id: "M203",
  what: "Flight scope gate removed from the contract detail route",
  expect: ["S1-153e"],
  tests: ["tests/server/s1-153-159-flight-scope-coverage.integration.test.ts"],
  edits: [[
    "server/flight-routes.ts",
    "contracts/:id\", ...managers, h(async (req, res) => {\n  await requireFlight(pool, req);\n  const id = uuidParam(req);",
    "contracts/:id\", ...managers, h(async (req, res) => {\n  const id = uuidParam(req);"
  ]]
};
