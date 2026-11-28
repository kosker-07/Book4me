// Mutation M164 — S1-194 (#654): a tool that read a record no longer contributes a source, so the panel
// answer carries no link back to the record it is about.
export default {
  "id": "M164",
  "what": "Runtime drops the sources a tool read: an answer that used a booking carries no source link",
  "expect": [
    "S1-194a:"
  ],
  "tests": [
    "tests/server/ai-panel-sources.test.ts"
  ],
  "edits": [
    [
      "server/ai/runtime.ts",
      "          addSources(tool, call.input, out);",
      "          void tool;"
    ]
  ]
};
