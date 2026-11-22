// Mutation M137 — MAP3 (#498): the unmapped filter is inverted, so hotels the customer did not map
// disappear from the report and a complete mapping looks like it covers nothing.
export default {
 "id": "M137",
 "what": "Unmapped filter inverted: products without a customer code are not reported",
 "expect": [
  "S4-016a",
  "S4-016e"
 ],
 "tests": [
  "tests/server/map3-customer-mapping-check.integration.test.ts"
 ],
 "edits": [
  [
   "server/outbound/mapping-check.ts",
   "    .filter(product => !codesByHotel.has(product.id))",
   "    .filter(product => codesByHotel.has(product.id))"
  ]
 ]
};
