// Mutation M258 — operator upload honours the owner in the request body (S1-250 regression).
export default {
  "id": "M258",
  "what": "Operatör yüklemesi gövdedeki ownerAgencyId değerini kullanır",
  "expect": [
    "S1-250 operator upload is BED4BOOK owned, no owner selection in the API"
  ],
  "tests": [
    "tests/server/s1-250-257-product-ownership.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  const platform = await platformOwnerAgency();\n  if (!platform) throw httpError(500, \"PLATFORM_OWNER_MISSING\");\n  return platform.id;",
      "  const platform = await platformOwnerAgency();\n  const chosen = (req.body || {}).ownerAgencyId;\n  if (typeof chosen === \"string\") return chosen;\n  if (!platform) throw httpError(500, \"PLATFORM_OWNER_MISSING\");\n  return platform.id;"
    ]
  ]
};
