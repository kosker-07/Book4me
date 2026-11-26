// Mutation M182 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M182",
  "what": "Hatırlatma kuralı uçlarındaki modül kapısını kaldır: kapalı CRM yeniden rol + tenant ile açılır",
  "expect": [
    "S1-011c: a closed CRM module closes the reminder rules for that DMC, read and write",
    "S1-013c: a module the package switched off is closed for its agencies, including open sessions",
    "S1-013c: the operator toggle is per agency - closing CRM for DMC A leaves DMC B open",
    "S1-011c: a contract without CRM closes the module even when package and toggle are open"
  ],
  "tests": [
    "tests/server/s1-011-013-module-gate.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm-routes.ts",
      "  if (!(await crmAllowed(req.auth!.agencyId, req.auth!.role, req.auth!.sub)))\n    throw httpError(403, \"CRM_NOT_ENABLED\");\n",
      ""
    ]
  ]
};
