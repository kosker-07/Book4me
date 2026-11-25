-- OUT1a (S4.3, S4-006, S4-007): outbound API v1 customers, keys and per-customer product visibility.
-- Operator-managed data. Only the lowercase hex SHA-256 of a secret is stored; the plain secret is shown once.
CREATE TABLE IF NOT EXISTS api_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  agency_id uuid NOT NULL REFERENCES agencies(id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  key_id text PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES api_customers(id) ON DELETE CASCADE,
  secret_hash text NOT NULL,
  sandbox boolean NOT NULL DEFAULT false,
  rate_limit_per_minute integer NOT NULL DEFAULT 600 CHECK (rate_limit_per_minute > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX IF NOT EXISTS api_keys_customer_idx ON api_keys(customer_id);

CREATE TABLE IF NOT EXISTS api_customer_products (
  customer_id uuid NOT NULL REFERENCES api_customers(id) ON DELETE CASCADE,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  markup_percent numeric(9,3) NOT NULL DEFAULT 0 CHECK (markup_percent >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, hotel_id)
);
