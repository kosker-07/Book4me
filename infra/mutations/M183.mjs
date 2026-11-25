// Mutation M183 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M183",
  "what": "Operatör de DMC sözleşmesine sokulur: platform kuralları modül kapısına takılır",
  "expect": [
    "S1-011c: the operator is not inside a DMC contract and keeps the platform rules"
  ],
  "tests": [
    "tests/server/s1-011-013-module-gate.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm-routes.ts",
      "  if (isPlatformWide(req.auth!.role)) return;",
      "  if (isPlatformWide(req.auth!.role) && req.auth!.agencyId) return;"
    ]
  ]
};
