// Mutation M185 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
 "id": "M185",
 "what": "Department gate removed: a back-office operator reaches every department route",
 "expect": [
  "S1-014: a Finance-only operator gets Finance, is refused Reservations/Commercial, and /api/me lists one department",
  "S1-018: an unauthorised department is refused and an authorised one keeps the S1.1 404 equivalence"
 ],
 "tests": [
  "tests/server/s1-2b-operator-departments.integration.test.ts"
 ],
 "edits": [
  [
   "server/operator-departments.ts",
   "      if (!canOperator(access, department, module, action))\n        return res.status(403).json({ error: \"DEPARTMENT_FORBIDDEN\", department });\n",
   ""
  ]
 ]
};
