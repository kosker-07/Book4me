// Mutation M352 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M352",
  "what": "Kapsam yüklemi genişletilir: her kiracı her rezervasyonu görür (S1-20c)",
  "expect": [
    "S1-20c sub-agency book scope hides another tenant even through a prompt-injection field"
  ],
  "tests": [
    "tests/server/assist-tenant.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/tenant-assistant.ts",
      "const BOOK_SCOPE = \"(b.agency_id=$1 OR h.owner_agency_id=$1)\";",
      "const BOOK_SCOPE = \"(b.agency_id IS NOT NULL OR h.owner_agency_id=$1)\";"
    ]
  ]
};
