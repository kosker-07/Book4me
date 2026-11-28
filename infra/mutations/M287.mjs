// Mutation M287 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M287",
  "what": "No-show transfer iptali ücreti düşer: ceza hiç yazılmaz (S1-261)",
  "expect": [
    "S1-261c a no-show transfer is cancelled for the full price and the reverse leaves only the fee"
  ],
  "tests": [
    "tests/server/s1-261-transfer-cancel.integration.test.ts"
  ],
  "edits": [
    [
      "server/migrations/186_transfer_cancel.sql",
      "    WHEN no_show THEN round(sell, mu)                        -- no-show upload: no refund at all",
      "    WHEN no_show THEN 0"
    ]
  ]
};
