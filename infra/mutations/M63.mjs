// Mutation M63 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M63",
  "what": "BED4BOOK service fee becomes a fixed 2 % instead of the DMC's own rate",
  "expect": [
    "S1-100",
    "S1-101"
  ],
  "tests": [
    "tests/server/commercial-terms.integration.test.ts"
  ],
  "edits": [
    [
      "server/pricing.ts",
      "export function platformFeeMinor(netMinor: number, percent: string | number, digits = 2): number {",
      "export function platformFeeMinor(netMinor: number, percent: string | number, digits = 2): number {\n  percent = \"2\";"
    ]
  ]
};
