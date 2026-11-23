// Mutation M89 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M89",
  "what": "The S4-016 visibility gate disappears: any sub_agency that sends supplier_test=hotelbeds reaches the supplier search and gets supplier TEST offers",
  "expect": [
    "S4-016-8"
  ],
  "tests": [
    "tests/server/hotelbeds-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    const supplierRequested = req.body?.supplier_test === \"hotelbeds\";\n    const supplierAsked = supplierRequested\n      && (agencyId === null ? operator : await supplierVisibleTo(pool, \"hotelbeds\", agencyId));",
      "    const supplierRequested = req.body?.supplier_test === \"hotelbeds\";\n    const supplierAsked = supplierRequested;"
    ]
  ]
};
