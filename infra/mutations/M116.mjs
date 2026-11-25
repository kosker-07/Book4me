// Mutation M116 — CRM5 (#381): the operator-only guard on supplier scores is removed, so a DMC asking for a
// supplier score gets 404 (no such subject for it) instead of the intended 403.
export default {
  "id": "M116",
  "what": "Supplier score visibility: the operator-only check is bypassed",
  "expect": [
    "S1-188-11"
  ],
  "tests": [
    "tests/server/crm-surveys.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/scores.ts",
      "  if (kind === \"supplier\") throw httpError(403, \"OPERATOR_ONLY\");",
      "  if (false && kind === \"supplier\") throw httpError(403, \"OPERATOR_ONLY\");"
    ]
  ]
};
