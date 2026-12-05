import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const databaseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const hotelOffers = (id: string) => `/api/admin/hotels/${id}/special-offers`;
const offer = (id: string) => `/api/admin/special-offers/${id}`;
const missingId = randomUUID();
const validOffer = {
  type: "early_booking", pct: 15, minNights: 3,
  stayFrom: "2027-06-01", stayTo: "2027-06-30",
  saleFrom: "2027-01-01", saleTo: "2027-03-01", active: true,
};

describe("special offers", { skip: !databaseUrl }, () => {
  let server: Server;
  let pool: typeof import("../../server/db").pool;
  let baseUrl: string;
  let owner: Awaited<ReturnType<typeof createDmc>>;
  let other: Awaited<ReturnType<typeof createDmc>>;

  async function request(path: string, token: string, method = "GET", body?: unknown) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const content = await response.text();
    return {
      status: response.status,
      body: response.headers.get("content-type")?.includes("application/json") ? JSON.parse(content) : content,
    };
  }

  async function createDmc() {
    const agencyId = randomUUID();
    const email = `${agencyId}@example.test`;
    const password = "Local-SPO-fixture-password";
    const { hashPassword } = await import("../../server/security");
    await pool.query("INSERT INTO agencies(id, name, type) VALUES ($1, $2, 'master')", [agencyId, email]);
    await pool.query(
      "INSERT INTO users(id, email, password_hash, role, agency_id) VALUES ($1, $2, $3, 'master_agency', $4)",
      [randomUUID(), email, hashPassword(password), agencyId],
    );
    const login = await request("/api/auth/login", "", "POST", { email, password });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    const token: string = login.body.token;
    const hotel = await request("/api/admin/hotels", token, "POST", { name: email, location: "Antalya" });
    assert.equal(hotel.status, 201, JSON.stringify(hotel.body));
    const hotelId: string = hotel.body.id;
    const room = await request(`/api/admin/hotels/${hotelId}/rooms`, token, "POST", {
      name: "Double", maxAdults: 2, maxChildren: 0,
    });
    assert.equal(room.status, 201, JSON.stringify(room.body));
    return { agencyId, token, hotelId, roomId: room.body.id as string };
  }

  before(async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.SESSION_SECRET ??= "special-offers-test-session-secret-local";
    ({ pool } = await import("../../server/db"));
    const { default: app } = await import("../../server/app");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    owner = await createDmc();
    other = await createDmc();
  });

  after(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool?.end();
  });

  it("creates, lists, updates and deletes a scoped offer with audit records", async () => {
    const data = { ...validOffer, roomIds: [owner.roomId] };
    const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", data);
    assert.equal(created.status, 201);
    const { id } = created.body;
    assert.equal(typeof id, "string");
    const listed = await request(hotelOffers(owner.hotelId), owner.token);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.items.length, 1);
    for (const [key, value] of Object.entries({ id, ...data })) {
      assert.deepEqual(listed.body.items[0][key], value, key);
    }

    // Removing the only linked room must not turn a scoped offer into a hotel-wide offer.
    const roomDeletion = await request(`/api/admin/rooms/${owner.roomId}`, owner.token, "DELETE");
    assert.equal(roomDeletion.status, 409);

    const updated = await request(offer(id), owner.token, "PATCH", { pct: 100, roomIds: [], active: false });
    assert.equal(updated.status, 200);
    const afterUpdate = await request(hotelOffers(owner.hotelId), owner.token);
    assert.equal(afterUpdate.status, 200);
    assert.equal(afterUpdate.body.items.length, 1);
    const expected = { id, ...data, pct: 100, roomIds: [], active: false };
    for (const [key, value] of Object.entries(expected)) {
      assert.deepEqual(afterUpdate.body.items[0][key], value, key);
    }

    const deleted = await request(offer(id), owner.token, "DELETE");
    assert.equal(deleted.status, 200);
    assert.deepEqual(await request(hotelOffers(owner.hotelId), owner.token), { status: 200, body: { items: [] } });

    const audit = await pool.query(
      "SELECT action, agency_id FROM audit_logs WHERE entity_id = $1 AND entity_type = 'special_offer'",
      [id],
    );
    assert.deepEqual(audit.rows.map(row => row.action).sort(), [
      "special_offer.created", "special_offer.deleted", "special_offer.updated",
    ]);
    assert.ok(audit.rows.every(row => row.agency_id === owner.agencyId));
  });

  it("S1-021 validates percentage bounds, both date ranges, and hotel room membership", async () => {
    const create = (body: object) => request(hotelOffers(owner.hotelId), owner.token, "POST", {
      ...validOffer, roomIds: [owner.roomId], ...body,
    });
    for (const invalid of [
      { pct: 0 }, { pct: -1 },
      { stayFrom: "2027-07-01" }, { saleTo: "2026-12-31" },
      { roomIds: [owner.roomId, other.roomId] },
    ]) {
      assert.equal((await create(invalid)).status, 400, JSON.stringify(invalid));
    }
    const created = await create({ pct: 0.5, saleTo: validOffer.saleFrom });
    assert.equal(created.status, 201);
    for (const invalid of [
      { pct: 0 }, { stayTo: "2027-05-31" }, { saleFrom: "2027-02-01" },
      { roomIds: [other.roomId] },
    ]) {
      assert.equal((await request(offer(created.body.id), owner.token, "PATCH", invalid)).status, 400);
    }
  });

  it("S1-021-SPO1 rejects a 101 percent special offer on create and update", async () => {
    const create = (pct: number) => request(hotelOffers(owner.hotelId), owner.token, "POST", {
      ...validOffer, roomIds: [owner.roomId], pct,
    });
    assert.equal((await create(101)).status, 400);

    const created = await create(100);
    assert.equal(created.status, 201);
    assert.equal((await request(offer(created.body.id), owner.token, "PATCH", { pct: 101 })).status, 400);
  });

  it("S1-022 returns the same 404 for foreign and missing hotels and offers", async () => {
    const created = await request(hotelOffers(other.hotelId), other.token, "POST", {
      ...validOffer, roomIds: [other.roomId],
    });
    assert.equal(created.status, 201);
    const data = { ...validOffer, roomIds: [] };
    const checks = [
      [hotelOffers(other.hotelId), hotelOffers(missingId), "GET", undefined],
      [hotelOffers(other.hotelId), hotelOffers(missingId), "POST", data],
      [offer(created.body.id), offer(missingId), "PATCH", { pct: 20 }],
      [offer(created.body.id), offer(missingId), "DELETE", undefined],
    ] as const;
    for (const [foreign, missing, method, body] of checks) {
      const absent = await request(missing, owner.token, method, body);
      assert.equal(absent.status, 404);
      assert.equal(typeof absent.body, "object");
      assert.deepEqual(await request(foreign, owner.token, method, body), absent);
    }
    const listed = await request(hotelOffers(other.hotelId), other.token);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.items.find((item: { id: string }) => item.id === created.body.id)?.pct, validOffer.pct);
  });

  describe("applicable currency digits (INV-CAL-API-1)", () => {
    async function insertRatePlan(roomId: string, currency: string) {
      await pool.query(
        `INSERT INTO rate_plans(id, room_id, board_name, currency, cancellation_policy, payment_terms)
         VALUES ($1,$2,'BB',$3,$4::jsonb,$5::jsonb)`,
        [randomUUID(), roomId, currency, JSON.stringify({}), JSON.stringify({})]
      );
    }

    const amountOffer = (roomIds: string[], amount: number) => ({
      ...validOffer, roomIds, pct: undefined, amount,
    });

    it("accepts an amount offer on linked rooms with a single currency (EUR=2dp)", async () => {
      await insertRatePlan(owner.roomId, "EUR");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([owner.roomId], 25.50));
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.amount, 25.50);
      const listed = await request(hotelOffers(owner.hotelId), owner.token);
      const item = listed.body.items.find((i: { id: string }) => i.id === created.body.id);
      assert.equal(item?.amount, 25.50, "round-trip preserves the decimal");
    });

    it("accepts an amount offer with no linked rooms using the hotel-wide single currency", async () => {
      await insertRatePlan(owner.roomId, "EUR");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([], 10.00));
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.amount, 10.00);
    });

    it("rejects an amount offer when linked rate plans carry mixed currencies", async () => {
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(owner.roomId, "EUR");
      await insertRatePlan(room2.body.id, "JPY");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([owner.roomId, room2.body.id], 25.00));
      assert.equal(created.status, 400, JSON.stringify(created.body));
      assert.equal(created.body.error, "INVALID_SPECIAL_OFFER");
    });

    it("rejects an amount offer with no linked rooms when the hotel has mixed-currency rate plans", async () => {
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(owner.roomId, "EUR");
      await insertRatePlan(room2.body.id, "JPY");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([], 25.00));
      assert.equal(created.status, 400, JSON.stringify(created.body));
      assert.equal(created.body.error, "INVALID_SPECIAL_OFFER");
    });

    it("accepts a pct offer on a mixed-currency hotel (digits only apply to amount)", async () => {
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(owner.roomId, "EUR");
      await insertRatePlan(room2.body.id, "JPY");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", {
        ...validOffer, roomIds: [], pct: 12,
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.pct, 12);
    });

    it("PATCH re-resolves digits after roomIds change and 400s on newly mixed currency", async () => {
      await insertRatePlan(owner.roomId, "EUR");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([owner.roomId], 25.00));
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(room2.body.id, "JPY");
      const updated = await request(offer(created.body.id), owner.token, "PATCH", {
        roomIds: [owner.roomId, room2.body.id], amount: 30.00,
      });
      assert.equal(updated.status, 400, JSON.stringify(updated.body));
      assert.equal(updated.body.error, "INVALID_SPECIAL_OFFER");
    });

    it("PATCH roomIds-only on an amount offer re-checks digits: 400 on newly mixed currency", async () => {
      await insertRatePlan(owner.roomId, "EUR");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([owner.roomId], 25.00));
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(room2.body.id, "JPY");
      const updated = await request(offer(created.body.id), owner.token, "PATCH", {
        roomIds: [owner.roomId, room2.body.id],
      });
      assert.equal(updated.status, 400, JSON.stringify(updated.body));
      assert.equal(updated.body.error, "INVALID_SPECIAL_OFFER");
      const listed = await request(hotelOffers(owner.hotelId), owner.token);
      const item = listed.body.items.find((i: { id: string }) => i.id === created.body.id);
      assert.deepEqual(item?.roomIds, [owner.roomId], "rooms unchanged after rejected digits re-check");
    });

    it("PATCH roomIds-only on an amount offer accepts a single-currency re-link", async () => {
      await insertRatePlan(owner.roomId, "EUR");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", amountOffer([owner.roomId], 25.00));
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(room2.body.id, "EUR");
      const updated = await request(offer(created.body.id), owner.token, "PATCH", {
        roomIds: [room2.body.id],
      });
      assert.equal(updated.status, 200, JSON.stringify(updated.body));
      assert.deepEqual(updated.body.roomIds, [room2.body.id]);
      assert.equal(updated.body.amount, 25.00);
    });

    it("PATCH active on a pct offer on a mixed-currency hotel returns 200", async () => {
      const room2 = await request(`/api/admin/hotels/${owner.hotelId}/rooms`, owner.token, "POST", {
        name: "Twin", maxAdults: 2, maxChildren: 0,
      });
      assert.equal(room2.status, 201, JSON.stringify(room2.body));
      await insertRatePlan(owner.roomId, "EUR");
      await insertRatePlan(room2.body.id, "JPY");
      const created = await request(hotelOffers(owner.hotelId), owner.token, "POST", {
        ...validOffer, roomIds: [], pct: 12,
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const id = created.body.id;
      const off = await request(offer(id), owner.token, "PATCH", { active: false });
      assert.equal(off.status, 200, JSON.stringify(off.body));
      assert.equal(off.body.active, false);
      const on = await request(offer(id), owner.token, "PATCH", { active: true });
      assert.equal(on.status, 200, JSON.stringify(on.body));
      assert.equal(on.body.active, true);
    });
  });
});
