-- O5 (S1-046): one-click suspension keeps its reason next to the state it explains.
-- `active` stays the single state flag; these two columns are the audit-facing detail, cleared on resume
-- so a stale reason can never describe an active agency.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS suspension_reason text;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS suspended_at timestamptz;

ALTER TABLE agencies DROP CONSTRAINT IF EXISTS agencies_suspension_reason_check;
ALTER TABLE agencies ADD CONSTRAINT agencies_suspension_reason_check CHECK (
  suspension_reason IS NULL OR char_length(suspension_reason) BETWEEN 1 AND 500
);

-- The reason and its timestamp travel together, and an active agency carries neither. A legacy
-- deactivation through PATCH /api/admin/agencies/:id stays valid: it just has no reason to show.
ALTER TABLE agencies DROP CONSTRAINT IF EXISTS agencies_suspension_pair_check;
ALTER TABLE agencies ADD CONSTRAINT agencies_suspension_pair_check CHECK (
  (suspension_reason IS NULL AND suspended_at IS NULL)
  OR (suspension_reason IS NOT NULL AND suspended_at IS NOT NULL AND NOT active)
);
