// Mutation M400 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
 "id": "M400",
 "what": "S1-018 list drops the Management/Commercial category predicate: a Management-only operator sees agency-bound users too",
 "expect": [
  "S1-018n: a Management-only operator's user list holds only users without an agency",
  "S1-018o: a Commercial-only operator gets the user list with only agency-bound users"
 ],
 "tests": [
  "tests/server/s1-2b-operator-departments.integration.test.ts"
 ],
 "edits": [
  [
   "server/admin-routes.ts",
   ")${category}",
   ")"
  ]
 ]
};
