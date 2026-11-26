-- 142: B2B announcements (S1.2b / S1-019). An operator or DMC sender announces hotels, campaigns and
-- stop-sales to a target audience. Receivers get a per-user read receipt. Re-runnable.
--
-- S1.1: nothing about another DMC or a supplier leaves through this table. Audience scoping is enforced in
-- server/announcement-routes.ts; the sender agency is nullable because a platform operator has no tenant.

CREATE TABLE IF NOT EXISTS announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_agency_id uuid REFERENCES agencies(id) ON DELETE CASCADE,
  sender_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  title_tr text NOT NULL,
  title_en text NOT NULL,
  body_tr text NOT NULL,
  body_en text NOT NULL,
  audience_type text NOT NULL CHECK (audience_type IN ('all_dmc', 'agency_list', 'all_suppliers')),
  audience_ids uuid[] NOT NULL DEFAULT '{}',
  importance text NOT NULL DEFAULT 'normal' CHECK (importance IN ('normal', 'important')),
  publish_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS announcements_sender_idx ON announcements(sender_agency_id, created_at DESC);
CREATE INDEX IF NOT EXISTS announcements_window_idx ON announcements(publish_at, expires_at);

CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);

CREATE INDEX IF NOT EXISTS announcement_reads_user_idx ON announcement_reads(user_id);
