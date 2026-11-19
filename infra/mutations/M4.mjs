// Mutation M4 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M4",
  "what": "Ana acente iptal engelini kaldır",
  "expect": [
    "08"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "if (nextStatus === \"cancelled\" && !isPlatformWide(req.auth!.role)) return res.status(403).json({ error: \"CANCEL_NOT_ALLOWED\" });",
      ""
    ]
  ]
};
