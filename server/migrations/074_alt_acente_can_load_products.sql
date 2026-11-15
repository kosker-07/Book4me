-- F3 (S1.3, S1-022): one child type only. `alt acente` is the existing agencies.type='sub'; there is no
-- separate `alt DMC` type, and the demo's direct sales accounts are gone (no fourth type is introduced here).
-- can_load_products lets a sub-agency load products itself, but never beyond its parent's contract/product scope.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS can_load_products boolean NOT NULL DEFAULT false;
