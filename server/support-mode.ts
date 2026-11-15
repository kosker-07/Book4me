import { createHash, randomBytes } from "node:crypto";
import { Request, RequestHandler, Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, roles } from "./http";
import { currentContext } from "./context";
import { canSupportDmc, SUPPORT_PERMISSION } from "./permissions";
import { UUID_RE } from "./validation";

export const supportRouter = Router();
const supportPath = "/api/operator/support-sessions";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const ttlSeconds = 15 * 60;

supportRouter.post(supportPath, authenticate, roles("system_admin", "back_office"), async (req: AuthedRequest, res) => {
  const tenant = req.body?.tenantId;
  if (typeof tenant !== "string" || !UUID_RE.test(tenant)) throw httpError(404, "NOT_FOUND");
  const operator = req.auth!;
  const token = "b4b_support_" + randomBytes(32).toString("base64url");
  const session = await withTransaction(async client => {
    const grant = (await client.query(
      "SELECT allowed FROM user_permissions WHERE user_id=$1 AND module=$2",
      [operator.sub, SUPPORT_PERMISSION]
    )).rows[0];
    if (!canSupportDmc(operator.role, grant?.allowed === true)) throw httpError(403, "FORBIDDEN");

    const saved = (await client.query(
      `INSERT INTO operator_support_sessions (token_digest, operator_id, tenant_id, token_version, expires_at)
       SELECT $1, $2, id, $3, now() + make_interval(secs => $4)
         FROM agencies WHERE id=$5 AND type='master' AND active
       RETURNING id, expires_at`,
      [digest(token), operator.sub, operator.ver ?? 0, ttlSeconds, tenant]
    )).rows[0];
    if (!saved) throw httpError(404, "NOT_FOUND");
    await audit(client, operator.sub, null, "support.started", "support_session", saved.id, { targetAgencyId: tenant });
    return saved;
  });
  res.status(201).json({ token, expiresAt: session.expires_at });
});

interface SupportSession {
  id: string;
  operator_id: string;
  tenant_id: string;
  expires_at: Date;
}

const sessions = new WeakMap<Request, SupportSession>();

// Runs before body parsing and authenticates the opaque bearer independently of ordinary user sessions.
// Only explicitly reviewed DMC routes opt in with authenticateSupport.
export const trackSupportRequest: RequestHandler = async (req, res, next) => {
  const token = /^Bearer\s+(b4b_support_\S*)$/i.exec(req.headers.authorization ?? "")?.[1];
  if (!token) return next();
  try {
    const session = await withTransaction(async client => {
      const s = (await client.query<SupportSession>(
        `SELECT s.id, s.operator_id, s.tenant_id, s.expires_at
           FROM operator_support_sessions s
           JOIN users u ON u.id=s.operator_id AND u.active AND u.token_version=s.token_version
           JOIN user_permissions p ON p.user_id=u.id AND p.module=$2 AND p.allowed
           JOIN agencies a ON a.id=s.tenant_id AND a.type='master' AND a.active
          WHERE s.token_digest=$1 AND s.expires_at > now()
            AND u.role IN ('system_admin', 'back_office') AND u.agency_id IS NULL`,
        [digest(token), SUPPORT_PERMISSION]
      )).rows[0];
      if (!s) return null;

      const end = req.method === "DELETE" && req.path === supportPath;
      if (end) {
        const removed = await client.query("DELETE FROM operator_support_sessions WHERE id=$1", [s.id]);
        if (!removed.rowCount) return null;
      }
      await audit(client, s.operator_id, null, end ? "support.ended" : "support.request",
        "support_session", s.id, { targetAgencyId: s.tenant_id, after: { method: req.method, path: req.path.startsWith("/api/") ? req.path.slice(0, 250) : null } });
      return { session: s, end };
    });
    if (!session) {
      res.status(401).json({ error: "UNAUTHENTICATED" });
      return;
    }
    if (session.end) {
      res.sendStatus(204);
      return;
    }
    sessions.set(req, session.session);
    next();
  } catch (error) { next(error); }
};

export const authenticateSupport: RequestHandler = (req, res, next) => {
  const session = sessions.get(req);
  if (!session) return authenticate(req, res, next);
  const ctx = currentContext();
  if (!ctx) return next(new Error("Missing request context"));
  ctx.supportTenantId = session.tenant_id;
  (req as AuthedRequest).auth = {
    sub: session.operator_id,
    role: "master_agency",
    agencyId: session.tenant_id,
    exp: Math.floor(session.expires_at.getTime() / 1000)
  };
  next();
};
