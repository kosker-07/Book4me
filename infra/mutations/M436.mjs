// Mutation M436 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M436",
  "what": "S1-380 the combine group is ignored: long stay and honeymoon are both deducted",
  "expect": [
    "S1-380a"
  ],
  "tests": [
    "tests/server/contract-price.integration.test.ts"
  ],
  "edits": [
    [
      "server/special-offer-pricing.ts",
      "for (const o of eligible) groups.set(groupKey(o), [...(groups.get(groupKey(o)) ?? []), o]);",
      "for (const o of eligible) groups.set(o.id, [o]);"
    ]
  ]
};
