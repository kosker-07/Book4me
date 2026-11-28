-- S1.25 + Başvuru Paneli §3/§5: an application from the corporate-site panel lands in the
-- operator panel as a record. The panel classifies it (reservation / technology / both).
CREATE TABLE IF NOT EXISTS public_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('reservation','technology','both')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  company text NOT NULL CHECK (length(btrim(company)) BETWEEN 1 AND 200),
  person text NOT NULL CHECK (length(btrim(person)) BETWEEN 1 AND 200),
  email text CHECK (email IS NULL OR length(email) <= 254),
  phone text CHECK (phone IS NULL OR length(phone) <= 40),
  language text NOT NULL CHECK (language IN ('tr','en','ar','ru')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  note text,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS public_applications_status_idx ON public_applications (status, created_at DESC);
-- The public POST is throttled per IP, so that lookup needs its own index.
CREATE INDEX IF NOT EXISTS public_applications_ip_idx ON public_applications (ip, created_at DESC);
