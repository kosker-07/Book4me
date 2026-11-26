// Mutation M184 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
 "id": "M280",
 "what": "Per-user revocation is ignored: a revoked operator keeps the department template grant",
 "expect": [
  "S1-016: template + per-user override resolve together and a revocation always wins"
 ],
 "tests": [
  "tests/server/s1-2b-operator-departments.integration.test.ts"
 ],
 "edits": [
  [
   "server/operator-departments.ts",
   "  if (access.revokes.has(k)) return false;\n",
   ""
  ]
 ]
};
