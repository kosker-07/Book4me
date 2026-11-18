// Mutation M37 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M37",
  "what": "Location filtering after pagination hides matching hotel",
  "expect": [
    "J13 pagination filters location before slicing and validates bounds"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "const results = filteredWinners.slice(start, start + limit).map(w => {",
      "const results = winners.slice(start, start + limit).filter(w => !locationQuery || (byRatePlan.get(w.ratePlanId)!.hotel_name + ' ' + byRatePlan.get(w.ratePlanId)!.location).toLocaleLowerCase('tr').includes(locationQuery)).map(w => {"
    ]
  ]
};
