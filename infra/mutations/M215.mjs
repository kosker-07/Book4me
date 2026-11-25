// Mutation M215 — S1-004b/S1-005: the proforma's file properties carry the supplier DMC's contract code.
export default {
  "id": "M215",
  "what": "Proforma PDF Keywords leak the hidden supplier's contract code into the file properties",
  "expect": [
    "S1-004b proforma file metadata carries the BED4BOOK brand only"
  ],
  "tests": [
    "tests/server/s1-004-file-brand.integration.test.ts"
  ],
  "edits": [
    [
      "server/proforma.ts",
      "Keywords: `BED4BOOK proforma ${p.number} ${p.bookingNo}`",
      "Keywords: `BED4BOOK proforma ${p.number} ${p.contractCode}`"
    ]
  ]
};
