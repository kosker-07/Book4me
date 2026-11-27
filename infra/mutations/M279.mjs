// Mutation M279 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M279",
  "what": "Rezervasyon durumu kontrolü kaldırılır: onaysız/iptal rebooking de ücret keser",
  "expect": [
    "S1-056b: no fee unless the new booking is supplier-confirmed",
    "S1-056c: a failed or reverted rebooking creates no fee"
  ],
  "tests": [
    "tests/server/module-pricing.integration.test.ts"
  ],
  "edits": [
    [
      "server/module-pricing.ts",
      "  if (input.state !== \"confirmed\") return { posted: false, reason: \"NOT_CONFIRMED\" };",
      "  if (input.state === \"__never__\") return { posted: false, reason: \"NOT_CONFIRMED\" };"
    ]
  ]
};
