// ATLAS-EXPORT-1 (#1121) — S1-118 / S1-119.
// The assistant answers a report request with a PDF or Excel file built by the REP-EXPORT-1 layer:
// same report definition, same filters, same tenant/role scope and masking, same `export.downloaded`
// audit row. The link is bound to the asking user and expires. No permission or a foreign tenant
// means no file, with the reason in the chat.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { VALID_TERMS } from "./fixtures/rate-plan-terms";
import { zipMember } from "../../server/contract-import/excel-reader";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw new Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "atlas-export-secret-at-least-32-chars";
let pool: any, server: Server, base: string, hashPassword: (s: string) => string, issueSession: (p: any, s: string) => string, platformTools: any;

async function request(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const type = r.headers.get("content-type") ?? "";
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type, headers: r.headers, buf, json: type.includes("json") ? JSON.parse(buf.toString("utf8")) : null };
}

before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  ({ hashPassword, issueSession } = await import("../../server/security"));
  ({ platformTools } = await import("../../server/ai/tools/platform"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });
beforeEach(async () => {
  if (skip) return;
  await pool.query(`TRUNCATE agencies, users, hotels, rooms, rate_plans, inventory_daily, agency_hotel_sales, bookings, booking_status_history,
    booking_nights, audit_logs, idempotency_keys, fx_rates, login_attempts, vouchers, market_groups, fx_rate_history, proforma_counters, query_log, export_files CASCADE`);
});

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const checkIn = day(40), mid = day(41), checkOut = day(42);

/** Alpha DMC owns the hotel; Alpha Sub books it; Bravo DMC has its own sub that books through the marketplace. */
async function world() {
  const id = () => randomUUID();
  const a = id(), b = id(), subA = id(), subB = id(), h = id(), r = id(), p = id();
  for (const [agencyId, name, type, parent] of [[a, "Alpha DMC", "master", null], [b, "Bravo DMC", "master", null], [subA, "Alpha Sub", "sub", a], [subB, "Bravo Sub", "sub", b]] as const)
    await pool.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [agencyId, name, type, parent]);
  await pool.query("UPDATE agencies SET credit_limit_eur = 5000 WHERE id = $1", [subA]);
  const t: Record<string, string> = {}, uid: Record<string, string> = {};
  for (const [key, role, agencyId] of [["admin", "system_admin", null], ["office", "back_office", null], ["masterA", "master_agency", a], ["masterB", "master_agency", b], ["subA", "sub_agency", subA], ["subB", "sub_agency", subB]] as const) {
    const u = id();
    await pool.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES ($1,$2,$3,$4,$5)", [u, `atlas-${key}@test.local`, hashPassword("integration-password-1"), role, agencyId]);
    t[key] = issueSession({ sub: u, role, agencyId, ver: 0 }, process.env.SESSION_SECRET!);
    uid[key] = u;
  }
  await pool.query("INSERT INTO hotels(id,owner_agency_id,name,location,status) VALUES ($1,$2,'Atlas Hotel','Antalya','active')", [h, a]);
  await pool.query("INSERT INTO rooms(id,hotel_id,name) VALUES ($1,$2,'Double')", [r, h]);
  await pool.query("INSERT INTO rate_plans(id,room_id,board_name,currency,cancellation_policy,payment_terms) VALUES ($1,$2,'BB','EUR',$3::jsonb,$4::jsonb)",
    [p, r, JSON.stringify(VALID_TERMS.cancellationPolicy), JSON.stringify(VALID_TERMS.paymentTerms)]);
  await pool.query("INSERT INTO inventory_daily(rate_plan_id,stay_date,price,allotment) VALUES ($1,$2,100,9),($1,$3,100,9)", [p, checkIn, mid]);
  assert.equal((await request("POST", "/api/admin/publications", t.admin!, { ratePlanId: p, agencyId: subA, markupType: "percent", markupValue: 10 })).status, 201);
  assert.equal((await request("POST", "/api/admin/distribution-rules", t.admin!, { sellerAgencyId: a, buyerAgencyId: b, effect: "allow", platformMarginPercent: 0 })).status, 201);
  for (const token of [t.subA!, t.subB!]) {
    const s = await request("POST", "/api/agency/searches", token, {
      checkIn, checkOut, rooms: 1, adults: 2, children: 0, childAges: [],
      roomOccupancies: [{ adults: 2, children: 0, childAges: [] }], nationalities: ["TR"]
    });
    const bk = await request("POST", "/api/agency/bookings", token, {
      quoteId: s.json.results[0].quoteId,
      guest: { firstName: "Test", lastName: "Guest", adults: 2, children: 0, childAges: [], email: "g@test.local", phone: "+905551112233", nationality: "TR" },
      otherGuests: [{ firstName: "Second", lastName: "Guest", type: "adult", nationality: "TR" }], operationNote: "Late arrival"
    });
    assert.equal(bk.status, 201, JSON.stringify(bk.json));
  }
  const bookingNos = (await pool.query("SELECT booking_no FROM bookings ORDER BY booking_no")).rows.map((r: any) => String(r.booking_no));
  return { a, b, subA, h, t, uid, bookingNos };
}

