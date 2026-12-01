// Mutation M428 — CRM5 (#381, S1-188-10): guestSurveyConsent is not part of the booking idempotency key,
// so a replay with changed consent replays the first booking instead of answering 422.
export default {
  "id": "M428",
  "what": "Booking idempotency ignores guestSurveyConsent: consent true→false replay replays the first booking",
  "expect": [
    "CRM5-C2b"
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
