// S1.12 / S1-127, S1-128 — e-mail OTP as the second factor next to TOTP.
// The code lives only as a SHA-256 hash in email_otp_challenges; the plain code exists only inside the mail.
import { Router } from "express";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, httpError, AuthedRequest, sessionSecret, setSessionCookie } from "./http";
import { issueTrustedDevice, revokeTrustedDevices } from "./trusted-device";
import { issueSession, BROWSER_SESSION_MAX_SECONDS } from "./security";
import { enqueueMail } from "./mail/outbox";
import { emailOtpCode } from "./mail/templates";
import { issueTotpChallengeAt, readPendingChallenge, checkTotpCode } from "./totp-routes";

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
// S1-046: the same agency gate as the password step, checked again here — an agency or parent DMC
// suspended between the two steps must not get a session.
const userFor = async (challenge: unknown) => {
  const p = readPendingChallenge(String(challenge || ""));
  const u = (await pool.query(
    `SELECT u.id,u.email,u.role,u.agency_id,u.active,u.token_version,u.totp_enabled,u.totp_secret_enc,u.language,u.second_factor,
            a.active AS agency_active,p.active AS parent_agency_active
       FROM users u LEFT JOIN agencies a ON a.id=u.agency_id
       LEFT JOIN agencies p ON p.id=a.parent_agency_id WHERE u.id=$1`, [p.id])).rows[0];
  if (!u || !u.active || u.token_version !== p.ver || !gated(u.role)) throw httpError(401, "INVALID_2FA_CHALLENGE");
  if (u.agency_id && !(u.agency_active && u.parent_agency_active !== false)) throw httpError(401, "INVALID_2FA_CHALLENGE");
  return u;
};

const newestChallenge = async (userId: string) => (await pool.query(
  `SELECT id, code_hash, attempts FROM email_otp_challenges
    WHERE user_id=$1 AND used_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC, id DESC LIMIT 1`, [userId])).rows[0];

// One shared 5-wrong rule for every code entry point: the fifth failure kills the challenge.
const bumpEmailAttempt = async (c: { id: string; attempts: number } | undefined) => {
  if (!c) return 0;
  await pool.query(
    "UPDATE email_otp_challenges SET attempts=attempts+1, used_at=CASE WHEN attempts+1 >= $2 THEN now() ELSE used_at END WHERE id=$1",
    [c.id, MAX_ATTEMPTS]);
  return c.attempts + 1;
};

const recentTotpFailures = async (userId: string) => (await pool.query(
  "SELECT count(*)::int AS n FROM totp_attempts WHERE user_id=$1 AND NOT success AND attempted_at > now() - interval '15 minutes'",
  [userId])).rows[0].n as number;

const startSession = (req: AuthedRequest, res: any, u: any) => {
  const token = issueSession({ sub: u.id, role: u.role, agencyId: u.agency_id, ver: u.token_version }, sessionSecret());
  setSessionCookie(req, res, issueSession({ sub: u.id, role: u.role, agencyId: u.agency_id, ver: u.token_version,
    max: Math.floor(Date.now() / 1000) + BROWSER_SESSION_MAX_SECONDS }, sessionSecret()));
  res.json({ token, tokenType: "Bearer", expiresIn: 28800,
    user: { id: u.id, email: u.email, role: u.role, agencyId: u.agency_id, secondFactor: u.second_factor } });
};

