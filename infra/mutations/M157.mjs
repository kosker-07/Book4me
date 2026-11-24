// Mutation M157 — RR6 (#619): the same-hotel group collapses. Each booking becomes its own group,
// so two rows of one buyer at the same hotel group report groupSize 1. S1-137a must turn red.
export default {
  "id": "M157",
  "what": "Reservation list grouping broken: the group_key partition is replaced by the booking id, so same-hotel reservations never share a group",
  "expect": [
    "S1-137a"
  ],
  "tests": [
    "tests/server/rr6-reservation-grouping.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "count(*) OVER (PARTITION BY COALESCE(h.group_key, b.id::text))::int AS \"groupSize\"",
      "count(*) OVER (PARTITION BY b.id)::int AS \"groupSize\""
    ]
  ]
};
