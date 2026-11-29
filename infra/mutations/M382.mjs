// Mutation M382 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M382",
  "what": "S1-347 product write falls back to the child agency when the parent link is gone",
  "expect": [
    "S1-347j revoked flag between guard and owner lookup → 403, no row under the child or the parent",
    "S1-347k a sub-agency with no parent is denied on import list/confirm, never scoped to the child id"
  ],
  "tests": [
    "tests/server/prod-perm.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "    if (!parent) throw httpError(403, \"PRODUCT_LOAD_REVOKED\");\n    const cached = (req as CachedProductOwner).productOwnerAgencyId;\n    if (cached !== undefined && cached !== parent) throw httpError(403, \"PRODUCT_LOAD_REVOKED\");",
      "    if (!parent) return req.auth!.agencyId as string;"
    ]
  ]
};
