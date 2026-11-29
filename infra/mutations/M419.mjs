// Mutation M419 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M419",
  "what": "S1-377b the preview reports nothing open, so an unresolved contract reads as ready",
  "expect": ["S1-377b"],
  "tests": ["tests/server/contract-import.integration.test.ts"],
  "edits": [["server/contract-import-routes.ts", "    unread, questions, open: { unread: unread.length, questions: questions.length } });", "    unread, questions, open: { unread: 0, questions: 0 } });"]]
};
