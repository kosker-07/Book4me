// Mutation M293 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M293",
  "what": "Plan rotası sözleşme kapsamını doğrulamaz: bilinmeyen bir modül sözleşmeye yazılır (400 INVALID_MODULES yerine 200)",
  "expect": [
    "AP-3: roles, target type and unknown ids fail closed"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "contractServices.some(m => !MODULES.includes(m as Module))",
      "false"
    ]
  ]
};
