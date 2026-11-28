// Mutation M290 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M290",
  "what": "Kuru olmayan transfer sessizce düşer: liste boş döner, para birimi bildirilmez (S1-260)",
  "expect": [
    "TRF-FX-a a route whose only product has no fresh rate answers 409 FX_RATE_UNAVAILABLE with the currency",
    "TRF-FX-b a stale currency drops only its own offers and is named in fxUnavailable"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale-routes.ts",
      "    if (!fxRate) { fxUnavailable.add(currency); return []; }",
      "    if (!fxRate) return [];"
    ]
  ]
};
