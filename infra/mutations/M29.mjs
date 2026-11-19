// Mutation M29 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M29",
  "what": "DMC can read AI runs (operator gate removed)",
  "expect": [
    "AP6"
  ],
  "tests": [
    "tests/server/ai-center.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/center-routes.ts",
      "  if (req.auth?.role !== \"system_admin\" && req.auth?.role !== \"back_office\")",
      "  if (req.auth?.role === undefined)"
    ]
  ]
};
