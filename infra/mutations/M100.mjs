// Mutation M100 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M100",
  "what": "Transfer contract validator loses the product capacity upper bound: a 101-seat product passes validation and reaches the INSERT",
  "expect": [
    "S1-200 d"
  ],
  "tests": [
    "tests/server/tr2a-transfer-contracts.test.ts"
  ],
  "edits": [
    [
      "server/validation.ts",
      "    if (!isInt(p?.capacity, 1, 100)) errors[at(\"capacity\")] = \"INTEGER_1_TO_100\";",
      "    if (!isInt(p?.capacity, 1, 1000)) errors[at(\"capacity\")] = \"INTEGER_1_TO_100\";"
    ]
  ]
};
