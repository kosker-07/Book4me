export default {
  id: "M395",
  what: "A cancelled departure stays sellable: the seat hold ignores ops_status (S1-307f)",
  expect: ["S1-307f"],
  tests: ["tests/server/s1-307-tour-below-min.integration.test.ts"],
  edits: [
    [
      "server/tour-sale.ts",
      "      WHERE id = $1 AND sale_open AND ops_status <> 'cancelled' AND booked + $2 <= capacity`, [departureId, seats]);",
      "      WHERE id = $1 AND sale_open AND booked + $2 <= capacity`, [departureId, seats]);"
    ]
  ]
};
