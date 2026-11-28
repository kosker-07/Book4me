// Mutation M228 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M228",
  "what": "Offers stack instead of the best pct winning: two eligible offers add their percentages together",
  "expect": [
    "S1 SPO e — the highest pct wins and a tie goes to the lowest id"
  ],
  "tests": [
    "tests/server/special-offer-pricing.test.ts"
  ],
  "edits": [
    [
      "server/special-offer-pricing.ts",
      "    const a = Number(o.pct), b = Number(cur.pct);\n    return a > b || (a === b && o.id < cur.id) ? o : cur;",
      "    return { ...o, pct: Number(o.pct) + Number(cur.pct) };"
    ]
  ]
};
