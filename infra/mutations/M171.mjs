// Mutation M171 — S1-192 (#663): an approved change loses the tenant scope, so an approval raised by
// one tenant can change another tenant's booking.
export default {
  "id": "M171",
  "what": "changeBookingStatus approval applies platform-wide to any tenant's booking",
  "expect": [
    "S1-192b"
  ],
  "tests": [
    "tests/server/ai-panel-scope-s1-191-193.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/handlers.ts",
      "    const scope = a.tenant_id === null ? { sql: \"true\", params: [] as unknown[] } : { sql: \"b.agency_id = $4\", params: [a.tenant_id] };",
      "    const scope = { sql: \"true\", params: [] as unknown[] };"
    ]
  ]
};
