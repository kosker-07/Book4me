// Mutation M62 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M62",
  "what": "Drop agent id format guard (raw path parameter reaches the update)",
  "expect": [
    "AP8"
  ],
  "tests": [
    "tests/server/ai-center.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/center-routes.ts",
      "  if (!AGENT_ID_RE.test(String(req.params.id))) return res.status(400).json({ error: \"INVALID_INPUT\" });",
      "  /* guard removed */"
    ]
  ]
};
