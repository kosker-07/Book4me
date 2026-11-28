// Mutation M314 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M314",
  "what": "Tour scope gate removed: a DMC without the Tour contract scope loads and reads tours (S1-302a goes green where it must be 403)",
  "expect": [
    "S1-302a"
  ],
  "tests": [
    "tests/server/tour-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-routes.ts",
      "  if (!(await tourAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, \"TOUR_NOT_ENABLED\");",
      "  void tourAllowed;"
    ]
  ]
};
