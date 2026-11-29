// Mutation M354 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M354",
  "what": "Kiracısız bağlam joker sayılır: boş kiracı koruması kaldırılır (ASSIST-T8)",
  "expect": [
    "ASSIST-T8 a null-tenant context cannot read anything"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/tenant-assistant.ts",
      "  if (ctx.tenantId === null || ctx.tenantId === undefined || ctx.tenantId === \"\") throw new Error(\"TENANT_REQUIRED\");",
      "  if (false) throw new Error(\"TENANT_REQUIRED\");"
    ]
  ]
};
