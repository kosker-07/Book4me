// Mutation M22 — one file per ID (CI-3). Fields are data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M22",
  "what": "Proforma güncel kurla yeniden çevirsin",
  "expect": [
    "N17"
  ],
  "tests": [
    "tests/server/nationality.integration.test.ts"
  ],
  "edits": [
    [
      "server/app.ts",
      "            payment_currency, payment_amount::text AS payment_amount, payment_eur_per_unit::text AS payment_eur_per_unit",
      "            payment_currency, round(total * coalesce((SELECT f.eur_per_unit FROM fx_rates f WHERE f.currency = contract_currency), 1) / payment_eur_per_unit, 2)::text AS payment_amount, payment_eur_per_unit::text AS payment_eur_per_unit"
    ]
  ]
};
