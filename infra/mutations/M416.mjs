// Mutation M416 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M416",
  "what": "S1-374b/S1-375 the preview inverts its capacity question: it names the rooms that already state a capacity",
  "expect": [
    "S1-374b",
    "S1-375"
  ],
  "tests": [
    "tests/server/contract-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "    capacityMissing: p.rooms.filter(r => !r.capacity).map(r => r.name),",
      "    capacityMissing: p.rooms.filter(r => r.capacity).map(r => r.name),"
    ]
  ]
};
