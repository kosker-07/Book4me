// Mutation M138 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M138",
  "what": "The freeze fix is not audited: the mapping.frozen audit row is never written",
  "expect": [
    "S4-015c"
  ],
  "tests": [
    "tests/server/map2-suspicious.integration.test.ts"
  ],
  "edits": [
    [
      "server/mapping/routes.ts",
      "    await audit(db, actorId, null, \"mapping.frozen\", \"supplier_hotel\", String(req.params.id),\n      { after: { reason, hotelId: frozen.hotelId, affectedBookings: frozen.affectedBookings } });\n",
      ""
    ]
  ]
};
