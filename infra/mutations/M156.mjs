export default {
  id: "M156",
  what: "Reminder idempotency key loses the user id: every recipient of one reminder collapses onto the same key, so a repeated run or a second user is swallowed",
  expect: [
    "S1-138a",
    "S1-138c"
  ],
  tests: [
    "tests/server/booking-reminders.integration.test.ts"
  ],
  edits: [
    [
      "server/booking-reminders.ts",
      "idempotencyKey: `reminder:${r.id}:${u.id}`",
      "idempotencyKey: `reminder:${r.id}`"
    ]
  ]
};
