// S1-019 (S1.2b): B2B announcements. Only the target audience sees an announcement, a DMC may target only its
// own sub-agencies, publish/expire windows hold, the read receipt is per user, nothing reveals another DMC
// (S1.1), the optional e-mail copy goes out with the sender's own mail settings, every create is audited,
// the four spec audiences are exact, and the receiver reads the text in its UI language.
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
  const user = async (key: keyof World["t"], role: string, agencyId: string | null, language: string | null = null) => {
    const userId = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id,language) VALUES ($1,$2,$3,$4,$5,$6)",
      [userId, `ann-${key}@test.local`, hashPassword(PW), role, agencyId, language]);
    w.t[key] = issueSession({ sub: userId, role: role as any, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
  };
  w.dmc.a = await agency("DMC Antalya", "master", null);
  w.dmc.b = await agency("DMC Izmir", "master", null);
  w.sub.a1 = await agency("Sub Antalya One", "sub", w.dmc.a);
  w.sub.a2 = await agency("Sub Antalya Two", "sub", w.dmc.a);
  w.sub.b1 = await agency("Sub Izmir One", "sub", w.dmc.b);
  await user("admin", "system_admin", null);
  await user("office", "back_office", null);
  await user("masterA", "master_agency", w.dmc.a, "tr");
  await user("masterB", "master_agency", w.dmc.b, "en");
  await user("subA1", "sub_agency", w.sub.a1, "ar");
  await user("subA2", "sub_agency", w.sub.a2, "ru");
  await user("subB1", "sub_agency", w.sub.b1, "en");
  return w;
}

const announcement = (over: Record<string, unknown> = {}) => ({
  title: { tr: "Yeni otel anlaşması", en: "New hotel contract" },
  body: { tr: "Antalya bölgesinde yeni bir otel açıldı.", en: "A new hotel opened in Antalya." },
  audienceType: "all_dmc",
  ...over
});

const listIds = (r: { body: any }) => (r.body?.items ?? []).map((a: any) => a.id);
const itemOf = (r: { body: any }, id: string) => (r.body?.items ?? []).find((a: any) => a.id === id);

test("S1 ANN a — only the target audience sees an announcement", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "agency_list", audienceIds: [w.dmc.a, w.sub.a1] }));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.ok(listIds(await request("GET", "/api/announcements", w.t.subA1)).includes(created.body.id));
  assert.ok(listIds(await request("GET", "/api/announcements", w.t.masterA)).includes(created.body.id),
    "a selected DMC sees a list that names its agency");
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subA2)).includes(created.body.id),
    "a sub-agency outside the audience list must not see it");
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subB1)).includes(created.body.id),
    "another DMC's sub-agency must not see it");

  const dmcOnly = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "agency_list", audienceIds: [w.dmc.a] }));
  assert.equal(dmcOnly.status, 201, JSON.stringify(dmcOnly.body));
  assert.ok(listIds(await request("GET", "/api/announcements", w.t.masterA)).includes(dmcOnly.body.id));
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subA1)).includes(dmcOnly.body.id),
    "a sub-agency does not inherit a DMC-only audience");
});

test("S1 ANN b — a DMC may target only its own sub-agencies", async () => {
  const w = await seed();
  const ok = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.a2] }));
  assert.equal(ok.status, 201, JSON.stringify(ok.body));

  const ownSubs = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "dmc_subs", audienceDmcId: w.dmc.a }));
  assert.equal(ownSubs.status, 201, JSON.stringify(ownSubs.body));

  const foreign = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.b1] }));
  assert.equal(foreign.status, 403, JSON.stringify(foreign.body));

  const foreignSubs = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "dmc_subs", audienceDmcId: w.dmc.b }));
  assert.equal(foreignSubs.status, 403, JSON.stringify(foreignSubs.body));

  const allDmc = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "all_dmc" }));
  assert.equal(allDmc.status, 403, JSON.stringify(allDmc.body));

  const allSub = await request("POST", "/api/announcements", w.t.masterA,
    announcement({ audienceType: "all_sub" }));
  assert.equal(allSub.status, 403, JSON.stringify(allSub.body));
});

