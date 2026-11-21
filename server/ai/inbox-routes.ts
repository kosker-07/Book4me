// AI inbox and 4ATLAS dispatch routes. Mounted before the AI center gate because the inbox is caller-scoped:
// a DMC may read its own inbox, while every /api/ai center route below stays operator-only.
import { Router } from "express";
import { pool } from "../db";
import { authenticate, type AuthedRequest } from "../http";
import { getInbox } from "./inbox";
import { dispatchQuestion } from "./dispatch";

export const aiInboxRouter = Router();
const wrap = (fn: any) => async (req: any, res: any, next: any) => {
  try { await fn(req, res); } catch (error) { next(error); }
};

aiInboxRouter.get("/api/ai/inbox", authenticate, wrap(async (req: AuthedRequest, res: any) => {
  const auth = req.auth!;
  res.json(await getInbox(pool, { role: auth.role, tenantId: auth.agencyId, userId: auth.sub }));
}));

// Dispatch answers with a registered agent's name. It reads platform records, so it stays with the owner.
aiInboxRouter.post("/api/ai/dispatch", authenticate, wrap(async (req: AuthedRequest, res: any) => {
  if (req.auth?.role === "master_agency" || req.auth?.role === "sub_agency")
    return res.status(404).json({ error: "NOT_FOUND" });
  if (req.auth?.role !== "system_admin") return res.status(403).json({ error: "FORBIDDEN" });
  const question = req.body?.question;
  if (typeof question !== "string" || !question.trim() || question.length > 4000)
    return res.status(400).json({ error: "INVALID_QUESTION" });
  const result = await dispatchQuestion(pool, question.trim());
  if (result.status === "failed")
    return res.status(502).json({ error: result.error ?? "AI_FAILED", agent: result.agent, covered: true });
  res.json(result);
}));
