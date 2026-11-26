// S1.12 / S1-127, S1-128 — e-mail OTP as the second factor next to TOTP.
// The code lives only as a SHA-256 hash in email_otp_challenges; the plain code exists only inside the mail.
import { Router } from "express";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { pool } from "./db";
import { audit, httpError, AuthedRequest, sessionSecret, setSessionCookie } from "./http";
import { issueTrustedDevice, revokeTrustedDevices } from "./trusted-device";
import { issueSession, BROWSER_SESSION_MAX_SECONDS } from "./security";
import { enqueueMail } from "./mail/outbox";
import { emailOtpCode } from "./mail/templates";
import { issueTotpChallenge, readPendingChallenge, checkTotpCode } from "./totp-routes";

export const emailOtpRouter = Router();

const CODE_TTL_SECONDS = 600;
const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_WINDOW_SECONDS = 60;
const HOURLY_LIMIT = 5;
// S1-128: the second step is mandatory for every role, including sub-agency users.
const gated = (role: string) => !!role;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const handler = (fn: (req: AuthedRequest, res: any) => Promise<void>) =>
  async (req: AuthedRequest, res: any, next: any) => { try { await fn(req, res); } catch (e) { next(e); } };

// The pre-auth challenge carries the user id, token_version and a 5 min expiry; it is not a session.
const userFor = async (challenge: unknown) => {
  const p = readPendingChallenge(String(challenge || ""));
  const u = (await pool.query(
    "SELECT id,email,role,agency_id,active,token_version,totp_enabled,totp_secret_enc,language,second_factor FROM users WHERE id=$1", [p.id])).rows[0];
  if (!u || !u.active || u.token_version !== p.ver || !gated(u.role)) throw httpError(401, "INVALID_2FA_CHALLENGE");
  return u;
};

const newestChallenge = async (userId: string) => (await pool.query(
  `SELECT id, code_hash, attempts FROM email_otp_challenges
    WHERE user_id=$1 AND used_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC, id DESC LIMIT 1`, [userId])).rows[0];

const startSession = (req: AuthedRequest, res: any, u: any) => {
  const token = issueSession({ sub: u.id, role: u.role, agencyId: u.agency_id, ver: u.token_version }, sessionSecret());
  setSessionCookie(req, res, issueSession({ sub: u.id, role: u.role, agencyId: u.agency_id, ver: u.token_version,
    max: Math.floor(Date.now() / 1000) + BROWSER_SESSION_MAX_SECONDS }, sessionSecret()));
  res.json({ token, tokenType: "Bearer", expiresIn: 28800,
    user: { id: u.id, email: u.email, role: u.role, agencyId: u.agency_id, secondFactor: u.second_factor } });
};

emailOtpRouter.post("/api/auth/2fa/email/send", handler(async (req, res) => {
  const u = await userFor(req.body?.challenge);
  const recent = (await pool.query(
    `SELECT count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS hour,
            count(*) FILTER (WHERE created_at > now() - interval '${RESEND_WINDOW_SECONDS} seconds')::int AS minute
       FROM email_otp_challenges WHERE user_id=$1 AND created_at > now() - interval '1 hour'`, [u.id])).rows[0];
  if (recent.minute > 0) throw httpError(429, "OTP_RESEND_TOO_SOON", { code: "OTP_RESEND_TOO_SOON" });
  if (recent.hour >= HOURLY_LIMIT) throw httpError(429, "OTP_HOURLY_LIMIT", { code: "OTP_HOURLY_LIMIT" });
  // A new code supersedes every earlier unused one: only the newest mail can be used.
  await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE user_id=$1 AND used_at IS NULL", [u.id]);
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  await pool.query(
    `INSERT INTO email_otp_challenges(user_id, code_hash, expires_at) VALUES ($1,$2,now() + make_interval(secs => $3))`,
    [u.id, sha(code), CODE_TTL_SECONDS]);
  // Platform auth mail: it must never depend on a DMC's mail settings being configured.
  await enqueueMail(pool, { tenantId: null, kind: "auth_email_otp", to: u.email, functionName: "noreply",
    mail: emailOtpCode({ code, minutes: CODE_TTL_MINUTES, language: u.language }) });
  await audit(pool, u.id, u.agency_id, "auth.otp_sent", "user", u.id, { after: { expiresIn: CODE_TTL_SECONDS } });
  res.json({ ok: true, expiresIn: CODE_TTL_SECONDS });
}));

