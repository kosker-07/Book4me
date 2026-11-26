// Mutation M241 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M241",
  "what": "Ödeme kapsam denetimini kaldır: bir DMC başka DMC'nin alt acentesine ödeme yazar (yabancı kimlik 404 yerine kabul)",
  "expect": [
    "S1-106: foreign books and foreign parties answer 404 identically; a sub-agency has no access"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "  const allowed = book === null\n    ? party?.type === \"master\"\n    : party?.type === \"sub\" && party.parent_agency_id === book;\n",
      "  const allowed = Boolean(party);\n"
    ]
  ]
};
