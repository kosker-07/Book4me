// Mutation M10 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M10",
  "what": "Telefon doğrulamasını kaldır",
  "expect": [
    "17"
  ],
  "unit": [
    "validation: guest fields"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/validation.ts",
      "  if (typeof g.phone !== \"string\" || !PHONE_RE.test(g.phone.trim())) errors[\"guest.phone\"] = \"REQUIRED_VALID_PHONE\";",
      ""
    ],
    [
      "server/validation.ts",
      "phone: g.phone.trim(),",
      "phone: String(g.phone ?? \"\").trim(),"
    ]
  ]
};
