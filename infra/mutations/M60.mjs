// Mutation M60 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M60",
  "what": "O1 onboarding gate removed: a closed DMC panel is reachable",
  "expect": [
    "S1-040"
  ],
  "tests": [
    "tests/server/dmc-onboarding.integration.test.ts"
  ],
  "edits": [
    [
      "server/http.ts",
      "    if (panelClosed && !gateExempt)\n      return res.status(403).json({ error: \"DMC_PANEL_CLOSED\" });",
      "    /* gate removed */"
    ]
  ]
};
