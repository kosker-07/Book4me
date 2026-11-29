// Mutation M14 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M14",
  "what": "Ana acenteye başka otel yönetimi aç",
  "expect": [
    "C1"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/dmc-credit.integration.test.ts",
    "tests/server/v1-flows.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== (await productParentAgencyId(req) ?? req.auth!.agencyId))\n    throw httpError(404, \"NOT_FOUND\");",
      ""
    ]
  ]
};
