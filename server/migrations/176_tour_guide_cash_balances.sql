-- TOUR-OPS-2 follow-up (#1240 review): guide cash balance as contended state.
-- One row per guide and currency. collectGuideCash raises collected_minor and recordHandover raises
-- handed_over_minor with a conditional UPDATE, so two concurrent hand-overs serialize on this row
-- and cannot both pass the open-balance check at READ COMMITTED.
CREATE TABLE IF NOT EXISTS tour_guide_cash_balances (
  guide_id uuid NOT NULL REFERENCES transfer_crew(id) ON DELETE CASCADE,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  collected_minor bigint NOT NULL DEFAULT 0 CHECK (collected_minor >= 0),
  handed_over_minor bigint NOT NULL DEFAULT 0 CHECK (handed_over_minor >= 0),
  PRIMARY KEY (guide_id, currency)
);

-- 174 created a partial unique index on state 'open', but a hand-over is written as 'handed_over',
-- so it never matched anything. A uniqueness rule on that state would refuse valid sequential
-- hand-overs; the atomic conditional UPDATE is the guard instead.
DROP INDEX IF EXISTS tour_guide_cash_one_open_handover;

-- Backfill from the receipt rows so a database that already took cash keeps its balance.
INSERT INTO tour_guide_cash_balances(guide_id, currency, collected_minor, handed_over_minor)
SELECT guide_id, currency,
       COALESCE(sum(CASE WHEN kind = 'collected' THEN amount_minor END), 0),
       COALESCE(sum(CASE WHEN kind = 'handover' THEN amount_minor END), 0)
  FROM tour_guide_cash
 GROUP BY guide_id, currency
ON CONFLICT (guide_id, currency) DO UPDATE
  SET collected_minor = EXCLUDED.collected_minor,
      handed_over_minor = EXCLUDED.handed_over_minor;
