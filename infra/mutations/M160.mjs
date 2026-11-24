// Mutation M160 — OUT1b (#632): an API customer whose account was disabled still authenticates, so a
// revoked customer keeps reading the catalogue. Killed by S4-006e.
export default {
  "id": "M160",
  "what": "A disabled API customer still authenticates: the customer-active check is dropped from the key lookup",
  "expect": [
    "S4-006e"
  ],
  "tests": [
    "tests/server/out1b-s4-006-007.integration.test.ts"
  ],
  "edits": [
    [
      "server/outbound-api.ts",
      "        WHERE k.key_id = $1 AND k.active AND c.active`, [keyId]);",
      "        WHERE k.key_id = $1 AND k.active`, [keyId]);"
    ]
  ]
};
