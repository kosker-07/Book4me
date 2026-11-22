// Mutation M101 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M101",
  "what": "The lost-reason check disappears: an opportunity is lost without a reason (or 'other' without a note) and the book loses why the deal died",
  "expect": [
    "S1-182: lost needs a reason from the fixed list, and 'other' needs a note"
  ],
  "tests": [
    "tests/server/crm2-pipeline.test.ts"
  ],
  "edits": [
    [
      "server/crm/pipeline.ts",
      "  if (stageChanged && b.stage === \"lost\") {\n    // lost is reachable only from an open stage; a won deal and a lost deal are both terminal.\n    if (!(OPEN_STAGES as readonly string[]).includes(current.stage)) throw httpError(400, \"INVALID_TRANSITION\");\n    if (b.lostReason === undefined) throw httpError(400, \"LOST_REASON_REQUIRED\");\n    if (b.lostReason === \"other\" && !(typeof b.lostNote === \"string\" && b.lostNote.trim()))\n      throw httpError(400, \"LOST_NOTE_REQUIRED\");\n  } else if (stageChanged && NEXT_STAGE[current.stage] !== b.stage) throw httpError(400, \"INVALID_TRANSITION\");",
      "  if (stageChanged && NEXT_STAGE[current.stage] !== b.stage && b.stage !== \"lost\") throw httpError(400, \"INVALID_TRANSITION\");"
    ]
  ]
};
