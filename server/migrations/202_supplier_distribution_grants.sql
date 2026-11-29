-- HB-GRANT (#527, owner decision 23 Nov 2026): a supplier product (Hotelbeds TEST) is a platform-owned
-- product, so the operator opens it to the DMCs / sub-agencies it chooses through the SAME marketplace
-- distribution rules table. No new grant table: a supplier rule is a rule row with supplier set and no
-- seller agency. Precedence is unchanged (deny beats allow, buyer NULL = every buyer, sub rows match
-- through their parent DMC), and the same operator screen manages both kinds of row.
-- Re-runnable: every statement is idempotent.

ALTER TABLE marketplace_distribution_rules ADD COLUMN IF NOT EXISTS supplier text;
ALTER TABLE marketplace_distribution_rules ALTER COLUMN seller_agency_id DROP NOT NULL;

-- Exactly one scope: a DMC seller row, or one supplier row.
ALTER TABLE marketplace_distribution_rules DROP CONSTRAINT IF EXISTS marketplace_distribution_rules_scope_check;
ALTER TABLE marketplace_distribution_rules ADD CONSTRAINT marketplace_distribution_rules_scope_check
  CHECK ((seller_agency_id IS NULL) <> (supplier IS NULL));
ALTER TABLE marketplace_distribution_rules DROP CONSTRAINT IF EXISTS marketplace_distribution_rules_supplier_check;
ALTER TABLE marketplace_distribution_rules ADD CONSTRAINT marketplace_distribution_rules_supplier_check
  CHECK (supplier IS NULL OR (supplier IN ('hotelbeds') AND hotel_id IS NULL));

-- The scope key includes the supplier, so one supplier row exists per (supplier, buyer-or-everyone).
DROP INDEX IF EXISTS marketplace_distribution_rules_scope_idx;
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_distribution_rules_scope_idx ON marketplace_distribution_rules
  (coalesce(seller_agency_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(supplier, ''),
   coalesce(buyer_agency_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(hotel_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE OR REPLACE FUNCTION enforce_distribution_rule() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.seller_agency_id IS NULL THEN
    IF NEW.supplier IS NULL THEN
      RAISE EXCEPTION 'distribution rule needs a seller agency or a supplier' USING ERRCODE = '23514';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM agencies WHERE id = NEW.seller_agency_id AND type = 'master') THEN
    RAISE EXCEPTION 'distribution rule seller must be a master agency' USING ERRCODE = '23514';
  END IF;
  -- A seller row keeps the stage-1 rule (buyer must be a master DMC). A supplier row may target a
  -- sub-agency directly (per-sub grant), so any existing agency is accepted there.
  IF NEW.buyer_agency_id IS NOT NULL AND NEW.seller_agency_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM agencies WHERE id = NEW.buyer_agency_id AND type = 'master') THEN
    RAISE EXCEPTION 'distribution rule buyer must be a master agency' USING ERRCODE = '23514';
  END IF;
  IF NEW.hotel_id IS NOT NULL AND NEW.seller_agency_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM hotels WHERE id = NEW.hotel_id AND owner_agency_id = NEW.seller_agency_id) THEN
    RAISE EXCEPTION 'distribution rule hotel must belong to the seller' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS marketplace_distribution_rules_check ON marketplace_distribution_rules;
CREATE TRIGGER marketplace_distribution_rules_check BEFORE INSERT OR UPDATE OF seller_agency_id, supplier, buyer_agency_id, hotel_id
  ON marketplace_distribution_rules FOR EACH ROW EXECUTE FUNCTION enforce_distribution_rule();
