// Mutation M150 — AG8 slice C (#568): the DMC run route drops the card gate, so a locked or switched-off
// 4CARE card is still served (S1-176 / S1-219 fail-closed guard).
export default {
  "id": "M150",
  "what": "Card gate dropped: the run route serves a locked or switched-off 4CARE card",
  "expect": [
    "K3: S1-176 the run route serves only an on card and binds the tenant from the session"
  ],
  "tests": [
    "tests/server/ag8-4care-center.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/center-routes.ts",
      "  if (await careCardState(pool, agencyId) !== \"on\") return res.status(404).json({ error: \"NOT_FOUND\" });",
      "  if (false) return res.status(404).json({ error: \"NOT_FOUND\" });"
    ]
  ]
};
