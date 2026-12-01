// Mutation M298 — CRM5 (#381, S1-187): the hotel ownership check is bypassed, so a DMC can read the score of
// any hotel, including another DMC's.
export default {
  "id": "M298",
  "what": "Hotel score visibility: a DMC may read any hotel score",
  "expect": [
    "CRM5-V2"
  ],
  "tests": [
    "tests/server/crm-surveys.integration.test.ts"
  ],
  "edits": [
    [
      "server/crm/scores.ts",
      "  if (!owned) throw httpError(404, \"SCORE_NOT_FOUND\");",
      "  if (!owned && false) throw httpError(404, \"SCORE_NOT_FOUND\");"
    ]
  ]
};
