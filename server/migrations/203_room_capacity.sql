-- S1.35: room capacity (adults / children / infants) comes from the contract, not a default.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS max_infants integer NOT NULL DEFAULT 0;
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_max_infants_check;
ALTER TABLE rooms ADD CONSTRAINT rooms_max_infants_check CHECK (max_infants >= 0);
ALTER TABLE rooms DROP CONSTRAINT IF EXISTS rooms_max_children_check;
ALTER TABLE rooms ADD CONSTRAINT rooms_max_children_check CHECK (max_children >= 0);
