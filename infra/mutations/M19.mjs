// Mutation M19 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M19",
  "what": "Uyruk hariç tutma kuralını yok say",
  "expect": [
    "N04"
  ],
  "unit": [
    "eligibility: exclusion first"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts",
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/eligibility.ts",
      "  const excluded = rules.filter(r => r.type === \"exclude\" && appliesTo(r, nationality));",
      "  const excluded: NationalityRule[] = [];"
    ]
  ]
};
