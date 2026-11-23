// Mutation M150 — AG8 slice C (#568): the DMC run route drops the card gate, so a locked or switched-off
// 4CARE card still runs and spends tokens (S1-219 fail-closed guard).
export default {
  "id": "M150",
  "what": "Card gate dropped: a locked 4CARE card still runs and spends tokens",
  "expect": [
    "K5: S1-219 a locked or switched-off card fails closed and spends zero tokens"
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
