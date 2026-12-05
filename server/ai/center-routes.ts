import { Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, type AuthedRequest } from "../http";
import { decideApproval } from "./approvals";
import { ATLAS_POLICY_CLASSES, emergencyStopAtlas, setAtlasPolicy, undoAtlasAction } from "./atlas-policy";
import { isCalendarDate, UUID_RE } from "../validation";
import { aiConfig } from "./model";
import { listProviders, parseProviderSettings, saveProviderSettings, type ProviderRecord } from "./router";

export const aiCenterRouter = Router();
aiCenterRouter.use("/api/ai", authenticate, (req: AuthedRequest, res, next) => {
  if (req.auth?.role !== "system_admin" && req.auth?.role !== "back_office")
    return res.status(404).json({ error: "NOT_FOUND" });
  next();
});
// Agent configuration and notification rules: system administrator only.
const write = (req: AuthedRequest, res: any, next: any) =>
  req.auth?.role === "system_admin" ? next() : res.status(403).json({ error: "FORBIDDEN" });
// Platform approval decisions: the operator (system administrator) and the back office it authorizes.
// DMC and sub-agency roles never reach this point (the /api/ai gate above answers 404).
const approver = (req: AuthedRequest, res: any, next: any) =>
  req.auth?.role === "system_admin" || req.auth?.role === "back_office" ? next() : res.status(403).json({ error: "FORBIDDEN" });
const wrap = (fn: any) => async (req: any, res: any, next: any) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const idOK = (id: unknown) => typeof id === "string" && UUID_RE.test(id);
const missing = (res: any) => res.status(404).json({ error: "NOT_FOUND" });
const fields = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

aiCenterRouter.get("/api/ai/agents", wrap(async (_req: AuthedRequest, res: any) => {
  const { rows } = await pool.query(`SELECT a.id, a.name, a.function_name, a.enabled, a.model,
    a.daily_token_budget, COALESCE(t.used,0)::bigint AS tokens_today,
    latest.id AS last_run_id, latest.status AS last_run_status, latest.started_at AS last_run_at
    FROM ai_agents a LEFT JOIN LATERAL
    (SELECT SUM(input_tokens + output_tokens) AS used FROM ai_runs
     WHERE agent_id=a.id AND started_at >= date_trunc('day',now())) t ON true
    LEFT JOIN LATERAL
    (SELECT id,status,started_at FROM ai_runs WHERE agent_id=a.id ORDER BY started_at DESC LIMIT 1) latest ON true
    ORDER BY a.id`);
  const ai = aiConfig();
  res.json({ items: rows, configured: ai.configured, provider: ai.provider, model: ai.model });
}));
// Agent ids are seeded slugs, not UUIDs (migration 033: 'support', 'owner-assistant', ...).
const AGENT_ID_RE = /^[a-z0-9][a-z0-9._-]{0,99}$/;
aiCenterRouter.patch("/api/ai/agents/:id", write, wrap(async (req: any, res: any) => {
  if (!AGENT_ID_RE.test(String(req.params.id))) return res.status(400).json({ error: "INVALID_INPUT" });
  const b = req.body;
  if (!fields(b) || Object.keys(b).some(k => !["enabled","model","daily_token_budget"].includes(k))
      || Object.keys(b).length === 0
      || ("enabled" in b && typeof b.enabled !== "boolean")
      || ("model" in b && (typeof b.model !== "string" || !/^[a-zA-Z0-9._-]{1,100}$/.test(b.model)))
      || ("daily_token_budget" in b && (!Number.isSafeInteger(b.daily_token_budget) || (b.daily_token_budget as number) < 0 || (b.daily_token_budget as number) > 5000000)))
    return res.status(400).json({ error: "INVALID_INPUT" });
  const r = await pool.query(`UPDATE ai_agents SET enabled=COALESCE($2,enabled),
    model=COALESCE($3,model), daily_token_budget=COALESCE($4,daily_token_budget)
    WHERE id=$1 RETURNING id,enabled,model,daily_token_budget`,
    [req.params.id,b.enabled ?? null,b.model ?? null,b.daily_token_budget ?? null]);
  if (!r.rows[0]) return missing(res);
  res.json(r.rows[0]);
}));
aiCenterRouter.get("/api/ai/approvals", wrap(async (req: any, res: any) => {
  const state = req.query.state;
  if (state !== undefined && !["pending","approved","rejected","expired"].includes(state))
    return res.status(400).json({ error: "INVALID_STATE" });
  const r = await pool.query(`SELECT id,agent_id,action,summary,risk,amount_eur,owner_only,state,created_at,
    required_approvals,expires_at FROM approval_queue WHERE tenant_id IS NULL
    AND ($1::text IS NULL OR state=$1) ORDER BY created_at DESC LIMIT 100`,[state ?? null]);
  res.json({ items:r.rows });
}));
for (const decision of ["approve","reject"] as const) {
  aiCenterRouter.post(`/api/ai/approvals/:id/${decision}`, approver, wrap(async (req: AuthedRequest, res: any) => {
    if (!idOK(req.params.id)) return missing(res);
    if (req.body && (typeof req.body !== "object" || Array.isArray(req.body) ||
        (req.body.note !== undefined && (typeof req.body.note !== "string" || req.body.note.length > 500))))
      return res.status(400).json({ error: "INVALID_INPUT" });
    let result;
    try {
      result = await withTransaction(async client => {
        const visible = await client.query("SELECT id FROM approval_queue WHERE id=$1 AND tenant_id IS NULL", [req.params.id]);
        if (!visible.rows[0]) return null;
        // The role travels with the decision: a money-out (owner-only) approval is the owner's alone.
        return decideApproval(client, String(req.params.id), req.auth!.sub, decision, { role: req.auth!.role, decidedBy: req.auth!.sub });
      });
    } catch (error) {
      if ((error as Error).message === "NOT_OWNER") return res.status(403).json({ error: "NOT_OWNER" });
      throw error;
    }
    if (!result) return missing(res);
    res.json(result);
  }));
}
// AI cost (Giderler view): part of the operator's book only. The /api/ai gate above already keeps
// DMC and sub-agency roles out (404), and listAiCosts itself refuses any tenant scope.
aiCenterRouter.get("/api/ai/costs", wrap(async (req: any, res: any) => {
  const date = (v: unknown): v is string | undefined => v === undefined || (isCalendarDate(v) && !v.startsWith("0000-"));
  const { from, to } = req.query;
  if (!date(from) || !date(to) || (from && to && from > to))
    return res.status(400).json({ error: "INVALID_INPUT" });
  const { listAiCosts } = await import("./cost");
  res.json(await listAiCosts(pool, { tenantId: null, from, to }));
}));
// ATLAS autonomy (S2 A3a): the owner reads and sets the K1-K3 policies, can stop every policy at once,
// and can undo one automatic action. A refused undo answers 409 with the bookings that depend on it.
const atlasClassOK = (value: unknown): value is "K1" | "K2" | "K3" =>
  typeof value === "string" && (ATLAS_POLICY_CLASSES as readonly string[]).includes(value);
