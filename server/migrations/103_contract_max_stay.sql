-- S1-213: a stay defaults to at most 21 nights; a hotel contract may override that per contract.
ALTER TABLE hotel_contracts ADD COLUMN IF NOT EXISTS max_stay_nights integer;
ALTER TABLE hotel_contracts DROP CONSTRAINT IF EXISTS hotel_contracts_max_stay_nights_check;
ALTER TABLE hotel_contracts ADD CONSTRAINT hotel_contracts_max_stay_nights_check
  CHECK (max_stay_nights IS NULL OR (max_stay_nights >= 1 AND max_stay_nights <= 60));
