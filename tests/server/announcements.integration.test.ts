// S1-019 (S1.2b): B2B announcements. Only the target audience sees an announcement, a DMC may target only its
// own sub-agencies, publish/expire windows hold, the read receipt is per user, nothing reveals another DMC or a
// supplier (S1.1), the optional e-mail copy goes out with the sender's own mail settings, and every create is audited.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "announcements-test-secret-at-least-32";

let pool: any, server: Server, base: string;
let hashPassword: (p: string) => string, issueSession: (p: any, s: string) => string;
const PW = "announcements-password-1";

const request = async (method: string, path: string, token: string, body?: unknown) => {
  const res = await fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, body: type.includes("json") ? (await res.json()) as any : null };
};

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

beforeEach(async () => {
  if (skip) return;
  // announcements/announcement_reads are reached through CASCADE from agencies.
  await pool.query(`TRUNCATE agencies, users, audit_logs, email_outbox, login_attempts CASCADE`);
});

interface World {
  dmc: { a: string; b: string }; sub: { a1: string; a2: string; b1: string };
  t: { admin: string; office: string; masterA: string; masterB: string; subA1: string; subA2: string; subB1: string };
}

/** Operator, two DMCs, two sub-agencies under DMC A and one under DMC B. Tokens follow the real session shape. */
async function seed(): Promise<World> {
  const id = () => randomUUID();
  const w: World = { dmc: { a: "", b: "" }, sub: { a1: "", a2: "", b1: "" }, t: {} as World["t"] };
  const agency = async (name: string, type: "master" | "sub", parent: string | null) => {
    const agencyId = id();
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
    return agencyId;
  };
  const user = async (key: keyof World["t"], role: string, agencyId: string | null) => {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)",
      [userId, `ann-${key}@test.local`, hashPassword(PW), role, agencyId]);
    w.t[key] = issueSession({ sub: userId, role: role as any, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  };
  w.dmc.a = await agency("DMC Antalya", "master", null);
  w.dmc.b = await agency("DMC Izmir", "master", null);
  w.sub.a1 = await agency("Sub Antalya One", "sub", w.dmc.a);
  w.sub.a2 = await agency("Sub Antalya Two", "sub", w.dmc.a);
  w.sub.b1 = await agency("Sub Izmir One", "sub", w.dmc.b);
  await user("admin", "system_admin", null);
  await user("office", "back_office", w.dmc.a);
  await user("masterA", "master_agency", w.dmc.a);
  await user("masterB", "master_agency", w.dmc.b);
  await user("subA1", "sub_agency", w.sub.a1);
  await user("subA2", "sub_agency", w.sub.a2);
  await user("subB1", "sub_agency", w.sub.b1);
  return w;
}

const announcement = (over: Record<string, unknown> = {}) => ({
  title: { tr: "Yeni otel anlaşması", en: "New hotel contract" },
  body: { tr: "Antalya bölgesinde yeni bir otel açıldı.", en: "A new hotel opened in Antalya." },
  audienceType: "all_dmc",
  ...over
});

const listIds = (r: { body: any }) => (r.body?.items ?? []).map((a: any) => a.id);

test("S1 ANN a — only the target audience sees an announcement", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "agency_list", audienceIds: [w.dmc.a, w.sub.a1] }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.ok(listIds(await request("GET", "/api/announcements", w.t.subA1)).includes(created.body.id));
  assert.ok(listIds(await request("GET", "/api/announcements", w.t.masterA)).includes(created.body.id));
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subA2)).includes(created.body.id),
    "a sub-agency outside the audience list must not see it");
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subB1)).includes(created.body.id),
    "another DMC's sub-agency must not see it");
});

test("S1 ANN b — a DMC may target only its own sub-agencies", async () => {
  const w = await seed();
  const ok = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.a2] }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const foreign = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.b1] }));
  assert.equal(foreign.status, 403, JSON.stringify(foreign.body));
  const operatorOnly = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "all_suppliers" }));
  assert.equal(operatorOnly.status, 403, JSON.stringify(operatorOnly.body));
});

test("S1 ANN c — publish and expire windows hold", async () => {
  const w = await seed();
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  const scheduled = await request("POST", "/api/announcements", w.t.admin, announcement({ publishAt: future }));
  assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
  const expired = await request("POST", "/api/announcements", w.t.admin, announcement({ expiresAt: past }));
  assert.equal(expired.status, 201, JSON.stringify(expired.body));
  const live = await request("POST", "/api/announcements", w.t.admin, announcement({ publishAt: past, expiresAt: future }));
  assert.equal(live.status, 201, JSON.stringify(live.body));
  const seen = listIds(await request("GET", "/api/announcements", w.t.subB1));
  assert.deepEqual(seen, [live.body.id], "only the live announcement is visible");
});

test("S1 ANN d — the read receipt is stored per user", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.admin, announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.a2] }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const read = await request("POST", `/api/announcements/${created.body.id}/read`, w.t.subA1);
  assert.equal(read.status, 204, JSON.stringify(read.body));
  const mine = (await request("GET", "/api/announcements", w.t.subA1)).body.items[0];
  assert.ok(mine.readAt, "the reader sees its own receipt");
  const other = (await request("GET", "/api/announcements", w.t.subA2)).body.items[0];
  assert.equal(other.readAt, null, "a colleague does not inherit the receipt");
  const rows = await pool.query("SELECT user_id FROM announcement_reads WHERE announcement_id = $1", [created.body.id]);
  assert.equal(rows.rowCount, 1, "exactly one receipt row per reader and announcement");
});

test("S1 ANN e — no data about another DMC or a supplier leaks (S1.1)", async () => {
  const w = await seed();
  const forB = await request("POST", "/api/announcements", w.t.masterB,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.b1] }));
  assert.equal(forB.status, 201, JSON.stringify(forB.body));
  const seen = (await request("GET", "/api/announcements", w.t.masterA)).body.items;
  assert.deepEqual(seen.map((a: any) => a.id), [], "DMC A sees nothing of DMC B");
  const detail = await request("GET", `/api/announcements/${forB.body.id}`, w.t.masterA);
  assert.equal(detail.status, 404, "a foreign announcement is not readable by id");
  const sent = (await request("GET", "/api/announcements/sent", w.t.masterA)).body.items;
  assert.deepEqual(sent.map((a: any) => a.id), [], "the sender list is scoped to the caller");
});

test("S1 ANN f — the e-mail copy uses the sender's own mail settings", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1], emailCopy: true, importance: "important" }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const outbox = await pool.query("SELECT tenant_id, kind, to_address FROM email_outbox WHERE tenant_id = $1", [w.dmc.a]);
  assert.equal(outbox.rowCount, 1, "one mail queued for the DMC audience");
  assert.equal(outbox.rows[0].kind, "announcement");
  assert.ok(outbox.rows[0].to_address, "the recipient address is resolved");
  const platform = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE tenant_id IS NULL");
  assert.equal(platform.rows[0].n, 0, "a DMC announcement never leaves through the platform sender");
});

test("S1 ANN g — every create is audited", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.admin, announcement());
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const rows = await pool.query("SELECT action, entity_type, entity_id FROM audit_logs WHERE entity_type = 'announcement' AND entity_id = $1", [created.body.id]);
  assert.equal(rows.rowCount, 1);
  assert.equal(rows.rows[0].action, "announcement.created");
});
