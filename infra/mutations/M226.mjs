export default {
  id: "M226",
  what: "SEARCH-STATE: route, tedarikçi hiç istenmemiş gibi davranır, supplier_test kaynağı ve partial durumu düşer",
  expect: [
    "SEARCH-STATE-I3: an operator supplier search without a client answers partial with supplier_test skipped"
  ],
  tests: ["tests/server/search-state.integration.test.ts"],
  edits: [
    [
      "server/app.ts",
      "...searchState({ ownCount: filteredWinners.length, supplierAsked,",
      "...searchState({ ownCount: filteredWinners.length, supplierAsked: false,"
    ]
  ]
};
