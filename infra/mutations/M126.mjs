// Mutation M126 — OUT1a (#482): the key check only verifies the key id, so any secret is accepted.
export default {
  "id": "M126",
  "what": "API key secret ignored: an existing key id accepts any secret (wrong-secret requests are not rejected)",
  "expect": [
    "S4-006b"
  ],
  "tests": [
    "tests/server/out1a-outbound-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/outbound-api.ts",
      "    if (!record || !secretMatches(secret, record.secret_hash))",
      "    if (!record)"
    ]
  ]
};
