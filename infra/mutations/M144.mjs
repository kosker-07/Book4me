// Mutation M144 — AI6 (#518, S1.20 / S1-177): the development request read drops the tenant filter,
// so one DMC sees another DMC's development requests (and the 404 becomes 200).
export default {
  "id": "M144",
  "what": "Development request box drops the tenant filter: a DMC sees another DMC's requests",
  "expect": [
    "S1-177b"
  ],
  "tests": [
    "tests/server/ai6-dev-request-box.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/dev-requests.ts",
      "    : { clause: \" AND tenant_id=$1\", params: [await tenantOf(db, holder)] as unknown[] };",
      "    : { clause: \"\", params: [] as unknown[] };"
    ]
  ]
};
