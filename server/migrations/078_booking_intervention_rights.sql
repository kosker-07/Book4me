-- R1 (S1.11, S1-113): per-user booking intervention rights.
-- Takeover, manual price correction, penalty waiver and supplier change are separate grants. The operator
-- role alone is never enough: a user needs an explicit row here for the exact action. Grants live in their
-- own table so they never widen the module matrix in 073 (a user module row may only narrow).
CREATE TABLE IF NOT EXISTS user_intervention_permissions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('takeover', 'price_correction', 'penalty_waiver', 'supplier_change')),
  granted boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, action)
);

-- Internal record of the last intervention on a booking. None of these columns is ever returned to a DMC:
-- the supplier identity and the intervening operator stay inside BED4BOOK (S1.8, S1-113).
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS supplier_agency_id uuid REFERENCES agencies(id),
  ADD COLUMN IF NOT EXISTS taken_over_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS penalty_waived_by uuid REFERENCES users(id);
