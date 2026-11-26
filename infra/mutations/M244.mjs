// Mutation M244 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M244",
  "what": "Araç kapasitesi aşımı reddedilmez (S1-264)",
  "expect": [
    "S1-264 an over-capacity vehicle is refused but an overlap is a warning"
  ],
  "tests": [
    "tests/server/transfer-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-ops-routes.ts",
      "        if (Number(vehicle.capacity) < pax) throw httpError(409, \"CAPACITY_EXCEEDED\");",
      "        if (false && Number(vehicle.capacity) < pax) throw httpError(409, \"CAPACITY_EXCEEDED\");"
    ]
  ]
};
