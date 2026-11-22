// Mutation M104 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M104",
  "what": "CRM reminder mail falls back to platform mail instead of the DMC transport: enqueueMail gets no tenant",
  "expect": [
    "S1-184c"
  ],
  "tests": [
    "tests/server/crm3-reminders.test.ts"
  ],
  "edits": [
    [
      "server/crm/reminders.ts",
      "        await enqueueMail(db, { tenantId: tenant, kind: rendered.kind, to: u.email, mail: rendered.mail,",
      "        await enqueueMail(db, { tenantId: null, kind: rendered.kind, to: u.email, mail: rendered.mail,"
    ]
  ]
};
