export default {
  "id": "M394",
  "what": "A below-minimum fee above 100 is accepted: the range check drops its upper bound (S1-300h, S1-301f)",
  "expect": [
    "S1-300h",
    "S1-301f"
  ],
  "tests": [
    "tests/server/tour-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/tours.ts",
      "  if (belowMinFeePercent === null || belowMinFeePercent < 0 || belowMinFeePercent > 100)\n    fields.belowMinFeePercent = \"0..100\";",
      "  if (belowMinFeePercent === null || belowMinFeePercent < 0)\n    fields.belowMinFeePercent = \"0..100\";"
    ]
  ]
};
