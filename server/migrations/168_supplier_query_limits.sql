-- S4.15 (#1194): supplier query limits, Postgres usage counters and the 80 % warning flag.
-- Settings live per supplier so code carries no numbers. Counters survive a restart.
CREATE TABLE IF NOT EXISTS supplier_query_limits (
  supplier text PRIMARY KEY,
  per_minute integer CHECK (per_minute IS NULL OR per_minute > 0),
  per_day integer CHECK (per_day IS NULL OR per_day > 0),
  allow_regions text[] NOT NULL DEFAULT '{}',
  deny_regions text[] NOT NULL DEFAULT '{}',
  allow_hotels text[] NOT NULL DEFAULT '{}',
  deny_hotels text[] NOT NULL DEFAULT '{}',
  cache_first boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supplier_query_usage_minute (
  supplier text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (supplier, window_start)
);

CREATE TABLE IF NOT EXISTS supplier_query_usage_day (
  supplier text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  warned boolean NOT NULL DEFAULT false,
  PRIMARY KEY (supplier, day)
);
