// Mutation M300 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M300",
  "what": "Transfer modülü kapalıyken açılır: paketsiz ajans ve boş sözleşme listesi geçer (S1.3, S1.27)",
  "expect": [
    "TRF-SCOPE-a an agency without a package cannot see or sell transfers",
    "TRF-SCOPE-b an empty contract service list does not open the transfer module"
  ],
  "tests": [
    "tests/server/trf-sale-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/transfer-sale.ts",
      "            coalesce((SELECT pm.enabled FROM package_modules pm\n                       WHERE pm.package_id = a.package_id AND pm.module = 'transfer'), false) AS package_ok,",
      "            coalesce((SELECT pm.enabled FROM package_modules pm\n                       WHERE pm.package_id = a.package_id AND pm.module = 'transfer'), a.package_id IS NULL) AS package_ok,"
    ],
    [
      "server/transfer-sale.ts",
      "  if (!row.package_ok || toggleOff || !services.includes(\"transfer\"))",
      "  if (!row.package_ok || toggleOff || (services.length > 0 && !services.includes(\"transfer\")))"
    ]
  ]
};
