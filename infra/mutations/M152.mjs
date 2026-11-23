// Mutation M152 — S4-010a (#571): the credential store saves the plaintext JSON instead of the ciphertext,
// so the api key and secret sit in the database as readable text.
export default {
  "id": "M152",
  "what": "Supplier credentials are stored in the clear: the encrypted value is replaced by the plaintext JSON",
  "expect": [
    "S4-010a-1"
  ],
  "tests": [
    "tests/server/supplier-credentials.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/credentials.ts",
      "    credentials_enc: encryptCredentials(input),",
      "    credentials_enc: JSON.stringify(input),"
    ]
  ]
};
