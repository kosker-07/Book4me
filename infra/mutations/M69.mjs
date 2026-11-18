// Mutation M69 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M69",
  "what": "Default DMC payment date off by one day (check-out +13 instead of +14)",
  "expect": [
    "S1-102a"
  ],
  "tests": [
    "tests/server/payment-schedule.test.ts"
  ],
  "edits": [
    [
      "server/payment-schedule.ts",
      "  const base = parseCheckOut(checkOut) + 14 * DAY_MS;",
      "  const base = parseCheckOut(checkOut) + 13 * DAY_MS;"
    ]
  ]
};
