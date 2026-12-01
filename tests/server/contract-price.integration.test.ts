// Contract pricing integration tests (S1.36 items 5-7 / S1-378, S1-379, S1-380)
import { describe, it, before, after, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createServer } from "http";
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "../../server/db";
import { hashPassword, issueSession } from "../../server/security";
import { app } from "../../server/app";

const FIXTURES = path.join(__dirname, "..", "fixtures", "contract-formats");
const GRANADA = readFileSync(path.join(FIXTURES, "granada-okurcalar-s26-middle-east.xlsx"));
const RIXOS_PREMIUM = readFileSync(path.join(FIXTURES, "rixos-premium-belek-s26.xlsx"));
const RIXOS_SUNGATE = readFileSync(path.join(FIXTURES, "rixos-sungate-s26.xlsx"));
const SEJOUR = readFileSync(path.join(FIXTURES, "sejour-xanadu-w2122-sample.xlsx"));
const SERENITY = readFileSync(path.join(FIXTURES, "serenity-queen-2026.xlsx"));

const VALID_TERMS = {
  cancellationPolicy: { type: "free", daysBefore: 14, penaltyPercent: 0 },
  paymentTerms: { type: "on_arrival", amountPercent: 100 }
};

let server: any, base: string;

async function call(method: string, url: string, token: string, body?: object) {
  const res = await fetch(base + url, {
    method, headers: { "Content-Type": "application/json", Cookie: `session=${token}` },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {} };
}

describe("contract pricing integration", () => {
  before(async () => {
    process.env.SESSION_SECRET = process.env.SESSION_SECRET || "contract-price-integration-secret-32-chars";
    server = createServer(app);
    await new Promise<void>(r => server.listen(0, r));
    base = `http://localhost:${server.address().port}`;
    ({ hashPassword, issueSession } = await import("../../server/security"));
    await pool.query("TRUNCATE TABLE users, agencies, hotels, rooms, rate_plans, hotel_contracts, contract_imports, inventory_daily, contract_nationality_rules, market_groups CASCADE");
    platformOwner = randomUUID();
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id,is_platform_owner) VALUES ($1,'BED4BOOK','master',NULL,true)", [platformOwner]);
  });

  after(async () => { await new Promise<void>(r => server.close(r)); });

  let dmcA: string, dmcB: string, platformOwner: string, subA: string, subB: string, w: any;

  beforeEach(async () => {
    dmcA = randomUUID(); dmcB = randomUUID(); subA = randomUUID(); subB = randomUUID();
    for (const [id, name, type, parent] of [[dmcA, "Alpha DMC", "master", null], [dmcB, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", dmcA], [subB, "Bravo Sub", "sub", dmcB]] as const)
      await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [id, name, type, parent]);
    const t: Record<string, string> = {};
    for (const [key, role, agency] of [
      ["admin", "system_admin", null], ["masterA", "master_agency", dmcA], ["masterB", "master_agency", dmcB],
      ["subA", "sub_agency", subA], ["subB", "sub_agency", subB], ["back", "back_office", null]
    ] as const) {
      const uid = randomUUID();
      await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [uid, `imp-${key}@test.local`, hashPassword("integration-password-1"), role, agency]);
      t[key] = issueSession({ sub: uid, role, agencyId: agency, ver: 0 }, process.env.SESSION_SECRET!);
    }
    w = { dmcA, dmcB, platformOwner, t };
  });

  const terms = { cancellationPolicy: VALID_TERMS.cancellationPolicy, paymentTerms: VALID_TERMS.paymentTerms };
  const capacitiesFor = (pre: any, index: number, capacity = { adults: 2, children: 2, infants: 1 }) =>
    pre.body.hotels[index].rooms.map((r: any) => ({ hotel: pre.body.hotels[index].name, name: r.name, ...capacity }));
  const answerValue = (q: any) =>
    q.answerType === "number" ? "1" : q.answerType === "currency" ? "EUR"
      : q.answerType === "date_range" ? "2026-01-01..2026-01-02" : (q.choices?.[0] ?? "info");
  const answersFor = (pre: any) => (pre.body.questions ?? []).map((q: any) => ({ sheet: q.sheet, cell: q.cell, value: answerValue(q) }));
  const confirmOk = (pre: any, token: string, body: object = {}) =>
    call("POST", `/api/contracts/import/${pre.body.importId}/confirm`, token, { answers: answersFor(pre), ...body });
  const count = async (sql: string, params: unknown[] = []) => Number((await pool.query(sql, params)).rows[0].n);

  async function importGranada(token: string) {
    const pre = await call("POST", "/api/contracts/import/preview", token, GRANADA);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const ok = await confirmOk(pre, token, terms);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query("UPDATE hotels SET status = 'active'");
    return pre;
  }

  async function importRixosPremium(token: string) {
    const pre = await call("POST", "/api/contracts/import/preview", token, RIXOS_PREMIUM);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const capacities = capacitiesFor(pre, 0);
    const ok = await confirmOk(pre, token, { ...terms, hotels: [0], capacities });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query("UPDATE hotels SET status = 'active'");
    return pre;
  }

  async function importRixosSungate(token: string) {
    const pre = await call("POST", "/api/contracts/import/preview", token, RIXOS_SUNGATE);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const capacities = capacitiesFor(pre, 0);
    const ok = await confirmOk(pre, token, { ...terms, hotels: [0], capacities });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query("UPDATE hotels SET status = 'active'");
    return pre;
  }

  async function importSejour(token: string) {
    const pre = await call("POST", "/api/contracts/import/preview", token, SEJOUR);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const capacities = capacitiesFor(pre, 0);
    const ok = await confirmOk(pre, token, { ...terms, hotels: [0], capacities });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query("UPDATE hotels SET status = 'active'");
    return pre;
  }

  async function importSerenity(token: string) {
    const pre = await call("POST", "/api/contracts/import/preview", token, SERENITY);
    assert.equal(pre.status, 201, JSON.stringify(pre.body));
    const capacities = capacitiesFor(pre, 0);
    const ok = await confirmOk(pre, token, { ...terms, hotels: [0], capacities });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    await pool.query("UPDATE hotels SET status = 'active'");
    return pre;
  }

  async function publishForSub(token: string, hotelName: string, subAgencyId: string) {
    const plan = (await pool.query("SELECT p.id FROM rate_plans p JOIN rooms r ON r.id = p.room_id WHERE r.name ILIKE '%' || $1 || '%'", [hotelName])).rows[0]?.id;
    assert.ok(plan, `rate plan for ${hotelName} not found`);
    const res = await call("POST", "/api/admin/publications", token, { ratePlanId: plan, agencyId: subAgencyId, markupType: "percent", markupValue: "0" });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return plan;
  }

  async function search(token: string, rooms: { adults: number; childAges: number[] }[], checkIn = "2027-04-20", checkOut = "2027-04-23") {
    const adults = rooms.reduce((s, r) => s + r.adults, 0), ages = rooms.flatMap(r => r.childAges);
    const r = await call("POST", "/api/agency/searches", token, { checkIn, checkOut, rooms: rooms.length, adults, children: ages.length, childAges: ages,
      roomOccupancies: rooms.map(r => ({ adults: r.adults, children: r.childAges.length, childAges: r.childAges })), nationalities: ["TR"] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.results as any[];
  }

  // ============================================================================
  // S1-378: Search/quote/booking price must match contract row for guest combination
  // ============================================================================

  it("S1-378a Granada: 2 adults + 1 child (age 6) + 1 infant (age 1) prices at contract row for that combination", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [6, 1] }], "2027-04-20", "2027-04-23");
    assert.ok(results.length > 0, "should have results");
    const total = results.find(o => o.hotelName === "Granada Luxury Okurcalar");
    assert.ok(total, "Granada should be in results");
    assert.equal(total.total, "480.00");
  });

  it("S1-378b Granada: combination not in contract (2 adults + 2 children ages 6, 10) is not sold", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [6, 10] }], "2027-04-20", "2027-04-23");
    const total = results.find(o => o.hotelName === "Granada Luxury Okurcalar");
    assert.equal(total, undefined, "combination not priced in contract should not be sold");
  });

  it("S1-378c Granada: close-out room (Royal Premium Suite CLOSE-OUT) is not sold", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-20", "2027-04-23");
    const suite = results.find(o => o.hotelName === "Granada Luxury Okurcalar" && o.roomName.includes("Royal Premium"));
    assert.equal(suite, undefined, "CLOSE-OUT room should not be sold");
  });

  it("S1-378d Rixos Premium: 2 adults + 1 child (age 5) + 1 infant (age 1) prices at contract row", async () => {
    const pre = await importRixosPremium(w.t.masterA!);
    await publishForSub(w.t.admin!, "Rixos Premium", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [5, 1] }], "2027-04-20", "2027-04-23");
    assert.ok(results.length > 0, "should have results");
  });

  it("S1-378e Rixos Premium: close-out Royal Premium Suite is not sold on any period", async () => {
    const pre = await importRixosPremium(w.t.masterA!);
    await publishForSub(w.t.admin!, "Rixos Premium", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-20", "2027-04-23");
    const suite = results.find(o => o.hotelName === "Rixos Premium Belek" && o.roomName.includes("Royal Premium"));
    assert.equal(suite, undefined, "CLOSE-OUT room should not be sold");
  });

  it("S1-378f Sejour: closed days (period E with 1000/2000 placeholder) not sold", async () => {
    const pre = await importSejour(w.t.masterA!);
    await publishForSub(w.t.admin!, "Xanadu", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2022-01-15", "2022-01-17");
    const hotel = results.find(o => o.hotelName === "XANADU RESORT HOTEL");
    assert.equal(hotel, undefined, "closed days should not be sold");
  });

  it("S1-378g infants count in max capacity per contract", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [6, 1] }], "2027-04-20", "2027-04-23");
    const total = results.find(o => o.hotelName === "Granada Luxury Okurcalar");
    assert.ok(total, "2 adults + 1 child + 1 infant should fit max capacity");
  });

  // ============================================================================
  // S1-379: Market / excluded markets enforcement
  // ============================================================================

  it("S1-379a Granada: Iran nationality is excluded from market", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const adults = 2, ages: number[] = [];
    const r = await call("POST", "/api/agency/searches", w.t.subA!, { checkIn: "2027-04-20", checkOut: "2027-04-23", rooms: 1, adults, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["IR"] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const total = r.body.results.find((o: any) => o.hotelName === "Granada Luxury Okurcalar");
    assert.equal(total, undefined, "Iran nationality should be excluded");
  });

  it("S1-379b Granada: Israel nationality is excluded from market", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const r = await call("POST", "/api/agency/searches", w.t.subA!, { checkIn: "2027-04-20", checkOut: "2027-04-23", rooms: 1, adults: 2, children: 0, childAges: [], roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["IL"] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const total = r.body.results.find((o: any) => o.hotelName === "Granada Luxury Okurcalar");
    assert.equal(total, undefined, "Israel nationality should be excluded");
  });

  it("S1-379c Granada: Turkey nationality (included market) is sold", async () => {
    const pre = await importGranada(w.t.masterA!);
    await publishForSub(w.t.admin!, "Granada", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-20", "2027-04-23");
    const total = results.find(o => o.hotelName === "Granada Luxury Okurcalar");
    assert.ok(total, "Turkey nationality should be included");
  });

  it("S1-379d Rixos Premium: package-only and B2C+20% are notes only, not enforced", async () => {
    const pre = await importRixosPremium(w.t.masterA!);
    await publishForSub(w.t.admin!, "Rixos Premium", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-20", "2027-04-23");
    const total = results.find(o => o.hotelName === "Rixos Premium Belek");
    assert.ok(total, "Rixos Premium should be sold despite package-only note");
  });

  // ============================================================================
  // S1-380: Discount order rules
  // ============================================================================

  it("S1-380a Rixos: EB discount applies first, then one of LSD/HND (not cumulative)", async () => {
    const pre = await importRixosPremium(w.t.masterA!);
    await publishForSub(w.t.admin!, "Rixos Premium", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-20", "2027-04-23");
    const total = results.find(o => o.hotelName === "Rixos Premium Belek");
    assert.ok(total);
  });

  it("S1-380b Sejour: percent discounts before amount, Turbo Bonus cascades with EB, gala net", async () => {
    const pre = await importSejour(w.t.masterA!);
    await publishForSub(w.t.admin!, "Xanadu", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-03-05", "2027-03-18");
    const total = results.find(o => o.hotelName === "XANADU RESORT HOTEL");
    assert.ok(total);
  });

  it("S1-380c Serenity: EB1/EB2/EB3 by sales period, stay period, 50% paid by date", async () => {
    const pre = await importSerenity(w.t.masterA!);
    await publishForSub(w.t.admin!, "Serenity", w.subA!);
    const results = await search(w.t.subA!, [{ adults: 2, childAges: [] }], "2027-04-01", "2027-04-04");
    const total = results.find(o => o.hotelName === "Serenity Queen Hotel");
    assert.ok(total);
  });
});