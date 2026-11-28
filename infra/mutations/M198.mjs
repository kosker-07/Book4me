// Mutation M198 — SEARCH-F1: unknown amenity text becomes a filter key (guessing instead of dropping).
export default {
  "id": "M198",
  "what": "Bilinmeyen olanak metni filtre anahtarı yapılır (tahmin)",
  "expect": [
    "F5 unknown amenity text is dropped and duplicate keys collapse"
  ],
  "tests": [
    "tests/server/search-filters.integration.test.ts"
  ],
  "edits": [
    [
      "server/search-filters.ts",
      "    if (key) keys.add(key);",
      "    if (key) keys.add(key); else keys.add(norm(text));"
    ]
  ]
};
