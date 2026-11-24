// Mutation M108 — S1-094 (#387): a zero-decimal currency grows a fractional part ("JPY 220." in the report and the reminder).
export default {
  "id": "M108",
  "what": "money() always writes a decimal point, so a zero-decimal currency (JPY) prints \"220.\"",
  "expect": [
    "S1-094b"
  ],
  "tests": [
    "tests/server/finance-ageing-money.test.ts"
  ],
  "edits": [
    [
      "server/finance-ageing.ts",
      "  const s = minorUnits > 0 ? `${whole}.${(v % unit).toString().padStart(minorUnits, \"0\")}` : whole;",
      "  const s = `${whole}.${(v % unit).toString().padStart(minorUnits, \"0\")}`;"
    ]
  ]
};
