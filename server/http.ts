// Shared HTTP helpers: authentication, role checks, errors, audit.
import { NextFunction, Request, Response } from "express";
import { pool } from "./db";
import { IDLE_TTL_SECONDS, SessionClaims, issueSession, verifySession } from "./security";
import { UUID_RE } from "./validation";
import { currentContext } from "./context";

export const sessionSecret = () => process.env.SESSION_SECRET || "";
export type Role = SessionClaims["role"];
export type AuthedRequest = Request & { auth?: SessionClaims };

export const httpError = (status: number, message: string, extra?: object) => Object.assign(new Error(message), { status, extra });

/** Platform-wide roles: system administrator and Back Office (not bound to any agency tenant). */
export const isPlatformWide = (role: Role) => role === "system_admin" || role === "back_office";

export const roles = (...allowed: Role[]) => (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (!req.auth || !allowed.includes(req.auth.role)) return res.status(403).json({ error: "FORBIDDEN" });
  next();
};

// ---------------------------------------------------------------------------------------------
// Browser session cookie. The web UI never holds the token in JavaScript: the server sets it in an
// HttpOnly cookie, so a page reload keeps the user signed in and a script cannot read the credential.
// SameSite=Strict keeps other sites from sending it; state-changing requests must also carry the
// X-Requested-With header, which a cross-site form or link cannot add.
// ---------------------------------------------------------------------------------------------
export const SESSION_COOKIE = "b4b_session";
const CSRF_HEADER_VALUE = "bed4book";
/** A renewed cookie is sent only when the current one is at least this old, not on every request. */
const RENEW_AFTER_SECONDS = 5 * 60;

const isHttps = (req: Request) =>
  req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0]!.trim().toLowerCase() === "https";

const cookieAttributes = (req: Request) => `Path=/; HttpOnly; SameSite=Strict${isHttps(req) ? "; Secure" : ""}`;

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${token}; Max-Age=${IDLE_TTL_SECONDS}; ${cookieAttributes(req)}`);
}
export function clearSessionCookie(req: Request, res: Response) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=; Max-Age=0; ${cookieAttributes(req)}`);
}
function sessionCookie(req: Request): string | null {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === SESSION_COOKIE) return part.slice(eq + 1).trim() || null;
  }
  return null;
}

type SessionResult = { claims: SessionClaims; onboardingPanelClosed?: boolean; parentPanelClosed?: boolean;
  parentSuspended?: boolean; contractOutOfTerm?: boolean } | { status: number; error: string };

/** Verifies the session and re-checks the user: active user, active agency, unchanged role/agency and
 *  unchanged token_version (logout and deactivation revoke sessions).
 *  The token comes from the Authorization header (API clients) or, without one, from the browser cookie.
 *  A cookie session ends after IDLE_TTL_SECONDS without a request and is renewed while the user is active. */
