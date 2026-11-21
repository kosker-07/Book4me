-- 099: 4ATLAS knowledge base and feedback log (#382). Migration number reserved on #60.
-- Operator rules are seeded here; keep the refs/bodies in sync with OPERATOR_RULES in server/ai/knowledge.ts.
CREATE TABLE IF NOT EXISTS ai_knowledge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope = 'operator' OR scope LIKE 'dmc:%'),
  source text NOT NULL CHECK (source IN ('spec','owner_decision','note')),
  ref text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, ref)
);
CREATE INDEX IF NOT EXISTS ai_knowledge_scope_idx ON ai_knowledge (scope, active);

CREATE TABLE IF NOT EXISTS ai_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL,
  action text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject','edit')),
  approval_id uuid,
  before jsonb,
  after jsonb,
  note text,
  decided_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_feedback_agent_idx ON ai_feedback (agent_id, decision, created_at DESC);

INSERT INTO ai_knowledge(scope, source, ref, title, body, tags) VALUES
  ('operator','owner_decision','OD-1','Para çıkışı onay ister','Para çıkışı, iade ve zarar ettiren işlem owner onayı olmadan yapılmaz.',ARRAY['para','onay','iade']),
  ('operator','owner_decision','OD-2','Yanıt otomatik gönderilmez','Ajan yanıtı kendiliğinden göndermez; taslak hazırlar ve insan onayına sunar.',ARRAY['mail','taslak','onay']),
  ('operator','owner_decision','OD-3','Kredi limiti uyarısı','DMC kredi kullanımı %90''ı geçince sahibe kritik uyarı gider.',ARRAY['kredi','limit','dmc']),
  ('operator','owner_decision','OD-4','Kontenjan uyarısı','Satışa açık kontenjan 3''ün altına düşünce kritik uyarı gider.',ARRAY['kontenjan','allotment']),
  ('operator','owner_decision','OD-5','AI maliyeti operatör gideridir','AI maliyeti sağlayıcıya borç olarak operatör defterine gider olarak yazılır; platform geliri sayılmaz.',ARRAY['maliyet','muhasebe']),
  ('operator','spec','SPEC-1','DMC özel verisi operatöre kapalı','Ajan yalnız platform kayıtlarında çalışır; DMC''ye özel mail, hesap ve kimlik bilgilerine erişmez.',ARRAY['dmc','gizlilik'])
ON CONFLICT (scope, ref) DO NOTHING;
