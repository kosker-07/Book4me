// Mutation M90 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M90",
  "what": "Recovery settles a timed-out supplier booking before the 15 minute window: the first not-found lookup fails the booking, rejects it and releases its allotment",
  "expect": [
    "recovery that finds nothing after the 15 minute window fails the booking once: exception row, no ledger entry, allotment and credit released"
  ],
  "tests": [
    "tests/server/supplier-booking-state.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/recovery.ts",
      "    if (now.getTime() - new Date(row.created_at).getTime() < windowMs) {",
      "      if (now.getTime() - new Date(row.created_at).getTime() < 0) {"
    ]
  ]
};
