// Mutation M153 — S4-010b (#571): a failed supplier response is logged as ok, so the call log no longer
// records the error outcome and the S4-020 error rate goes blind.
export default {
  "id": "M153",
  "what": "A failed supplier call is logged as ok instead of error, so the call log loses the error outcome",
  "expect": [
    "S4-010b-2"
  ],
  "tests": [
    "tests/server/supplier-call-log-wiring.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/hotelbeds/client.ts",
      "      durationMs: Date.now() - startedAt, outcome: res.ok ? \"ok\" : \"error\",",
      "      durationMs: Date.now() - startedAt, outcome: \"ok\","
    ]
  ]
};
