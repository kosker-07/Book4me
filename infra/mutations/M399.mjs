// Mutation M399 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M399",
  "what": "Transfer import onayında sahiplik kaydı yerine çağıranın rolüne bakılınca kapsamı daraltılmış DMC'nin import'u operatör tarafından onaylanabilir",
  "expect": [
    "S1-203 f an operator confirming a DMC-owned import after the DMC lost transfer scope answers 403"
  ],
  "tests": [
    "tests/server/tr2b-transfer-contract-routes.test.ts"
  ],
  "edits": [
    [
      "server/transfer-contract-routes.ts",
      "  const platform = await platformOwnerAgency();\n  if (platform && platform.id === ownerAgencyId) return;\n",
      "  if (!isPlatformWide(_req.auth!.role)) await requireTransferScope(ownerAgencyId);\n"
    ]
  ]
};
