// Mutation M131 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
// A bid must stay append-only. This mutation adds the withdraw path the spec forbids (S1-131).
export default {
  "id": "M131",
  "what": "A bid becomes mutable: a DELETE route is exposed so a submitted bid can be withdrawn",
  "expect": [
    "RR-S1-03"
  ],
  "tests": [
    "tests/server/rr2-bids.integration.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/routes.ts",
      "/** The source DMC locks the buyer record to a winning eligible bid. The winner is never named in the body. */",
      "rateRelayRouter.delete(\"/api/rate-relay/requests/:id/bids/:bidId\", ...anyAgency, h(async (req, res) => {\n  await pool.query(\"DELETE FROM rate_relay_bids WHERE id = $1 AND request_id = $2\", [req.params.bidId, req.params.id]);\n  res.status(204).end();\n}));\n\n/** The source DMC locks the buyer record to a winning eligible bid. The winner is never named in the body. */"
    ]
  ]
};
