// Mutation M147 — FL1a: the required-field check is removed, so a form missing a required field is written.
// S1-150b must fail: a missing required field must answer 400 and write nothing.
export default {
  "id": "M147",
  "what": "Flight contract required-field check removed: an incomplete form is accepted instead of answering 400",
  "expect": [
    "S1-150b"
  ],
  "tests": [
    "tests/server/flight-contract.integration.test.ts"
  ],
  "edits": [
    [
      "server/flight-routes.ts",
      "  if (Object.keys(fields).length) throw httpError(400, \"INVALID_FLIGHT_CONTRACT\", { fields });",
      "  void fields;"
    ]
  ]
};
