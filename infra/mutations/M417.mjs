// Mutation M417 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M417",
  "what": "S1-377h a period with no two-adult line takes the first other line as the room price",
  "expect": [
    "S1-377h",
    "S1-377j"
  ],
  "tests": [
    "tests/server/contract-formats.integration.test.ts"
  ],
  "edits": [
    [
      "server/contract-import/grid-reader.ts",
      "          const dbl = words.dbl ?? pp ?? words.room ?? words.pax2 ?? unitRate;",
      "          const dbl = words.dbl ?? pp ?? words.room ?? words.pax2 ?? unitRate ?? Object.values(words)[0];"
    ]
  ]
};
