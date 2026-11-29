-- #1291 ASSIST-TENANT-1: a DMC (and its sub-agencies) may run the personal assistant inside its
-- own book. The daily token quota is per tenant; NULL keeps the platform caps as the only limit.
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS ai_daily_token_quota integer
  CHECK (ai_daily_token_quota IS NULL OR ai_daily_token_quota > 0);
