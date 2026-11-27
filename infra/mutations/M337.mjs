export default {
  id: "M337",
  what: "Guide cash hand-over skips the open-balance check, so the office can receipt more than the guide holds (S1-091e)",
  expect: ["S1-091e"],
  tests: ["tests/server/tour-ops-2.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  if (amountMinor > balance.openMinor) throw httpError(409, \"HANDOVER_EXCEEDS_BALANCE\");",
      "  if (false) throw httpError(409, \"HANDOVER_EXCEEDS_BALANCE\");"
    ]
  ]
};
