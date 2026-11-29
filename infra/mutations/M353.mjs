// Mutation M353 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M353",
  "what": "Modül kapısı AND yerine OR ile açılır: paket kapalıyken operatör anahtarı modülü açar (ASSIST-T6/T7)",
  "expect": [
    "S1-20b module off answers 404 NOT_FOUND before any model call",
    "ASSIST-T6 a package that excludes the module stays closed even with the toggle on",
    "ASSIST-T7 an operator toggle set off closes a module the package includes"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tenant.ts",
      "  return permission && fromRow(permission) ? \"on\" : \"off\";",
      "  return permission && (permission.package_enabled || permission.agency_toggle !== false) ? \"on\" : \"off\";"
    ]
  ]
};