const policyView = (row: Record<string, any>) => ({
  id: row.id, action_class: row.action_class, enabled: row.enabled,
  max_pct_change: row.max_pct_change === null || row.max_pct_change === undefined ? null : Number(row.max_pct_change),
  max_actions_per_day: row.max_actions_per_day === null || row.max_actions_per_day === undefined ? null : Number(row.max_actions_per_day),
  contract_only: row.contract_only, set_by: row.set_by, set_at: row.set_at,
});
aiCenterRouter.get("/api/ai/atlas/policy", wrap(async (_req: AuthedRequest, res: any) => {
  const r = await pool.query(`SELECT id,action_class,enabled,max_pct_change,max_actions_per_day,contract_only,set_by,set_at
    FROM atlas_policy WHERE tenant_id IS NULL ORDER BY action_class`);
  res.json({ items: r.rows.map(policyView) });
}));
aiCenterRouter.put("/api/ai/atlas/policy/:actionClass", write, wrap(async (req: AuthedRequest, res: any) => {
  if (!atlasClassOK(req.params.actionClass)) return res.status(400).json({ error: "INVALID_INPUT" });
  const b = req.body;
  if (!fields(b) || Object.keys(b).length === 0 || Object.keys(b).some(k =>
      !["enabled", "max_pct_change", "max_actions_per_day", "contract_only"].includes(k)))
    return res.status(400).json({ error: "INVALID_INPUT" });
  try {
    const row = await setAtlasPolicy(pool, req.params.actionClass, b, req.auth!.sub);
    res.json(policyView(row));
  } catch (error) {
    if ((error as Error).message === "INVALID_INPUT" || (error as Error).message === "POLICY_CLASS_NOT_AUTOMATIC")
      return res.status(400).json({ error: (error as Error).message });
    throw error;
  }
}));
aiCenterRouter.post("/api/ai/atlas/emergency-stop", write, wrap(async (req: AuthedRequest, res: any) => {
  const result = await emergencyStopAtlas(pool, req.auth!.sub);
  res.json(result);
}));
aiCenterRouter.get("/api/ai/atlas/undo", wrap(async (req: any, res: any) => {
  const state = req.query.state;
  if (state !== undefined && !["available", "undone", "refused"].includes(state))
    return res.status(400).json({ error: "INVALID_STATE" });
  const r = await pool.query(`SELECT id,approval_id,action,state,undo_result,created_at,undone_at
    FROM atlas_undo WHERE ($1::text IS NULL OR state=$1) ORDER BY created_at DESC LIMIT 100`, [state ?? null]);
  res.json({ items: r.rows });
}));
aiCenterRouter.post("/api/ai/atlas/undo/:id", write, wrap(async (req: AuthedRequest, res: any) => {
  if (!idOK(req.params.id)) return missing(res);
  const result = await undoAtlasAction(pool, String(req.params.id), req.auth!.sub);
  if (result.state === "not_found") return missing(res);
  if (result.state === "refused") return res.status(409).json({ error: result.reason, bookingIds: result.bookingIds ?? [] });
  res.json(result);
}));
aiCenterRouter.get("/api/ai/runs", wrap(async (req: any,res: any) => {
  const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return res.status(400).json({error:"INVALID_LIMIT"});
  const agent = typeof req.query.agent === "string" ? req.query.agent : null;
  const r = await pool.query(`SELECT id,agent_id,trigger,status,input_tokens,output_tokens,error,started_at,finished_at
    FROM ai_runs WHERE tenant_id IS NULL AND ($1::text IS NULL OR agent_id=$1)
    ORDER BY started_at DESC LIMIT $2`,[agent,limit]);
  res.json({items:r.rows});
}));
aiCenterRouter.get("/api/ai/runs/:id", wrap(async (req: any,res: any) => {
  if (!idOK(req.params.id)) return missing(res);
  const r = await pool.query("SELECT * FROM ai_runs WHERE id=$1 AND tenant_id IS NULL",[req.params.id]);
  if (!r.rows[0]) return missing(res);
  const audit = await pool.query("SELECT id,action,detail,created_at FROM ai_audit WHERE run_id=$1 ORDER BY id",[req.params.id]);
  res.json({run:r.rows[0],steps:audit.rows});
}));
const KINDS = ["function","from_domain","risk","amount_over"];
const CHANNELS = ["instant","digest","count_only","never"];
const validRule = (value: unknown): boolean => {
  if (!fields(value)) return false;
  const b = value as Record<string, unknown>;
  return typeof b.match_kind === "string" && KINDS.includes(b.match_kind) &&
    typeof b.match_value === "string" && b.match_value.length >= 1 && b.match_value.length <= 255 &&
    typeof b.channel === "string" && CHANNELS.includes(b.channel) &&
    typeof b.position === "number" && Number.isSafeInteger(b.position) && b.position >= 0 &&
    typeof b.active === "boolean";
};
aiCenterRouter.get("/api/ai/notify-rules", wrap(async (_req: any,res: any) => {
  const r=await pool.query("SELECT id,match_kind,match_value,channel,position,active FROM notify_rules ORDER BY position,id");
  res.json({items:r.rows});
}));
aiCenterRouter.post("/api/ai/notify-rules", write, wrap(async (req: any,res: any) => {
  if (!validRule(req.body)) return res.status(400).json({error:"INVALID_INPUT"});
  const b=req.body;
  const r=await pool.query(`INSERT INTO notify_rules(match_kind,match_value,channel,position,active)
    VALUES($1,$2,$3,$4,$5) RETURNING *`,[b.match_kind,b.match_value,b.channel,b.position,b.active]);
  res.status(201).json(r.rows[0]);
}));
aiCenterRouter.patch("/api/ai/notify-rules/:id", write, wrap(async (req: any,res: any) => {
  if (!idOK(req.params.id)) return missing(res);
  const old=await pool.query("SELECT * FROM notify_rules WHERE id=$1",[req.params.id]);
  if (!old.rows[0]) return missing(res);
  const b={...old.rows[0],...(fields(req.body)?req.body:{})};
  if (!validRule(b) || Object.keys(req.body ?? {}).some(k=>!["match_kind","match_value","channel","position","active"].includes(k)))
    return res.status(400).json({error:"INVALID_INPUT"});
  const r=await pool.query(`UPDATE notify_rules SET match_kind=$2,match_value=$3,channel=$4,position=$5,active=$6
    WHERE id=$1 RETURNING *`,[req.params.id,b.match_kind,b.match_value,b.channel,b.position,b.active]);
  res.json(r.rows[0]);
}));
aiCenterRouter.delete("/api/ai/notify-rules/:id", write, wrap(async (req: any,res: any) => {
  if (!idOK(req.params.id)) return missing(res);
  const r=await pool.query("DELETE FROM notify_rules WHERE id=$1 RETURNING id",[req.params.id]);
  if (!r.rows[0]) return missing(res);
  res.status(204).end();
}));

