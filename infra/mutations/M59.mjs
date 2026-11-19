// Mutation M59 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M59",
  "what": "Expose support operator in a DMC write response",
  "expect": [
    "S1-063-3"
  ],
  "tests": [
    "tests/server/f7-support-mode.integration.test.ts"
  ],
  "edits": [
    [
      "server/dmc-routes.ts",
      "import { authenticateSupport } from \"./support-mode\";",
      "import { authenticateSupport } from \"./support-mode\";\nimport { currentContext } from \"./context\";"
    ],
    [
      "server/dmc-routes.ts",
      " res.json(result);",
      " res.json(currentContext()?.supportTenantId ? { ...result, operatorId: req.auth!.sub } : result);"
    ]
  ]
};
