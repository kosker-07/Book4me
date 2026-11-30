import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";

process.env.SESSION_SECRET ||= "perf-smoke-secret-at-least-32-characters";
process.env.SEARCH_PROFILE = "1";
const HOTELS = 200, NIGHTS = 60, SEARCHES = 20, CONCURRENCY = 5;

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
  const { pool } = await import("./server/db");
  const { hashPassword } = await import("./server/security");
  const { default: app } = await import("./server/app");
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings,
    booking_status_history, booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters CASCADE`);
  const master = randomUUID(), sub = randomUUID();
  await pool.query("INSERT INTO agencies(id,name,type) VALUES ($1,'Perf Master','master'),($2,'Perf Sub','sub')", [master, sub]);
  await pool.query("INSERT INTO users(email,password_hash,role,agency_id) VALUES ('perf@test.local',$1,'sub_agency',$2)", [hashPassword("perf-password-123"), sub]);
  const t0 = Date.now();
  await pool.query(`
    WITH h AS (INSERT INTO hotels(owner_agency_id,name,location,status)
               SELECT $1, 'Hotel ' || g, 'City ' || (g % 20), 'active' FROM generate_series(1,$3) g RETURNING id),
         r AS (INSERT INTO rooms(hotel_id,name,max_adults,max_children) SELECT id, 'Double', 2, 2 FROM h RETURNING id, hotel_id),
         p AS (INSERT INTO rate_plans(room_id,board_name,currency)
               SELECT r.id, b, 'EUR' FROM r CROSS JOIN (VALUES ('AI'),('BB')) v(b) RETURNING id, room_id),
         s AS (INSERT INTO agency_hotel_sales(agency_id,hotel_id,rate_plan_id,markup_type,markup_value)
               SELECT $2, r.hotel_id, p.id, 'percent', 10 FROM p JOIN r ON r.id = p.room_id RETURNING rate_plan_id)
    INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment)
    SELECT s.rate_plan_id, current_date + 30 + d, 80 + (random() * 100)::int, 50 FROM s CROSS JOIN generate_series(0,$4 - 1) d`,
    [master, sub, HOTELS, NIGHTS]);
  console.log(`seeded ${HOTELS} hotels, ${HOTELS * 2} rate plans, ${HOTELS * 2 * NIGHTS} inventory rows in ${Date.now() - t0}ms`);

  const server = app.listen(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, token?: string) => fetch(base + path, {
    method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const token = (await (await post("/api/auth/login", { email: "perf@test.local", password: "perf-password-123" })).json()).token;
  const day = (o: number) => new Date(Date.now() + o * 86400000).toISOString().slice(0, 10);
  const stay = (i: number) => ({ checkIn: day(31 + (i % 20)), checkOut: day(34 + (i % 20)), rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"] });

  // First request - warm up
  await post("/api/agency/searches", stay(0), token);

  const searchMs: number[] = [];
  const detailMs: number[] = [];
  const fxMs: number[] = [];
  const pricingMs: number[] = [];
  const chooseWinnersMs: number[] = [];
  const rulesMs: number[] = [];
  const specialOffersMs: number[] = [];
  for (let w = 0; w < SEARCHES / CONCURRENCY; w++) {
    await Promise.all(Array.from({ length: CONCURRENCY }, async (_, k) => {
      const t = performance.now();
      const r = await post("/api/agency/searches", stay(w * CONCURRENCY + k), token);
      const elapsed = performance.now() - t;
      searchMs.push(elapsed);
      if (r.status !== 200) throw new Error(`search failed ${r.status}`);
      const data = await r.json();
      detailMs.push(data.timings?.db || 0);
      fxMs.push(data.timings?.fx || 0);
      pricingMs.push(data.timings?.pricing || 0);
      chooseWinnersMs.push(data.timings?.chooseWinnersMs || 0);
      rulesMs.push(data.timings?.rules || 0);
      specialOffersMs.push(data.timings?.specialOffers || 0);
    }));
  }

  const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!; };
  const stats = (xs: number[]) => `n=${xs.length} p50=${pct(xs, 50).toFixed(1)}ms p95=${pct(xs, 95).toFixed(1)}ms max=${Math.max(...xs).toFixed(1)}ms`;

  console.log(`search (${CONCURRENCY} concurrent): ${stats(searchMs)}`);
  console.log(`db query: ${stats(detailMs)}`);
  console.log(`fx query: ${stats(fxMs)}`);
  console.log(`pricing: ${stats(pricingMs)}`);
  console.log(`chooseWinners: ${stats(chooseWinnersMs)}`);
  console.log(`rules: ${stats(rulesMs)}`);
  console.log(`specialOffers: ${stats(specialOffersMs)}`);
  server.close(); await pool.end();
}
main().catch(e => { console.error(e); process.exit(1); });