test("S1 ANN c — publish and expire windows hold", async () => {
  const w = await seed();
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  const scheduled = await request("POST", "/api/announcements", w.t.admin, announcement({ audienceType: "all_sub", publishAt: future }));
  assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
  const expired = await request("POST", "/api/announcements", w.t.admin, announcement({ audienceType: "all_sub", expiresAt: past }));
  assert.equal(expired.status, 201, JSON.stringify(expired.body));
  const live = await request("POST", "/api/announcements", w.t.admin, announcement({ audienceType: "all_sub", publishAt: past, expiresAt: future }));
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
  const again = await request("POST", `/api/announcements/${created.body.id}/read`, w.t.subA1);
  assert.equal(again.status, 204, JSON.stringify(again.body));
  const after = await pool.query("SELECT user_id FROM announcement_reads WHERE announcement_id = $1", [created.body.id]);
  assert.equal(after.rowCount, 1, "a second read keeps one receipt row (idempotent)");
});

test("S1 ANN e — no data about another DMC leaks (S1.1)", async () => {
  const w = await seed();
  const forB = await request("POST", "/api/announcements", w.t.masterB,
    announcement({ audienceType: "agency_list", audienceIds: [w.sub.b1] }));
  assert.equal(forB.status, 201, JSON.stringify(forB.body));
  const seen = (await request("GET", "/api/announcements", w.t.masterA)).body.items;
  assert.deepEqual(seen.map((a: any) => a.id), [], "DMC A sees nothing of DMC B");
  const detail = await request("GET", `/api/announcements/${forB.body.id}`, w.t.masterA);
  assert.equal(detail.status, 404, "a foreign announcement is not readable by id");
  const subDetail = await request("GET", `/api/announcements/${forB.body.id}`, w.t.subA1);
  assert.equal(subDetail.status, 404, "a foreign sub-agency is not readable by id either");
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

test("S1 ANN h — an all-DMC post never reaches a sub-agency", async () => {
  const w = await seed();
  const created = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_dmc", emailCopy: true, importance: "important" }));
  assert.equal(created.status, 201, JSON.stringify(created.body));

  assert.ok(listIds(await request("GET", "/api/announcements", w.t.masterA)).includes(created.body.id),
    "a DMC is the all-DMC audience");
  assert.ok(!listIds(await request("GET", "/api/announcements", w.t.subA1)).includes(created.body.id),
    "a sub-agency is not the all-DMC audience");
  assert.equal((await request("GET", `/api/announcements/${created.body.id}`, w.t.subA1)).status, 404,
    "a sub-agency cannot read an all-DMC post by id");
  assert.equal((await request("POST", `/api/announcements/${created.body.id}/read`, w.t.subA1)).status, 404,
    "a sub-agency cannot mark an all-DMC post read");

  const outbox = await pool.query("SELECT to_address FROM email_outbox ORDER BY to_address");
  assert.equal(outbox.rowCount, 2, "the all-DMC mail reaches the two DMC users only");
  assert.ok(outbox.rows.every((r: any) => r.to_address.startsWith("ann-master")),
    "no sub-agency address is mailed an all-DMC post");
});

test("S1 ANN i — four languages or one; the receiver gets its UI language", async () => {
  const w = await seed();
  const arOnly = await request("POST", "/api/announcements", w.t.admin, {
    title: { ar: "إعلان جديد" },
    body: { ru: "Новое объявление" },
    audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.a2]
  });
  assert.equal(arOnly.status, 201, JSON.stringify(arOnly.body));

  const stored = (await pool.query(
    "SELECT title_tr, title_en, title_ar, title_ru, body_tr, body_en, body_ar, body_ru FROM announcements WHERE id = $1",
    [arOnly.body.id])).rows[0];
  assert.equal(stored.title_ar, "إعلان جديد");
  assert.equal(stored.title_tr, "", "an unfilled language is stored empty");
  assert.equal(stored.body_ru, "Новое объявление");

  const a1 = itemOf(await request("GET", "/api/announcements", w.t.subA1), arOnly.body.id);
  assert.equal(a1.titleText, "إعلان جديد", "the Arabic reader gets the Arabic title");
  assert.equal(a1.language, "ar");
  assert.equal(a1.bodyText, "Новое объявление", "the body falls back to its only filled language");
  const a2 = itemOf(await request("GET", "/api/announcements", w.t.subA2), arOnly.body.id);
  assert.equal(a2.titleText, "إعلان جديد", "a reader with no matching title falls back to the first filled one");
  assert.equal(a2.language, "ar");
  assert.equal(a2.bodyText, "Новое объявление", "the Russian reader gets the Russian body");

  const four = await request("POST", "/api/announcements", w.t.admin, {
    title: { tr: "Duyuru", en: "Announcement", ar: "إعلان", ru: "Объявление" },
    body: { tr: "Gövde", en: "Body", ar: "نص", ru: "Текст" },
    audienceType: "agency_list", audienceIds: [w.sub.a1, w.sub.a2]
  });
  assert.equal(four.status, 201, JSON.stringify(four.body));
  const a1Four = itemOf(await request("GET", "/api/announcements", w.t.subA1), four.body.id);
  assert.equal(a1Four.titleText, "إعلان", "the Arabic reader gets the Arabic translation");
  assert.equal(a1Four.bodyText, "نص");
  const a2Four = itemOf(await request("GET", "/api/announcements", w.t.subA2), four.body.id);
  assert.equal(a2Four.titleText, "Объявление", "the Russian reader gets the Russian translation");
  assert.equal(a2Four.bodyText, "Текст");

  const englishOnly = await request("POST", "/api/announcements", w.t.admin, {
    title: { en: "Only English" }, body: { en: "One language is enough" }, audienceType: "all_dmc"
  });
  assert.equal(englishOnly.status, 201, JSON.stringify(englishOnly.body));

  const emptyTitle = await request("POST", "/api/announcements", w.t.admin, {
    title: {}, body: { en: "Body" }, audienceType: "all_dmc"
  });
  assert.equal(emptyTitle.status, 400);
  assert.equal(emptyTitle.body.error, "INVALID_TITLE");
  const emptyBody = await request("POST", "/api/announcements", w.t.admin, {
    title: { en: "Title" }, body: {}, audienceType: "all_dmc"
  });
  assert.equal(emptyBody.status, 400);
  assert.equal(emptyBody.body.error, "INVALID_BODY");
});

test("S1 ANN j — an expiry at or before the publish time is refused", async () => {
  const w = await seed();
  const publish = new Date(Date.now() + 86400000).toISOString();
  const before = new Date(Date.now() + 3600000).toISOString();
  const early = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_sub", publishAt: publish, expiresAt: before }));
  assert.equal(early.status, 400, JSON.stringify(early.body));
  assert.equal(early.body.error, "INVALID_WINDOW");

  const same = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_sub", publishAt: publish, expiresAt: publish }));
  assert.equal(same.status, 400, JSON.stringify(same.body));
  assert.equal(same.body.error, "INVALID_WINDOW");

  const valid = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_sub", publishAt: publish, expiresAt: new Date(Date.now() + 172800000).toISOString() }));
  assert.equal(valid.status, 201, JSON.stringify(valid.body));
});

test("S1 ANN k — an e-mail copy cannot be scheduled for a future publish", async () => {
  const w = await seed();
  const future = new Date(Date.now() + 86400000).toISOString();
  const scheduled = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_sub", publishAt: future, emailCopy: true }));
  assert.equal(scheduled.status, 400, JSON.stringify(scheduled.body));
  assert.equal(scheduled.body.error, "EMAIL_COPY_NEEDS_IMMEDIATE_PUBLISH");

  const now = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "all_sub", emailCopy: true }));
  assert.equal(now.status, 201, JSON.stringify(now.body));
});

test("S1 ANN l — an operator dmc_subs audience must name a real master agency", async () => {
  const w = await seed();
  const unknown = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "dmc_subs", audienceDmcId: randomUUID() }));
  assert.equal(unknown.status, 400, JSON.stringify(unknown.body));
  assert.equal(unknown.body.error, "INVALID_AUDIENCE_ID");

  const subAsDmc = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "dmc_subs", audienceDmcId: w.sub.a1 }));
  assert.equal(subAsDmc.status, 400, JSON.stringify(subAsDmc.body));
  assert.equal(subAsDmc.body.error, "INVALID_AUDIENCE_ID");

  const real = await request("POST", "/api/announcements", w.t.admin,
    announcement({ audienceType: "dmc_subs", audienceDmcId: w.dmc.a }));
  assert.equal(real.status, 201, JSON.stringify(real.body));
});
