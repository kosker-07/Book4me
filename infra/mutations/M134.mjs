// Mutation M134 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M134",
  "what": "Booking path drops the sellability gate: a hotel with an unconfirmed supplier mapping can be booked directly",
  "expect": [
    "S4-012"
  ],
  "tests": [
    "tests/server/map1-mapping.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      await assertHotelSellable(client, sale.hotelId);\n",
      ""
    ]
  ]
};
