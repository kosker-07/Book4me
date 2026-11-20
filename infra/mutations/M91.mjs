// Mutation M91 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M91",
  "what": "A timed-out supplier call is logged as error instead of timeout, so S4-019 and the S4-020 timeout rate no longer see it",
  "expect": [
    "S4-019"
  ],
  "tests": [
    "tests/server/supplier-call-log.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/hotelbeds/client.ts",
      "outcome: timedOut(err) ? \"timeout\" : \"error\",",
      "outcome: \"error\","
    ]
  ]
};
