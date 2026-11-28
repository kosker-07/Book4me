-- S2 A4 (AC03) — the data classes a provider is cleared to receive.
-- public < tenant-commercial < guest-personal. A provider only receives a class it lists, and the router
-- filters on this before it ever calls the provider. Default keeps the current contracted catalogue at
-- public + tenant-commercial; the operator grants guest-personal explicitly.
ALTER TABLE ai_providers ADD COLUMN IF NOT EXISTS data_classes text[] NOT NULL DEFAULT '{public,tenant-commercial}';

ALTER TABLE ai_providers DROP CONSTRAINT IF EXISTS ai_providers_data_classes_check;
ALTER TABLE ai_providers ADD CONSTRAINT ai_providers_data_classes_check
  CHECK (array_length(data_classes, 1) >= 1
         AND data_classes <@ ARRAY['public', 'tenant-commercial', 'guest-personal']::text[]);