const tool = () => platformTools(pool).find((x: any) => x.name === "exportReport");

/** Run the assistant tool as one user and parse its JSON answer. */
async function ask(w: any, user: string, input: Record<string, unknown>) {
  const ctx = { tenantId: null, runId: randomUUID(), agentId: "owner-assistant", actor: { sub: w.uid[user], role: ({ masterA: "master_agency", masterB: "master_agency", subA: "sub_agency", admin: "system_admin", office: "back_office" } as any)[user], agencyId: ({ masterA: w.a, masterB: w.b, subA: w.subA } as any)[user] ?? null } };
  return JSON.parse(await tool().run(input, ctx));
}
const download = (path: string, token: string) =>
  fetch(base + path, { headers: { authorization: "Bearer " + token } }).then(async r => {
    const buf = Buffer.from(await r.arrayBuffer()), type = r.headers.get("content-type") ?? "";
    let json: any = null;
    if (type.includes("json")) { try { json = JSON.parse(buf.toString("utf8")); } catch { json = null; } }
    return { status: r.status, type, buf, json };
  });
const exportFiles = async () => (await pool.query("SELECT * FROM export_files")).rows;
const exportsAudit = async () => (await pool.query("SELECT * FROM audit_logs WHERE action = 'export.downloaded' ORDER BY created_at")).rows;

// ---------------------------------------------------------------- S1-118: the file is the screen
test("S1-118a sales report as Excel: same rows as the screen download, one audit row", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: { from: day(30), to: day(60) } });
  assert.equal(card.error, undefined, JSON.stringify(card));
  const screen = await request("GET", `/api/reports/sales?from=${day(30)}&to=${day(60)}`, w.t.masterA!);
  assert.equal(card.rowCount, screen.json.items.length, "same row count as the screen list");
  assert.ok(card.rowCount >= 2);
  const file = await download(card.downloadUrl, w.t.masterA!);
  assert.equal(file.status, 200);
  assert.match(file.type, /spreadsheetml/);
  const sheet = zipMember(file.buf, "xl/worksheets/sheet1.xml")!.toString("utf8");
  for (const no of w.bookingNos) assert.ok(sheet.includes(no), `workbook carries ${no}`);
  assert.equal(card.filters.from, day(30));
  assert.equal(card.filters.to, day(60));
  const audit = await exportsAudit();
  assert.equal(audit.length, 1, JSON.stringify(audit));
  assert.equal(audit[0].entity_type, "sales");
  assert.equal(audit[0].after.format, "xlsx");
  assert.equal(audit[0].after.user_email, "atlas-masterA@test.local");
});

test("S1-118b sales report as PDF downloads as a real PDF", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "sales", format: "pdf", filters: {} });
  assert.equal(card.format, "pdf");
  const file = await download(card.downloadUrl, w.t.masterA!);
  assert.equal(file.status, 200);
  assert.equal(file.type, "application/pdf");
  assert.equal(file.buf.subarray(0, 4).toString("latin1"), "%PDF");
});

test("S1-118c an empty report says it is empty instead of inventing rows", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: { from: day(1), to: day(2) } });
  assert.equal(card.rowCount, 0);
  assert.equal(card.empty, true);
  assert.equal((await download(card.downloadUrl, w.t.masterA!)).status, 200);
});

// ---------------------------------------------------------------- S1-119: scope and link
test("S1-119a a role without the export right gets the reason, no file, no audit row", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "subA", { report: "sales", format: "xlsx", filters: {} });
  assert.equal(card.error, "REPORT_FORBIDDEN");
  assert.ok(card.reason);
  assert.equal((await exportFiles()).length, 0);
  assert.equal((await exportsAudit()).length, 0);
});

