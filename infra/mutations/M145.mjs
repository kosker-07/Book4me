// Mutation M145 — HB-GRANT (#527): a supplier product counts as granted without a rule, so the default is open.
export default {
  "id": "M145",
  "what": "Supplier visibility gate treats every buyer as granted when no rule exists (default open instead of closed)",
  "expect": [
    "HB-GRANT-1",
    "HB-GRANT-3",
    "HB-GRANT-5"
  ],
  "tests": [
    "tests/server/hotelbeds-grant.integration.test.ts"
  ],
  "edits": [
    [
      "server/suppliers/visibility.ts",
      "  return Boolean(row.allowed) && !row.denied;",
      "  return !row.denied;"
    ]
  ]
};
