// Mutation M32 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M32",
  "what": "transient AI provider error is never retried (mail lost)",
  "expect": [
    "IN11:"
  ],
  "tests": [
    "tests/server/ai-inbound.integration.test.ts",
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/jobs.ts",
      "  if(isTransientAiError(error)&&attempts<MAX_AI_JOB_ATTEMPTS){",
      "  if(false&&attempts<MAX_AI_JOB_ATTEMPTS){"
    ]
  ]
};
