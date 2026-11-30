// Mutation M261 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M261",
  "what": "Doğrulanmış cihaz hiç kabul edilmez: çerez doğru olsa da ikinci adım her girişte tekrar istenir",
  "expect": [
    "S1-129b a valid device skips the second step and is audited"
  ],
  "tests": [
    "tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts"
  ],
  "edits": [
    [
      "server/trusted-device.ts",
      "  return row.rowCount===1;",
      "  return false;"
    ]
  ]
};
