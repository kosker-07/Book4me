// Mutation M155 — RR5 price freshness (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M155",
  "what": "RR5 fiyat tazeliği bozulur: sınır 2 saate çıkar, 3600 sn sınırı ve bayat anlık görüntü reddi kaldırılır",
  "expect": [
    "S1-136a",
    "S1-136b",
    "S1-136d",
    "S1-136e"
  ],
  "tests": [
    "tests/server/rr5-price-freshness.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/freshness.ts",
      "export const PRICE_MAX_AGE_SECONDS = 3600;",
      "export const PRICE_MAX_AGE_SECONDS = 7200;"
    ],
    [
      "server/rateRelay/freshness.ts",
      "  const tooOld = ageSeconds > PRICE_MAX_AGE_SECONDS;",
      "  const tooOld = ageSeconds >= PRICE_MAX_AGE_SECONDS;"
    ],
    [
      "server/rateRelay/freshness.ts",
      "  if (tooOld) throw new StaleSnapshotError(ageSeconds);",
      "  if (false) throw new StaleSnapshotError(ageSeconds);"
    ]
  ]
};
