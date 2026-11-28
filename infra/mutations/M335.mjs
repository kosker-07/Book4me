// Mutation M335 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M335",
  "what": "Pick-up notice skips the supplier: only the guest gets the mail (S1-310c goes green where it must queue two)",
  "expect": [
    "S1-310c"
  ],
  "tests": [
    "tests/server/tour-ops.integration.test.ts"
  ],
  "edits": [
    [
      "server/tour-ops.ts",
      "  if (/.+@.+/.test(supplier)) recipients.push({ to: supplier, hotel: \"\", pickupTime: \"\" });",
      "  if (false) recipients.push({ to: supplier, hotel: \"\", pickupTime: \"\" });"
    ]
  ]
};
