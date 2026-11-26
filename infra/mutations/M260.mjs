// Mutation M260 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M260",
  "what": "Güvenilir cihazın 72 saatlik ömrü yok sayılır: süresi dolmuş cihaz ikinci adımı atlar",
  "expect": [
    "S1-129c an expired device no longer skips the second step"
  ],
  "tests": [
    "tests/server/s1-128-129-2fa-all-trusted-device.integration.test.ts"
  ],
  "edits": [
    [
      "server/trusted-device.ts",
      " AND expires_at>now()\",[user.id,hash(parsed.n)]);",
      "\",[user.id,hash(parsed.n)]);"
    ]
  ]
};
