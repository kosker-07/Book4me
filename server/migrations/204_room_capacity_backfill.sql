-- S1.35: one-time correction for rooms imported before capacity was read. The old importer stored
-- the occupancy columns of each rate plan (pax3, adl2_chd_1, ...) in rate_plans.import_meta, so the
-- adult/child maximums can be recovered without touching a manually entered value (GREATEST keeps it).
CREATE OR REPLACE FUNCTION recompute_room_capacity() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE touched integer := 0;
BEGIN
  WITH keys AS (
    SELECT p.room_id, k
    FROM rate_plans p
    CROSS JOIN LATERAL jsonb_array_elements(p.import_meta -> 'occupancyPrices') AS e
    CROSS JOIN LATERAL jsonb_object_keys(e) AS k
    WHERE jsonb_typeof(p.import_meta -> 'occupancyPrices') = 'array'
  ), adults AS (
    SELECT room_id, MAX(v) AS n FROM (
      SELECT room_id, (regexp_match(k, '^pax([0-9])$'))[1]::int AS v FROM keys
      UNION ALL SELECT room_id, (regexp_match(k, '^adl([0-9]+)_chd_[0-9]+$'))[1]::int FROM keys
      UNION ALL SELECT room_id, 2 FROM keys WHERE k IN ('dbl', 'pp_dbl', 'dbl_exb')
      UNION ALL SELECT room_id, 1 FROM keys WHERE k = 'sgl'
    ) x WHERE v IS NOT NULL GROUP BY room_id
  ), children AS (
    SELECT room_id, MAX(v) AS n FROM (
      SELECT room_id, (regexp_match(k, '^adl[0-9]+_chd_([0-9]+)$'))[1]::int AS v FROM keys
      UNION ALL SELECT room_id, (regexp_match(k, '^sgl_chd_([0-9]+)$'))[1]::int AS v FROM keys
    ) x WHERE v IS NOT NULL GROUP BY room_id
  )
  UPDATE rooms r
     SET max_adults = GREATEST(r.max_adults, a.n),
         max_children = GREATEST(r.max_children, COALESCE(c.n, 0))
    FROM adults a LEFT JOIN children c ON c.room_id = a.room_id
   WHERE r.id = a.room_id AND (r.max_adults < a.n OR r.max_children < COALESCE(c.n, 0));
  GET DIAGNOSTICS touched = ROW_COUNT;
  RETURN touched;
END $$;

SELECT recompute_room_capacity();

-- Rooms whose capacity cannot be derived from the contract or from an old import: product shows
-- them as "kapasite eksik" and the next import asks for the number.
CREATE OR REPLACE VIEW room_capacity_missing AS
SELECT r.id AS room_id, r.hotel_id, h.name AS hotel_name, r.name AS room_name, r.max_adults, r.max_children, r.max_infants
  FROM rooms r JOIN hotels h ON h.id = r.hotel_id
 WHERE r.max_children = 0 AND r.max_infants = 0
   AND NOT EXISTS (
     SELECT 1 FROM rate_plans p
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.import_meta -> 'occupancyPrices') = 'array'
        THEN p.import_meta -> 'occupancyPrices' ELSE '[]'::jsonb END) AS e
      CROSS JOIN LATERAL jsonb_object_keys(e) AS k
      WHERE p.room_id = r.id AND k ~ '^(pax[3-9]|adl[0-9]+_chd_[1-9][0-9]*)$');
