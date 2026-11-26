// Mutation M231 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M231",
  "what": "Operatör plan yazımı sözleşme servislerini kaydeder gibi audit eder ama DMC'ye yazmaz: paket kaydedilir, modüller açılmaz",
  "expect": [
    "AP-1: the operator sets a package and services, and exactly those modules open"
  ],
  "tests": [
    "tests/server/agency-plan.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "    await client.query(\"UPDATE agencies SET package_id = $1, contract_services = $2 WHERE id = $3\",\n      [after.packageId, after.contractServices, id]);",
      "    await client.query(\"UPDATE agencies SET package_id = $1 WHERE id = $2\",\n      [after.packageId, id]);"
    ]
  ]
};
