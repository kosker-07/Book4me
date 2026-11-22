// Mutation M67 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M67",
  "what": "Next-version conflict retry removed: concurrent contract saves surface the unique-version violation instead of taking the next version",
  "expect": [
    "S1-042d"
  ],
  "tests": [
    "tests/server/dmc-signatures.integration.test.ts"
  ],
  "edits": [
    [
      "server/onboarding-routes.ts",
      "      if (!versionRace || i >= attempts) throw error;",
      "      throw error;"
    ]
  ]
};
