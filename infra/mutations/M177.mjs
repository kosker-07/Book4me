// Mutation M177 — S1-035 (#662): the booking transaction falls back to READ COMMITTED, so two concurrent
// bookings each read the exposure before either insert commits and both pass a one-slot credit limit.
export default {
  "id": "M177",
  "what": "Credit limit not serialized: concurrent bookings both pass the same limit (no SERIALIZABLE, no retry)",
  "expect": [
    "S1-035b"
  ],
  "tests": [
    "tests/server/credit-chain-s1-030-035.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    }, agencyId, \"SERIALIZABLE\");",
      "    }, agencyId);"
    ]
  ]
};
