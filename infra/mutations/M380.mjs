// Mutation M380 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M380",
  "what": "A job with no eligible provider is counted as a terminal failure: the queued_no_provider branch is dropped, so it never waits for a provider to be enabled",
  "expect": [
    "S2-A4-T06b"
  ],
  "tests": [
    "tests/server/ai-inbound.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/jobs.ts",
      "    }else if(result.status===\"queued_no_provider\"){",
      "    }else if(result.status===\"queued_no_provider\" && false){"
    ]
  ]
};
