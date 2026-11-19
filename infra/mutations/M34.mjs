// Mutation M34 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M34",
  "what": "Owner notification failure aborts approval",
  "expect": [
    "OW5"
  ],
  "tests": [
    "tests/server/ai-owner.integration.test.ts",
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/store.ts",
      "      } catch (error) {\n        console.error(\"owner notification failed after approval creation\", error);\n      }",
      "      } catch (error) {\n        throw error;\n      }"
    ]
  ]
};
