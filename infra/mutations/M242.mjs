// Mutation M242 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M242",
  "what": "Ters kaydı ayna olmaktan çıkar: yanlış ödeme ters çevrilir ama defter satırları ters çevrilmeden kopyalanır, bakiye düzelmez",
  "expect": [
    "S1-105b: a wrong payment is reversed by a mirror entry and cannot be edited or reversed twice"
  ],
  "tests": [
    "tests/server/finance-payments.integration.test.ts"
  ],
  "edits": [
    [
      "server/finance-routes.ts",
      "SELECT $1, party_kind, party_agency_id, credit, debit FROM ledger_lines WHERE entry_id = $2",
      "SELECT $1, party_kind, party_agency_id, debit, credit FROM ledger_lines WHERE entry_id = $2"
    ]
  ]
};
