// Mutation M176 — S1-032 (#662): the DMC's operator-set line is ignored, so a sub-agency only ever meets its own
// limit and an over-limit booking of the DMC group never lands in the operator queue.
export default {
  "id": "M176",
  "what": "Operator (DMC) credit line ignored: only the sub-agency's own limit is compared",
  "expect": [
    "S1-032b"
  ],
  "tests": [
    "tests/server/credit-chain-s1-030-035.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  return (row?.own_over === true ? \"sub\" : row?.dmc_over === true ? \"dmc\" : null) as \"sub\" | \"dmc\" | null;",
      "  return (row?.own_over === true ? \"sub\" : null) as \"sub\" | \"dmc\" | null;"
    ]
  ]
};
