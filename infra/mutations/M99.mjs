// Mutation M99 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M99",
  "what": "Query analytics demand loses its tenant filter: a DMC reads every agency's demand and the operator rows",
  "expect": [
    "S4-018-2"
  ],
  "tests": [
    "tests/server/query-analytics.integration.test.ts"
  ],
  "edits": [
    [
      "server/query-analytics.ts",
      "      WHERE check_in BETWEEN $1::date AND $2::date AND ($3::uuid IS NULL OR agency_id = $3::uuid)\n      GROUP BY check_in, hotel_id ORDER BY check_in, hotel_id`, [from, to, agencyId]);",
      "      WHERE check_in BETWEEN $1::date AND $2::date AND ($3::uuid IS NULL OR TRUE)\n      GROUP BY check_in, hotel_id ORDER BY check_in, hotel_id`, [from, to, agencyId]);"
    ]
  ]
};