// Platform AI budget caps: the owner (system administrator) only. The /api/ai gate already answers 404 to
// DMC and sub-agency roles; the back office may read the AI center but never the platform spend caps.
const ownerOnly = (req: AuthedRequest, res: any, next: any) =>
  req.auth?.role === "system_admin" ? next() : res.status(403).json({ error: "FORBIDDEN" });

const budgetBody = (value: unknown): value is Record<string, unknown> =>
  fields(value) && Object.keys(value).length > 0 &&
  Object.keys(value).every(k => k === "daily_token_ceiling" || k === "daily_eur_cap");
const validTokenCeiling = (v: unknown) => v === null || (typeof v === "number" && Number.isSafeInteger(v) && v > 0);
const validEurCap = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v) && v > 0);
const budgetView = (row: Record<string, unknown>) => ({
  daily_token_ceiling: row.ai_daily_token_ceiling === null || row.ai_daily_token_ceiling === undefined ? null : Number(row.ai_daily_token_ceiling),
  daily_eur_cap: row.ai_daily_eur_cap === null || row.ai_daily_eur_cap === undefined ? null : Number(row.ai_daily_eur_cap),
});

aiCenterRouter.get("/api/ai/budget", ownerOnly, wrap(async (_req: AuthedRequest, res: any) => {
  const row = (await pool.query("SELECT ai_daily_token_ceiling, ai_daily_eur_cap FROM platform_settings WHERE id=1")).rows[0] ?? {};
  res.json(budgetView(row));
}));

