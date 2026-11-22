// Mutation M129 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M129",
  "what": "A DMC admin can enable the assistant for a user of another DMC: the tenant condition in the user lookup is dropped",
  "expect": [
    "S1-173a"
  ],
  "tests": [
    "tests/server/ai2-assistant-enable.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/assistant-enable.ts",
      "const dmcUserScope = `u.id = $1 AND u.active AND (u.agency_id = $2 OR a.parent_agency_id = $2)`;",
      "const dmcUserScope = `u.id = $1 AND u.active AND (u.agency_id = $2 OR a.parent_agency_id = $2 OR true)`;"
    ]
  ]
};
