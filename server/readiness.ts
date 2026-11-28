// GL1: environment validation, readiness and startup checks (production readiness §2 and §5).
// All checks receive the environment, so they stay pure; only checkMigrations touches the database.
import { listMigrations } from "./migrate";
import { aiConfig } from "./ai/model";

export interface Issue { level: "error" | "warning"; name: string; reason: string }
export interface EnvReport { ok: boolean; errors: Issue[]; warnings: Issue[] }
export interface MigrationReport { applied: number; pending: number; missing: string[]; total: number }

type Env = Record<string, string | undefined>;

const has = (env: Env, name: string) => {
  const value = env[name];
  return value !== undefined && value.trim() !== "";
};
const enabled = (env: Env, name: string) => /^(1|true|on|yes)$/i.test(env[name] ?? "");

/** Validate the deployment environment. Reasons never echo a value: error text is safe to log. */
export function checkEnvironment(env: Env = process.env): EnvReport {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (name: string, reason: string) => errors.push({ level: "error", name, reason });
  const warn = (name: string, reason: string) => warnings.push({ level: "warning", name, reason });
  const production = env.NODE_ENV === "production";

  if (!has(env, "DATABASE_URL")) err("DATABASE_URL", "DATABASE_URL is required");
  if (!has(env, "SESSION_SECRET")) err("SESSION_SECRET", "SESSION_SECRET is required (32+ characters)");
  else if ((env.SESSION_SECRET as string).length < 32) err("SESSION_SECRET", "SESSION_SECRET must be at least 32 characters");

  if (production) {
    if (!has(env, "TRUST_PROXY")) err("TRUST_PROXY", "TRUST_PROXY must be set explicitly in production (proxy hop count)");
    else if (env.TRUST_PROXY === "true") err("TRUST_PROXY", "TRUST_PROXY=true trusts every hop; set the hop count instead");
    if (has(env, "SEARCH_PROFILE")) err("SEARCH_PROFILE", "SEARCH_PROFILE is debug-only and must stay unset in production");
    if (!has(env, "PUBLIC_BASE_URL")) warn("PUBLIC_BASE_URL", "reminder links will not be absolute without PUBLIC_BASE_URL");
  }

  if (has(env, "DATABASE_SSL") && env.DATABASE_SSL !== "true" && env.DATABASE_SSL !== "false")
    err("DATABASE_SSL", "DATABASE_SSL must be 'true' or 'false'");

  if (has(env, "PGPOOL_MAX") && !(/^\d+$/.test(env.PGPOOL_MAX as string) && Number(env.PGPOOL_MAX) >= 1))
    err("PGPOOL_MAX", "PGPOOL_MAX must be a positive integer");
  if (has(env, "FX_MAX_AGE_HOURS") && !/^\d+(\.\d+)?$/.test(env.FX_MAX_AGE_HOURS as string))
    err("FX_MAX_AGE_HOURS", "FX_MAX_AGE_HOURS must be a number");

  if (has(env, "RESEND_API_KEY")) {
    for (const name of ["MAIL_SECRET_KEY", "MAIL_FROM_ADDRESS"])
      if (!has(env, name)) err(name, `${name} is required when RESEND_API_KEY is set`);
  }
  if (enabled(env, "MAIL_WORKER") && has(env, "RESEND_API_KEY") && !has(env, "RESEND_WEBHOOK_SECRET"))
    warn("RESEND_WEBHOOK_SECRET", "inbound mail webhook has no signature secret");

  const adminEmail = has(env, "ADMIN_EMAIL");
  const adminPassword = has(env, "ADMIN_PASSWORD");
  if (adminEmail !== adminPassword)
    err(adminEmail ? "ADMIN_PASSWORD" : "ADMIN_EMAIL", "ADMIN_EMAIL and ADMIN_PASSWORD must be set together");

  if (enabled(env, "AI_WORKER")) {
    // Follow the same provider switch the runtime uses: AI_PROVIDER pins it, otherwise the key that exists wins.
    const ai = aiConfig(env);
    const keyName = ai.provider === "deepseek" ? "DEEPSEEK_API_KEY" : "ANTHROPIC_API_KEY";
    if (!ai.configured) warn(keyName, `AI_WORKER is on but ${keyName} is missing; AI features stay unavailable`);
    else if (!has(env, "OWNER_EMAIL")) warn("OWNER_EMAIL", "owner notifications need OWNER_EMAIL");
  }

  return { ok: errors.length === 0, errors, warnings };
}

export interface ReadinessInput {
  env: EnvReport;
  database: "up" | "down";
  migrations: { applied: number; pending: number; missing: string[] };
}

/** Combine the three signals into one response. Any failed signal is a 503: a deploy that did not migrate is not ready. */
export function buildReadiness(input: ReadinessInput) {
  const { env, database, migrations } = input;
  const ready = env.ok && database === "up" && migrations.pending === 0 && migrations.missing.length === 0;
  return {
    status: ready ? 200 : 503,
    // Public and unauthenticated: expose only booleans and counts, never env names, reasons or missing migration names.
    body: {
      ok: ready,
      database,
      migrations: { applied: migrations.applied, pending: migrations.pending, missing: migrations.missing.length },
      env: { ok: env.ok }
    }
  };
}

/** Compare the migration files with the rows in schema_migrations. */
export async function checkMigrations(client: { query: (sql: string) => Promise<{ rows: any[] }> }): Promise<Omit<MigrationReport, "total">> {
  const files = listMigrations().map(f => f.name);
  let recorded: string[] = [];
  try {
    recorded = (await client.query("SELECT name FROM schema_migrations")).rows.map((r: any) => String(r.name));
  } catch (error: any) {
    // 42P01: the table does not exist yet, so every file is pending.
    if (error?.code !== "42P01") throw error;
  }
  const applied = files.filter(f => recorded.includes(f)).length;
  return { applied, pending: files.length - applied, missing: recorded.filter(r => !files.includes(r)) };
}

/** Fail fast on errors, log warnings by name, and never log a value. */
export function assertStartupEnvironment(env: Env = process.env, opts: { log?: (line: string) => void } = {}) {
  const log = opts.log ?? ((line: string) => console.log(line));
  const report = checkEnvironment(env);
  for (const warning of report.warnings) log(`BED4BOOK startup warning: ${warning.name}: ${warning.reason}`);
  for (const error of report.errors) log(`BED4BOOK startup error: ${error.name}: ${error.reason}`);
  if (!report.ok) throw new Error(`Invalid startup environment: ${report.errors.map(e => e.name).join(", ")}`);
  return report;
}
