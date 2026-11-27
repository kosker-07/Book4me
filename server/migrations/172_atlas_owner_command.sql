-- S2 A3a: a direct command from the owner's own 2FA-verified session is its own approval.
-- The record keeps its origin so the audit can tell a typed command from a tool call, and the undo row
-- says which actor applied it. Money, credit and loss stay with the owner's tap (see applyOwnerCommand).
ALTER TABLE approval_queue ADD COLUMN IF NOT EXISTS command_source text;
UPDATE approval_queue SET command_source = 'tool' WHERE command_source IS NULL;
ALTER TABLE approval_queue ALTER COLUMN command_source SET DEFAULT 'tool';
ALTER TABLE approval_queue ALTER COLUMN command_source SET NOT NULL;
ALTER TABLE approval_queue DROP CONSTRAINT IF EXISTS approval_queue_command_source_check;
ALTER TABLE approval_queue ADD CONSTRAINT approval_queue_command_source_check
  CHECK (command_source IN ('tool','owner_command'));

-- decided_actor gains the direct owner command; it never names a policy, so decided_by_policy_id stays NULL.
ALTER TABLE approval_queue DROP CONSTRAINT IF EXISTS approval_queue_decided_actor_check;
ALTER TABLE approval_queue ADD CONSTRAINT approval_queue_decided_actor_check
  CHECK (decided_actor IS NULL OR decided_actor IN ('human','atlas','owner_command'));

ALTER TABLE atlas_undo ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'policy';
ALTER TABLE atlas_undo DROP CONSTRAINT IF EXISTS atlas_undo_source_check;
ALTER TABLE atlas_undo ADD CONSTRAINT atlas_undo_source_check
  CHECK (source IN ('policy','owner_command'));
