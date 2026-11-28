// Mutation M370 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M370",
  "what": "Booking paging drops the id tie-break, so rows with an equal created_at get an unstable order across pages",
  "expect": [
    "LF1-19 paging over equal created_at keeps one stable order: three pages, three distinct rows"
  ],
  "tests": [
    "tests/server/list-filter-1.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "      WHERE ${page.sql} ORDER BY b.created_at ${dir}, b.id ${dir} LIMIT $${page.nextIndex}::int OFFSET $${page.nextIndex + 1}::int`,",
      "      WHERE ${page.sql} ORDER BY b.created_at ${dir} LIMIT $${page.nextIndex}::int OFFSET $${page.nextIndex + 1}::int`,"
    ]
  ]
};
