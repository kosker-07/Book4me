// Mutation M319 — the per-minute cap is not enforced: a capped supplier is queried again in the same minute.
export default {
  "id": "M319",
  "what": "Supplier minute cap ignored: the search calls the supplier again after the cap is reached (S4-050)",
  "expect": [
    "S4-050a"
  ],
  "tests": [
    "tests/server/supplier-query-limits.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/limits.ts",
      "if (limits.perMinute !== null && minuteUsed >= limits.perMinute) return { allowed: false, limits, reason: \"MINUTE_CAP\" };",
      ""
    ]
  ]
};
