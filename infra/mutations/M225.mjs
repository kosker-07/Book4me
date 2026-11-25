export default {
  id: "M225",
  what: "SEARCH-STATE: herhangi bir sonuç yoksa (tamamlayıcı kaynak atlanmış olsa bile) no_offer döner, partial kaybolur",
  expect: [
    "SEARCH-STATE-3: an empty search with a skipped supplier is partial, not no_offer",
    "SEARCH-STATE-4: own winners with a skipped supplier is partial",
    "SEARCH-STATE-5: supplier offers alone are ok when the supplier answered"
  ],
  tests: ["tests/server/search-state.test.ts"],
  edits: [
    [
      "server/search-state.ts",
      "  const state: SearchResultState = supplierSkipped\n    ? \"partial\"\n    : ownCount === 0 && supplierOffers === 0\n      ? \"no_offer\"\n      : \"ok\";",
      "  const state: SearchResultState = ownCount === 0\n    ? \"no_offer\"\n    : \"ok\";"
    ]
  ]
};
