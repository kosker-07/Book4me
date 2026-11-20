-- S4-016 (#290): sell markup for supplier TEST inventory shown inside the search.
-- Travels as a platform setting so the margin chain stays in one place.
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS supplier_test_markup_percent numeric NOT NULL DEFAULT 0;
