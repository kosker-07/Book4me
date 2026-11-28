export default {
  id: "M229",
  what: "Ödeme planı pazaryeri satışı filtresini kaybeder: DMC'nin kendi satışı da borç olarak listelenir",
  expect: [
    "M229 only a marketplace sale is a payable; a DMC's own and own sub-agency sale are not",
  ],
  tests: ["tests/server/payment-schedule.integration.test.ts"],
  edits: [
    [
      "server/finance-routes.ts",
      "        AND EXISTS (SELECT 1 FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id\n                     WHERE e.booking_id = b.id AND e.book_owner_id IS NULL AND e.kind = 'booking'\n                       AND l.party_kind = 'dmc' AND l.debit > 0 AND l.party_agency_id <> h.owner_agency_id\n                       AND NOT EXISTS (SELECT 1 FROM agencies ba WHERE ba.id = l.party_agency_id\n                                        AND ba.parent_agency_id = h.owner_agency_id)\n                       AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_id = e.id))",
      "        AND true",
    ],
  ],
};
