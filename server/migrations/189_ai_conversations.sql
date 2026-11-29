-- MA1 (#480) S1-207: one conversation per human+agent, fed by every channel.
CREATE TABLE IF NOT EXISTS ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL,
  tenant_id uuid,
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
-- tenant_id is null for platform work; the expression index keeps one row per human+agent there too.
CREATE UNIQUE INDEX IF NOT EXISTS ai_conversations_scope_idx
  ON ai_conversations (agent_id, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), actor);

CREATE TABLE IF NOT EXISTS ai_conversation_messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('chat', 'email')),
  role text NOT NULL DEFAULT 'user',
  body text NOT NULL,
  run_id uuid REFERENCES ai_runs(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversation_messages_conversation_idx
  ON ai_conversation_messages (conversation_id, created_at);
