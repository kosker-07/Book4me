// Mutation M414 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M414",
  "what": "S1-375 the confirm no longer stops on a room whose capacity the file did not state",
  "expect": [
    "S1-375"
  ],
  "tests": [
    "tests/server/contract-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import-routes.ts",
      "    if (missing.length) throw httpError(400, \"ROOM_CAPACITY_REQUIRED\", { rooms: missing });",
      "    if (missing.length && false) throw httpError(400, \"ROOM_CAPACITY_REQUIRED\", { rooms: missing });"
    ]
  ]
};
