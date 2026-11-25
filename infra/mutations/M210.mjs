// Mutation M210 — a tour route appears without a task or tests behind it (S1-091 scope pin).
export default {
  "id": "M210",
  "what": "A GENIUS-style /api/agency/tours route is mounted although tours are not built",
  "expect": [
    "S1-091-1"
  ],
  "tests": [
    "tests/server/s1-091-092-tour-guide-supplier-mail.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "app.get(\"/api/agency/bookings/:id/voucher\", authenticate, roles(\"sub_agency\"), requireAgency, async (req: AuthedRequest, res, next) => {",
      "app.get(\"/api/agency/tours\", authenticate, roles(\"sub_agency\"), requireAgency, async (_req: AuthedRequest, res) => { res.json({ items: [] }); });\napp.get(\"/api/agency/bookings/:id/voucher\", authenticate, roles(\"sub_agency\"), requireAgency, async (req: AuthedRequest, res, next) => {"
    ]
  ]
};
