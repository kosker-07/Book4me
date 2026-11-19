// Mutation M30 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M30",
  "what": "seller DMC identity reaches the AI model",
  "expect": [
    "AG11"
  ],
  "tests": [
    "tests/server/agent-platform.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/platform.ts",
      "    b.total, b.currency, h.name AS hotel_name, r.name AS room_name, a.name AS agency_name`;",
      "    b.total, b.currency, h.name AS hotel_name, h.owner_agency_id, r.name AS room_name, a.name AS agency_name`;"
    ]
  ]
};