aiCenterRouter.put("/api/ai/budget", ownerOnly, wrap(async (req: AuthedRequest, res: any) => {
  const b = req.body;
  if (!budgetBody(b)
      || ("daily_token_ceiling" in b && !validTokenCeiling(b.daily_token_ceiling))
      || ("daily_eur_cap" in b && !validEurCap(b.daily_eur_cap)))
    return res.status(400).json({ error: "INVALID_INPUT" });
  const before = (await pool.query("SELECT ai_daily_token_ceiling, ai_daily_eur_cap FROM platform_settings WHERE id=1")).rows[0] ?? {};
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of ["daily_token_ceiling", "daily_eur_cap"] as const) {
    if (!(key in b)) continue;
    sets.push(`${key === "daily_token_ceiling" ? "ai_daily_token_ceiling" : "ai_daily_eur_cap"}=$${params.length + 1}`);
    params.push(b[key]);
  }
  const after = (await pool.query(
    `UPDATE platform_settings SET ${sets.join(", ")} WHERE id=1
     RETURNING ai_daily_token_ceiling, ai_daily_eur_cap`, params)).rows[0] ?? {};
  await audit(pool, req.auth!.sub, null, "update", "ai_budget", "platform", { before: budgetView(before), after: budgetView(after) });
  res.json(budgetView(after));
}));

// S2 A4 — operator provider list. Only the contracted paid providers can be enabled/ordered; there is no key
// field and no free/BYOK id (parseProviderSettings answers INVALID_AI_SETTING). Owner (system admin) only.
const providerView = (p: ProviderRecord) => ({ id: p.id, enabled: p.enabled, order: p.sortOrder, costRank: p.costRank, dataClasses: p.dataClasses });

aiCenterRouter.get("/api/operator/ai/providers", authenticate, ownerOnly, wrap(async (_req: AuthedRequest, res: any) => {
  res.json((await listProviders(pool)).map(providerView));
}));

aiCenterRouter.put("/api/operator/ai/providers", authenticate, ownerOnly, wrap(async (req: AuthedRequest, res: any) => {
  const parsed = parseProviderSettings(req.body);
  if (parsed.error || !parsed.value) return res.status(400).json({ error: "INVALID_AI_SETTING" });
  const before = (await listProviders(pool)).map(providerView);
  const after = (await saveProviderSettings(pool, parsed.value)).map(providerView);
  await audit(pool, req.auth!.sub, null, "update", "ai_providers", "platform", { before, after });
  res.json(after);
}));
