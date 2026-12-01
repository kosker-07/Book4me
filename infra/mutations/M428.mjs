// Mutation M428 — CRM5 (#381, S1-188-10): guestSurveyConsent is part of the booking idempotency key,
// so a replay with changed consent is rejected with 422 IDEMPOTENCY_KEY_REUSED instead of replaying.
export default {
  "id": "M428",
  "what": "Booking idempotency includes guestSurveyConsent: consent true→false replay is 422 IDEMPOTENCY_KEY_REUSED",
  "expect": [
    "CRM5-C2"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "  const requestHash = createHash(\"sha256\").update(JSON.stringify({ quoteId: req.body.quoteId, guest: req.body.guest, otherGuests: req.body.otherGuests ?? null, operationNote: req.body.operationNote, draft: asDraft, ...(req.body?.guestSurveyConsent === true ? { guestSurveyConsent: true } : {}) })).digest(\"hex\");",
      "  const requestHash = createHash(\"sha256\").update(JSON.stringify({ quoteId: req.body.quoteId, guest: req.body.guest, otherGuests: req.body.otherGuests ?? null, operationNote: req.body.operationNote, draft: asDraft })).digest(\"hex\");"
    ]
  ]
};
