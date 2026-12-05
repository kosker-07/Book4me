-- M417 (CONTRACT-PRICE-1): discount order per contract (S1.36 item 7, S1-380).
-- hotel_contracts.discount_order is a JSON array of offer type names in application order,
-- e.g. ["early_booking","long_stay"] means EB first, then long-stay. Null = legacy single-offer mode.
ALTER TABLE hotel_contracts
  ADD COLUMN IF NOT EXISTS discount_order jsonb;

-- M418 (CONTRACT-PRICE-1): market / excluded market on contracts (S1.36 item 5, S1-379).
-- A contract may name one market group it is sold in (include) and one it is excluded from.
-- These sit alongside contract_nationality_rules; the contract-level fields are the default
-- market stance, the per-nationality rules are the fine-grained override.
ALTER TABLE hotel_contracts
  ADD COLUMN IF NOT EXISTS market_include_group_id uuid REFERENCES market_groups(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS market_exclude_group_id uuid REFERENCES market_groups(id) ON DELETE RESTRICT,
  ADD CONSTRAINT hotel_contracts_market_groups_distinct
    CHECK (market_include_group_id IS NULL OR market_exclude_group_id IS NULL OR market_include_group_id <> market_exclude_group_id);
