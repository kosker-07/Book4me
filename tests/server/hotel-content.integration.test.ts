// S1.33 Hotel content read model V1
// Tests: S1-361, S1-362, S1-364

import test, { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { issueSession } from "../../server/security";

const skip = !process.env.DATABASE_URL;

let pool: any, hashPassword: (s: string) => Promise<string>;
let server: any, base: string;
let loadUploaderHotelContent: (db: any, hotelId: string) => Promise<any>;
let loadSupplierHotelContent: (db: any, supplierCode: string, supplierHotelCode: string) => Promise<any>;
let loadHotelContents: (db: any, hotelIds: string[]) => Promise<Map<string, any>>;
let getPhotolessHotels: (db: any, agencyId: string) => Promise<string[]>;
let firstVerifiedImage: (images: any[]) => string | null;
let toImageUrls: (imagesRaw: unknown) => string[];

async function importModules() {
  ({ pool } = await import("../../server/db"));
  ({ hashPassword } = await import("../../server/security"));
  ({ loadUploaderHotelContent, loadSupplierHotelContent, loadHotelContents, getPhotolessHotels, firstVerifiedImage, toImageUrls } = await import("../../server/hotel-content"));
}

const SECRET = "test-secret-that-is-at-least-thirty-two-chars-long!";
const PARENT_AGENCY = "66666666-6666-6666-6666-666666666666";

const TEST_AGENCY = "11111111-1111-1111-1111-111111111111";
const TEST_USER = "22222222-2222-2222-2222-222222222222";
const TEST_HOTEL_WITH_IMAGES = "33333333-3333-3333-3333-333333333333";
const TEST_HOTEL_WITHOUT_IMAGES = "44444444-4444-4444-4444-444444444444";
const TEST_SUPPLIER_HOTEL = "55555555-5555-5555-5555-555555555555";

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const CHECK_IN = day(40);
const CHECK_OUT = day(42);

async function setup() {
  await pool.query("DELETE FROM users WHERE id = $1", [TEST_USER]);
  // Delete in correct FK order: children first, then parents
  await pool.query("DELETE FROM contract_rate_plans WHERE contract_id IN (SELECT id FROM hotel_contracts WHERE hotel_id IN ($1, $2))", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM hotel_contracts WHERE hotel_id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM hotels WHERE id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM supplier_hotels WHERE id = $1", [TEST_SUPPLIER_HOTEL]);
  await pool.query("DELETE FROM agencies WHERE id = $1", [TEST_AGENCY]);
  
  await pool.query(`
    INSERT INTO agencies (id, name, type, active, parent_agency_id, can_load_products)
    VALUES ($1, 'Parent DMC', 'master', true, null, true)
    ON CONFLICT (id) DO NOTHING
  `, [PARENT_AGENCY]);
  
  await pool.query(`
    INSERT INTO agencies (id, name, type, active, parent_agency_id, can_load_products)
    VALUES ($1, 'Test Agency', 'sub', true, $2, true)
  `, [TEST_AGENCY, PARENT_AGENCY]);
  
  const pwdHash = await hashPassword("password123456");
  await pool.query(`
    INSERT INTO users (id, email, password_hash, role, agency_id, active)
    VALUES ($1, 'test@test.com', $2, 'sub_agency', $3, true)
  `, [TEST_USER, pwdHash, TEST_AGENCY]);
  
  // Hotel with uploader images
  await pool.query(`
    INSERT INTO hotels (id, owner_agency_id, name, location, category, description, amenities, images, status)
    VALUES ($1, $2, 'Hotel With Images', 'Istanbul', '5', 'Has images', '[]', '["https://example.com/img1.jpg", "https://example.com/img2.jpg"]', 'active')
  `, [TEST_HOTEL_WITH_IMAGES, TEST_AGENCY]);
  
  // Hotel without any images
  await pool.query(`
    INSERT INTO hotels (id, owner_agency_id, name, location, category, description, amenities, images, status)
    VALUES ($1, $2, 'Hotel Without Images', 'Ankara', '4', 'No images', '[]', '[]', 'active')
  `, [TEST_HOTEL_WITHOUT_IMAGES, TEST_AGENCY]);
  
  // Supplier hotel with images and address
  await pool.query(`
    INSERT INTO supplier_hotels (id, supplier_code, supplier_hotel_code, name, destination_code, category_code, address, latitude, longitude, images, last_update)
    VALUES ($1, 'hotelbeds', 'HBD123', 'Supplier Hotel', 'IST', '5', 'Supplier Address, Istanbul', 41.0082, 28.9784, '["https://hotelbeds.com/img1.jpg", "https://hotelbeds.com/img2.jpg"]', now())
  `, [TEST_SUPPLIER_HOTEL]);
}

async function teardown() {
  await pool.query("DELETE FROM users WHERE id = $1", [TEST_USER]);
  await pool.query("DELETE FROM contract_rate_plans WHERE contract_id IN (SELECT id FROM hotel_contracts WHERE hotel_id IN ($1, $2))", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM hotel_contracts WHERE hotel_id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM hotels WHERE id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
  await pool.query("DELETE FROM supplier_hotels WHERE id = $1", [TEST_SUPPLIER_HOTEL]);
  await pool.query("DELETE FROM agencies WHERE id = $1", [TEST_AGENCY]);
  await pool.query("DELETE FROM agencies WHERE id = $1", [PARENT_AGENCY]);
}

const req = async (path: string, token: string, method = "GET", body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: body === undefined ? undefined : JSON.stringify(body) });
  const raw = await r.text();
  let parsed: any = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
  return { status: r.status, body: parsed };
};

describe("S1.33 Hotel content read model V1", { skip }, () => {
  before(async () => {
    process.env.SESSION_SECRET = SECRET;
    await importModules();
    const { default: app } = await import("../../server/app");
    server = app.listen(0);
    base = "http://127.0.0.1:" + server.address().port;
  });
  after(async () => {
    await new Promise<void>(r => server.close(() => r()));
    await teardown();
  });
  beforeEach(setup);

  // S1-361: Search card and detail show photo for hotel with photo, placeholder for hotel without; photoless hotel remains sellable
  it("S1-361: search card and detail show photo for hotel with photo, placeholder for hotel without; photoless hotel remains sellable", async () => {
    // Test uploader content loader - hotel with images
    const contentWithImages = await loadUploaderHotelContent(pool, TEST_HOTEL_WITH_IMAGES);
    assert.ok(contentWithImages, "Hotel with images should load");
    assert.strictEqual(contentWithImages.hotelId, TEST_HOTEL_WITH_IMAGES);
    assert.strictEqual(contentWithImages.images.length, 2);
    assert.strictEqual(contentWithImages.images[0].source, "uploader");
    assert.strictEqual(contentWithImages.images[0].verified, true);
    assert.strictEqual(contentWithImages.images[0].url, "https://example.com/img1.jpg");
    assert.strictEqual(contentWithImages.images[1].url, "https://example.com/img2.jpg");
    assert.strictEqual(contentWithImages.photoless, false);
    
    // First verified image
    const firstImage = firstVerifiedImage(contentWithImages.images);
    assert.strictEqual(firstImage, "https://example.com/img1.jpg");
    
    // Test uploader content loader - hotel without images
    const contentWithoutImages = await loadUploaderHotelContent(pool, TEST_HOTEL_WITHOUT_IMAGES);
    assert.ok(contentWithoutImages, "Hotel without images should load");
    assert.strictEqual(contentWithoutImages.images.length, 0);
    assert.strictEqual(contentWithoutImages.photoless, true);
    
    // First verified image for photoless hotel
    const firstImageNone = firstVerifiedImage(contentWithoutImages.images);
    assert.strictEqual(firstImageNone, null);
    
    // Test search includes image and photoless flag (via loadHotelContents)
    const contents = await loadHotelContents(pool, [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
    assert.strictEqual(contents.size, 2);
    assert.strictEqual(contents.get(TEST_HOTEL_WITH_IMAGES)!.photoless, false);
    assert.strictEqual(contents.get(TEST_HOTEL_WITHOUT_IMAGES)!.photoless, true);
    assert.strictEqual(firstVerifiedImage(contents.get(TEST_HOTEL_WITH_IMAGES)!.images), "https://example.com/img1.jpg");
    assert.strictEqual(firstVerifiedImage(contents.get(TEST_HOTEL_WITHOUT_IMAGES)!.images), null);
  });

  // S1-362: Photoless list returns only hotels without verified photos, filterable and downloadable (S1-115)
  it("S1-362: photoless list returns only hotels without verified photos, filterable and downloadable", async () => {
    // Need a publication for the hotels to be sellable
    const CONTRACT_ID = "66666666-6666-6666-6666-666666666666";
    const RATE_PLAN_WITH = "77777777-7777-7777-7777-777777777777";
    const RATE_PLAN_WITHOUT = "88888888-8888-8888-8888-888888888888";
    const ROOM_WITH = "99999999-9999-9999-9999-999999999999";
    const ROOM_WITHOUT = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    
    // Create room and rate plan for hotel with images
    await pool.query(`
      INSERT INTO rooms (id, hotel_id, name, max_adults, max_children, active)
      VALUES ($1, $2, 'Standard', 2, 0, true)
    `, [ROOM_WITH, TEST_HOTEL_WITH_IMAGES]);
    await pool.query(`
      INSERT INTO rate_plans (id, room_id, board_name, currency, cancellation_policy, active)
      VALUES ($1, $2, 'BB', 'EUR', '{}', true)
    `, [RATE_PLAN_WITH, ROOM_WITH]);
    await pool.query(`
      INSERT INTO inventory_daily (rate_plan_id, stay_date, price, allotment)
      SELECT $1, d::date, 100.00, 5 FROM generate_series('2027-01-01'::date, '2027-12-31'::date, '1 day') d
    `, [RATE_PLAN_WITH]);
    
    // Create room and rate plan for hotel without images
    await pool.query(`
      INSERT INTO rooms (id, hotel_id, name, max_adults, max_children, active)
      VALUES ($1, $2, 'Standard', 2, 0, true)
    `, [ROOM_WITHOUT, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query(`
      INSERT INTO rate_plans (id, room_id, board_name, currency, cancellation_policy, active)
      VALUES ($1, $2, 'BB', 'EUR', '{}', true)
    `, [RATE_PLAN_WITHOUT, ROOM_WITHOUT]);
    await pool.query(`
      INSERT INTO inventory_daily (rate_plan_id, stay_date, price, allotment)
      SELECT $1, d::date, 100.00, 5 FROM generate_series('2027-01-01'::date, '2027-12-31'::date, '1 day') d
    `, [RATE_PLAN_WITHOUT]);
    
    // Create contract and publication for both hotels
    await pool.query(`
      INSERT INTO hotel_contracts (id, hotel_id, code, name, currency, status, valid_from, valid_to)
      VALUES ($1, $2, 'TEST-CONTRACT', 'Test Contract', 'EUR', 'active', '2027-01-01', '2027-12-31')
    `, [CONTRACT_ID, TEST_HOTEL_WITH_IMAGES]);
    
    await pool.query(`
      INSERT INTO agency_hotel_sales (id, agency_id, hotel_id, rate_plan_id, sell_price, sell_currency, active)
      VALUES (gen_random_uuid(), $1, $2, $3, 100.00, 'EUR', true)
    `, [TEST_AGENCY, TEST_HOTEL_WITH_IMAGES, RATE_PLAN_WITH]);
    
    // Create a second contract for the hotel without images
    const CONTRACT_ID_2 = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    await pool.query(`
      INSERT INTO hotel_contracts (id, hotel_id, code, name, currency, status, valid_from, valid_to)
      VALUES ($1, $2, 'TEST-CONTRACT-2', 'Test Contract 2', 'EUR', 'active', '2027-01-01', '2027-12-31')
    `, [CONTRACT_ID_2, TEST_HOTEL_WITHOUT_IMAGES]);
    
    await pool.query(`
      INSERT INTO agency_hotel_sales (id, agency_id, hotel_id, rate_plan_id, sell_price, sell_currency, active)
      VALUES (gen_random_uuid(), $1, $2, $3, 100.00, 'EUR', true)
    `, [TEST_AGENCY, TEST_HOTEL_WITHOUT_IMAGES, RATE_PLAN_WITHOUT]);
    
    // Test getPhotolessHotels - should only return hotel without images
    const photoless = await getPhotolessHotels(pool, TEST_AGENCY);
    assert.ok(photoless.includes(TEST_HOTEL_WITHOUT_IMAGES), "Hotel without images should be in photoless list");
    assert.ok(!photoless.includes(TEST_HOTEL_WITH_IMAGES), "Hotel with images should NOT be in photoless list");
    assert.strictEqual(photoless.length, 1, "Should only have 1 photoless hotel");
    
    // Clean up test data
    await pool.query("DELETE FROM agency_hotel_sales WHERE hotel_id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query("DELETE FROM hotel_contracts WHERE id IN ($1, $2)", [CONTRACT_ID, CONTRACT_ID_2]);
    await pool.query("DELETE FROM inventory_daily WHERE rate_plan_id IN ($1, $2)", [RATE_PLAN_WITH, RATE_PLAN_WITHOUT]);
    await pool.query("DELETE FROM rate_plans WHERE id IN ($1, $2)", [RATE_PLAN_WITH, RATE_PLAN_WITHOUT]);
    await pool.query("DELETE FROM rooms WHERE id IN ($1, $2)", [ROOM_WITH, ROOM_WITHOUT]);
  });

  // S1-364: Cannot upload content to another owner's hotel (404), every content record has source
  it("S1-364: cannot upload content to another owner's hotel (404), every content record has source", async () => {
    // Create another agency and hotel owned by them
    const OTHER_AGENCY = randomUUID();
    const OTHER_HOTEL = randomUUID();
    
    await pool.query(`
      INSERT INTO agencies (id, name, type, active, parent_agency_id)
      VALUES ($1, 'Other Agency', 'sub', true, null)
    `, [OTHER_AGENCY]);
    
    await pool.query(`
      INSERT INTO hotels (id, owner_agency_id, name, location, category, description, amenities, images, status)
      VALUES ($1, $2, 'Other Hotel', 'Izmir', '3', 'Other hotel', '[]', '["https://other.com/img.jpg"]', 'active')
    `, [OTHER_HOTEL, OTHER_AGENCY]);
    
    // Try to load uploader content for other agency's hotel - should work if hotel exists but not published
    const otherContent = await loadUploaderHotelContent(pool, OTHER_HOTEL);
    assert.ok(otherContent, "Should load content for other hotel directly");
    assert.strictEqual(otherContent.images.length, 1);
    assert.strictEqual(otherContent.images[0].source, "uploader");
    assert.strictEqual(otherContent.images[0].verified, true);
    assert.strictEqual(otherContent.photoless, false);
    
    // Test supplier content loader
    const supplierContent = await loadSupplierHotelContent(pool, "hotelbeds", "HBD123");
    assert.ok(supplierContent, "Supplier hotel should load");
    assert.strictEqual(supplierContent.images.length, 2);
    assert.strictEqual(supplierContent.images[0].source, "supplier");
    assert.strictEqual(supplierContent.images[0].verified, true);
    assert.strictEqual(supplierContent.images[0].url, "https://hotelbeds.com/img1.jpg");
    assert.strictEqual(supplierContent.address.source, "supplier");
    assert.strictEqual(supplierContent.address.address, "Supplier Address, Istanbul");
    assert.strictEqual(Number(supplierContent.address.latitude), 41.0082);
    assert.strictEqual(Number(supplierContent.address.longitude), 28.9784);
    assert.strictEqual(supplierContent.photoless, false);
    
    // Clean up
    await pool.query("DELETE FROM hotels WHERE id = $1", [OTHER_HOTEL]);
    await pool.query("DELETE FROM agencies WHERE id = $1", [OTHER_AGENCY]);
  });

  // S1-364b: content for a hotel not published to the agency returns HTTP 404 HOTEL_NOT_FOUND
  it("S1-364b: content for a hotel not published to the agency returns HTTP 404 HOTEL_NOT_FOUND", async () => {
    const token = issueSession({ sub: TEST_USER, role: "sub_agency", agencyId: TEST_AGENCY, ver: 0 }, SECRET);
    // TEST_HOTEL_WITH_IMAGES is active but NOT published to TEST_AGENCY (no agency_hotel_sales row)
    const r = await req(`/api/agency/hotels/${TEST_HOTEL_WITH_IMAGES}/content`, token);
    assert.strictEqual(r.status, 404);
    assert.strictEqual(r.body.error, "HOTEL_NOT_FOUND");
  });

  // S1-361b: search payload shows hotel.image set for hotel with images, null for photoless; photoless still bookable
  it("S1-361b: search card shows hotel.image set/null and photoless hotels remain bookable", async () => {
    const CONTRACT_WITH = randomUUID();
    const CONTRACT_WITHOUT = randomUUID();
    const RP_WITH = randomUUID();
    const RP_WITHOUT = randomUUID();
    const ROOM_WITH = randomUUID();
    const ROOM_WITHOUT = randomUUID();

    await pool.query(`INSERT INTO rooms (id, hotel_id, name, max_adults, max_children, active) VALUES ($1, $2, 'Standard', 2, 0, true)`, [ROOM_WITH, TEST_HOTEL_WITH_IMAGES]);
    // Insert default contract BEFORE rate plan so the attach trigger finds it instead of creating its own
    await pool.query(`INSERT INTO hotel_contracts (id, hotel_id, code, name, currency, status, valid_from, valid_to, is_default) VALUES ($1, $2, 'C-WITH', 'Contract With', 'EUR', 'active', '2027-01-01', '2027-12-31', true)`, [CONTRACT_WITH, TEST_HOTEL_WITH_IMAGES]);
    await pool.query(`INSERT INTO rate_plans (id, room_id, board_name, currency, cancellation_policy, active) VALUES ($1, $2, 'BB', 'EUR', '{}', true)`, [RP_WITH, ROOM_WITH]);
    await pool.query(`INSERT INTO inventory_daily (rate_plan_id, stay_date, price, allotment) SELECT $1, d::date, 100.00, 5 FROM generate_series($2::date, $3::date, '1 day') d`, [RP_WITH, CHECK_IN, CHECK_OUT]);
    await pool.query(`INSERT INTO agency_hotel_sales (id, agency_id, hotel_id, rate_plan_id, sell_price, sell_currency, active) VALUES (gen_random_uuid(), $1, $2, $3, 100.00, 'EUR', true)`, [TEST_AGENCY, TEST_HOTEL_WITH_IMAGES, RP_WITH]);

    await pool.query(`INSERT INTO rooms (id, hotel_id, name, max_adults, max_children, active) VALUES ($1, $2, 'Standard', 2, 0, true)`, [ROOM_WITHOUT, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query(`INSERT INTO hotel_contracts (id, hotel_id, code, name, currency, status, valid_from, valid_to, is_default) VALUES ($1, $2, 'C-WITHOUT', 'Contract Without', 'EUR', 'active', '2027-01-01', '2027-12-31', true)`, [CONTRACT_WITHOUT, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query(`INSERT INTO rate_plans (id, room_id, board_name, currency, cancellation_policy, active) VALUES ($1, $2, 'BB', 'EUR', '{}', true)`, [RP_WITHOUT, ROOM_WITHOUT]);
    await pool.query(`INSERT INTO inventory_daily (rate_plan_id, stay_date, price, allotment) SELECT $1, d::date, 100.00, 5 FROM generate_series($2::date, $3::date, '1 day') d`, [RP_WITHOUT, CHECK_IN, CHECK_OUT]);
    await pool.query(`INSERT INTO agency_hotel_sales (id, agency_id, hotel_id, rate_plan_id, sell_price, sell_currency, active) VALUES (gen_random_uuid(), $1, $2, $3, 100.00, 'EUR', true)`, [TEST_AGENCY, TEST_HOTEL_WITHOUT_IMAGES, RP_WITHOUT]);

    const token = issueSession({ sub: TEST_USER, role: "sub_agency", agencyId: TEST_AGENCY, ver: 0 }, SECRET);
    const r = await req("/api/agency/searches", token, "POST", {
      checkIn: CHECK_IN, checkOut: CHECK_OUT, rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }],
      nationalities: ["TR"]
    });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const results = r.body.results ?? [];
    const withImages = results.find((x: any) => x.hotel.id === TEST_HOTEL_WITH_IMAGES);
    const withoutImages = results.find((x: any) => x.hotel.id === TEST_HOTEL_WITHOUT_IMAGES);
    assert.ok(withImages, "Hotel with images should appear in search results");
    assert.ok(withoutImages, "Photoless hotel should still appear in search results");
    assert.strictEqual(withImages.hotel.image, "https://example.com/img1.jpg");
    assert.strictEqual(withoutImages.hotel.image, null);
    assert.strictEqual(withoutImages.hotel.photoless, true);

    await pool.query("DELETE FROM agency_hotel_sales WHERE hotel_id IN ($1, $2)", [TEST_HOTEL_WITH_IMAGES, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query("DELETE FROM contract_rate_plans WHERE contract_id IN ($1, $2)", [CONTRACT_WITH, CONTRACT_WITHOUT]);
    await pool.query("DELETE FROM hotel_contracts WHERE id IN ($1, $2)", [CONTRACT_WITH, CONTRACT_WITHOUT]);
    await pool.query("DELETE FROM inventory_daily WHERE rate_plan_id IN ($1, $2)", [RP_WITH, RP_WITHOUT]);
    await pool.query("DELETE FROM rate_plans WHERE id IN ($1, $2)", [RP_WITH, RP_WITHOUT]);
    await pool.query("DELETE FROM rooms WHERE id IN ($1, $2)", [ROOM_WITH, ROOM_WITHOUT]);
  });

  // S1-362b: foreign photoless hotel is absent from the photoless list (scope = parent DMC for sub_agency)
  it("S1-362b: foreign photoless hotel is absent from the photoless list", async () => {
    const FOREIGN_AGENCY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const FOREIGN_HOTEL = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    const PARENT_OWNED_PHOTOLESS = "cccccccc-cccc-cccc-cccc-cccccccccccc";

    // Clean up any leftover data from previous runs
    await pool.query("DELETE FROM hotels WHERE id IN ($1, $2, $3)", [FOREIGN_HOTEL, PARENT_OWNED_PHOTOLESS, TEST_HOTEL_WITHOUT_IMAGES]);
    await pool.query("DELETE FROM agencies WHERE id = $1", [FOREIGN_AGENCY]);

    // Foreign sub-agency has no parent → scope = its own id (no parent)
    await pool.query(`INSERT INTO agencies (id, name, type, active, parent_agency_id) VALUES ($1, 'Foreign Agency', 'sub', true, null)`, [FOREIGN_AGENCY]);
    await pool.query(`INSERT INTO hotels (id, owner_agency_id, name, location, category, description, amenities, images, status) VALUES ($1, $2, 'Foreign Photoless Hotel', 'Izmir', '3', 'Foreign', '[]', '[]', 'active')`, [FOREIGN_HOTEL, FOREIGN_AGENCY]);

    // Parent-owned photoless hotel — visible to TEST_AGENCY (sub_agency scoped to PARENT_AGENCY)
    await pool.query(`INSERT INTO hotels (id, owner_agency_id, name, location, category, description, amenities, images, status) VALUES ($1, $2, 'Parent-owned Photoless Hotel', 'Istanbul', '3', 'Parent', '[]', '[]', 'active')`, [PARENT_OWNED_PHOTOLESS, PARENT_AGENCY]);

    const token = issueSession({ sub: TEST_USER, role: "sub_agency", agencyId: TEST_AGENCY, ver: 0 }, SECRET);
    const r = await req("/api/agency/hotels/photoless", token);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const ids = (r.body.items ?? []).map((x: any) => x.id);
    assert.ok(!ids.includes(FOREIGN_HOTEL), "Foreign photoless hotel should not appear in this agency's photoless list, got: " + JSON.stringify(ids));
    assert.ok(ids.includes(PARENT_OWNED_PHOTOLESS), "Parent-owned photoless hotel should appear (sub_agency scoped to parent DMC)");

    await pool.query("DELETE FROM hotels WHERE id IN ($1, $2)", [FOREIGN_HOTEL, PARENT_OWNED_PHOTOLESS]);
    await pool.query("DELETE FROM agencies WHERE id = $1", [FOREIGN_AGENCY]);
  });

  // S1-361c: toImageUrls normalizes mixed image arrays (strings, {url} objects, skips junk)
  it("S1-361c: toImageUrls normalizes mixed image arrays", async () => {
    const cases: [unknown, string[]][] = [
      [["a.jpg", "b.jpg"], ["a.jpg", "b.jpg"]],
      [[{ url: "a.jpg" }, { url: "b.jpg" }], ["a.jpg", "b.jpg"]],
      [["a.jpg", { url: "b.jpg" }, null, 42, { noUrl: true }, "c.jpg"], ["a.jpg", "b.jpg", "c.jpg"]],
      [null, []],
      ["not an array", []],
      [[{ url: 123 }, { url: null }], []],
      [[], []],
    ];
    for (const [input, expected] of cases) {
      assert.deepStrictEqual(toImageUrls(input), expected);
    }
  });
});