// Mutation M119 — FX2 (#467, annex S1.9): a manually pinned rate is ignored, so the automatic rate always wins.
export default {
  "id": "M119",
  "what": "Manual FX pin ignored: search and pricing keep using the automatic rate while a pin is active",
  "expect": [
    "S1-098a",
    "S1-098b"
  ],
  "tests": [
    "tests/server/fx-override.integration.test.ts"
  ],
  "edits": [
    [
      "server/fx.ts",
      "       FROM fx_rate_overrides WHERE valid_until > now()",
      "       FROM fx_rate_overrides WHERE false"
    ]
  ]
};
