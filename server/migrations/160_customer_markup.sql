-- S1.24b (owner decision 26 Nov 2026): the agency's own customer markup.
-- The markup stays on the agency side: credit, ledger, proforma and the BED4BOOK charge keep using the net price.
CREATE TABLE IF NOT EXISTS user_customer_markup (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pct numeric(5,2) NOT NULL CHECK (pct >= 0 AND pct <= 100),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Agency-admin default, used to prefill the search form of every user of the agency.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS customer_markup_default_pct numeric(5,2)
  CHECK (customer_markup_default_pct >= 0 AND customer_markup_default_pct <= 100);

-- What the agency sold the guest for. Never part of the money chain.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_markup_pct numeric(5,2)
  CHECK (customer_markup_pct >= 0 AND customer_markup_pct <= 100);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_price numeric CHECK (customer_price >= 0);
