// Mutation M184 — S1-163: one unplaced or one extra guest is tolerated, so a 5/4 or 5/6 package is sold.
export default {
  "id": "M184",
  "what": "Pax–room match becomes \"within one\": a package with 1 unplaced passenger (5/4) or 1 extra guest (5/6) passes as if it matched",
  "expect": [
    "S1-163a",
    "S1-163c",
    "S1-163e"
  ],
  "tests": [
    "tests/server/s1-163-package-placement.test.ts"
  ],
  "edits": [
    [
      "server/package-placement.ts",
      "  if (pax === placed) return { ok: true, code: \"OK\", delta: 0, message: \"\" };",
      "  if (Math.abs(pax - placed) <= 1) return { ok: true, code: \"OK\", delta: 0, message: \"\" };"
    ]
  ]
};
