// Mutation M288 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M288",
  "what": "İptal edilen satışın operasyon işi eşlenmez (S1-266)",
  "expect": [
    "S1-266d cancelling closes the operations job with history; a completed job is refused"
  ],
  "tests": [
    "tests/server/s1-261-transfer-cancel.integration.test.ts"
  ],
  "edits": [
    [
      "server/migrations/186_transfer_cancel.sql",
      "CREATE TRIGGER transfer_ops_job_from_cancel AFTER UPDATE OF status ON bookings\n  FOR EACH ROW EXECUTE FUNCTION transfer_ops_job_from_cancel();",
      "SELECT 1;"
    ]
  ]
};
