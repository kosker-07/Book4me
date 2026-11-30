// S1.33 Hotel content read model V1
// Combines uploader (hotels.images) and supplier (supplier_hotels) sources.
// No supplier-to-hotel mapping in V1; Hotelbeds test env forbids mapping.

import type { PoolClient } from "pg";

export interface HotelImage {
  url: string;
  source: "uploader" | "supplier";
  verified: boolean;
}

export interface HotelAddress {
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  source: "uploader" | "supplier" | null;
}

export interface HotelContent {
  hotelId: string;
  images: HotelImage[];
  address: HotelAddress;
  photoless: boolean;
}

/** First verified image URL or null. */
export function firstVerifiedImage(images: HotelImage[]): string | null {
  for (const img of images) {
    if (img.verified) return img.url;
  }
  return null;
}

/** Whether the hotel has any verified image. */
export function hasVerifiedImage(images: HotelImage[]): boolean {
  return images.some(img => img.verified);
}

/** Load hotel content from uploader source (hotels table). */
export async function loadUploaderHotelContent(
  db: { query: PoolClient["query"] },
  hotelId: string
): Promise<HotelContent | null> {
  const hotelResult = await db.query(
    `SELECT id, images FROM hotels WHERE id = $1`,
    [hotelId]
  );
  
  if (!hotelResult.rowCount) return null;
  
  const imagesRaw = hotelResult.rows[0].images;
  const uploaderImages = Array.isArray(imagesRaw) ? imagesRaw : [];
  
  const images: HotelImage[] = uploaderImages.map(url => ({
    url,
    source: "uploader" as const,
    verified: true // Uploader images are considered verified
  }));
  
  return {
    hotelId,
    images,
    address: { address: null, latitude: null, longitude: null, source: null },
    photoless: !hasVerifiedImage(images)
  };
}

/** Load supplier hotel content by supplier hotel code (no mapping to our hotels in V1). */
export async function loadSupplierHotelContent(
  db: { query: PoolClient["query"] },
  supplierCode: string,
  supplierHotelCode: string
): Promise<HotelContent | null> {
  const result = await db.query(
    `SELECT id, images, address, latitude, longitude
     FROM supplier_hotels
     WHERE supplier_code = $1 AND supplier_hotel_code = $2`,
    [supplierCode, supplierHotelCode]
  );
  
  if (!result.rowCount) return null;
  
  const row = result.rows[0];
  const imagesRaw = row.images;
  const supplierImages = Array.isArray(imagesRaw) ? imagesRaw : [];
  
  const images: HotelImage[] = supplierImages.map(url => ({
    url,
    source: "supplier" as const,
    verified: true // Supplier images from Hotelbeds are considered verified
  }));
  
  return {
    hotelId: row.id,
    images,
    address: {
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      source: "supplier"
    },
    photoless: !hasVerifiedImage(images)
  };
}

/** Load hotel content for multiple hotels (uploader only - V1). */
export async function loadHotelContents(
  db: { query: PoolClient["query"] },
  hotelIds: string[]
): Promise<Map<string, HotelContent>> {
  if (hotelIds.length === 0) return new Map();
  
  const hotelResults = await db.query(
    `SELECT id, images FROM hotels WHERE id = ANY($1)`,
    [hotelIds]
  );
  
  const result = new Map<string, HotelContent>();
  
  for (const row of hotelResults.rows) {
    const imagesRaw = row.images;
    const uploaderImages = Array.isArray(imagesRaw) ? imagesRaw : [];
    const images: HotelImage[] = uploaderImages.map(url => ({
      url,
      source: "uploader" as const,
      verified: true
    }));
    
    result.set(row.id, {
      hotelId: row.id,
      images,
      address: { address: null, latitude: null, longitude: null, source: null },
      photoless: !hasVerifiedImage(images)
    });
  }
  
  // Also include hotels with object-shaped images (treat as photoless)
  const photolessResult = await db.query(
    `SELECT id FROM hotels
     WHERE id = ANY($1)
     AND jsonb_typeof(images) = 'object'`,
    [hotelIds]
  );
  
  for (const row of photolessResult.rows) {
    result.set(row.id, {
      hotelId: row.id,
      images: [],
      address: { address: null, latitude: null, longitude: null, source: null },
      photoless: true
    });
  }
  
  return result;
}

/** Get photoless hotels (hotels with no verified images) for an agency. */
export async function getPhotolessHotels(
  db: { query: PoolClient["query"] },
  agencyId: string
): Promise<string[]> {
  const result = await db.query(
    `SELECT h.id
     FROM hotels h
     JOIN effective_agency_sales($1) s ON s.hotel_id = h.id
     WHERE s.agency_id = $1 AND s.active = true AND h.status = 'active'
     AND (
       h.images IS NULL
       OR (jsonb_typeof(h.images) = 'array' AND jsonb_array_length(h.images) = 0)
       OR jsonb_typeof(h.images) = 'object'
     )
     GROUP BY h.id, h.name
     ORDER BY h.name`,
    [agencyId]
  );
  
  return result.rows.map(r => r.id);
}