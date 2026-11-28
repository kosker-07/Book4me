// S1-172/S1-173 (AI2) HTTP surface. The operator routes stay platform-only; the DMC routes are scoped
// by the caller's own agency id, never by a body field, so a DMC cannot address another tenant.
import { Router } from "express";
import { pool } from "../db";
import { authenticate, roles, type AuthedRequest } from "../http";
import { UUID_RE } from "../validation";
import {
  isAssistantScope, listDmcAssistantUsers, listPlatformAssistantUsers, loadDmcAssistantSettings,
  setDmcAssistantSettings, setDmcUserAssistant, setPlatformUserAssistant, type AssistantScope, type DmcAssistantPatch,
} from "./assistant-enable";

export const assistantEnableRouter = Router();

const h = (work: (req: AuthedRequest, res: any) => Promise<unknown>) =>
  async (req: AuthedRequest, res: any, next: any) => {
    try { await work(req, res); } catch (error) { next(error); }
  };

// Cross-tenant callers get 404 (they must not learn that a platform user exists); a platform
// non-admin gets 403. S1-172: only the operator admin enables the assistant.
const platformOnly = (req: AuthedRequest, res: any, next: any) => {
  if (!req.auth) return res.status(403).json({ error: "FORBIDDEN" });
  if (req.auth.role === "system_admin") return next();
  if (req.auth.role === "master_agency" || req.auth.role === "sub_agency")
    return res.status(404).json({ error: "NOT_FOUND" });
  return res.status(403).json({ error: "FORBIDDEN" });
};

const badInput = (fields?: Record<string, string>) =>
  Object.assign(new Error("INVALID_INPUT"), { status: 400, extra: fields ? { fields } : undefined });

const uuidOr404 = (req: AuthedRequest) => {
  const id = String(req.params.id || "");
  if (!UUID_RE.test(id)) throw Object.assign(new Error("NOT_FOUND"), { status: 404 });
  return id;
};

const enableBody = (body: any): { enabled: boolean; scope?: AssistantScope } => {
  if (!body || typeof body !== "object") throw badInput();
  const extra = Object.keys(body).filter(k => k !== "enabled" && k !== "scope");
  if (extra.length) throw badInput({ [String(extra[0])]: "UNKNOWN_FIELD" });
  if (typeof body.enabled !== "boolean") throw badInput({ enabled: "REQUIRED_BOOLEAN" });
  if (body.scope !== undefined && !isAssistantScope(body.scope)) throw badInput({ scope: "INVALID_SCOPE" });
  return { enabled: body.enabled, scope: body.scope };
};

const dmcSettingsBody = (body: any): DmcAssistantPatch => {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badInput();
  const allowed = ["assistant_enabled", "allowed_scope", "seat_quota", "package_name", "package_fee_eur",
    "monthly_token_quota", "max_model_tier"];
  const extra = Object.keys(body).filter(k => !allowed.includes(k));
  if (extra.length) throw badInput({ [String(extra[0])]: "UNKNOWN_FIELD" });
  if (Object.keys(body).length === 0) throw badInput();
  const patch: DmcAssistantPatch = {};
  if (body.assistant_enabled !== undefined) {
    if (typeof body.assistant_enabled !== "boolean") throw badInput({ assistant_enabled: "REQUIRED_BOOLEAN" });
    patch.assistant_enabled = body.assistant_enabled;
  }
  if (body.allowed_scope !== undefined) {
    if (!isAssistantScope(body.allowed_scope)) throw badInput({ allowed_scope: "INVALID_SCOPE" });
    patch.allowed_scope = body.allowed_scope;
  }
  if (body.seat_quota !== undefined) {
    if (body.seat_quota !== null && (!Number.isSafeInteger(body.seat_quota) || body.seat_quota < 0))
      throw badInput({ seat_quota: "INVALID_QUOTA" });
    patch.seat_quota = body.seat_quota;
  }
  if (body.package_name !== undefined) {
    if (body.package_name !== null && (typeof body.package_name !== "string" || body.package_name.trim().length > 200))
      throw badInput({ package_name: "INVALID_NAME" });
    patch.package_name = body.package_name === null ? null : body.package_name.trim();
  }
  if (body.package_fee_eur !== undefined) {
    if (typeof body.package_fee_eur !== "number" || !Number.isFinite(body.package_fee_eur) || body.package_fee_eur < 0)
      throw badInput({ package_fee_eur: "INVALID_PRICE" });
    patch.package_fee_eur = body.package_fee_eur;
  }
  if (body.monthly_token_quota !== undefined) {
    if (body.monthly_token_quota !== null && (!Number.isSafeInteger(body.monthly_token_quota) || body.monthly_token_quota < 0))
      throw badInput({ monthly_token_quota: "INVALID_QUOTA" });
    patch.monthly_token_quota = body.monthly_token_quota;
  }
  if (body.max_model_tier !== undefined) {
    if (body.max_model_tier !== null && (!Number.isSafeInteger(body.max_model_tier) || body.max_model_tier < 1))
      throw badInput({ max_model_tier: "INVALID_TIER" });
    patch.max_model_tier = body.max_model_tier;
  }
  return patch;
};

// ---- operator ---------------------------------------------------------------------------------
assistantEnableRouter.get("/api/ai/assistant/users", authenticate, platformOnly, h(async (_req, res) => {
  res.json({ items: await listPlatformAssistantUsers(pool) });
}));

assistantEnableRouter.put("/api/ai/assistant/users/:id", authenticate, platformOnly, h(async (req, res) => {
  const userId = uuidOr404(req);
  const input = enableBody(req.body);
  const row = await setPlatformUserAssistant(userId, input, req.auth!.sub);
  res.json({ id: row.user_id, enabled: row.enabled, scope: row.scope });
}));

assistantEnableRouter.get("/api/ai/agencies/:id/assistant", authenticate, platformOnly, h(async (req, res) => {
  const agencyId = uuidOr404(req);
  const agency = (await pool.query("SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [agencyId])).rows[0];
  if (!agency) throw Object.assign(new Error("NOT_FOUND"), { status: 404 });
  res.json(await loadDmcAssistantSettings(pool, agencyId));
}));

assistantEnableRouter.put("/api/ai/agencies/:id/assistant", authenticate, platformOnly, h(async (req, res) => {
  const agencyId = uuidOr404(req);
  res.json(await setDmcAssistantSettings(agencyId, dmcSettingsBody(req.body), req.auth!.sub));
}));

// ---- DMC admin --------------------------------------------------------------------------------
assistantEnableRouter.get("/api/dmc/ai/assistant/users", authenticate, roles("master_agency"), h(async (req, res) => {
  const settings = await loadDmcAssistantSettings(pool, req.auth!.agencyId!);
  res.json({
    items: await listDmcAssistantUsers(pool, req.auth!.agencyId!),
    settings: {
      assistant_enabled: settings.assistant_enabled,
      allowed_scope: settings.allowed_scope,
      seat_quota: settings.seat_quota,
      enabled_users: settings.enabled_users,
    },
  });
}));

assistantEnableRouter.put("/api/dmc/ai/assistant/users/:id", authenticate, roles("master_agency"), h(async (req, res) => {
  const userId = uuidOr404(req);
  const input = enableBody(req.body);
  const row = await setDmcUserAssistant(req.auth!.agencyId!, userId, input, req.auth!.sub);
  res.json({ id: row.user_id, enabled: row.enabled, scope: row.scope });
}));
