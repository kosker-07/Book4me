// M84 (#168): a PG DATE must not travel through a JS Date in local time.
// pg parses DATE (OID 1082) into a Date at local midnight; serialising that with toISOString() moves the
// day back on any machine east of UTC. CI pins TZ=UTC, so the S1-041a contract date test stays green
// there while the product is broken for the owner's Istanbul workstation. This test runs the contract
// date path in child processes with a non-UTC TZ and asserts the DATE comes back unchanged.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { Pool } from "pg";
import { issueSession } from "../../server/security";

const url = process.env.DATABASE_URL;
const secret = process.env.SESSION_SECRET || "date-timezone-integration-secret-32ch";
const skip = url ? false : "DATABASE_URL not set";

const CONTRACT = { startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel", "Transfer"], currencies: ["EUR", "TRY"] };

async function runChild() {
  // Child mode: boot the server, save and read a contract through the real HTTP route, print the dates.
  const { default: app } = await import("../../server/app");
  const { pool } = await import("../../server/db");
  const agencyId = process.env.M84_AGENCY_ID!;
  const token = process.env.M84_TOKEN!;
  const server = app.listen(0);
  const base = "http://127.0.0.1:" + (server.address() as any).port;
  const headers = { "content-type": "application/json", "x-requested-with": "bed4book", authorization: "Bearer " + token };
  const post = await fetch(`${base}/api/operator/dmcs/${agencyId}/contracts`, { method: "POST", headers, body: JSON.stringify(CONTRACT) });
  const saved = await post.json();
  const all = await (await fetch(`${base}/api/operator/dmcs/${agencyId}/contracts`, { headers })).json();
  process.stdout.write(JSON.stringify({
    status: post.status,
    saved: { startsOn: saved.startsOn, endsOn: saved.endsOn },
    fetched: all.map((c: any) => ({ version: c.version, startsOn: c.startsOn, endsOn: c.endsOn }))
  }) + "\n", () => { server.close(); pool.end(); process.exit(0); });
}

if (process.env.M84_CHILD === "1") void runChild();
else {
  let db: Pool, agencyId: string, token: string;

  before(async () => {
    if (skip) return;
    db = new Pool({ connectionString: url });
    agencyId = randomUUID();
    const adminId = randomUUID();
    await db.query("INSERT INTO agencies(id,name,type) VALUES($1,'TZ DMC','master')", [agencyId]);
    await db.query("INSERT INTO users(id,email,password_hash,role,agency_id) VALUES($1,$2,'x','system_admin',NULL)", [adminId, adminId + "@tz.local"]);
    await db.query("INSERT INTO dmc_onboarding(agency_id,admin_email,subdomain) VALUES($1,'tz@example.test',$2)", [agencyId, "tz-" + agencyId]);
    token = issueSession({ sub: adminId, role: "system_admin", agencyId: null, ver: 0 }, secret);
  });
  after(async () => { if (skip) return; await db.end(); });

  /** runs the contract-date path in a child process under the given TZ */
  const runUnder = (tz: string) => new Promise<any>((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", __filename], {
      cwd: process.cwd(),
      env: { ...process.env, TZ: tz, DATABASE_URL: url!, SESSION_SECRET: secret, M84_CHILD: "1", M84_AGENCY_ID: agencyId, M84_TOKEN: token },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "", err = "";
    child.stdout.on("data", d => { out += d; });
    child.stderr.on("data", d => { err += d; });
    child.on("error", reject);
    child.on("close", code => {
      if (code !== 0) return reject(new Error(`${tz}: child exited ${code}\n${err}`));
      const line = out.trim().split("\n").filter(l => l.startsWith("{")).pop();
      if (!line) return reject(new Error(`${tz}: no JSON on stdout\n${err}`));
      resolve(JSON.parse(line));
    });
  });

  for (const tz of ["Europe/Istanbul", "America/New_York"]) {
    test(`M84 a DATE survives the contract path under TZ=${tz}`, { skip }, async () => {
      const r = await runUnder(tz);
      assert.equal(r.status, 201, "M84: the contract is saved");
      assert.equal(r.saved.startsOn, "2026-01-01", "M84: the saved contract keeps its start date");
      assert.equal(r.saved.endsOn, "2026-12-31", "M84: the saved contract keeps its end date");
      // each child saves its own version on the same DMC, so every stored version must read back unchanged
      assert.ok(r.fetched.length > 0);
      for (const c of r.fetched) assert.deepEqual([c.startsOn, c.endsOn], ["2026-01-01", "2026-12-31"], `M84: stored v${c.version} reads back unchanged`);
    });
  }
}
