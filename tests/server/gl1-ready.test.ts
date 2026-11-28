// GL1 — /ready, environment validation and startup checks (production readiness §2 and §5).
// The checks are pure and take an environment object, so they run without a database. The HTTP case
// uses the real pool and the real migration folder; it proves the endpoint reports both truthfully.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const skip = !process.env.DATABASE_URL ? "DATABASE_URL required" : false;
if (skip && process.env.CI) throw Error("DATABASE_URL required in CI");
process.env.SESSION_SECRET ||= "gl1-readiness-secret-at-least-32-characters";
let pool: any, server: Server, base: string;
before(async () => {
  if (skip) return;
  ({ pool } = await import("../../server/db"));
  const { default: app } = await import("../../server/app");
  server = app.listen(0);
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => { if (!skip) { server.close(); await pool.end(); } });

const GOOD = {
  DATABASE_URL: "postgres://user:pass@localhost:5432/db",
  SESSION_SECRET: "a-secret-that-is-at-least-32-characters-long",
  NODE_ENV: "production",
  TRUST_PROXY: "1",
  PUBLIC_BASE_URL: "https://agent.example.com"
};

test("GL1 env: a complete production environment has no errors", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const r = checkEnvironment({ ...GOOD });
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
});

test("GL1 env: DATABASE_URL and a 32+ char SESSION_SECRET are errors, and no value is echoed", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const r = checkEnvironment({ NODE_ENV: "production", TRUST_PROXY: "1", SESSION_SECRET: "short" });
  assert.equal(r.ok, false);
  const names = r.errors.map(e => e.name);
  assert.ok(names.includes("DATABASE_URL"));
  assert.ok(names.includes("SESSION_SECRET"));
  assert.ok(r.errors.some(e => e.name === "SESSION_SECRET" && /32/.test(e.reason)), "reason states the length rule");
  assert.ok(!JSON.stringify(r).includes("short"), "a short secret value is never echoed");
});

test("GL1 env: production refuses SEARCH_PROFILE, TRUST_PROXY=true and 'true' is never trusted", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const r = checkEnvironment({ ...GOOD, SEARCH_PROFILE: "1" });
  assert.ok(r.errors.some(e => e.name === "SEARCH_PROFILE"), "debug profiling stays off in production");
  const t = checkEnvironment({ ...GOOD, TRUST_PROXY: "true" });
  assert.ok(t.errors.some(e => e.name === "TRUST_PROXY"));
  const u = checkEnvironment({ ...GOOD, TRUST_PROXY: undefined });
  assert.ok(u.errors.some(e => e.name === "TRUST_PROXY"), "production must set it explicitly");
});

test("GL1 env: malformed numeric settings are errors", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  for (const [name, value] of [["PGPOOL_MAX", "0"], ["FX_MAX_AGE_HOURS", "soon"], ["PGPOOL_MAX", "2.5"]] as const) {
    const r = checkEnvironment({ ...GOOD, [name]: value });
    assert.ok(r.errors.some(e => e.name === name), `${name}=${value} must be rejected`);
  }
  assert.ok(checkEnvironment({ ...GOOD, DATABASE_SSL: "yes" }).errors.some(e => e.name === "DATABASE_SSL"));
});

test("GL1 env: partial mail or admin configuration is an error, not a silent half-start", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const mail = checkEnvironment({ ...GOOD, RESEND_API_KEY: "re_x" });
  assert.ok(mail.errors.some(e => e.name === "MAIL_SECRET_KEY"), "mail enabled must carry every mail secret");
  const admin = checkEnvironment({ ...GOOD, ADMIN_EMAIL: "root@example.com" });
  assert.ok(admin.errors.some(e => e.name === "ADMIN_PASSWORD"), "the bootstrap pair is both or neither");
  const optional = checkEnvironment({ ...GOOD, ADMIN_EMAIL: undefined, ADMIN_PASSWORD: undefined });
  assert.equal(optional.ok, true, "no bootstrap credentials is valid");
});

test("GL1 env: AI or owner notification without its key degrades with a warning, never a hard stop", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const r = checkEnvironment({ ...GOOD, AI_WORKER: "on" });
  assert.equal(r.ok, true, "AI is optional for the deterministic core");
  assert.ok(r.warnings.some(w => w.name === "ANTHROPIC_API_KEY"));
  const o = checkEnvironment({ ...GOOD, AI_WORKER: "on", ANTHROPIC_API_KEY: "sk-x" });
  assert.ok(o.warnings.some(w => w.name === "OWNER_EMAIL"));
});

