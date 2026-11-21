// Mutation M86 — permit a percentage greater than the pricing contract allows.
export default {
  id: "M86",
  what: "Special-offer input validation accepts 101 percent",
  expect: ["S1-021-SPO1"],
  tests: ["tests/server/special-offers.integration.test.ts"],
  edits: [[
    "server/admin-routes.ts",
    'const MAX_SPECIAL_OFFER_PERCENT = 100;',
    'const MAX_SPECIAL_OFFER_PERCENT = 101;',
  ]],
};
