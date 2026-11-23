// Mutation M149 — AG8 slice B (#563): the approval handler trusts the payload's account id, so a draft approved
// in one DMC's book can be sent into another DMC's book (S1-206 cross-tenant guard).
export default {
  "id": "M149",
  "what": "Book scope check dropped: an approval can send a CRM draft into another DMC's book",
  "expect": [
    "B4: an approval cannot send a draft into another DMC's book (S1-206, mutation guard)"
  ],
  "tests": [
    "tests/server/ag8-4care-drafts.integration.test.ts"
  ],
  "edits": [
    [
      "server/ai/tools/care-handlers.ts",
      "          AND ($2::uuid IS NULL OR a.id = $2::uuid OR a.parent_agency_id = $2::uuid)",
      "          AND ($2::uuid IS NULL OR a.id IS NOT NULL)"
    ]
  ]
};
