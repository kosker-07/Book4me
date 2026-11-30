// Mutation M234 — CRM-OPP-VALUE (#873, S1-182): the "value >= 0" check disappears, so a pipeline card
// accepts a negative amount and the book's totals turn wrong.
export default {
  "id": "M234",
  "what": "The value >= 0 check disappears: an opportunity is created or patched with a negative deal amount",
  "expect": [
    "S1-182: a negative, non-numeric or over-range value and an unknown currency are refused"
  ],
  "tests": [
    "tests/server/crm2-pipeline.test.ts"
  ],
  "edits": [
    [
      "server/crm/pipeline.ts",
      "const isValue = (v: unknown, currency?: string | null): v is number =>\n  typeof v === \"number\" && Number.isFinite(v) && v >= 0 && v <= maxValueForCurrency(currency ?? null) && hasValidDecimals(v, currency ?? null);",
      "const isValue = (v: unknown, currency?: string | null): v is number =>\n  typeof v === \"number\" && Number.isFinite(v) && v <= maxValueForCurrency(currency ?? null) && hasValidDecimals(v, currency ?? null);"
    ]
  ]
};
