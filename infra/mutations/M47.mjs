// Mutation M47 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M47",
  "what": "J16c tenant hotel ownership bypass",
  "expect": [
    "J16"
  ],
  "tests": [
    "tests/server/tenant-404-admin-j16c.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== (await productParentAgencyId(req) ?? req.auth!.agencyId))\n    throw httpError(404, \"NOT_FOUND\");",
      "if (false && !isPlatformWide(req.auth!.role) && row.owner_agency_id !== (await productParentAgencyId(req) ?? req.auth!.agencyId))\n    throw httpError(404, \"NOT_FOUND\");"
    ]
  ]
};
