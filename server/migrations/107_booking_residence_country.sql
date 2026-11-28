-- S1-210 (DMC annex S1.24, first bullet): residence country is stored apart from the passport nationality.
-- Optional ISO 3166-1 alpha-2 code. It never takes part in contract eligibility or pricing: those keep using
-- guest_nationality only. NULL means the request did not send a residence country.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS residence_country char(2);
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_residence_country_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_residence_country_check
  CHECK (residence_country IS NULL OR residence_country ~ '^[A-Z]{2}$');
