// S2 A1/A2 (#1198) routes: the operator sells an AI package per DMC; the DMC reads its own quota.
// The DMC response never carries provider cost or the platform margin, only quota, usage and billable.
import { Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, type AuthedRequest } from "../http";
import { UUID_RE } from "../validation";
import {
  listAiPackages, listAiUsage, readAiPackage, validateAiPackageInput, writeAiPackage, usedPct,
} from "./package";

export const aiPackageRouter = Router();
aiPackageRouter.use("/api/operator/ai", authenticate);
aiPackageRouter.use("/api/agency/ai", authenticate);

const operator = (req: AuthedRequest) => req.auth?.role === "system_admin";
const tenantOf = (req: AuthedRequest) => req.auth?.agencyId ?? null;
const wrap = (fn: any) => async (req: any, res: any, next: any) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const notFound = (res: any) => res.status(404).json({ error: "NOT_FOUND" });

aiPackageRouter.get("/api/operator/ai/dmcs", wrap(async (req: AuthedRequest, res: any) => {
  if (!operator(req)) return notFound(res);
  res.json({ items: await listAiPackages(pool) });
}));

aiPackageRouter.put("/api/operator/ai/dmcs/:agencyId", wrap(async (req: AuthedRequest, res: any) => {
  if (!operator(req)) return notFound(res);
  if (!UUID_RE.test(String(req.params.agencyId))) return notFound(res);
  const input = validateAiPackageInput(req.body);
  if (!input) return res.status(400).json({ error: "INVALID_AI_SETTING" });
  const agency = (await pool.query(
    "SELECT id FROM agencies WHERE id = $1 AND type IN ('master','sub') AND is_platform_owner IS NOT TRUE",
    [req.params.agencyId])).rows[0];
  if (!agency) return notFound(res);
  const agencyId = String(req.params.agencyId);
  // The package row and its audit record are one unit: if the audit write fails, the package change rolls back.
  const after = await withTransaction(async (client) => {
    const q = { query: (sql: string, params?: any[]) => client.query(sql, params) };
    const before = await readAiPackage(q, agencyId);
    const written = await writeAiPackage(q, agencyId, input, req.auth!.sub);
    await audit(q, req.auth!.sub, null, "update", "ai_package", agencyId, { before, after: written });
    return written;
  });
  res.json({ ...after, usedPct: await usedPct(pool, agencyId) });
}));

aiPackageRouter.get("/api/operator/ai/usage", wrap(async (req: AuthedRequest, res: any) => {
  if (!operator(req)) return notFound(res);
  const { agencyId, from, to } = req.query;
  if (agencyId !== undefined && !UUID_RE.test(String(agencyId))) return res.status(400).json({ error: "INVALID_INPUT" });
  const date = (value: unknown) => value === undefined || value === null ? null : String(value);
  if ([from, to].some(v => v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))))
    return res.status(400).json({ error: "INVALID_INPUT" });
  const rows = await listAiUsage(pool, { agencyId: agencyId === undefined ? null : String(agencyId), from: date(from), to: date(to) });
  res.json({ rows });
}));

// A DMC reads its own package. AI off or no package answers 404: the DMC must not learn that AI exists
// for anyone else, and nothing outside this route changes (booking, voucher, documents keep working).
aiPackageRouter.get("/api/agency/ai/usage", wrap(async (req: AuthedRequest, res: any) => {
  const role = req.auth?.role;
  const agencyId = tenantOf(req);
  if ((role !== "master_agency" && role !== "sub_agency") || !agencyId) return notFound(res);
  const pkg = await readAiPackage(pool, agencyId);
  if (!pkg || !pkg.enabled) return notFound(res);
  const rows = (await listAiUsage(pool, { agencyId })).map(row => ({
    agent: row.agent, runs: row.runs, tokensIn: row.tokensIn, tokensOut: row.tokensOut,
    billable: row.billableEur, currency: row.currency,
  }));
  res.json({
    quota: pkg.monthlyQuota,
    usedPct: await usedPct(pool, agencyId),
    billable: rows.reduce((sum, row) => sum + (row.billable ?? 0), 0),
    currency: pkg.price.currency,
    rows,
  });
}));
