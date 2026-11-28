// Mutation M214 — S1-004a: the voucher's file properties name the buyer agency instead of the BED4BOOK brand.
export default {
  "id": "M214",
  "what": "Voucher PDF Author becomes the buyer agency name (brand replaced by buyer identity in the file)",
  "expect": [
    "S1-004a voucher file metadata carries the BED4BOOK brand only"
  ],
  "tests": [
    "tests/server/s1-004-file-brand.integration.test.ts"
  ],
  "edits": [
    [
      "server/voucher.ts",
      "        Author: \"BED4BOOK\",",
      "        Author: v.agencyName,"
    ]
  ]
};
