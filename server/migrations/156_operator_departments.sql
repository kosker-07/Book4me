-- S1.2b (S1-014, S1-016, S1-017, S1-018): operator department membership, department x module x action
-- template, and per-user overrides. Effective permission is
--   (department template ∪ per-user grant) − per-user revocation
-- and a revocation always wins. A user only reaches a department they are a member of.
-- Read on every request (S1-053); nothing is cached in the session.

CREATE TABLE IF NOT EXISTS operator_departments (
  department text NOT NULL,
  module text NOT NULL,
  action text NOT NULL CHECK (action IN ('view', 'create', 'edit', 'approve', 'export')),
  allowed boolean NOT NULL DEFAULT true,
  PRIMARY KEY (department, module, action)
);

CREATE TABLE IF NOT EXISTS operator_department_members (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department text NOT NULL,
  PRIMARY KEY (user_id, department)
);

CREATE TABLE IF NOT EXISTS operator_permission_overrides (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  department text NOT NULL,
  module text NOT NULL,
  action text NOT NULL CHECK (action IN ('view', 'create', 'edit', 'approve', 'export')),
  allowed boolean NOT NULL,
  PRIMARY KEY (user_id, department, module, action)
);

-- Template seed: every department from web/app.js `operatorDepartments` gets its modules with all five
-- actions granted. Management may narrow this later; the seed keeps a fresh database usable.
INSERT INTO operator_departments (department, module, action)
SELECT d.department, d.module, a.action
  FROM (VALUES
    ('product-contracts', 'hotel'),
    ('distribution-pricing', 'distribution'),
    ('reservations', 'reservations'),
    ('operations', 'operations'),
    ('flight', 'flight'),
    ('finance', 'finance'),
    ('commercial', 'commercial'),
    ('hr', 'hr'),
    ('integrations', 'integrations'),
    ('reports', 'reports'),
    ('management', 'management')
  ) AS d(department, module)
  CROSS JOIN (VALUES ('view'), ('create'), ('edit'), ('approve'), ('export')) AS a(action)
ON CONFLICT DO NOTHING;

-- S1-018 fail-closed: every operator that exists today keeps the pre-S1.2b all-department access, but
-- explicitly. After this migration no membership row means no department. New operator users receive
-- their departments from POST /api/admin/users (departments[] is required for role back_office).
WITH backfilled AS (
  INSERT INTO operator_department_members (user_id, department)
  SELECT u.id, d.department
    FROM users u
    CROSS JOIN (VALUES
      ('product-contracts'), ('distribution-pricing'), ('reservations'), ('operations'), ('flight'),
      ('finance'), ('commercial'), ('hr'), ('integrations'), ('reports'), ('management')
    ) AS d(department)
   WHERE u.role = 'back_office'
  ON CONFLICT DO NOTHING
  RETURNING user_id, department
)
INSERT INTO audit_logs (actor_id, agency_id, action, entity_type, entity_id, before, after)
SELECT u.id, u.agency_id, 'operator.departments.backfilled', 'operator_permission', u.id::text,
       NULL, jsonb_build_object('departments', jsonb_agg(b.department ORDER BY b.department))
  FROM backfilled b
  JOIN users u ON u.id = b.user_id
 GROUP BY u.id, u.agency_id;
