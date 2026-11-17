// Mutation M8 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M8",
  "what": "Sorguya FOR UPDATE ekle",
  "expect": [
    "static"
  ],
  "unit": [
    "no explicit row locks"
  ],
  "tests": [
    "tests/server/rules.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      WHERE s.agency_id = $1 AND s.rate_plan_id = $2 AND s.active`,",
      "      WHERE s.agency_id = $1 AND s.rate_plan_id = $2 AND s.active FOR UPDATE OF s`,"
    ]
  ]
};
