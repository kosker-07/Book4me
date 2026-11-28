// Mutation M385 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M385",
  "what": "Router gives every attempt the same call number, so a fallback overwrites the timed-out call and only one provider call is ever metered (S2 A2+A4 join)",
  "expect": [
    "A2-T04c a router fallback and its late reply take their own call numbers"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/router.ts",
      "          if (attempt.callNo === undefined) attempt.callNo = nextCallNo++;",
      "          if (attempt.callNo === undefined) attempt.callNo = nextCallNo;"
    ]
  ]
};
