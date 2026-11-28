// Mutation M333 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M333",
  "what": "Tour vehicle capacity is not checked: a bus smaller than the booked pax is assigned (S1-308c goes green where it must be 409)",
  "expect": [
    "S1-308c"
  ],
  "tests": [
    "tests/server/tour-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-ops.ts",
      "    if (Number(vehicle.capacity) < Number(dep.pax)) throw httpError(409, \"CAPACITY_EXCEEDED\");",
      "    if (false) throw httpError(409, \"CAPACITY_EXCEEDED\");"
    ]
  ]
};
