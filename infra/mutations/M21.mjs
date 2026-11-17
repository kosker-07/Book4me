// Mutation M21 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M21",
  "what": "Rezervasyonda uyruk uygunluğunu yeniden kontrol etme",
  "expect": [
    "N09",
    "N16"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  if (!e.eligible) throw httpError(409, \"NATIONALITY_NOT_ELIGIBLE\", { nationalities: e.matches.filter(m => !m.eligible).map(m => m.nationality) });",
      ""
    ]
  ]
};
