// S1.12 / S1-120e: the platform operator manages guest retention rules.
// Only system_admin may read or write them, and every change is audited.
import { NextFunction, Response, Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, AuthedRequest, roles } from "../http";
import { listRetentionRules, RetentionAction, RetentionRule } from "./retention";

export const privacyRouter = Router();

type Handler = (req: AuthedRequest, res: Response) => Promise<unknown>;
const h = (fn: Handler) => async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

const MAX_DAYS = 36_500;
const ACTIONS: RetentionAction[] = ["anonymise", "delete"];

function parseRules(body: any): RetentionRule[] {
  if (!body || typeof body !== "object" || !Array.isArray(body.rules)) throw badRequest();
  return body.rules.map((raw: any) => {
    if (!raw || typeof raw !== "object") throw badRequest();
    const category = typeof raw.category === "string" ? raw.category.trim() : "";
    if (!category || category.length > 64) throw badRequest();
    const countryCode = raw.countryCode === null || raw.countryCode === undefined
      ? null
      : String(raw.countryCode).trim().toUpperCase();
    if (countryCode !== null && !/^[A-Z]{2}$/.test(countryCode)) throw badRequest();
    if (!Number.isInteger(raw.retainDays) || raw.retainDays < 0 || raw.retainDays > MAX_DAYS) throw badRequest();
    const legalHoldDays = raw.legalHoldDays === undefined ? 0 : raw.legalHoldDays;
    if (!Number.isInteger(legalHoldDays) || legalHoldDays < 0 || legalHoldDays > MAX_DAYS) throw badRequest();
    if (!ACTIONS.includes(raw.action)) throw badRequest();
    return { category, countryCode, retainDays: raw.retainDays, action: raw.action, legalHoldDays };
  });
}

function badRequest() {
  return Object.assign(new Error("INVALID_RETENTION_RULES"), { status: 400 });
}

privacyRouter.get("/api/admin/privacy/retention-rules", authenticate, roles("system_admin"), h(async (_req, res) => {
  res.json({ rules: await listRetentionRules(pool) });
}));

privacyRouter.put("/api/admin/privacy/retention-rules", authenticate, roles("system_admin"), h(async (req, res) => {
  const rules = parseRules(req.body);
  await withTransaction(async client => {
    for (const rule of rules) {
      // One row per category and country (115 unique key): a concurrent first-time write becomes an
      // update of the committed rule instead of a second competing policy.
      await client.query(
        `INSERT INTO data_retention_rules(category, country_code, retain_days, action, legal_hold_days)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (category, coalesce(country_code, '')) DO UPDATE
           SET retain_days = EXCLUDED.retain_days, action = EXCLUDED.action,
               legal_hold_days = EXCLUDED.legal_hold_days, updated_at = now()`,
        [rule.category, rule.countryCode, rule.retainDays, rule.action, rule.legalHoldDays]);
    }
    await audit(client, req.auth!.sub, null, "privacy.retention_rules_updated", "data_retention_rules",
      "retention-rules", { after: { rules } });
  });
  res.json({ rules: await listRetentionRules(pool) });
}));
