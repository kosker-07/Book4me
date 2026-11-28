// Mutation M31 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M31",
  "what": "quote token readable",
  "expect": [
    "quotes:"
  ],
  "unit": [
    "quotes: encrypted q3"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/quotes.ts",
      "  const body = `${iv.toString(\"base64url\")}.${encrypted.toString(\"base64url\")}.${cipher.getAuthTag().toString(\"base64url\")}`;\n  return kid ? `${TOKEN_PREFIX}.${kid}.${body}` : `${LEGACY_PREFIX}.${body}`;",
      "  const body = `${iv.toString(\"base64url\")}.${encrypted.toString(\"base64url\")}.${cipher.getAuthTag().toString(\"base64url\")}`;\n  return `q2.${Buffer.from(JSON.stringify(payload)).toString(\"base64url\")}.plain`;"
    ]
  ]
};