emailOtpRouter.post("/api/auth/2fa/email/verify", handler(async (req, res) => {
  const u = await userFor(req.body?.challenge);
  const code = String(req.body?.code || "");
  const c = await newestChallenge(u.id);
  const ok = !!c && /^\d{6}$/.test(code) && sameHash(String(c.code_hash), sha(code));
  if (!ok) {
    // The attempt counter is advanced by the UPDATE; the fifth wrong attempt also kills the code.
    if (c) await pool.query(
      "UPDATE email_otp_challenges SET attempts=attempts+1, used_at=CASE WHEN attempts+1 >= $2 THEN now() ELSE used_at END WHERE id=$1",
      [c.id, MAX_ATTEMPTS]);
    await audit(pool, u.id, u.agency_id, "auth.otp_failed", "user", u.id, { after: { attempts: (c?.attempts ?? 0) + 1 } });
    throw httpError(401, "INVALID_OTP_CODE");
  }
  // Single use is enforced by the UPDATE itself, so two concurrent verifies cannot both win.
  const consumed = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id", [c.id]))
    .rowCount === 1;
  if (!consumed) throw httpError(401, "INVALID_OTP_CODE");
  // A user with no authenticator yet is e-mail first by default; the choice can be changed later.
  if (!u.totp_enabled && u.second_factor !== "email") {
    await pool.query("UPDATE users SET second_factor='email' WHERE id=$1", [u.id]);
    u.second_factor = "email";
  }
  await audit(pool, u.id, u.agency_id, "auth.otp_verified", "user", u.id);
  await audit(pool, u.id, u.agency_id, "auth.login", "user", u.id);
  await issueTrustedDevice(pool, u, req, res);
  startSession(req, res, u);
}));

// Switching the method needs a fresh second factor: an e-mail code or a TOTP code, never the password alone.
emailOtpRouter.put("/api/auth/2fa/method", handler(async (req, res) => {
  const u = await userFor(req.body?.challenge);
  const method = String(req.body?.method || "");
  if (!["totp", "email"].includes(method)) throw httpError(400, "INVALID_2FA_METHOD");
  const code = String(req.body?.code || "");
  if (!/^\d{6}$/.test(code)) throw httpError(401, "INVALID_2FA_CODE");
  const c = await newestChallenge(u.id);
  let verified = false;
  if (c && sameHash(String(c.code_hash), sha(code))) {
    verified = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL RETURNING id", [c.id]))
      .rowCount === 1;
    if (verified) await audit(pool, u.id, u.agency_id, "auth.otp_verified", "user", u.id);
  }
  if (!verified && checkTotpCode(u.totp_secret_enc, code)) verified = true;
  if (!verified) throw httpError(401, "INVALID_2FA_CODE");
  if (method === "totp" && !u.totp_enabled) throw httpError(409, "2FA_NOT_ENABLED");
  await pool.query("UPDATE users SET second_factor=$2 WHERE id=$1", [u.id, method]);
  await revokeTrustedDevices(pool, u.id);
  await audit(pool, u.id, u.agency_id, "auth.2fa_method_changed", "user", u.id,
    { before: { secondFactor: u.second_factor }, after: { secondFactor: method } });
  res.json({ ok: true, secondFactor: method });
}));

// The login gate asked for a challenged password step; hand out a fresh challenge for the chosen method.
emailOtpRouter.post("/api/auth/2fa/email/challenge", handler(async (req, res) => {
  const u = await userFor(req.body?.challenge);
  res.json({ challenge: issueTotpChallenge(u.id, u.token_version), methods: ["email", "totp"], secondFactor: u.second_factor });
}));
