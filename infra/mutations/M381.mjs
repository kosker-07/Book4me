// Mutation M381 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M381",
  "what": "The data class is hard-coded to tenant-commercial, so the guest-reading owner assistant reaches a provider cleared only for tenant-commercial data",
  "expect": [
    "S2-A4-T05i"
  ],
  "tests": [
    "tests/server/ai-router.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/agents/tools-map.ts",
      "  return tools.some(tool => GUEST_READING_TOOLS.includes(tool.name)) ? \"guest-personal\" : \"tenant-commercial\";",
      "  return \"tenant-commercial\";"
    ]
  ]
};
