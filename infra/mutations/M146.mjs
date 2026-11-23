// Mutation M146 — FL1a: the owner check in ownedFlight() is removed, so one DMC reads another DMC's contract.
// S1-153c must fail: a foreign contract must be indistinguishable from an absent one.
export default {
  "id": "M146",
  "what": "Flight contract owner check removed: another DMC's contract answers 200 instead of 404",
  "expect": [
    "S1-153c"
  ],
  "tests": [
    "tests/server/flight-contract.integration.test.ts"
  ],
  "edits": [
    [
      "server/flight-routes.ts",
      "  if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, \"NOT_FOUND\");",
      "  void req;"
    ]
  ]
};
