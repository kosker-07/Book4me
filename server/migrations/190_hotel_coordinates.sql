-- GEO-1 (#1436, search spec §3.1 "Koordinat, harita alanı ve mesafe bazlı arama"): a hotel can carry a
-- geographic point. Coordinates are optional and always a pair: a latitude without a longitude is not a
-- location, so the pair CHECK keeps a half-written point out of the table. numeric(9,6) is ~11 cm on the
-- ground, the same shape supplier content already uses (086_supplier_content.sql).
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS latitude numeric(9,6);
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS longitude numeric(9,6);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hotels_latitude_range') THEN
    ALTER TABLE hotels ADD CONSTRAINT hotels_latitude_range
      CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hotels_longitude_range') THEN
    ALTER TABLE hotels ADD CONSTRAINT hotels_longitude_range
      CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hotels_coordinates_pair') THEN
    ALTER TABLE hotels ADD CONSTRAINT hotels_coordinates_pair
      CHECK ((latitude IS NULL) = (longitude IS NULL));
  END IF;
END $$;
