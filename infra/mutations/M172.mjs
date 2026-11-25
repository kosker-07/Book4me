// Mutation M172 — FL1c: the owner scope is dropped from the confirm lookup, so one DMC can confirm another DMC's
// flight import. S1-151j must fail: a foreign import must answer 404.
export default {
  "id": "M172",
  "what": "Flight import confirm loses its owner scope: a foreign import id confirms instead of answering 404",
  "expect": [
    "S1-151j"
  ],
  "tests": [
    "tests/server/flight-import.integration.test.ts"
  ],
  "edits": [
    [
      "server/flight-import-routes.ts",
      "    `SELECT * FROM contract_imports WHERE id = $1 AND kind = 'flight' AND ${s.sql}`, [id, ...s.params])).rows[0];",
      "    `SELECT * FROM contract_imports WHERE id = $1 AND kind = 'flight' AND ($2 = $2 OR true)`, [id, ...s.params])).rows[0];"
    ]
  ]
};
