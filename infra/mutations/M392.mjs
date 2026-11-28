export default {
  id: "M392",
  what: "The merge holds target seats without the capacity check, so a full departure takes the bookings (S1-307m-b)",
  expect: ["S1-307m-b"],
  tests: ["tests/server/s1-307m-tour-merge.integration.test.ts"],
  edits: [
    [
      "server/tour-ops.ts",
      "  await holdTourSeats(db as any, target.id, movedPax);",
      "  await db.query(\"UPDATE tour_departures SET booked = booked + $2 WHERE id = $1\", [target.id, movedPax]);"
    ]
  ]
};
