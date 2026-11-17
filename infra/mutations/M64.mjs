// Mutation M64 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M64",
  "what": "S1-113 intervention gate bypassed for one action (takeover)",
  "expect": [
    "S1-113a"
  ],
  "tests": [
    "tests/server/booking-intervention.integration.test.ts"
  ],
  "edits": [
    [
      "server/permissions.ts",
      "  return i.grants[i.action] === true;",
      "  return i.action === \"takeover\" || i.grants[i.action] === true;"
    ]
  ]
};
