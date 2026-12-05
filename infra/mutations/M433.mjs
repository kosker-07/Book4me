// Mutation M433 — contract health unknown-board detector disabled (CI-3).
export default {
  "id": "M433",
  "what": "Unknown-board ('Contract rate') finding suppressed so S1-431a loses one expected finding",
  "expect": [
    "S1-431a"
  ],
  "tests": [
    "tests/server/s1-431-contract-health.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-health.ts",
      `rp.board_name === "Contract rate"`,
      `rp.board_name === false`
    ]
  ]
};