emailOtpRouter.post("/api/auth/2fa/email/send", handler(async (req, res) => {
  const u = await userFor(req.body?.challenge);
  await withTransaction(async db => {
    // Serialize the sends per user without explicit locks: the upsert takes the claim row, and a second
    // request waits on it until this transaction commits, then fails its own WHERE and gets 429.
    const claim = await db.query(
      `INSERT INTO email_otp_send_claims(user_id, last_sent_at) VALUES ($1, now())
       ON CONFLICT (user_id) DO UPDATE SET last_sent_at = now()
       WHERE email_otp_send_claims.last_sent_at < now() - interval '${RESEND_WINDOW_SECONDS} seconds'
       RETURNING user_id`, [u.id]);
    if (claim.rowCount === 0) throw httpError(429, "OTP_RESEND_TOO_SOON", { code: "OTP_RESEND_TOO_SOON" });
    const sent = (await db.query(
      "SELECT count(*)::int AS n FROM email_otp_challenges WHERE user_id=$1 AND created_at > now() - interval '1 hour'",
      [u.id])).rows[0].n;
    if (sent >= HOURLY_LIMIT) throw httpError(429, "OTP_HOURLY_LIMIT", { code: "OTP_HOURLY_LIMIT" });
    // A new code supersedes every earlier unused one: only the newest mail can be used.
    await db.query("UPDATE email_otp_challenges SET used_at=now() WHERE user_id=$1 AND used_at IS NULL", [u.id]);
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    await db.query(
      `INSERT INTO email_otp_challenges(user_id, code_hash, expires_at) VALUES ($1,$2,now() + make_interval(secs => $3))`,
      [u.id, sha(code), CODE_TTL_SECONDS]);
    // Platform auth mail: it must never depend on a DMC's mail settings being configured.
    await enqueueMail(db, { tenantId: null, kind: "auth_email_otp", to: u.email, functionName: "noreply",
      mail: emailOtpCode({ code, minutes: CODE_TTL_MINUTES, language: u.language }) });
  });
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
    const attempts = await bumpEmailAttempt(c);
    await audit(pool, u.id, u.agency_id, "auth.otp_failed", "user", u.id, { after: { attempts } });
    throw httpError(401, "INVALID_OTP_CODE");
  }
  // Single use is enforced by the UPDATE itself, so two concurrent verifies cannot both win.
  const consumed = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id", [c.id]))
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
  // Refuse an impossible switch before verifying anything: a 409 must not consume the code or log a verification.
  if (method === "totp" && !u.totp_enabled) throw httpError(409, "2FA_NOT_ENABLED");
  const c = await newestChallenge(u.id);
  // Same 5-wrong rule as /email/verify and the TOTP limiter: after the limit even the right code is refused.
  if ((c && c.attempts >= MAX_ATTEMPTS) || (await recentTotpFailures(u.id)) >= MAX_ATTEMPTS)
    throw httpError(429, "TOO_MANY_2FA_ATTEMPTS");
  let verified = false;
  if (c && sameHash(String(c.code_hash), sha(code))) {
    verified = (await pool.query("UPDATE email_otp_challenges SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id", [c.id]))
      .rowCount === 1;
    if (verified) await audit(pool, u.id, u.agency_id, "auth.otp_verified", "user", u.id);
  }
  if (!verified && checkTotpCode(u.totp_secret_enc, code)) verified = true;
  if (!verified) {
    // Count the failure on both paths: the e-mail challenge advances, and the TOTP limiter records it too.
    const attempts = await bumpEmailAttempt(c);
    await pool.query("INSERT INTO totp_attempts(user_id,success) VALUES($1,false)", [u.id]);
    await audit(pool, u.id, u.agency_id, "auth.otp_failed", "user", u.id, { after: { attempts } });
    throw httpError(401, "INVALID_2FA_CODE");
  }
  // S1-129h: the method switch and the trusted-device revoke commit together or not at all.
  await withTransaction(async db => {
    await db.query("UPDATE users SET second_factor=$2 WHERE id=$1", [u.id, method]);
    await revokeTrustedDevices(db, u.id);
    await audit(db, u.id, u.agency_id, "auth.2fa_method_changed", "user", u.id,
      { before: { secondFactor: u.second_factor }, after: { secondFactor: method } });
  });
  res.json({ ok: true, secondFactor: method });
}));

// The login gate asked for a challenged password step; hand out a fresh challenge for the chosen method.
emailOtpRouter.post("/api/auth/2fa/email/challenge", handler(async (req, res) => {
  const p = readPendingChallenge(String(req.body?.challenge || ""));
  const u = await userFor(req.body?.challenge);
  // Reissue with the original expiry: this route must not extend the pre-auth window.
  res.json({ challenge: issueTotpChallengeAt(u.id, u.token_version, p.expires), methods: ["email", "totp"], secondFactor: u.second_factor });
}));
