// Mutation M5 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M5",
  "what": "Back Office'i platform rolünden çıkar",
  "expect": [
    "09",
    "11",
    "12"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/http.ts",
      "role === \"system_admin\" || role === \"back_office\";",
      "role === \"system_admin\";"
    ]
  ]
};