export async function resolveSession(req: Request, res: Response): Promise<SessionResult> {
  const header = req.headers.authorization || "";
  const bearer = /^Bearer\s+/i.test(header);
  const token = bearer ? header.replace(/^Bearer\s+/i, "") : sessionCookie(req);
  if (!token) return { status: 401, error: "UNAUTHENTICATED" };
  const claims = verifySession(token, sessionSecret());
  if (!claims) {
    if (!bearer) clearSessionCookie(req, res);
    return { status: 401, error: "UNAUTHENTICATED" };
  }
  if (!bearer && !["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers["x-requested-with"] !== CSRF_HEADER_VALUE)
    return { status: 403, error: "CSRF_CHECK_FAILED" };
  const result = await pool.query(
    `SELECT u.id, u.role, u.agency_id, u.active, u.token_version, u.force_password_change,
            a.active AS agency_active, a.type AS agency_type, a.suspended_at AS agency_suspended_at,
            o.panel_open AS onboarding_panel_open,
            p.active AS parent_agency_active, po.panel_open AS parent_panel_open,
            ctr.in_term AS contract_in_term
       FROM users u LEFT JOIN agencies a ON a.id = u.agency_id
       LEFT JOIN dmc_onboarding o ON o.agency_id = u.agency_id
       LEFT JOIN agencies p ON p.id = a.parent_agency_id
       LEFT JOIN dmc_onboarding po ON po.agency_id = p.id
       LEFT JOIN LATERAL (SELECT bool_or(c.starts_on <= CURRENT_DATE AND c.ends_on >= CURRENT_DATE) AS in_term
                            FROM dmc_contracts c WHERE c.agency_id = u.agency_id) ctr ON true
      WHERE u.id = $1`, [claims.sub]);
  const user = result.rows[0];
  // A suspended DMC answers SUSPENDED before the token check: the suspend route bumps token_version, and
  // the user must learn why the session ended (S1-046). Only the explicit suspend flag on the user's own
  // agency says SUSPENDED; a plain deactivation stays a generic revocation (D2). A child of a suspended
  // parent is gated by the parent's active flag (S1-044 G4), since that gate is read-side only.
  if (user && user.active && user.role === claims.role && user.agency_id === claims.agencyId
      && ((user.agency_id && user.agency_suspended_at != null)
        || (user.agency_type === "sub" && user.parent_agency_active === false))
      && !SESSION_EXIT_REACHABLE.test(req.path)) {
    if (!bearer) clearSessionCookie(req, res);
    return { status: 403, error: "SUSPENDED" };
  }
  if (!user || !user.active || user.role !== claims.role || user.agency_id !== claims.agencyId
      || (user.agency_id && !user.agency_active) || user.token_version !== (claims.ver ?? 0)) {
    if (!bearer) clearSessionCookie(req, res);
    return { status: 401, error: "SESSION_REVOKED" };
  }
  if (!bearer && claims.max !== undefined) {
    const nowSec = Math.floor(Date.now() / 1000);
    const age = IDLE_TTL_SECONDS - (claims.exp - nowSec);
    if (age >= RENEW_AFTER_SECONDS && claims.exp < claims.max) {
      const { exp: _exp, ...rest } = claims;
      setSessionCookie(req, res, issueSession(rest, sessionSecret()));
    }
  }
  const sub = user.agency_type === "sub";
  return { claims, onboardingPanelClosed: user.onboarding_panel_open === false,
    parentPanelClosed: sub && user.parent_panel_open === false,
    parentSuspended: sub && user.parent_agency_active === false,
    contractOutOfTerm: user.contract_in_term === false };
}

// Endpoints a DMC must reach while its panel is still closed, because they ARE the onboarding gates
// (S1.5 steps 3-5). Everything else stays behind the closed-panel gate.
const ONBOARDING_REACHABLE = /^\/api\/dmc\/contracts\/\d+\/sign$/;
// S1-042g/h: the DMC officer must read what they sign, also while the panel is closed or the contract
// is out of term. GET only — the method check stays explicit, so nothing else becomes reachable.
const DMC_CONTRACT_READ = /^\/api\/dmc\/contracts\/current$/;

export const authenticate = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try {
    const session = await resolveSession(req, res);
    if ("error" in session) return res.status(session.status).json({ error: session.error });
    req.auth = session.claims;
    // A temporary-password session can change its password or sign out, but cannot use application APIs.
    const forced=(await pool.query("SELECT force_password_change FROM users WHERE id=$1",[req.auth.sub])).rows[0]?.force_password_change;
    if(forced && req.path!=="/api/auth/change-password" && req.path!=="/api/auth/logout") return res.status(403).json({error:"PASSWORD_CHANGE_REQUIRED"});
    // S1-044 / G4: a sub-agency is gated by its parent DMC. A suspended parent answers 403 even for a
    // live session; a closed parent panel reuses DMC_PANEL_CLOSED. The operator, password change and
    // logout stay reachable, exactly as for a closed own panel.
    const gateExempt = !req.auth!.agencyId || req.auth!.role === "system_admin"
      || req.path.startsWith("/api/operator/") || req.path === "/api/auth/change-password" || req.path === "/api/auth/logout";
    if (!gateExempt && session.parentSuspended) return res.status(403).json({ error: "SUSPENDED" });
    // S1-044 / G3: once a DMC has a contract, today must fall inside one of its windows. The window wins
    // over the version, so an expired v1 does not close a DMC whose v2 covers today (or vice versa).
    const ownOnboarding = !!req.auth!.agencyId
      && (ONBOARDING_REACHABLE.test(req.path) || (req.method === "GET" && DMC_CONTRACT_READ.test(req.path)));
    if (!gateExempt && !ownOnboarding && session.contractOutOfTerm)
      return res.status(403).json({ error: "DMC_CONTRACT_OUT_OF_TERM" });
    // S1.5 step 5: signing the contract is itself part of onboarding — the panel opens only AFTER the
    // two signatures, four documents and the admin approval. If the closed-panel gate covered signing,
    // the DMC could never satisfy it. Only the acceptance endpoint of the DMC's own agency is exempt.
    const panelClosed = session.onboardingPanelClosed || session.parentPanelClosed;
    if (panelClosed && ownOnboarding) return next();
    // S1.5 step 5 / S1-040: a DMC whose onboarding gates are not all satisfied has a CLOSED panel.
    // Creating the account must never grant access; the operator-side onboarding APIs stay reachable so
    // the remaining gates can be completed, and so the platform operator can still administer the DMC.
    if (panelClosed && !gateExempt)
      return res.status(403).json({ error: "DMC_PANEL_CLOSED" });
    next();
  } catch (error) { next(error); }
};

export const requireAgency = (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (!req.auth || !req.auth.agencyId) return res.status(403).json({ error: "AGENCY_CONTEXT_REQUIRED" });
  next();
};

/** UUID route parameter; anything else is treated as "not found". */
export const uuidParam = (req: Request, notFound = "NOT_FOUND") => {
  const id = String(req.params.id || "");
  if (!UUID_RE.test(id)) throw httpError(404, notFound);
  return id;
};

// S1-046: a suspended session must still be able to sign out or change its password, exactly as a
// closed-panel session can. These two paths fall through to the authenticate() exemptions.
const SESSION_EXIT_REACHABLE = /^\/api\/auth\/(logout|change-password)$/;

export interface AuditDetail { targetAgencyId?: string | null; before?: unknown; after?: unknown }

/** Appends an audit record. IP, user-agent and request id come from the current request context;
 *  before/after hold the changed values for management changes (A7). audit_logs is append-only. */
export const audit = async (client: { query: (...a: any[]) => Promise<any> }, actorId: string, agencyId: string | null,
                            action: string, entityType: string, entityId: string, detail: AuditDetail = {}) => {
  const ctx = currentContext();
  // Support writes keep their audit details on the operator side, outside the tenant audit scope.
  const supportTenant = ctx?.supportTenantId;
  await client.query(
    `INSERT INTO audit_logs(actor_id, agency_id, action, entity_type, entity_id, target_agency_id, before, after, ip, user_agent, request_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11)`,
    [actorId, supportTenant ? null : agencyId, action, entityType, entityId, supportTenant ?? detail.targetAgencyId ?? null,
     detail.before === undefined ? null : JSON.stringify(detail.before), detail.after === undefined ? null : JSON.stringify(detail.after),
     ctx?.ip ?? null, ctx?.userAgent ?? null, ctx?.requestId ?? null]
  );
};
