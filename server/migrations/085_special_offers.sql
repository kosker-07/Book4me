CREATE TABLE IF NOT EXISTS special_offers (
  id uuid PRIMARY KEY,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('early_booking', 'last_minute', 'long_stay', 'honeymoon', 'discount')),
  pct numeric NOT NULL CHECK (pct > 0 AND pct <= 100),
  min_nights integer NOT NULL CHECK (min_nights >= 1),
  stay_from date NOT NULL,
  stay_to date NOT NULL,
  sale_from date NOT NULL,
  sale_to date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  CHECK (stay_from <= stay_to),
  CHECK (sale_from <= sale_to),
  UNIQUE (id, hotel_id)
);

CREATE INDEX IF NOT EXISTS special_offers_hotel_idx ON special_offers(hotel_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'rooms'::regclass
      AND conname = 'rooms_id_hotel_id_key'
  ) THEN
    ALTER TABLE rooms ADD CONSTRAINT rooms_id_hotel_id_key UNIQUE (id, hotel_id);
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS special_offer_rooms (
  special_offer_id uuid NOT NULL,
  room_id uuid NOT NULL,
  hotel_id uuid NOT NULL,
  PRIMARY KEY (special_offer_id, room_id),
  FOREIGN KEY (special_offer_id, hotel_id) REFERENCES special_offers(id, hotel_id) ON DELETE CASCADE,
  CONSTRAINT special_offer_rooms_room_fk FOREIGN KEY (room_id, hotel_id) REFERENCES rooms(id, hotel_id)
);

CREATE INDEX IF NOT EXISTS special_offer_rooms_room_idx ON special_offer_rooms(room_id, hotel_id);
