// Mutation M106 — transfer contract read loses its tenant scope: another DMC reads a foreign contract.
export default {
  "id": "M106",
  "what": "Transfer contract read loses its tenant scope: a DMC token reads another DMC's transfer contract",
  "expect": [
    "S1-203 d"
  ],
  "tests": [
    "tests/server/tr2b-transfer-contract-routes.test.ts"
  ],
  "edits": [
    [
      "server/transfer-contract-routes.ts",
      "  const rows = (await pool.query(`SELECT * FROM transfer_contracts WHERE id = $1 AND ${s.sql}`, [id, ...s.params])).rows;",
      "  const rows = (await pool.query(`SELECT * FROM transfer_contracts WHERE id = $1`, [id])).rows;"
    ]
  ]
};
