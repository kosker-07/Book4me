// Mutation M127 — OUT1a (#482): the customer markup is dropped, so outbound offers show the net price.
export default {
  "id": "M127",
  "what": "Customer markup ignored: outbound offers are priced without the customer's markup percent",
  "expect": [
    "S4-007b"
  ],
  "tests": [
    "tests/server/out1a-outbound-api.integration.test.ts"
  ],
  "edits": [
    [
      "server/outbound-api.ts",
      "        markup: { type: \"percent\", value: row.markup_percent },",
      "        markup: { type: \"percent\", value: \"0\" },"
    ]
  ]
};
