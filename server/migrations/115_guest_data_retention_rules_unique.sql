-- S1.12 / S1-120: one retention rule per category and country.
-- Two operators could otherwise insert the same scope at once and the worker would pick one of two
-- competing policies. PostgreSQL treats NULLs as distinct, so the key coalesces the NULL default to ''.
-- The newest row per scope wins when duplicates already exist.
DELETE FROM data_retention_rules a
 USING data_retention_rules b
 WHERE a.category = b.category
   AND a.country_code IS NOT DISTINCT FROM b.country_code
   AND a.id < b.id;

CREATE UNIQUE INDEX IF NOT EXISTS data_retention_rules_scope_unique
  ON data_retention_rules(category, coalesce(country_code, ''));
