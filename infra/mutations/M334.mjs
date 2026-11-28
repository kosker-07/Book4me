// Mutation M334 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M334",
  "what": "Tour status chain is not enforced: planned jumps straight to started (S1-309a goes green where it must be 409)",
  "expect": [
    "S1-309a"
  ],
  "tests": [
    "tests/server/tour-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-ops.ts",
      "  if (!TOUR_OPS_TRANSITIONS[from].includes(target))\n    throw httpError(409, \"INVALID_TRANSITION\", { from, to: target });",
      "  if (false)\n    throw httpError(409, \"INVALID_TRANSITION\", { from, to: target });"
    ]
  ]
};
