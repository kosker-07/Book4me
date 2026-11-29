-- S2 A3a (V1): operator ATLAS may act on its own for K1/K2 and for K3 inside the owner's limits.
-- Credit, money, ledger and loss actions stay outside these classes on purpose: no policy can ever
-- name them, and the class CHECK rejects them at the storage layer.
-- Every automatic action keeps an undo row and the policy that decided it; a human vote is never faked.

CREATE TABLE IF NOT EXISTS atlas_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- V1 is the operator tenant only. DMC autonomy (A5-A9) arrives after V1 and relaxes this.
  tenant_id uuid REFERENCES agencies(id),
  action_class text NOT NULL CHECK (action_class IN ('K1','K2','K3')),
  enabled boolean NOT NULL DEFAULT false,
  max_pct_change numeric(6,2) CHECK (max_pct_change IS NULL OR (max_pct_change > 0 AND max_pct_change <= 100)),
  max_actions_per_day integer CHECK (max_actions_per_day IS NULL OR max_actions_per_day > 0),
  contract_only boolean NOT NULL DEFAULT true,
  set_by uuid REFERENCES users(id),
  set_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT atlas_policy_operator_only CHECK (tenant_id IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS atlas_policy_operator_class
  ON atlas_policy(action_class) WHERE tenant_id IS NULL;

CREATE TABLE IF NOT EXISTS atlas_policy_events (
  id bigserial PRIMARY KEY,
  policy_id uuid REFERENCES atlas_policy(id),
  event text NOT NULL CHECK (event IN ('set','changed','emergency_stop','auto_approved','blocked','undo')),
  actor_id uuid REFERENCES users(id),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS atlas_policy_events_created_idx ON atlas_policy_events(created_at DESC);

-- An automatic action is recorded on the approval row without a human vote: decided_actor='atlas' and the
-- deciding policy id. action_class makes the daily cap countable without re-parsing payloads.
ALTER TABLE approval_queue ADD COLUMN IF NOT EXISTS decided_actor text;
ALTER TABLE approval_queue ADD COLUMN IF NOT EXISTS decided_by_policy_id uuid REFERENCES atlas_policy(id);
ALTER TABLE approval_queue ADD COLUMN IF NOT EXISTS action_class text;
ALTER TABLE approval_queue DROP CONSTRAINT IF EXISTS approval_queue_decided_actor_check;
ALTER TABLE approval_queue ADD CONSTRAINT approval_queue_decided_actor_check
  CHECK (decided_actor IS NULL OR decided_actor IN ('human','atlas'));
CREATE INDEX IF NOT EXISTS approval_queue_policy_class_idx
  ON approval_queue(action_class, decided_at) WHERE decided_by_policy_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS atlas_undo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_id uuid NOT NULL UNIQUE REFERENCES approval_queue(id),
  policy_id uuid REFERENCES atlas_policy(id),
  action text NOT NULL,
  tenant_id uuid REFERENCES agencies(id),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  before_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'available' CHECK (state IN ('available','undone','refused')),
  undo_result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz,
  undone_by uuid REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS atlas_undo_state_idx ON atlas_undo(state, created_at DESC);

-- K1 and K2 are safe operational work; they start on for the owner who enables ATLAS. K3 starts off and
-- needs explicit limits before it can ever apply automatically.
INSERT INTO atlas_policy(tenant_id, action_class, enabled, contract_only)
VALUES (NULL,'K1',true,false),(NULL,'K2',true,false),(NULL,'K3',false,true)
ON CONFLICT DO NOTHING;