test("S1-119b a foreign tenant asking for an operator report gets no file", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "audit", format: "pdf", filters: {} });
  assert.equal(card.error, "REPORT_FORBIDDEN");
  assert.equal((await exportFiles()).length, 0);
  const own = await ask(w, "office", { report: "sales", format: "xlsx", filters: {} });
  assert.equal(own.error, undefined, JSON.stringify(own));
  const ok = await ask(w, "office", { report: "audit", format: "pdf", filters: {} });
  assert.equal(ok.error, undefined, JSON.stringify(ok));
  assert.ok(ok.rowCount >= 2, `audit export carries the earlier work: ${ok.rowCount}`);
  assert.equal((await download(ok.downloadUrl, w.t.office!)).status, 200);
});

test("S1-119c the link opens for the asking user only", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: {} });
  assert.equal((await download(card.downloadUrl, w.t.masterB!)).status, 404);
  assert.equal((await download(card.downloadUrl, w.t.office!)).status, 404);
  assert.equal((await download(card.downloadUrl, w.t.masterA!)).status, 200);
});

test("S1-119d the link stops working when it expires", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: {} });
  await pool.query("UPDATE export_files SET expires_at = now() - interval '1 second'");
  const file = await download(card.downloadUrl, w.t.masterA!);
  assert.equal(file.status, 410);
  assert.equal(file.json.error, "EXPORT_LINK_EXPIRED");
});

// ---------------------------------------------------------------- S1-119e/f/g: review fixes
test("S1-119e the tool accepts a filter object and the file carries the filtered rows", { skip }, async () => {
  const w = await world();
  // The runtime validates the input before it runs the tool: `filters` must be an allowed key.
  assert.doesNotThrow(() => tool().validate({ report: "sales", format: "xlsx", filters: { from: day(30), to: day(60) } }));
  assert.throws(() => tool().validate({ report: "sales", format: "xlsx", filters: "this month" }), /INVALID_INPUT/);

  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: { from: day(30), to: day(60) } });
  assert.equal(card.error, undefined, JSON.stringify(card));
  const screen = await request("GET", `/api/reports/sales?from=${day(30)}&to=${day(60)}`, w.t.masterA!);
  assert.equal(card.rowCount, screen.json.items.length, "filtered file equals the filtered screen");
  assert.ok(card.rowCount >= 2);
  assert.equal(card.filters.from, day(30));
  assert.equal(card.filters.to, day(60));

  const none = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: { from: day(1), to: day(2) } });
  assert.equal(none.error, undefined, JSON.stringify(none));
  assert.equal(none.rowCount, 0, "the filter really narrows the rows");
  assert.equal(none.filters.from, day(1));

  const file = await download(card.downloadUrl, w.t.masterA!);
  assert.equal(file.status, 200);
  assert.match(file.type, /spreadsheetml/);
});

test("S1-119f a prototype name is not a report and never stores a file", { skip }, async () => {
  const w = await world();
  const card = await ask(w, "masterA", { report: "toString", format: "xlsx", filters: {} });
  assert.equal(card.error, "UNKNOWN_REPORT");
  assert.equal((await exportFiles()).length, 0);
  assert.equal((await exportsAudit()).length, 0);
});

