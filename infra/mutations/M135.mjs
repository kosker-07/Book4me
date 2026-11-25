// Mutation M135 — OUT2 (#495): the Idempotency-Key is ignored, so a replay creates a second booking.
export default {
 "id": "M135",
 "what": "Idempotency-Key ignored for API bookings: a repeated key creates a duplicate booking",
 "expect": [
  "S4-008a",
  "S4-008b"
 ],
 "tests": [
  "tests/server/out2-api-booking.integration.test.ts"
 ],
 "edits": [
  [
   "server/app.ts",
   "      .digest(\"hex\");\n    const result = await withTransaction(async client => {\n      const claim = await client.query(\n        \"INSERT INTO idempotency_keys(agency_id, key, response, request_hash) VALUES ($1,$2,'{}'::jsonb,$3) ON CONFLICT DO NOTHING\",\n        [agencyId, idempotencyKey, requestHash]);\n      if (claim.rowCount === 0) {",
   "      .digest(\"hex\");\n    const result = await withTransaction(async client => {\n      const claim = await client.query(\n        \"INSERT INTO idempotency_keys(agency_id, key, response, request_hash) VALUES ($1,$2,'{}'::jsonb,$3) ON CONFLICT DO NOTHING\",\n        [agencyId, idempotencyKey, requestHash]);\n      if (claim.rowCount === 0 && !idempotencyKey) {"
  ]
 ]
};
