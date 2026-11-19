// Mutation M27 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M27",
  "what": "extra_range toplam gün sınırını kaldır",
  "expect": [
    "T05b"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/hotel-inventory-verification.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  if (totalDays > 400) throw httpError(400, \"DATE_RANGE_TOO_LONG\", { days: totalDays, max: 400 });",
      ""
    ]
  ]
};
