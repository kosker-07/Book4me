import hashlib

target = "4aba1d64c32cc0a45eaa85f264def56e670eeceffd36f5c2d8232f5015b9b343"

# Try different variations
# The DB has: amount_minor bigint, combinable boolean NOT NULL DEFAULT false
# Constraints: amount_minor_check (amount_minor IS NULL OR amount_minor > 0)
#              one_discount (pct XOR amount_minor)

# Original migration 085 for reference
orig_085 = """CREATE TABLE IF NOT EXISTS special_offers (
  id uuid PRIMARY KEY,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('early_booking', 'last_minute', 'long_stay', 'honeymoon', 'discount')),
  pct numeric NOT NULL CHECK (pct > 0 AND pct <= 100),
  min_nights integer NOT NULL CHECK (min_nights >= 1),
  stay_from date NOT NULL,
  stay_to date NOT NULL CHECK (stay_from <= stay_to),
  sale_from date NOT NULL,
  sale_to date NOT NULL CHECK (sale_from <= sale_to),
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS special_offers_hotel_idx ON special_offers(hotel_id);
"""

# Let's try variations - maybe the original used different whitespace or semicolons
test_content = """-- Migration 198 — S4-016 special offer amount (recorded in DB but missing from filesystem).
-- A special offer can be either a percentage (pct) or a flat amount (amount_minor).
-- The amount_minor is in the hotel's currency minor units; it applies per room per night
-- and is combined with the net price the same way a percentage is (net + amount).
-- The 'combinable' flag marks an amount offer as stackable with other active offers
-- on the same room/night (a percentage offer is never combinable).
-- Only one of pct or amount_minor may be non-null; the DB enforces this.

ALTER TABLE public.special_offers
  ADD COLUMN IF NOT EXISTS amount_minor bigint,
  ADD COLUMN IF NOT EXISTS combinable boolean NOT NULL DEFAULT false;

-- amount_minor must be positive when set
ALTER TABLE public.special_offers
  DROP CONSTRAINT IF EXISTS special_offers_amount_minor_check;
ALTER TABLE public.special_offers
  ADD CONSTRAINT special_offers_amount_minor_check
  CHECK (((amount_minor IS NULL) OR (amount_minor > 0)));

-- exactly one of pct or amount_minor must be set
ALTER TABLE public.special_offers
  DROP CONSTRAINT IF EXISTS special_offers_one_discount;
ALTER TABLE public.special_offers
  ADD CONSTRAINT special_offers_one_discount
  CHECK ((((pct IS NOT NULL) AND (amount_minor IS NULL)) OR ((pct IS NULL) AND (amount_minor IS NOT NULL))));
"""

print("Current test SHA:", hashlib.sha256(test_content.encode()).hexdigest())
print("Target SHA:", target)

# Try with different line endings
test_lf = test_content.replace('\n', '\n')
print("LF SHA:", hashlib.sha256(test_lf.encode()).hexdigest())

# Try without trailing newline
print("No trailing newline:", hashlib.sha256(test_content.rstrip('\n').encode()).hexdigest())

# Try with CRLF
test_crlf = test_content.replace('\n', '\r\n')
print("CRLF SHA:", hashlib.sha256(test_crlf.encode()).hexdigest())

# Let's also check what the original migration runner might have stored
# Maybe it strips comments?
no_comments = '\n'.join([line for line in test_content.split('\n') if not line.strip().startswith('--')])
print("No comments SHA:", hashlib.sha256(no_comments.encode()).hexdigest())

