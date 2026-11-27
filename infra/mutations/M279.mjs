// Mutation M279 — the booking row loses the seal, so the booking response and the documents never carry it (S1-259).
export default {
  "id": "M279",
  "what": "Rezervasyon kaydı mührü düşürür: yanıt ve belgeler mührü taşımaz (S1-259)",
  "expect": [
    "S1-259e a DMC-own sale carries the seal in the booking response and on the proforma"
  ],
  "tests": [
    "tests/server/resale-seal.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "         sale.specialOfferSeal]);",
      "         false]);"
    ]
  ]
};