test("S1-119g a new file prunes links that died over a day ago", { skip }, async () => {
  const w = await world();
  await pool.query(
    `INSERT INTO export_files(token_digest,user_id,agency_id,name,format,filters,row_count,content_type,body,created_at,expires_at)
     VALUES('stale-digest',$1,$2,'sales','xlsx','{}'::jsonb,0,'text/csv','x'::bytea,now()-interval '3 days',now()-interval '2 days')`,
    [w.uid.masterA, w.a]);
  assert.equal((await exportFiles()).length, 1);
  const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: {} });
  assert.equal(card.error, undefined, JSON.stringify(card));
  const rows = await exportFiles();
  assert.equal(rows.length, 1, "the stale link is pruned and only the new file remains");
  assert.notEqual(rows[0].token_digest, "stale-digest");
});

  test("S1-119h a report over the export row cap is refused, not stored", { skip }, async () => {
    const w = await world();
    const { setExportRowCap } = await import("../../server/export");
    try {
      setExportRowCap(1);
      const card = await ask(w, "masterA", { report: "sales", format: "xlsx", filters: {} });
      assert.equal(card.error, "REPORT_TOO_LARGE", JSON.stringify(card));
      assert.equal((await exportFiles()).length, 0, "an over-cap report stores no file");
      assert.equal((await exportsAudit()).length, 0, "and writes no audit row");
    } finally { setExportRowCap(null); }
  });

  // ---------------------------------------------------------------- S1-118d/e, S1-119f/g: ATLAS-EXPORT-2 (#1585)
  const roleOf: Record<string, string> = { admin: "system_admin", office: "back_office", masterA: "master_agency", masterB: "master_agency", subA: "sub_agency", subB: "sub_agency" };
  const agencyOf = (w: any, user: string) => user === "masterA" ? w.a : user === "masterB" ? w.b : user === "subA" ? w.subA : user === "subB" ? w.subB : null;

  /** Drive the real runtime with a fake model: the first call asks for the report, the next answers in text. */
  async function runAsk(w: any, user: string, card: Record<string, unknown> | null) {
    const { runAgent } = await import("../../server/ai/runtime");
    const { pgRunStore } = await import("../../server/ai/store");
    const agent: any = { id: "owner-assistant", model: "fake-model", system: "", enabled: true, dailyTokenBudget: 1_000_000, tools: platformTools(pool) };
    let step = 0;
    const model: any = {
      complete: async () => {
        step++;
        if (card && step === 1) return { content: [{ type: "tool_use", id: "call_export", name: "exportReport", input: card }], stopReason: "tool_use", inputTokens: 1, outputTokens: 1 };
        return { content: [{ type: "text", text: "tamam" }], stopReason: "end_turn", inputTokens: 1, outputTokens: 1 };
      }
    };
    return runAgent({ store: pgRunStore(pool), model }, agent, {
      tenantId: null, trigger: "test", prompt: "raporu dosya olarak ver",
      actor: { sub: w.uid[user], role: roleOf[user], agencyId: agencyOf(w, user) }
    });
  }

  test("S1-118d HTTP: the ATLAS answer serializes a downloadable card owned by the asking actor", async () => {
    const w = await world();
    const savedAgent = (await pool.query("SELECT enabled, daily_token_budget FROM ai_agents WHERE id='owner-assistant'")).rows[0];
    const savedSettings = (await pool.query("SELECT ai_daily_token_ceiling, ai_daily_eur_cap FROM platform_settings WHERE id=1")).rows[0];
    await pool.query("UPDATE ai_agents SET enabled=true, daily_token_budget=2000000 WHERE id='owner-assistant'");
    await pool.query("UPDATE platform_settings SET ai_daily_token_ceiling=NULL, ai_daily_eur_cap=NULL WHERE id=1");

    const realFetch = globalThis.fetch;
    const report = { report: "sales", format: "xlsx", filters: { from: day(30), to: day(60) } };
    let turn = 0;
    globalThis.fetch = (async (url: any, init: any) => {
      const u = String(url);
      if (u.includes("deepseek")) {
        turn++;
        if (turn === 1) {
          return new Response(JSON.stringify({
            choices: [{ message: {
              tool_calls: [{ id: "call_export", function: { name: "exportReport", arguments: JSON.stringify(report) } }],
              finish_reason: "tool_calls"
            } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 }
          }), { status: 200, headers: { "content-type": "application/json" } });
        }
        return new Response(JSON.stringify({
          choices: [{ message: { content: "tamam", finish_reason: "stop" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 }
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return realFetch(url, init);
    }) as typeof fetch;

    const savedEnv = { key: process.env.DEEPSEEK_API_KEY, provider: process.env.AI_PROVIDER, model: process.env.AI_MODEL };
    process.env.DEEPSEEK_API_KEY = "sk-deepseek-atlas-export-test";
    delete process.env.AI_PROVIDER;
    delete process.env.AI_MODEL;

    try {
      const { default: express } = await import("express");
      const { createOwnerAssistantRouter } = await import("../../server/ai/owner-routes");
      const { once } = await import("node:events");
      const local = express();
      local.use(express.json());
      local.use(createOwnerAssistantRouter());
      const fixtureServer = local.listen(0, "127.0.0.1");
      try {
        await once(fixtureServer, "listening");
        const origin = "http://127.0.0.1:" + (fixtureServer.address() as AddressInfo).port;
        const post = async (question: string) => {
          const response = await fetch(origin + "/api/ai/assistant/ask", {
            method: "POST", headers: { authorization: "Bearer " + w.t.admin, "content-type": "application/json" },
            body: JSON.stringify({ question }),
          });
          assert.equal(response.status, 200);
          return await response.json() as any;
        };
        const answer = await post("raporu dosya olarak ver");
        assert.equal(answer.status, "done", JSON.stringify(answer));
        assert.equal(answer.answer, "tamam");
        assert.ok(answer.runId);
        assert.equal(answer.files.length, 1);
        const card = answer.files[0];
        assert.equal(card.format, "xlsx");
        assert.equal(card.filters.from, report.filters.from);
        assert.equal(card.filters.to, report.filters.to);
        assert.ok(card.rowCount >= 2);
        assert.ok(Number.isFinite(Date.parse(card.expiresAt)));
        assert.match(card.downloadUrl, /^\/api\//);
        const rows = await exportFiles();
        assert.equal(rows.length, 1);
        assert.equal(rows[0].user_id, w.uid.admin);
        const file = await download(card.downloadUrl, w.t.admin!);
        assert.equal(file.status, 200);
        assert.match(file.type, /spreadsheetml/);
        assert.deepEqual(file.buf, rows[0].body);
        assert.equal((await download(card.downloadUrl, w.t.masterB!)).status, 404, "the card is bound to the asking actor; another user gets 404");
        const plain = await post("yalnızca metinle yanıtla");
        assert.equal(plain.status, "done", JSON.stringify(plain));
        assert.equal(plain.answer, "tamam");
        assert.equal(Object.hasOwn(plain, "files"), false, "a later text answer must not carry the earlier file");
        assert.equal((await exportFiles()).length, 1);
        assert.equal(turn, 3, "three model calls: tool_use + text for the first ask, text for the second");
      } finally {
        await new Promise<void>((resolve, reject) => fixtureServer.close(error => error ? reject(error) : resolve()));
      }
    } finally {
      globalThis.fetch = realFetch;
      if (savedEnv.key === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = savedEnv.key;
      if (savedEnv.provider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = savedEnv.provider;
      if (savedEnv.model === undefined) delete process.env.AI_MODEL; else process.env.AI_MODEL = savedEnv.model;
      await pool.query("UPDATE ai_agents SET enabled=$1, daily_token_budget=$2 WHERE id='owner-assistant'", [savedAgent.enabled, savedAgent.daily_token_budget]);
      await pool.query("UPDATE platform_settings SET ai_daily_token_ceiling=$1, ai_daily_eur_cap=$2 WHERE id=1", [savedSettings.ai_daily_token_ceiling, savedSettings.ai_daily_eur_cap]);
    }
  });

  test("S1-118d ask response carries the file card", { skip }, async () => {
    const w = await world();
    const result = await runAsk(w, "admin", { report: "sales", format: "xlsx", filters: { from: day(30), to: day(60) } });
    assert.equal(result.status, "done");
    assert.ok(result.files && result.files.length === 1, "response must carry the export card");
    const file = result.files![0];
    assert.ok(file.downloadUrl, "file card must have downloadUrl");
    assert.ok(typeof file.rowCount === "number" && file.rowCount >= 2, "file card must have rowCount");
    assert.ok(file.filters && typeof file.filters === "object", "file card must have filters");
    assert.ok(file.expiresAt, "file card must have expiresAt");
    assert.equal(file.format, "xlsx");
    assert.equal(file.filters.from, day(30));
    assert.equal(file.filters.to, day(60));
  });

  test("S1-118e an answer without an export has no files key", { skip }, async () => {
    const w = await world();
    const result = await runAsk(w, "admin", null);
    assert.equal(result.status, "done");
    assert.ok(!result.files, "response must not have files key when no export was done");
  });

  test("S1-119f a refused export gives files absent and error REPORT_FORBIDDEN in the response", { skip }, async () => {
    const w = await world();
    const result = await runAsk(w, "subA", { report: "sales", format: "xlsx", filters: {} });
    assert.equal(result.status, "done");
    assert.equal(result.error, "REPORT_FORBIDDEN");
    assert.ok(!result.files || result.files.length === 0, "refused export must not return files");
    assert.equal((await exportsAudit()).length, 0, "no audit row for refused export");
    assert.equal((await exportFiles()).length, 0, "no file stored for refused export");
  });

  test("S1-119g only files created in this run are returned", { skip }, async () => {
    const w = await world();
    const first = await runAsk(w, "masterA", { report: "sales", format: "xlsx", filters: {} });
    assert.ok(first.files && first.files.length === 1);
    const url1 = first.files![0].downloadUrl;
    const second = await runAsk(w, "masterB", { report: "sales", format: "xlsx", filters: {} });
    assert.ok(second.files && second.files.length === 1);
    const url2 = second.files![0].downloadUrl;
    assert.notEqual(url1, url2, "each user gets their own file");
    assert.equal((await request("GET", url2, w.t.masterA!)).status, 404, "user A cannot download user B's file");
    assert.equal((await request("GET", url1, w.t.masterB!)).status, 404, "user B cannot download user A's file");
  });

