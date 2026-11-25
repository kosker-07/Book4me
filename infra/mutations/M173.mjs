// Mutation M173 — FL1g: the booking is written but the block is not decremented, so the same seats sell twice.
// S1-152g must fail: the remaining allotment must drop by the seats sold.
export default {
  "id": "M173",
  "what": "Charter booking does not persist the decrement: the departure keeps its old allotment after the sale",
  "expect": [
    "S1-152g"
  ],
  "tests": [
    "tests/server/flight-block.integration.test.ts"
  ],
  "edits": [
    [
      "server/flight-booking-routes.ts",
      "    await client.query(\"UPDATE flight_departures SET allotment = $2, updated_at = now() WHERE id = $1\", [departureId, left]);",
      "    await client.query(\"UPDATE flight_departures SET allotment = $2, updated_at = now() WHERE id = $1\", [departureId, row.allotment]);"
    ]
  ]
};
