// #933 rejection 1: the shared ledger posted nothing for a transfer sale. 181 adds the transfer branch of
// ledger_post_booking; this mutant removes the amounts that branch posts, so S1-261k must go red.
// The branch itself lives in a migration, and editing a migration file trips T17 (migrations are immutable),
// so the mutation attacks the snapshot the branch reads instead.
export default {
  id: "M369",
  what: "the transfer sale stores zero net in booking_price_snapshots, so ledger_post_booking posts no money to the seller",
  expect: ["S1-261k approving a transfer posts one balanced journal: net to the seller, margin to the platform"],
  tests: ["tests/server/trf-sale-1.integration.test.ts"],
  edits: [[
    "server/transfer-sale-routes.ts",
    'JSON.stringify({ net: transferAmount(priced.netMinor, digits), platformMarginPercent: product.platform_margin_percent,',
    'JSON.stringify({ net: "0.00", platformMarginPercent: product.platform_margin_percent,'
  ]]
};
