// Mutation M318 — the search offer hands the platform margin to the sub-agency (S1-258 privacy leak).
export default {
  "id": "M318",
  "what": "Arama yanıtı platform marjını alt acenteye sızdırır (S1-258)",
  "expect": [
    "S1-258b a sub-agency response never carries the BED4BOOK net or the platform margin"
  ],
  "tests": [
    "tests/server/resale-seal.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "        total: formatMinor(w.totalMinor, digits),\n        currency: w.currency,\n",
      "        total: formatMinor(w.totalMinor, digits),\n        platformMargin: row.platform_margin_percent,\n        currency: w.currency,\n"
    ]
  ]
};
