// Mutation M411 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M411",
  "what": "S1-350 /api/me stops sending the caller's own e-mail and full name",
  "expect": [
    "S1-350a profile identity is never delivered: /api/me answers 200 without the e-mail and without the name (null), so the UI keeps the \"not sent by the server yet\" line"
  ],
  "tests": [
    "tests/server/s1-350-me-profile.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    res.json({ userId: req.auth!.sub, role: req.auth!.role, agencyId: req.auth!.agencyId, language: row.language,\n               email: row.email, name: row.full_name ?? null });",
      "    res.json({ userId: req.auth!.sub, role: req.auth!.role, agencyId: req.auth!.agencyId, language: row.language });"
    ]
  ]
};
