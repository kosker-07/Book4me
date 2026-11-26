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
      "    if (plan.contractServices !== undefined) { values.push(plan.contractServices); columns.push(`contract_services = $${values.length}`); }",
      "    if (plan.contractServices !== undefined) { values.push(agency.contract_services); columns.push(`contract_services = $${values.length}`); }"
    ]
  ]
};
