// Mutation M259 — the operator accepts any sub-agency as a buyer of its own product (S1-253 leak).
export default {
  "id": "M259",
  "what": "Yabancı alt acente operatörün kendi ürününe alıcı olarak kabul edilir",
  "expect": [
    "S1-253 operator sale targets exclude DMC sub-agencies and include operator sub-agencies"
  ],
  "tests": [
    "tests/server/s1-250-257-product-ownership.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "      \"SELECT id, name FROM agencies WHERE type = 'sub' AND active AND parent_agency_id = $1 ORDER BY name, id\",\n      [platform?.id ?? null]);",
      "      \"SELECT id, name FROM agencies WHERE type = 'sub' AND active ORDER BY name, id\");"
    ],
    [
      "server/admin-routes.ts",
      "      if (target.type !== \"sub\" || target.parent_agency_id !== platform?.id) throw httpError(404, \"NOT_FOUND\");",
      "      if (target.type !== \"sub\") throw httpError(404, \"NOT_FOUND\");"
    ]
  ]
};