test("GL1 env: the AI check follows AI_PROVIDER so a DeepSeek-only deploy is not warned about Anthropic", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const deepseekMissing = checkEnvironment({ ...GOOD, AI_WORKER: "on", AI_PROVIDER: "deepseek" });
  assert.equal(deepseekMissing.ok, true, "AI stays optional");
  assert.ok(deepseekMissing.warnings.some(w => w.name === "DEEPSEEK_API_KEY"), "deepseek provider checks DEEPSEEK_API_KEY");
  assert.ok(!deepseekMissing.warnings.some(w => w.name === "ANTHROPIC_API_KEY"), "no false Anthropic warning for a deepseek deploy");

  const deepseekReady = checkEnvironment({ ...GOOD, AI_WORKER: "on", AI_PROVIDER: "deepseek", DEEPSEEK_API_KEY: "ds-x" });
  assert.ok(!deepseekReady.warnings.some(w => w.name === "DEEPSEEK_API_KEY"), "a keyed deepseek deploy is configured");
  assert.ok(deepseekReady.warnings.some(w => w.name === "OWNER_EMAIL"), "a configured provider still wants OWNER_EMAIL");

  const anthropicMissing = checkEnvironment({ ...GOOD, AI_WORKER: "on", AI_PROVIDER: "anthropic" });
  assert.ok(anthropicMissing.warnings.some(w => w.name === "ANTHROPIC_API_KEY"), "anthropic provider checks ANTHROPIC_API_KEY");
  assert.ok(!anthropicMissing.warnings.some(w => w.name === "DEEPSEEK_API_KEY"));

  const unset = checkEnvironment({ ...GOOD, AI_WORKER: "on" });
  assert.ok(unset.warnings.some(w => w.name === "ANTHROPIC_API_KEY"), "with AI_PROVIDER unset the Anthropic key is the default");

  const sniffed = checkEnvironment({ ...GOOD, AI_WORKER: "on", DEEPSEEK_API_KEY: "ds-x" });
  assert.ok(!sniffed.warnings.some(w => w.name === "ANTHROPIC_API_KEY"), "a DeepSeek-only key without AI_PROVIDER is recognised");
});

test("GL1 env: production without PUBLIC_BASE_URL warns because reminder links would be wrong", async () => {
  const { checkEnvironment } = await import("../../server/readiness");
  const r = checkEnvironment({ ...GOOD, PUBLIC_BASE_URL: undefined });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some(w => w.name === "PUBLIC_BASE_URL"));
});

test("GL1 readiness: the response is 503 when the database is down, migrations are pending or env has errors", async () => {
  const { buildReadiness } = await import("../../server/readiness");
  const goodEnv = { ok: true, errors: [], warnings: [] };
  const goodMigrations = { applied: 2, pending: 0, missing: [] };
  const ok = buildReadiness({ env: goodEnv, database: "up", migrations: goodMigrations });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);

  const dbDown = buildReadiness({ env: goodEnv, database: "down", migrations: goodMigrations });
  assert.equal(dbDown.status, 503);
  assert.equal(dbDown.body.database, "down");

  const pending = buildReadiness({ env: goodEnv, database: "up", migrations: { applied: 1, pending: 1, missing: [] } });
  assert.equal(pending.status, 503, "a deploy that did not migrate is not ready");
  assert.equal(pending.body.migrations.pending, 1);

  const badEnv = buildReadiness({
    env: { ok: false, errors: [{ level: "error", name: "DATABASE_URL", reason: "DATABASE_URL is required" }], warnings: [] },
    database: "up", migrations: goodMigrations
  });
  assert.equal(badEnv.status, 503);
  assert.equal(badEnv.body.env.ok, false);
  assert.equal((badEnv.body.env as any).errors, undefined, "the public body never exposes env error names");
});

test("GL1 readiness: /ready reports the live database and a migrated schema", { skip }, async () => {
  const r = await fetch(base + "/ready");
  assert.equal(r.status, 200);
  const body = await r.json() as any;
  assert.equal(body.ok, true);
  assert.equal(body.database, "up");
  assert.equal(body.migrations.pending, 0);
  assert.equal(typeof body.migrations.applied, "number");
  assert.equal(body.migrations.missing, 0);
  assert.deepEqual(Object.keys(body.migrations).sort(), ["applied", "missing", "pending"], "only counts are public");
  assert.deepEqual(body.env, { ok: true }, "the public body exposes a boolean, not env names or reasons");
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("GL1 startup: assertStartupEnvironment throws only on errors and logs names, never values", async () => {
  const { assertStartupEnvironment } = await import("../../server/readiness");
  const logged: string[] = [];
  assert.throws(() => assertStartupEnvironment({ NODE_ENV: "production" }, { log: (s: string) => logged.push(s) }), /DATABASE_URL/);
  const r = assertStartupEnvironment({ ...GOOD, AI_WORKER: "on" }, { log: (s: string) => logged.push(s) });
  assert.equal(r.ok, true);
  assert.ok(logged.join("\n").includes("ANTHROPIC_API_KEY"), "warnings are logged by name");
  assert.ok(!logged.join("\n").includes(GOOD.SESSION_SECRET), "no secret value reaches the log");
});
