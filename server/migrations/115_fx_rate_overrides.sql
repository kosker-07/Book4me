-- Migration 115 — FX2 (#467, annex S1.9): a manually pinned exchange rate.
-- One row per currency. While valid_until is in the future the pinned rate wins over the automatic
-- (ECB-sourced) fx_rates row; after valid_until the row is inert and the automatic rate applies again,
-- so expiry needs no background job. Clearing the row restores the automatic rate immediately.
CREATE TABLE IF NOT EXISTS fx_rate_overrides (
  currency char(3) PRIMARY KEY REFERENCES currencies(code),
  eur_per_unit numeric(18,8) NOT NULL CHECK (eur_per_unit > 0),
  valid_until timestamptz NOT NULL,
  set_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (currency <> 'EUR')   -- EUR is the reference currency and has no rate row
);

CREATE INDEX IF NOT EXISTS fx_rate_overrides_valid_until_idx ON fx_rate_overrides(valid_until);
