// S1-172/S1-173 (AI2): the operator enables AI per DMC and sets the package, quota, scope and seat
// limit. A DMC admin may then enable the assistant only for its own users inside those limits. Every
// write here is audited and refuses the whole change on an overrun, so nothing is half-enabled.
import { withTransaction } from "../db";
import { audit, httpError, type AuthedRequest } from "../http";
import type { Db } from "./store";

export const ASSISTANT_SCOPES = ["read", "read_draft", "read_action"] as const;
export type AssistantScope = typeof ASSISTANT_SCOPES[number];
const SCOPE_RANK: Record<AssistantScope, number> = { read: 0, read_draft: 1, read_action: 2 };

export const isAssistantScope = (value: unknown): value is AssistantScope =>
  typeof value === "string" && (ASSISTANT_SCOPES as readonly string[]).includes(value);

export const scopeWithin = (scope: AssistantScope, allowed: AssistantScope): boolean =>
  SCOPE_RANK[scope] <= SCOPE_RANK[allowed];

export interface DmcAssistantPatch {
  assistant_enabled?: boolean;
  allowed_scope?: AssistantScope;
  seat_quota?: number | null;
  package_name?: string | null;
  package_fee_eur?: number;
  monthly_token_quota?: number | null;
  max_model_tier?: number | null;
}

interface DmcSettingsRow {
  agency_id: string;
  assistant_enabled: boolean;
  allowed_scope: AssistantScope;
  seat_quota: number | null;
  package_name: string | null;
  package_fee_eur: string | number;
  monthly_token_quota: string | number | null;
  max_model_tier: number | null;
}

const rankSql = (column: string) =>
  `CASE ${column} WHEN 'read' THEN 0 WHEN 'read_draft' THEN 1 ELSE 2 END`;

const dmcUserScope = `u.id = $1 AND u.active AND (u.agency_id = $2 OR a.parent_agency_id = $2)`;

const settingsView = (row: DmcSettingsRow | undefined, enabledUsers: number) => ({
  assistant_enabled: row?.assistant_enabled ?? false,
  allowed_scope: row?.allowed_scope ?? "read",
  seat_quota: row?.seat_quota === null || row?.seat_quota === undefined ? null : Number(row.seat_quota),
  enabled_users: enabledUsers,
  package_name: row?.package_name ?? null,
  package_fee_eur: row ? Number(row.package_fee_eur ?? 0) : 0,
  monthly_token_quota: row?.monthly_token_quota === null || row?.monthly_token_quota === undefined
    ? null : Number(row.monthly_token_quota),
  max_model_tier: row?.max_model_tier === null || row?.max_model_tier === undefined
    ? null : Number(row.max_model_tier),
});

