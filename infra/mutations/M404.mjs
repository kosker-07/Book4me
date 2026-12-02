// Mutation M404 — INV-CAL-API-1 (#1542): PUT /api/admin/rate-plans/:id/calendar ignores releaseDays.
export default {
  "id": "M404",
  "what": "INV-CAL-API-1 (#1542): the calendar PUT drops releaseDays from the write, so the release window never restricts search",
  "expect": [
    "S1-021r calendar releaseDays / minStay: written for every day, omitted = unchanged, invalid = 400 → fails: release_days is not written"
  ],
  "tests": [
    "tests/server/s1-021-calendar-release-minstay.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "  const id = uuidParam(req), { dateFrom, dateTo, price, allotment, releaseDays, minStay } = req.body || {};",
      "  const id = uuidParam(req), { dateFrom, dateTo, price, allotment, minStay } = req.body || {};"
    ]
  ]
};
