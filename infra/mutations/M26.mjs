// Mutation M26 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M26",
  "what": "Otel silme korumasını kaldır (boş olmayan otel silinir)",
  "expect": [
    "T13"
  ],
  "tests": [
    "tests/server/booking.integration.test.ts",
    "tests/server/hotel-inventory-verification.integration.test.ts"
  ],
  "edits": [
    [
      "server/admin-routes.ts",
      "          AND h.status IN ('draft','inactive')\n          AND NOT EXISTS (SELECT 1 FROM hotel_contracts hc WHERE hc.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM inventory_daily i\n                            JOIN rate_plans rp ON rp.id = i.rate_plan_id\n                            JOIN rooms r ON r.id = rp.room_id\n                           WHERE r.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM agency_hotel_sales s WHERE s.hotel_id = h.id)\n          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.hotel_id = h.id)",
      "          AND h.status IN ('draft','inactive')"
    ]
  ]
};
