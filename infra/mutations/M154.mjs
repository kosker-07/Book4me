// Mutation M154 — RR4 (#606): the benchmark gate leaks and misranks. The operator margin is dropped,
// the same-hotel filter disappears and the view grows an extra key that exposes how many entries exist.
// RR-S1-08b, 08c and 08d must turn red.
export default {
  "id": "M154",
  "what": "Benchmark gate broken: margin dropped from prices, other-hotel entries counted, and an entry count leaked in the view",
  "expect": [
    "RR-S1-08b",
    "RR-S1-08c",
    "RR-S1-08d"
  ],
  "tests": [
    "tests/server/rr4-benchmark-gate.test.ts"
  ],
  "edits": [
    [
      "server/rateRelay/benchmarkGate.ts",
      "  const marginPct = e.operatorMarginPct ?? 0;",
      "  const marginPct = 0;"
    ],
    [
      "server/rateRelay/benchmarkGate.ts",
      "validEntry(e) && e.hotelId === input.hotelId",
      "validEntry(e)"
    ],
    [
      "server/rateRelay/benchmarkGate.ts",
      "  return { visible: true, ownRank, bestPrice: best, currency: \"EUR\" };",
      "  return { visible: true, ownRank, bestPrice: best, currency: \"EUR\", entryCount: sameHotel.length };"
    ]
  ]
};
