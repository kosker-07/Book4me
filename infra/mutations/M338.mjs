// Mutation M338 — the allow/deny conflict guard is removed: a deny list is stored over a stored allow list.
export default {
  "id": "M338",
  "what": "Supplier allow/deny list conflict guard removed: a deny list is stored on top of an allow list (S4-051e)",
  "expect": [
    "S4-051e"
  ],
  "tests": [
    "tests/server/supplier-query-limits.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/limits.ts",
      "    if (nextAllow.length && nextDeny.length) return { lists: code };\n",
      ""
    ]
  ]
};