async function enabledSeats(db: Db, agencyId: string): Promise<number> {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM ai_assistant_users au JOIN users u ON u.id = au.user_id
       JOIN agencies a ON a.id = u.agency_id
      WHERE au.enabled AND (u.agency_id = $1 OR a.parent_agency_id = $1)`, [agencyId]);
  return Number(rows[0]?.n ?? 0);
}

export async function loadDmcAssistantSettings(db: Db, agencyId: string) {
  const row = (await db.query("SELECT * FROM dmc_ai_settings WHERE agency_id = $1", [agencyId])).rows[0] as DmcSettingsRow | undefined;
  return settingsView(row, await enabledSeats(db, agencyId));
}

/** Operator-only: set the DMC package, quota, scope and seat limit. Turning the DMC off also turns every
 *  one of its users off; narrowing the scope clamps users that had a wider one. */
export async function setDmcAssistantSettings(agencyId: string, patch: DmcAssistantPatch, actorId: string) {
  return withTransaction(async db => {
    const agency = (await db.query("SELECT id FROM agencies WHERE id = $1 AND type = 'master' FOR UPDATE", [agencyId])).rows[0];
    if (!agency) throw httpError(404, "NOT_FOUND");
    await db.query("INSERT INTO dmc_ai_settings(agency_id) VALUES($1) ON CONFLICT (agency_id) DO NOTHING", [agencyId]);
    const before = (await db.query("SELECT * FROM dmc_ai_settings WHERE agency_id = $1 FOR UPDATE", [agencyId])).rows[0] as DmcSettingsRow;

    const sets: string[] = [];
    const params: unknown[] = [agencyId];
    const set = (column: string, value: unknown) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (patch.assistant_enabled !== undefined) set("assistant_enabled", patch.assistant_enabled);
    if (patch.allowed_scope !== undefined) set("allowed_scope", patch.allowed_scope);
    if (patch.seat_quota !== undefined) set("seat_quota", patch.seat_quota);
    if (patch.package_name !== undefined) set("package_name", patch.package_name);
    if (patch.package_fee_eur !== undefined) set("package_fee_eur", patch.package_fee_eur);
    if (patch.monthly_token_quota !== undefined) set("monthly_token_quota", patch.monthly_token_quota);
    if (patch.max_model_tier !== undefined) set("max_model_tier", patch.max_model_tier);
    if (sets.length === 0) throw httpError(400, "INVALID_INPUT");
    sets.push("updated_at = now()");
    const after = (await db.query(
      `UPDATE dmc_ai_settings SET ${sets.join(", ")} WHERE agency_id = $1 RETURNING *`, params)).rows[0] as DmcSettingsRow;

    if (patch.assistant_enabled === false) {
      await db.query(
        `UPDATE ai_assistant_users SET enabled = false, updated_at = now()
          WHERE user_id IN (SELECT u.id FROM users u JOIN agencies a ON a.id = u.agency_id
                             WHERE u.agency_id = $1 OR a.parent_agency_id = $1)`, [agencyId]);
    }
    if (patch.allowed_scope !== undefined) {
      await db.query(
        `UPDATE ai_assistant_users SET scope = $2, updated_at = now()
          WHERE enabled AND ${rankSql("scope")} > ${rankSql("$2")}
            AND user_id IN (SELECT u.id FROM users u JOIN agencies a ON a.id = u.agency_id
                             WHERE u.agency_id = $1 OR a.parent_agency_id = $1)`, [agencyId, patch.allowed_scope]);
    }

    const view = settingsView(after, await enabledSeats(db, agencyId));
    await audit(db, actorId, agencyId, "ai.dmc_settings_updated", "agency", agencyId, {
      targetAgencyId: agencyId,
      before: settingsView(before, 0),
      after: view,
    });
    return view;
  });
}

/** Operator-only: enable or disable the assistant for a platform (operator) user. */
export async function setPlatformUserAssistant(userId: string, input: { enabled: boolean; scope?: AssistantScope }, actorId: string) {
  return withTransaction(async db => {
    const user = (await db.query(
      "SELECT id FROM users WHERE id = $1 AND active AND agency_id IS NULL AND role IN ('system_admin','back_office')",
      [userId])).rows[0];
    if (!user) throw httpError(404, "NOT_FOUND");
    const before = (await db.query("SELECT enabled, scope FROM ai_assistant_users WHERE user_id = $1", [userId])).rows[0];
    const scope = input.enabled ? (input.scope ?? before?.scope ?? "read") : (before?.scope ?? "read");
    const row = (await db.query(
      `INSERT INTO ai_assistant_users(user_id, agency_id, enabled, scope, enabled_by, enabled_at, updated_at)
       VALUES($1, NULL, $2, $3, $4, CASE WHEN $2 THEN now() ELSE NULL END, now())
       ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, scope = EXCLUDED.scope,
         enabled_by = CASE WHEN EXCLUDED.enabled THEN EXCLUDED.enabled_by ELSE ai_assistant_users.enabled_by END,
         enabled_at = CASE WHEN EXCLUDED.enabled THEN now() ELSE ai_assistant_users.enabled_at END,
         updated_at = now()
       RETURNING user_id, enabled, scope`, [userId, input.enabled, scope, actorId])).rows[0];
    await audit(db, actorId, null, input.enabled ? "ai.assistant_user_enabled" : "ai.assistant_user_disabled",
      "user", userId, { after: { enabled: row.enabled, scope: row.scope } });
    return row;
  });
}

/** DMC admin: enable or disable one of its own users, inside the operator-set scope and seat quota. */
export async function setDmcUserAssistant(
  dmcAgencyId: string,
  userId: string,
  input: { enabled: boolean; scope?: AssistantScope },
  actorId: string,
) {
  return withTransaction(async db => {
    const user = (await db.query(
      `SELECT u.id, u.agency_id FROM users u JOIN agencies a ON a.id = u.agency_id WHERE ${dmcUserScope}`,
      [userId, dmcAgencyId])).rows[0];
    if (!user) throw httpError(404, "NOT_FOUND");

    const settings = (await db.query("SELECT * FROM dmc_ai_settings WHERE agency_id = $1 FOR UPDATE", [dmcAgencyId])).rows[0] as DmcSettingsRow | undefined;
    if (input.enabled && !settings?.assistant_enabled) throw httpError(409, "AI_NOT_ENABLED");

    const before = (await db.query("SELECT enabled, scope FROM ai_assistant_users WHERE user_id = $1", [userId])).rows[0];
    if (input.enabled && !scopeWithin(input.scope ?? (before?.scope ?? "read") as AssistantScope, settings!.allowed_scope))
      throw httpError(409, "SCOPE_EXCEEDED");

    if (input.enabled && settings!.seat_quota !== null) {
      const used = Number((await db.query(
        `SELECT count(*)::int AS n FROM ai_assistant_users au JOIN users u ON u.id = au.user_id
           JOIN agencies a ON a.id = u.agency_id
          WHERE au.enabled AND au.user_id <> $2 AND (u.agency_id = $1 OR a.parent_agency_id = $1)`,
        [dmcAgencyId, userId])).rows[0].n);
      if (used >= Number(settings!.seat_quota)) throw httpError(409, "SEAT_QUOTA_EXCEEDED");
    }

    const scope = input.enabled ? (input.scope ?? before?.scope ?? "read") : (before?.scope ?? "read");
    const row = (await db.query(
      `INSERT INTO ai_assistant_users(user_id, agency_id, enabled, scope, enabled_by, enabled_at, updated_at)
       VALUES($1, $2, $3, $4, $5, CASE WHEN $3 THEN now() ELSE NULL END, now())
       ON CONFLICT (user_id) DO UPDATE SET agency_id = EXCLUDED.agency_id, enabled = EXCLUDED.enabled,
         scope = EXCLUDED.scope,
         enabled_by = CASE WHEN EXCLUDED.enabled THEN EXCLUDED.enabled_by ELSE ai_assistant_users.enabled_by END,
         enabled_at = CASE WHEN EXCLUDED.enabled THEN now() ELSE ai_assistant_users.enabled_at END,
         updated_at = now()
       RETURNING user_id, enabled, scope`, [userId, user.agency_id, input.enabled, scope, actorId])).rows[0];
    await audit(db, actorId, dmcAgencyId, input.enabled ? "ai.assistant_user_enabled" : "ai.assistant_user_disabled",
      "user", userId, { targetAgencyId: user.agency_id, after: { enabled: row.enabled, scope: row.scope } });
    return row;
  });
}

export async function listPlatformAssistantUsers(db: Db) {
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.role, COALESCE(au.enabled, false) AS enabled, COALESCE(au.scope, 'read') AS scope
       FROM users u LEFT JOIN ai_assistant_users au ON au.user_id = u.id
      WHERE u.role IN ('system_admin','back_office') AND u.agency_id IS NULL
      ORDER BY u.email, u.id`);
  return rows;
}

export async function listDmcAssistantUsers(db: Db, dmcAgencyId: string) {
  const { rows } = await db.query(
    `SELECT u.id, u.email, u.role, u.agency_id, a.name AS agency_name,
            COALESCE(au.enabled, false) AS enabled, COALESCE(au.scope, 'read') AS scope
       FROM users u JOIN agencies a ON a.id = u.agency_id
       LEFT JOIN ai_assistant_users au ON au.user_id = u.id
      WHERE u.active AND (u.agency_id = $1 OR a.parent_agency_id = $1)
      ORDER BY a.name, u.email, u.id`, [dmcAgencyId]);
  return rows;
}

/** Reads the enablement state for the current caller; a disabled or absent row means no assistant. */
export async function assistantEnabledForUser(db: Db, userId: string): Promise<boolean> {
  const row = (await db.query(
    `SELECT au.enabled AND (au.agency_id IS NULL OR COALESCE(s.assistant_enabled, false))
       FROM ai_assistant_users au LEFT JOIN dmc_ai_settings s ON s.agency_id = au.agency_id
      WHERE au.user_id = $1`, [userId])).rows[0];
  return row?.enabled === true;
}
