// Mutation M283 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M283",
  "what": "Ticari monitörde otel sahipliği koşulu düşürülür: her DMC tüm otellerin süresi dolan sözleşmelerini sayar",
  "expect": [
    "S1-199f commercial monitor: open DMC onboardings are operator-only, contracts stay in the caller's hotels"
  ],
  "tests": [
    "tests/server/s1-199-department-monitor.integration.test.ts"
  ],
  "edits": [
    [
      "server/department-monitor-routes.ts",
      "  return { sql: platform ? \"true\" : \"h.owner_agency_id = $1\", params: platform ? [] as unknown[] : [req.auth!.agencyId] as unknown[] };",
      "  return { sql: platform ? \"true\" : \"$1::uuid IS NOT NULL\", params: platform ? [] as unknown[] : [req.auth!.agencyId] as unknown[] };"
    ]
  ]
};
