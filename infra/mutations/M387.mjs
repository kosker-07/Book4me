// Mutation M387 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M387",
  "what": "Reservation check dropped: parallel runs all get the month and call the provider after the quota is spent (S2-A2)",
  "expect": [
    "A2-T09 five parallel runs with room for one call reserve the month once, one provider call"
  ],
  "tests": [
    "tests/server/ai-pkg-meter.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/package.ts",
      "    if (remaining <= 0) return { granted: false, reservationId: null };",
      "    if (remaining <= 0 && false) return { granted: false, reservationId: null };"
    ]
  ]
};
