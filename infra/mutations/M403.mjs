// Mutation M403 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M403",
  "what": "Widen booking number regex to bare B- prefix so real B4B- references never match",
  "expect": ["S1-186a", "S1-186h"],
  "tests": ["tests/server/crm4b-complaint-mail.integration.test.ts"],
  "edits": [
    [
      "server/crm/complaint-mail.ts",
      "const BOOKING_NO_RE = /\\bB4B-\\d{8}\\b/i;",
      "const BOOKING_NO_RE = /\\bB-\\d{8}\\b/i;"
    ]
  ]
};
