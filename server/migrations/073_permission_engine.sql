-- F1 (S1-011, S1-052, S1-053): permission engine inputs.
-- Effective permission = contract service scope ∩ package module ∩ role/department template
--                       ∩ per-user permission ∩ operator per-agency toggle.
-- Every input is read on each request; nothing is cached in the session.

-- Contract service scope (S1.5 step 2): Hotel / Transfer / Flight / Tour.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS contract_services text[] NOT NULL DEFAULT '{}';

-- Operator per-agency module toggle (S1.6, S1-013 Flight default off).
CREATE TABLE IF NOT EXISTS agency_module_toggles (
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  module text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (agency_id, module)
);

-- Package × module matrix (S1.6). A module switched off for the package is off for every agency in it,
-- including already-open sessions.
CREATE TABLE IF NOT EXISTS packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS package_modules (
  package_id uuid NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  module text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (package_id, module)
);

ALTER TABLE agencies ADD COLUMN IF NOT EXISTS package_id uuid REFERENCES packages(id);

-- Department permission template: role → allowed modules. Seeded with the four spec roles so a new agency
-- starts from the role template rather than an empty grant set.
CREATE TABLE IF NOT EXISTS department_permissions (
  role text NOT NULL,
  module text NOT NULL,
  PRIMARY KEY (role, module)
);

INSERT INTO department_permissions (role, module) VALUES
  ('master_agency','hotel'), ('master_agency','transfer'), ('master_agency','flight'), ('master_agency','tour'),
  ('master_agency','finance'), ('master_agency','reservations'), ('master_agency','reports'),
  ('sub_agency','hotel'), ('sub_agency','reservations')
ON CONFLICT DO NOTHING;

-- Per-user override: a row may only narrow the role template (S1.6); a grant never widens it, a denial always wins.
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module text NOT NULL,
  allowed boolean NOT NULL,
  PRIMARY KEY (user_id, module)
);
