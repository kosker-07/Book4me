// Mutation M151 — OUT2b (#570): the sandbox guard is removed, so a sandbox key takes real stock.
export default {
  "id": "M151",
  "what": "Sandbox API key takes real stock: the sandbox guard is bypassed, so the booking reserves inventory and blocks a live key",
  "expect": [
    "S4-008d"
  ],
  "tests": [
    "tests/server/out2b-sandbox-key.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      if (!sandbox) {",
      "      if (true) {"
    ]
  ]
};
