// Mutation M299 — CRM5-ALERTS (#1109, S1-188): the acknowledgement drops its state predicate, so a second
// ack of an already-acked alert succeeds instead of answering 409 and overwrites the first ack's identity.
export default {
  "id": "M299",
  "what": "Alert acknowledgement: a second ack overwrites the first instead of 409",
  "expect": [
    "CRM5-A3"
  ],
  "tests": [
    "tests/server/crm-score-alerts.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/scores.ts",
      "        WHERE id = $1 AND state = 'open' RETURNING *",
      "        WHERE id = $1 AND state = state RETURNING *"
    ]
  ]
};
