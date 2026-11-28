// Mutation M211 — a supplier mail kind starts flowing although supplier e-mail is not built (S1-092 scope pin).
export default {
  "id": "M211",
  "what": "The booking reminder goes out as supplier_payment_reminder, a supplier-addressed mail kind",
  "expect": [
    "S1-092-3"
  ],
  "tests": [
    "tests/server/s1-091-092-tour-guide-supplier-mail.integration.test.ts"
  ],
  "edits": [
    [
      "server/booking-reminders.ts",
      "await enqueueMail(db, { tenantId: tenant, kind: \"payment_reminder\", to: u.email, mail, idempotencyKey: `reminder:${r.id}:${u.id}` });",
      "await enqueueMail(db, { tenantId: tenant, kind: \"supplier_payment_reminder\", to: u.email, mail, idempotencyKey: `reminder:${r.id}:${u.id}` });"
    ]
  ]
};
