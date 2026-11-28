// Mutation M389 — GEO-1: the map box is accepted but never applied, so a buyer searching a small
// area around Antalya also gets Istanbul back. Kills GEO1-02 only (GEO1-05 keeps its tenant-scope
// assertion because a single-hotel DMC still matches its own box).
export default {
  "id": "M389",
  "what": "Search ignores the bbox filter: hotels outside the requested map area are returned",
  "expect": [
    "GEO1-02 bbox keeps only hotels inside the box"
  ],
  "tests": [
    "tests/server/geo-1-search.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "    const filteredWinners = bbox\n",
      "    const filteredWinners = bbox && false\n"
    ]
  ]
};
