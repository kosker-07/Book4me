import express, { NextFunction, Request, Response } from "express";
import path from "node:path";
import type { PoolClient } from "pg";
import { transition } from "./booking-transition";
import { OccupancyPrices } from "./occupancy-pricing";
import { createHash, randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { bootstrapAdmin } from "./bootstrap-admin";
import { BROWSER_SESSION_MAX_SECONDS, hashPassword, issueSession, verifyPassword } from "./security";
import { chooseWinners, convertMinor, formatMinor, Markup, nightlySellMinor, normalizeDecimal, parseMinor, priceCandidate, priceMarketplaceChain, platformFeeMinor } from "./pricing";
import { ContractEligibility, evaluateContract, NationalityRule, rulesByContract } from "./eligibility";
import { comparisonRates, FxRate, loadFreshRates, loadCachedFreshRates } from "./fx";
import { FieldErrors, isCalendarDate, nightsBetween, UUID_RE, validateFlexDays, validateGuest, validateNationalities, validateOccupancy, validateOtherGuests, validateStay } from "./validation";
import { addDays, CandidateRow, cheapestTotal, DateOption, DEFAULT_MAX_STAY_NIGHTS, daysBetween, fitsOccupancy, flexDateOptions, locationWinners, offersFromRows, RoomOcc, roomNets, stayRestriction, toCandidate, todayUtc } from "./search-flex";
import { signQuote, verifyQuote } from "./quotes";
import { searchState } from "./search-state";
import { applyOfferToNet, bestOffer, type SpecialOffer } from "./special-offer-pricing";
import { loadEventSupplements, calculateEventSupplementTotal, roomSupplementTotal, EventSupplement } from "./event-supplement-pricing";
import { actorKindOf, linkQueryLogBooking, queryLogRouter, recordQueryLog } from "./query-log";
import { offerFilters, searchFacets } from "./search-filters";
import { audit, authenticate, AuthedRequest, clearSessionCookie, httpError, isPlatformWide, requireAgency, resolveSession, roles, sessionSecret, setSessionCookie, uuidParam } from "./http";
import { adminRouter } from "./admin-routes";
import { saleTargetParentId } from "./platform-owner";
import { passwordResetRouter } from "./password-reset-routes";
import { totpRouter,issueTotpChallenge } from "./totp-routes";
import { auditReadRouter } from "./audit-read-routes";
import { contractRouter } from "./contract-routes";
import { contractImportRouter } from "./contract-import-routes";
import { distributionRouter } from "./distribution-routes";
import { dmcRouter } from "./dmc-routes";
import { crmRouter } from "./crm-routes";
import { startCrmReminderWorker } from "./crm/reminders";
import { financeRouter } from "./finance-routes";
import { cancelPenaltyRouter } from "./cancel-penalty-routes";
import { aiCenterRouter } from "./ai/center-routes";
import { reportRouter } from "./report-routes";
import { exportFilters, exportFormat, exportRowCap, exportRows } from "./export";
import { workspaceRouter } from "./workspace-routes";
import { mailRouter } from "./mail-routes";
import { languageRouter } from "./language-routes";
import { crmRouter as crmPipelineRouter, startCrmStallWorker } from "./crm/pipeline";
import { crmCaseRouter, startCrmCaseWorker } from "./crm/cases";
import { startMailWorker } from "./mail/worker";
import { recordOwnerNotification, startOwnerDigestWorker } from "./ai/owner-notify";
import { ownerAssistantRouter } from "./ai/owner-routes";
import { onboardingRouter } from "./onboarding-routes";
import { currentHotelbedsClient, hotelbedsSmokeRouter } from "./suppliers/hotelbeds/smoke-routes";
import { HOTELBEDS_SEARCH_TIMEOUT_MS, searchHotelbedsOffers, type SupplierOfferView } from "./suppliers/hotelbeds/search";
import { supplierVisibleTo } from "./suppliers/visibility";
import { checkSupplierQuery, deliverDayWarning, hotelAllowed } from "./suppliers/limits";
import { hotelbedsTestBookingRouter } from "./suppliers/hotelbeds/test-booking-routes";
import { startHotelbedsTestBookingWorker } from "./suppliers/hotelbeds/test-bookings";
import { startAiWorker } from "./ai/jobs";
import { registerPlatformApprovalHandlers } from "./ai/tools/handlers";
import { markRead, startReminderWorker } from "./booking-reminders";
import { renderVoucher } from "./voucher";
import { renderProforma } from "./proforma";
import { resolveIssuerIdentity } from "./proforma-issuer";
import { docLangOf } from "./documents-i18n";
import { LOGIN_WINDOW_MINUTES, loginThrottled, parseTrustProxy } from "./login-guard";
import { currentContext, requestContext } from "./context";
import { supportRouter, trackSupportRequest } from "./support-mode";
import { INTERVENTION_ACTIONS, INTERVENTION_SQL, canIntervene, isInterventionAction } from "./permissions";

// Helper to merge two Maps
function mergeMaps<K, V>(a: Map<K, V[]>, b: Map<K, V[]>): Map<K, V[]> {
  const result = new Map<K, V[]>(a);
  for (const [key, values] of b) {
    const existing = result.get(key);
    if (existing) {
      result.set(key, [...existing, ...values]);
    } else {
      result.set(key, values);
    }
  }
  return result;
}

registerPlatformApprovalHandlers();
const app = express();
app.disable("x-powered-by");
// Reverse-proxy trust is explicit (B4B-02): by default X-Forwarded-For is ignored and req.ip is the TCP peer.
app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY, process.env.NODE_ENV));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(requestContext);
app.use(trackSupportRequest);
// Webhook signatures are computed over the exact raw bytes, so keep them for /api/webhooks/ only.
app.use(express.json({ limit: "1mb", verify: (req: any, _res, buf) => { if (String(req.url).startsWith("/api/webhooks/")) req.rawBody = buf; } }));

// Temporary same-origin admin sign-in page; assets are copied into dist-server/server/assets.
app.get("/giris", (_req, res) => {
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self'");
  res.type("html").sendFile(path.join(__dirname, "assets", "giris.html"));
});

// Read-only preview of the offline browser demo (dist/index.html, built by tools/build.js). It runs entirely in the
// browser with its own sample data and demo accounts; it does not call this API or touch the database.
app.get("/demo", (_req, res) => {
  res.type("html").sendFile(path.resolve(process.cwd(), "dist", "index.html"));
});

// BED4BOOK v2: isolated same-origin static frontend, with no inline script/style permissions.
app.use("/app", (_req, res, next) => {
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
  next();
}, express.static(path.resolve(process.cwd(), "web")));

// "I have read this reminder" link from payment reminder e-mails. No login; the token is the only key.
app.get("/r/:token", async (req, res, next) => {
  try {
    const ok = await markRead(pool, String(req.params.token || ""));
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
    res.status(ok ? 200 : 404).type("html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BED4BOOK</title>
<body style="font-family:Arial,sans-serif;background:#0b0d12;color:#f6f6f8;display:grid;place-items:center;min-height:90vh"><p>${ok ? "Thank you. The reminder is marked as read." : "This link is not valid."}</p></body>`);
  } catch (error) { next(error); }
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "bed4book-api" }));
app.get("/ready", async (_req, res) => {
  try { await pool.query("SELECT 1"); res.json({ ok: true, database: "up" }); }
  catch { res.status(503).json({ ok: false, database: "down" }); }
});

// ---------------------------------------------------------------------------------------------
// Authentication. Failed attempts are throttled per account+IP, per IP and per account (see login-guard.ts);
// every attempt is recorded, also for unknown e-mails. The response never reveals whether an account exists.
// ---------------------------------------------------------------------------------------------
const DUMMY_HASH = hashPassword("timing-equalisation-dummy-password"); // verify against it when the user does not exist

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) return res.status(400).json({ error: "EMAIL_AND_PASSWORD_REQUIRED" });
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const recent = (await pool.query(
      `SELECT count(*) FILTER (WHERE email_lower = $1 AND ip = $2)::int AS account_and_ip,
              count(*) FILTER (WHERE ip = $2)::int AS ip,
              count(*) FILTER (WHERE email_lower = $1)::int AS account
         FROM login_attempts
        WHERE NOT success AND at > now() - make_interval(mins => $3) AND (email_lower = $1 OR ip = $2)`,
      [email, ip, LOGIN_WINDOW_MINUTES])).rows[0];
    if (loginThrottled({ accountAndIp: recent.account_and_ip, ip: recent.ip, account: recent.account }))
      return res.status(429).json({ error: "TOO_MANY_LOGIN_ATTEMPTS" });
    const user = (await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.agency_id, u.active, u.token_version, u.totp_enabled, u.force_password_change,
              a.active AS agency_active, p.active AS parent_agency_active
         FROM users u LEFT JOIN agencies a ON a.id = u.agency_id
         LEFT JOIN agencies p ON p.id = a.parent_agency_id WHERE lower(u.email) = $1 LIMIT 1`, [email])).rows[0];
    const passwordOk = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    // A sub-agency user is gated by its own agency and by its parent DMC (S1-046: a suspended DMC locks out its children).
    const allowed = !!user && passwordOk && user.active
      && (!user.agency_id || (user.agency_active && user.parent_agency_active !== false));
    await pool.query("INSERT INTO login_attempts(email_lower, ip, success) VALUES ($1,$2,$3)", [email, ip, allowed]);
    if (!allowed) return res.status(401).json({ error: "INVALID_CREDENTIALS" });
    // A 2FA-gated login is not complete until the second factor passes: audit the password step only.
    if (process.env.TOTP_ENFORCE === "true" && ["system_admin","back_office","master_agency"].includes(user.role)) {
      await audit(pool, user.id, user.agency_id, "auth.password_verified", "user", user.id);
      return res.json({twoFactorRequired:true,enrolRequired:!user.totp_enabled,challenge:issueTotpChallenge(user.id,user.token_version)});
    }
    await audit(pool, user.id, user.agency_id, "auth.login", "user", user.id);
    const token = issueSession({ sub: user.id, role: user.role, agencyId: user.agency_id, ver: user.token_version }, sessionSecret());
    setSessionCookie(req, res, issueSession({ sub: user.id, role: user.role, agencyId: user.agency_id, ver: user.token_version,
      max: Math.floor(Date.now() / 1000) + BROWSER_SESSION_MAX_SECONDS }, sessionSecret()));
    res.json({ token, tokenType: "Bearer", expiresIn: 28800, user: { id: user.id, email: user.email, role: user.role, agencyId: user.agency_id, forcePasswordChange: user.force_password_change } });
  } catch (error) { next(error); }
});

// Logout revokes every session of the user (token_version is bumped).
app.post("/api/auth/logout", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    await pool.query("UPDATE users SET token_version = token_version + 1 WHERE id = $1", [req.auth!.sub]);
    await audit(pool, req.auth!.sub, req.auth!.agencyId, "auth.logout", "user", req.auth!.sub);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

// Change password for the currently authenticated user. Invalidates all existing sessions.
app.post("/api/auth/change-password", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string")
      return res.status(400).json({ error: "CURRENT_AND_NEW_PASSWORD_REQUIRED" });
    if (newPassword.length < 12) return res.status(400).json({ error: "PASSWORD_TOO_SHORT" });
    // No explicit row lock (product rule): the UPDATE only applies if the hash is still the one just verified, so a
    // concurrent password change makes this request fail instead of silently overwriting it.
    const user = (await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.auth!.sub])).rows[0];
    if (!user || !verifyPassword(currentPassword, user.password_hash))
      return res.status(401).json({ error: "INVALID_CURRENT_PASSWORD" });
    const updated = await pool.query(
      "UPDATE users SET password_hash = $1, token_version = token_version + 1, force_password_change = false WHERE id = $2 AND password_hash = $3",
      [hashPassword(newPassword), req.auth!.sub, user.password_hash]);
    if (!updated.rowCount) return res.status(401).json({ error: "INVALID_CURRENT_PASSWORD" });
    res.json({ ok: true, sessionsRevoked: true });
  } catch (error) { next(error); }
});

app.get("/api/auth/session", async (req, res, next) => {
  try {
    const session = await resolveSession(req, res);
    if ("error" in session) return res.json({ authenticated: false });
    res.json({ authenticated: true, userId: session.claims.sub, role: session.claims.role, agencyId: session.claims.agencyId });
  } catch (error) { next(error); }
});

app.get("/api/me", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    const result = await pool.query("SELECT email, language, full_name FROM users WHERE id = $1", [req.auth!.sub]);
    if (!result.rowCount) return res.status(404).json({ error: "NOT_FOUND" });
    const row = result.rows[0];
    res.json({ userId: req.auth!.sub, role: req.auth!.role, agencyId: req.auth!.agencyId, language: row.language,
               email: row.email, name: row.full_name ?? null });
  } catch (error) { next(error); }
});

app.use(passwordResetRouter);
app.use(supportRouter);
app.use(totpRouter);
app.use(auditReadRouter);
app.use(queryLogRouter);
app.use(adminRouter);
app.use(contractRouter);
app.use(contractImportRouter);
app.use(distributionRouter);
app.use(dmcRouter);
app.use(crmRouter);
app.use(financeRouter);
app.use(cancelPenaltyRouter);
app.use(ownerAssistantRouter);
app.use(aiCenterRouter);
app.use(workspaceRouter);
app.use(reportRouter);
app.use(mailRouter);
app.use(onboardingRouter);
app.use(hotelbedsSmokeRouter);
app.use(hotelbedsTestBookingRouter);
app.use(languageRouter);
app.use(crmPipelineRouter);
app.use(crmCaseRouter);

// A sub-agency sees only hotels explicitly published to that agency.
app.get("/api/agency/hotels", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT h.id, h.name, h.location, h.category, h.description, h.amenities, h.images
       FROM hotels h
       JOIN effective_agency_sales($1) s ON s.hotel_id = h.id
       WHERE s.agency_id = $1 AND s.active = true AND h.status = 'active'
       ORDER BY h.name`,
      [req.auth!.agencyId]
    );
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
// Search (read-only). Writes nothing: no booking, no inventory change, no hold record.
// Pricing flow: contract → guest nationalities → eligibility (exclusion first) → availability → contract net
// price → agency markup → EUR normalisation → one winner per equivalence key → signed quote.
// Losing and ineligible offers are discarded and never returned; no other market's price is ever shown.
// ---------------------------------------------------------------------------------------------

/** Published, active, bookable rate plans with allotment for every night, whose contract is active and valid
 *  for every night of the stay and whose currency is allow-listed and active.
 *  Named and exported so the J13d EXPLAIN diagnostic (infra/scripts/explain-candidates.ts) plans this exact text. */
export const LOAD_CANDIDATES_SQL = `SELECT rp.id AS rate_plan_id, rp.board_name, rp.currency, cur.minor_units, rp.cancellation_policy, rp.payment_terms, rp.sales_conditions,
            hc.id AS contract_id, hc.max_stay_nights AS contract_max_stay_nights,
            r.id AS room_id, r.name AS room_name, b4b_norm(r.name) AS room_key, r.max_adults, r.max_children,
            h.id AS hotel_id, h.name AS hotel_name, h.group_key AS hotel_group_key, h.location, h.category, h.amenities,
            s.markup_type, s.markup_value::text AS markup_value, s.source,
            CASE WHEN s.source = 'distribution_rule' THEN
              coalesce(marketplace_applicable_margin(h.owner_agency_id, coalesce(buyer.parent_agency_id, buyer.id), h.id), 0)::text
              ELSE '0' END AS platform_margin_percent,
            CASE WHEN s.source = 'distribution_rule' THEN coalesce(parent.marketplace_markup_percent, buyer.marketplace_markup_percent)::text
              ELSE '0' END AS buyer_markup_percent,
            CASE WHEN s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id
              THEN coalesce(parent.platform_fee_percent, 0)::text ELSE '0' END AS platform_fee_percent,
            json_agg(json_build_object('date', d.stay_date::text, 'price', d.price::text, 'occ', d.occupancy_prices, 'min', d.min_stay, 'rel', d.release_days) ORDER BY d.stay_date) AS nights
       FROM effective_agency_sales($1) s
       JOIN agencies buyer ON buyer.id = s.agency_id AND buyer.active
       LEFT JOIN agencies parent ON parent.id = buyer.parent_agency_id
       JOIN rate_plans rp ON rp.id = s.rate_plan_id AND rp.active
       JOIN currencies cur ON cur.code = rp.currency AND cur.active
       JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
       JOIN hotel_contracts hc ON hc.id = crp.contract_id AND hc.status = 'active'
            AND (hc.valid_from IS NULL OR hc.valid_from <= $2::date) AND (hc.valid_to IS NULL OR hc.valid_to >= $3::date - 1)
       JOIN rooms r ON r.id = rp.room_id AND r.active
       JOIN hotels h ON h.id = r.hotel_id AND h.status = 'active'
       JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active
       JOIN inventory_daily d ON d.rate_plan_id = rp.id
            AND d.stay_date >= $2::date AND d.stay_date < $3::date AND d.allotment - d.reserved >= $4
            -- A stopped night is not offerable, exactly like a night with no allotment. hotel_stop_sales never
            -- touches inventory_daily, so removing a stop-sale restores the previous state unchanged.
            AND NOT EXISTS (SELECT 1 FROM hotel_stop_sales ss
                             WHERE ss.hotel_id = h.id AND (ss.room_id IS NULL OR ss.room_id = r.id)
                               AND d.stay_date BETWEEN ss.from_date AND ss.to_date)
      WHERE s.agency_id = $1 AND s.active
      GROUP BY rp.id, cur.minor_units, hc.id, r.id, h.id, s.markup_type, s.markup_value, s.source, buyer.parent_agency_id, buyer.id, parent.marketplace_markup_percent, buyer.marketplace_markup_percent, parent.platform_fee_percent, h.owner_agency_id
     HAVING count(*) = $5`;

/** Runs LOAD_CANDIDATES_SQL: params are (agencyId, checkIn, checkOut, rooms, nights). */
export async function loadCandidates(db: { query: PoolClient["query"] }, agencyId: string, checkIn: string, checkOut: string, rooms: number) {
  const nights = nightsBetween(checkIn, checkOut).length;
  // Named statement: the server plans this query once per connection instead of on every search,
  // and planning is a third of the query cost at this size (SEARCH-PERF-1).
  const result = await db.query({
    name: "b4b_load_candidates", text: LOAD_CANDIDATES_SQL,
    values: [agencyId, checkIn, checkOut, rooms, nights]
  });
  return result.rows as CandidateRow[];
}

/** LOAD_CANDIDATES_SQL without the HAVING count(*) = nights clause: used once for the whole flex
 *  window (PERF-FLEX-5). Rows are filtered per-shift date range in the search handler instead of
 *  issuing one query per shift. Params are (agencyId, checkIn, checkOut, rooms). */
export const LOAD_CANDIDATES_WIDE_SQL = LOAD_CANDIDATES_SQL.replace(/\s+HAVING count\(\*\) = \$5$/, "");

/** Runs LOAD_CANDIDATES_WIDE_SQL: loads candidates for a wide date range without the all-nights
 *  HAVING constraint. The caller filters rows per shift date range. */
export async function loadCandidatesWide(db: { query: PoolClient["query"] }, agencyId: string, checkIn: string, checkOut: string, rooms: number) {
  // Named statement: planned once per connection, reused across shifts.
  const result = await db.query({
    name: "b4b_load_candidates_wide", text: LOAD_CANDIDATES_WIDE_SQL,
    values: [agencyId, checkIn, checkOut, rooms]
  });
  return result.rows as CandidateRow[];
}

/** PERF-FLEX-2 (T1): special offers + nationality rules in ONE named statement, run in parallel with the
 *  candidates query. Pricing looks both up by exact hotel / contract id from the candidate rows.
 *  the flex window still loads its own union. */
const SEARCH_SPARES_SQL = `SELECT
    (SELECT coalesce(json_agg(json_build_object('id', s.id, 'hotel_id', s.hotel_id, 'type', s.type, 'pct', s.pct::text,
            'min_nights', s.min_nights, 'stay_from', s.stay_from::text, 'stay_to', s.stay_to::text,
            'sale_from', s.sale_from::text, 'sale_to', s.sale_to::text, 'active', s.active,
            'room_ids', ARRAY(SELECT sr.room_id FROM special_offer_rooms sr WHERE sr.special_offer_id = s.id))), '[]'::json)
       FROM special_offers s WHERE s.hotel_id = ANY($1::uuid[])) AS offers,
    (SELECT coalesce(json_agg(json_build_object('id', r.id, 'contract_id', r.contract_id, 'rule_type', r.rule_type,
            'country_code', r.country_code, 'market_group_id', r.market_group_id, 'group_code', g.code,
            'members', m.members)), '[]'::json)
       FROM contract_nationality_rules r
       LEFT JOIN market_groups g ON g.id = r.market_group_id
       LEFT JOIN LATERAL (SELECT coalesce(array_agg(mm.country_code ORDER BY mm.country_code), '{}') AS members
                            FROM market_group_members mm WHERE mm.group_id = r.market_group_id) m ON true
      WHERE r.contract_id = ANY($2::uuid[])) AS rules`;

async function loadSearchSpares(db: { query: PoolClient["query"] }, hotelIds: readonly string[], contractIds: readonly string[]) {
  const { rows: [spare] } = await db.query({ name: "b4b_search_spares", text: SEARCH_SPARES_SQL, values: [hotelIds, contractIds] });
  const byHotel = new Map<string, SpecialOffer[]>();
  for (const r of ((spare as any)?.offers ?? []) as any[]) {
    const offer: SpecialOffer = { id: r.id, type: r.type, pct: r.pct, minNights: r.min_nights, stayFrom: r.stay_from, stayTo: r.stay_to,
                                  saleFrom: r.sale_from, saleTo: r.sale_to, active: r.active, roomIds: r.room_ids };
    const list = byHotel.get(r.hotel_id);
    if (list) list.push(offer); else byHotel.set(r.hotel_id, [offer]);
  }
  const rules = (((spare as any)?.rules ?? []) as any[]).map(r => ({
    id: r.id, contractId: r.contract_id, type: r.rule_type,
    countryCode: r.country_code ? String(r.country_code).trim() : null,
    marketGroupId: r.market_group_id, marketGroupCode: r.group_code,
    members: ((r.members ?? []) as string[]).map(x => x.trim())
  }));
  return { offers: byHotel, rules: rulesByContract(rules) };
}

/** Nationality rules of the given contracts, with market-group members resolved. */
async function loadRules(db: { query: PoolClient["query"] }, contractIds: string[]): Promise<NationalityRule[]> {
  if (!contractIds.length) return [];
  const rows = (await db.query(
    `SELECT r.id, r.contract_id, r.rule_type, r.country_code, r.market_group_id, g.code AS group_code,
            coalesce(array_agg(m.country_code ORDER BY m.country_code) FILTER (WHERE m.country_code IS NOT NULL), '{}') AS members
       FROM contract_nationality_rules r
       LEFT JOIN market_groups g ON g.id = r.market_group_id
       LEFT JOIN market_group_members m ON m.group_id = r.market_group_id
      WHERE r.contract_id = ANY($1::uuid[])
      GROUP BY r.id, g.code`, [contractIds])).rows;
  return rows.map((r: any) => ({
    id: r.id, contractId: r.contract_id, type: r.rule_type, countryCode: r.country_code ? String(r.country_code).trim() : null,
    marketGroupId: r.market_group_id, marketGroupCode: r.group_code, members: (r.members as string[]).map(x => x.trim())
  }));
}

async function activeCurrency(db: { query: PoolClient["query"] }, code: string) {
  const row = (await db.query("SELECT code, minor_units FROM currencies WHERE code = $1 AND active", [code])).rows[0];
  return row ? { code: String(row.code).trim(), minorUnits: Number(row.minor_units) } : null;
}

/** S4-016: sell markup for supplier TEST inventory, one platform-wide setting. */
async function supplierMarkupPercent(db: { query: PoolClient["query"] }): Promise<number> {
  const { rows } = await db.query("SELECT supplier_test_markup_percent FROM platform_settings WHERE id = 1");
  const value = Number(rows[0]?.supplier_test_markup_percent ?? 0);
  return Number.isFinite(value) ? value : 0;
}

type SupplierStay = {
  checkIn: string; checkOut: string; rooms: number; adults: number; children: number; childAges: number[];
  roomOccupancies: { adults: number; children: number; childAges: number[] }[];
};

/** Supplier offers look like our results but never name the supplier (S1.10); the rateKey lives only in the signed quote. */
function supplierOfferJson(offer: SupplierOfferView, ctx: { agencyId: string | null; stay: SupplierStay; nationalities: string[] }) {
  const quoteId = signQuote({
    agencyId: ctx.agencyId ?? "", ratePlanId: "", contractId: "",
    checkIn: ctx.stay.checkIn, checkOut: ctx.stay.checkOut, rooms: ctx.stay.rooms,
    adults: ctx.stay.adults, children: ctx.stay.children, childAges: ctx.stay.childAges,
    roomOccupancies: ctx.stay.roomOccupancies, nationalities: ctx.nationalities, ruleIds: [],
    totalMinor: offer.totalMinor, currency: "EUR", minorUnits: 2, fxRateId: null,
    paymentCurrency: "EUR", paymentMinorUnits: 2, paymentAmountMinor: offer.totalMinor, paymentFxRateId: null,
    source: "supplier", rateKey: offer.rateKey, supplierHotelCode: offer.hotelCode, supplierRoomCode: offer.roomCode,
    // #290 step 3: everything the operator TEST booking row needs, so booking never re-reads the search result.
    supplierHotelName: offer.hotel.name, supplierRoomName: offer.room.name, supplierBoard: offer.board,
    supplierRateType: offer.rateType, supplierNet: offer.net, supplierCancellationPolicy: offer.cancellationPolicy ? (
      Array.isArray(offer.cancellationPolicy)
        ? offer.cancellationPolicy as unknown[]
        : ((offer.cancellationPolicy as any)?.cancelPolicy ?? []) as unknown[]
    ) : []
  }, sessionSecret());
  const filters = offerFilters({ board: offer.board, category: offer.hotel.category, amenities: null,
    cancellationPolicy: null, paymentTerms: null, checkIn: ctx.stay.checkIn });
  return {
    source: "supplier" as const,
    quoteId,
    hotel: { ...offer.hotel, star: filters.star, starLabel: filters.starLabel, propertyType: filters.propertyType, brand: filters.brand },
    room: offer.room,
    board: offer.board,
    boardCode: filters.boardCode,
    amenities: filters.amenities,
    freeCancellation: filters.freeCancellation,
    freeCancelUntil: filters.freeCancelUntil,
    prepaymentRequired: filters.prepaymentRequired,
    prepayBy: filters.prepayBy,
    distanceKm: { centre: null, airport: null },
    cancellationPolicy: offer.cancellationPolicy,
    checkIn: ctx.stay.checkIn, checkOut: ctx.stay.checkOut, rooms: ctx.stay.rooms,
    adults: ctx.stay.adults, children: ctx.stay.children,
    nights: offer.nights.map(night => ({ date: night.date, price: formatMinor(night.priceMinor, 2) })),
    total: formatMinor(offer.totalMinor, 2),
    currency: "EUR",
    recheck: offer.recheck
  };
}

type ShownPrice = { minor: number; digits: number; currency: string; eurPerUnit: string };
/** Min/max of the prices actually shown to the buyer. Mixed currencies are compared in EUR. */
function shownPriceRange(shown: ShownPrice[]): { min: string | null; max: string | null; currency: string | null } {
  if (!shown.length) return { min: null, max: null, currency: null };
  const currencies = new Set(shown.map(s => s.currency));
  if (currencies.size === 1)
    return { min: formatMinor(Math.min(...shown.map(s => s.minor)), shown[0]!.digits),
             max: formatMinor(Math.max(...shown.map(s => s.minor)), shown[0]!.digits), currency: shown[0]!.currency };
  const eur = shown.map(s => convertMinor(s.minor, s.digits, s.eurPerUnit, 2, 1));
  return { min: formatMinor(Math.min(...eur), 2), max: formatMinor(Math.max(...eur), 2), currency: "EUR" };
}

app.post("/api/agency/searches", authenticate, roles("sub_agency", "system_admin"), async (req: AuthedRequest, res, next) => {
  const logId = randomUUID();
  const logStartedAt = performance.now();
  const logActorKind = actorKindOf(req.auth!.role);
  const logAgencyId = req.auth!.agencyId ?? null;
  let logStay: { checkIn: string; checkOut: string; rooms: number; adults: number; children: number } | null = null;
  try {
    const errors: FieldErrors = {};
    const stay = validateStay(req.body, errors);
    const flexDays = validateFlexDays(req.body, errors);
    const nat = validateNationalities(req.body?.nationalities, stay ? stay.adults + stay.children : 0, errors);
    if (nat.missing) return res.status(400).json({ error: "NATIONALITY_REQUIRED" });
    if (!stay || !nat.nationalities || errors.flexDays !== undefined) return res.status(400).json({ error: "VALIDATION_FAILED", fields: errors });
    const nationalities = nat.nationalities;
    // S4-016: only the platform operator may search someone else's inventory and add supplier TEST offers.
    const operator = req.auth!.role === "system_admin";
    const requestedScope = req.body?.agencyId;
    if (!operator && !req.auth!.agencyId) return res.status(403).json({ error: "AGENCY_CONTEXT_REQUIRED" });
    if (operator && requestedScope !== undefined && requestedScope !== null
      && (typeof requestedScope !== "string" || !UUID_RE.test(requestedScope)))
      return res.status(400).json({ error: "VALIDATION_FAILED", fields: { agencyId: "INVALID_UUID" } });
    const agencyId: string | null = operator
      ? (typeof requestedScope === "string" && requestedScope ? requestedScope : null)
      : req.auth!.agencyId!;
    logStay = { checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms, adults: stay.adults, children: stay.children };
    const occupancy = { adults: stay.adults, children: stay.children, childAges: stay.childAges };
    const requestedPayment = req.body?.paymentCurrency;
    if (requestedPayment !== undefined && (typeof requestedPayment !== "string" || !(await activeCurrency(pool, requestedPayment))))
      return res.status(400).json({ error: "PAYMENT_CURRENCY_NOT_SUPPORTED" });
    const profile = process.env.SEARCH_PROFILE === "1";
    const timings: Record<string, number> = {};
    const profileStart = performance.now();
    // Started before the inventory query so a slow supplier never delays our own results (S4-016).
    // HB-GRANT (#527): the supplier product is closed for every agency by default; the operator opens it
    // per DMC/sub-agency through the marketplace distribution rules. A closed scope gets no call and no hint.
    // A granted DMC/sub-agency sees the supplier product in its own search; the operator always sees it.
    const supplierRequested = req.body?.supplier_test === "hotelbeds";
    const supplierAsked = supplierRequested
      && (agencyId === null ? operator : await supplierVisibleTo(pool, "hotelbeds", agencyId));
    const supplierDestination = typeof req.body?.supplierDestination === "string" && req.body.supplierDestination
      ? req.body.supplierDestination : "PMI";
    // S4-050/051: a capped or disallowed supplier is skipped here; our own rows are never affected.
    const supplierGate = supplierAsked
      ? await checkSupplierQuery(pool, "hotelbeds", { region: supplierDestination })
      : null;
    if (supplierGate && !supplierGate.allowed)
      await audit(pool, req.auth!.sub, agencyId, "supplier.limit_skipped", "supplier", "hotelbeds",
        { after: { reason: supplierGate.reason, destination: supplierDestination } });
    if (supplierGate?.warning) {
      // S4-055: the owner gets a real alert (instant mail or digest), once per supplier per day.
      const day = new Date().toISOString().slice(0, 10);
      const warning = supplierGate.warning;
      await deliverDayWarning(pool, "hotelbeds", day, warning, {
        audit: (warning) => audit(pool, req.auth!.sub, agencyId, "supplier.limit_warning", "supplier", "hotelbeds",
          { after: warning }),
        notify: (message) => recordOwnerNotification(pool, `supplier_limit:hotelbeds:${day}`,
          { kind: "alert", function: "suppliers", risk: "medium" }, message)
      });
    }
    const supplierSearch = supplierAsked && supplierGate?.allowed
      ? searchHotelbedsOffers({
          client: currentHotelbedsClient(),
          input: {
            checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms,
            adults: stay.adults, children: stay.children, childAges: stay.childAges,
            roomOccupancies: stay.roomOccupancies, nationalities,
            destinationCode: supplierDestination
          },
          timeoutMs: HOTELBEDS_SEARCH_TIMEOUT_MS,
          markupPercent: await supplierMarkupPercent(pool),
          audit: { actorId: req.auth!.sub, agencyId }
        })
      : null;
    // S1 SPO: one query for every hotel in this search; the same rule decides search, quote and booking.
    // PERF-FLEX-2 (T1): offers + rules loaded once via a light DISTINCT id superset + ONE combined statement
    // (parameterized, no CTE re-scan of effective_agency_sales), all in parallel with candidates.
    // Step 2: put fx + payment + offers+rules all in the same Promise.all to reduce wall-clock time.
    const today = todayUtc();
    const rows = agencyId ? await (async () => {
      const t = performance.now();
      const value = await loadCandidates(pool, agencyId, stay.checkIn, stay.checkOut, stay.rooms);
      timings.db = performance.now() - t;
      return value;
    })() : [];
    const hotelIds = [...new Set(rows.map(r => r.hotel_id))];
    const contractIds = [...new Set(rows.map(r => r.contract_id))];
    const offersStart = performance.now();
    const rulesStart = performance.now();
    
    // PERF-FLEX-3: Collect ALL hotel/contract IDs (requested + flex shifts) before loading spares
    // to avoid a second pool checkout for flex-specific spares.
    let allHotelIds = new Set<string>(hotelIds);
    let allContractIds = new Set<string>(contractIds);
    let shiftRowsByCheckIn = new Map<string, CandidateRow[]>();
    
    // Search spec §3.2 (SRCH-3.2-flex): the requested dates keep this response; flexDays adds the -N..+N window.
    let dateOptions: DateOption[] | undefined;
    if (flexDays > 0) {
      const flexStart = performance.now();
      // PERF-FLEX-5 (S1-215): load candidates once for the whole flex window instead of once per shift.
      // flexDays 3 previously issued 6 sequential loadCandidates queries per search (60 at 10 concurrency);
      // this collapses to 1 wide-window query. Rows are filtered per-shift date range in JS below so each
      // shift sees only nights in its own [checkIn, checkOut) range.
      const flexNights = nightsBetween(stay.checkIn, stay.checkOut).length;
      const flexToday = todayUtc();
      const shiftIns: string[] = [];
      for (let d = -flexDays; d <= flexDays; d++) {
        const checkIn = addDays(stay.checkIn, d);
        if (checkIn >= flexToday && checkIn !== stay.checkIn) shiftIns.push(checkIn);
      }
      if (shiftIns.length && agencyId) {
        const wideIn = shiftIns[0]!;
        const wideOut = addDays(shiftIns[shiftIns.length - 1]!, flexNights);
        const wideRows = await loadCandidatesWide(pool, agencyId, wideIn, wideOut, stay.rooms);
        for (const r of wideRows) { allContractIds.add(r.contract_id); allHotelIds.add(r.hotel_id); }
        for (const shiftIn of shiftIns) {
          const shiftOut = addDays(shiftIn, flexNights);
          const shiftDates = new Set<string>();
          for (let d = shiftIn; d !== shiftOut; d = addDays(d, 1)) shiftDates.add(d);
          const shiftRows: CandidateRow[] = [];
          for (const r of wideRows) {
            const shiftNights = r.nights.filter((n) => shiftDates.has(n.date));
            if (shiftNights.length === shiftDates.size) {
              shiftRows.push({ ...r, nights: shiftNights });
            }
          }
          shiftRowsByCheckIn.set(shiftIn, shiftRows);
        }
      }
      timings.flex = performance.now() - flexStart;
    }
    
    // PERF-FLEX-3: Load fx, payment, and spares for ALL hotel/contract IDs (requested + flex) in parallel
    const allHotelIdsArray = Array.from(allHotelIds);
    const allContractIdsArray = Array.from(allContractIds);
    const [fx, payment, spares] = await Promise.all([
      (async () => { const t = performance.now(); const value = await loadCachedFreshRates(pool); timings.fx = performance.now() - t; return value; })(),
      requestedPayment ? activeCurrency(pool, requestedPayment) : Promise.resolve(null),
      (async () => {
        const value = allHotelIdsArray.length > 0 || allContractIdsArray.length > 0
          ? await loadSearchSpares(pool, allHotelIdsArray, allContractIdsArray)
          : { offers: new Map<string, SpecialOffer[]>(), rules: new Map<string, NationalityRule[]>() };
        timings.specialOffers = performance.now() - offersStart;
        timings.rules = performance.now() - rulesStart;
        return value;
      })()
    ]);
    if (payment && !fx.get(payment.code)) return res.status(409).json({ error: "FX_RATE_UNAVAILABLE", currency: payment.code });
    const pricingStart = performance.now();
    const fxComparison = comparisonRates(fx);
    const byRatePlan = new Map(rows.map(r => [r.rate_plan_id, r]));
    
    const specialOffers = spares.offers;
    const rulesFor = spares.rules;
    // One pricing path: the requested dates and every flexed date price through offersFromRows.
    const { offers, eligibilityOf } = await offersFromRows(rows, { stay, occupancy, nationalities, fxComparison, rulesFor, specialOffers, today }, pool);
    // Winner selection runs across the full candidate set; pagination only limits serialization.
    timings.pricing = performance.now() - pricingStart;
    const winnerStart = performance.now();
    const winners = chooseWinners(offers);
    timings.chooseWinnersMs = performance.now() - winnerStart;
    const locationRaw = req.body?.location ?? "";
    if (typeof locationRaw !== "string" || locationRaw.length > 100)
      return res.status(400).json({ error: "INVALID_LOCATION" });
    const locationQuery = locationRaw.trim().toLocaleLowerCase("tr");
    const filteredWinners = locationWinners(winners, byRatePlan, locationQuery);
    const pageRaw = req.body?.page ?? 1;
    const limitRaw = req.body?.limit ?? 50;
    if (!Number.isInteger(pageRaw) || pageRaw < 1 || !Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 100)
      return res.status(400).json({ error: "INVALID_PAGINATION" });
    const page = pageRaw as number, limit = limitRaw as number;
    const start = (page - 1) * limit;
    
    // Continue with flex path if needed
    if (flexDays > 0) {
      const flexNights = nightsBetween(stay.checkIn, stay.checkOut).length;
      const flexToday = todayUtc();
      // PERF-FLEX-4 (S1-215): load compulsory event supplements once for the whole flex window instead of
      // once per shift. flexDays 3 otherwise issues 6 x loadEventSupplements queries in parallel (60 at
      // 10-search concurrency), which queues on the connection pool and inflates p95 past the 1500ms budget.
      const shiftDates = Array.from(shiftRowsByCheckIn.keys()).sort();
      let flexEventSupplements: EventSupplement[] = [];
      if (shiftDates.length) {
        const flexHotelIds = [...new Set([...shiftRowsByCheckIn.values()].flatMap(rows => rows.map(r => r.hotel_id)))];
        const flexWindowIn = shiftDates[0]!;
        const flexWindowOut = addDays(shiftDates[shiftDates.length - 1]!, flexNights);
        flexEventSupplements = await loadEventSupplements(pool, flexHotelIds, flexWindowIn, flexWindowOut);
      }
      dateOptions = await flexDateOptions({
        requested: { checkIn: stay.checkIn, checkOut: stay.checkOut, nights: flexNights,
                     offerCount: filteredWinners.length, ...cheapestTotal(filteredWinners, rows) },
        flexDays, today: flexToday, locationQuery,
        pricing: { stay, occupancy, nationalities, fxComparison },
        loadShift: async (shiftIn) => ({
          rows: shiftRowsByCheckIn.get(shiftIn) ?? [],
          rulesFor: spares.rules,
          specialOffers: spares.offers
        }),
        db: pool,
        eventSupplements: flexEventSupplements
      });
    }
    const serializationStart = performance.now();
    let signingMs = 0;
    const shown: ShownPrice[] = [];
    const results = filteredWinners.slice(start, start + limit).map(w => {
      const row = byRatePlan.get(w.ratePlanId)!, digits = row.minor_units, contractFx = fx.get(w.currency)!;
      const pay = payment ?? { code: w.currency, minorUnits: digits };
      const payFx = fx.get(pay.code)!;
      shown.push({ minor: w.totalMinor, digits, currency: w.currency, eurPerUnit: contractFx.eurPerUnit });
      const paymentAmountMinor = pay.code === w.currency ? w.totalMinor
        : convertMinor(w.totalMinor, digits, contractFx.eurPerUnit, pay.minorUnits, payFx.eurPerUnit);
      const matches = eligibilityOf.get(w.ratePlanId)!.matches;
      const signStart = performance.now();
      const quoteId = signQuote({
          agencyId: agencyId ?? "", ratePlanId: w.ratePlanId, contractId: row.contract_id, ...stay, nationalities,
          ruleIds: matches.map(m => m.ruleId), ...(w.specialOffer ? { specialOfferId: w.specialOffer.id } : {}),
          totalMinor: w.totalMinor, currency: w.currency, minorUnits: digits,
          fxRateId: contractFx.historyId, paymentCurrency: pay.code, paymentMinorUnits: pay.minorUnits, paymentAmountMinor,
          paymentFxRateId: payFx.historyId, searchId: logId
        }, sessionSecret());
      signingMs += performance.now() - signStart;
      const filters = offerFilters({ board: row.board_name, category: row.category, amenities: row.amenities,
        cancellationPolicy: row.cancellation_policy, paymentTerms: row.payment_terms, checkIn: stay.checkIn });
      return {
        quoteId,
        hotel: { id: row.hotel_id, name: row.hotel_name, location: row.location, category: row.category,
                 star: filters.star, starLabel: filters.starLabel, propertyType: filters.propertyType, brand: filters.brand },
        room: { name: row.room_name },
        board: row.board_name,
        boardCode: filters.boardCode,
        amenities: filters.amenities,
        freeCancellation: filters.freeCancellation,
        freeCancelUntil: filters.freeCancelUntil,
        prepaymentRequired: filters.prepaymentRequired,
        prepayBy: filters.prepayBy,
        distanceKm: { centre: null, airport: null },
        cancellationPolicy: row.cancellation_policy,
        paymentTerms: row.payment_terms,
        checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms, nationalities,
        nights: w.nights.map((n, i) => ({ date: n.date, price: formatMinor(w.nightSellMinor[i]!, digits), ...(n.roomNetPrices ? { allRooms: true } : {}) })),
        total: formatMinor(w.totalMinor, digits),
        currency: w.currency,
        ...(w.specialOffer ? { specialOffer: w.specialOffer } : {}),
        payment: { currency: pay.code, total: formatMinor(paymentAmountMinor, pay.minorUnits) },
        ...(pay.code !== w.currency ? { fx: { from: w.currency, to: pay.code, fromEurPerUnit: contractFx.eurPerUnit,
                                             toEurPerUnit: payFx.eurPerUnit, validAt: [contractFx.validAt, payFx.validAt].filter(Boolean) } } : {})
      };
    });
    timings.signQuote = signingMs;
    timings.json = performance.now() - serializationStart - signingMs;
    // Supplier offers are appended after our own winners; a skipped supplier only means no extra rows.
    const supplier = supplierSearch ? await supplierSearch : null;
    const supplierResults = supplier?.offers
      .filter(offer => !supplierGate || hotelAllowed(supplierGate.limits, offer.hotelCode))
      .map(offer => supplierOfferJson(offer, { agencyId, stay, nationalities })) ?? [];
    // PERF-FLEX-2 (T1): where the time outside the profiled block goes (auth+validation vs facets+json).
    const postStart = performance.now();
    const priceRange = shownPriceRange(shown);
    // SEARCH-F1: facets describe every offer this query can return, not only the current page.
    const facetWinners = filteredWinners.slice();
    const facets = searchFacets([
      ...facetWinners.map(w => {
        const row = byRatePlan.get(w.ratePlanId)!;
        return { ...offerFilters({ board: row.board_name, category: row.category, amenities: row.amenities,
          cancellationPolicy: row.cancellation_policy, paymentTerms: row.payment_terms, checkIn: stay.checkIn }),
          boardLabel: row.board_name, totalMinor: w.totalMinor, digits: row.minor_units, eurPerUnit: fx.get(w.currency)!.eurPerUnit };
      }),
      ...(supplier?.offers ?? []).map(o => ({ ...offerFilters({ board: o.board, category: o.hotel.category, amenities: null,
          cancellationPolicy: null, paymentTerms: null, checkIn: stay.checkIn }),
        boardLabel: o.board, totalMinor: o.totalMinor, digits: 2, eurPerUnit: "1" }))
    ]);
    recordQueryLog({
      id: logId, actorKind: logActorKind, agencyId: logAgencyId,
      checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: stay.rooms, adults: stay.adults, children: stay.children,
      nationalities, resultCount: filteredWinners.length, zeroResult: filteredWinners.length === 0,
      minSellPrice: priceRange.min, maxSellPrice: priceRange.max, sellCurrency: priceRange.currency,
      durationMs: Math.round(performance.now() - logStartedAt), errorCode: null
    });
    res.json({
      results: [...results, ...supplierResults],
      facets,
      pagination: { page, limit, total: filteredWinners.length, hasMore: start + limit < filteredWinners.length },
      ...(dateOptions ? { dateOptions } : {}),
      ...searchState({ ownCount: filteredWinners.length, supplierAsked, supplier: supplier ? { offers: supplier.offers.length, skipped: supplier.skipped } : null })
    });
    timings.post = performance.now() - postStart;
    timings.total = performance.now() - profileStart;
    if (profile) console.info("SEARCH_PROFILE", JSON.stringify({ pre: profileStart - logStartedAt, ...timings, candidates: rows.length, winnerCount: winners.length, returned: results.length }));
  } catch (error) {
    recordQueryLog({
      id: logId, actorKind: logActorKind, agencyId: logAgencyId,
      checkIn: logStay?.checkIn ?? null, checkOut: logStay?.checkOut ?? null,
      rooms: logStay?.rooms ?? null, adults: logStay?.adults ?? null, children: logStay?.children ?? null,
      nationalities: [], resultCount: 0, zeroResult: false,
      minSellPrice: null, maxSellPrice: null, sellCurrency: null,
      durationMs: Math.round(performance.now() - logStartedAt),
      errorCode: (error as any)?.status ? String((error as any).message) : "INTERNAL_ERROR"
    });
    next(error);
  }
});

// ---------------------------------------------------------------------------------------------
// Booking creation and submission. No explicit inventory lock or hold: each night is decremented with
// one atomic conditional UPDATE, in ascending date order; any failure rolls the whole transaction back.
// Only the quoted (winning) rate plan and contract are re-checked; no other offer or contract is ever tried.
// Re-validated at creation and at draft submission: publication, contract status and validity, nationality
// eligibility of every guest, availability, price, and the FX rates the quote was priced with.
// Current product behaviour: allotment is decremented when a booking becomes "pending" (on creation, or
// on submission of a draft). A draft ("Taslak") never consumes allotment.
// ---------------------------------------------------------------------------------------------
interface Sale {
  markup: Markup; currency: string; minorUnits: number; hotelId: string; roomId: string; maxAdults: number; maxChildren: number;
  contractId: string; contractCode: string; contractName: string; sellerLegalName: string; maxStayNights: number | null;
  source: string; platformMarginPercent: string; buyerMarkupPercent: string; platformFeePercent: string;
  /** S1 SPO: the offer pricing this sale's nights, resolved per stay. */
  specialOffer?: SpecialOffer | null;
  /** Board basis of the rate plan (e.g., "BB", "HB", "FB", "AI") */
  board: string;
}

/** All offers of these hotels in one query, keyed by hotel id. */
async function loadSpecialOffers(db: { query: PoolClient["query"] }, hotelIds: readonly string[]): Promise<Map<string, SpecialOffer[]>> {
  const byHotel = new Map<string, SpecialOffer[]>();
  if (!hotelIds.length) return byHotel;
  const rows = (await db.query(
    `SELECT s.id, s.hotel_id, s.type, s.pct::text AS pct, s.min_nights, s.stay_from::text AS stay_from, s.stay_to::text AS stay_to,
            s.sale_from::text AS sale_from, s.sale_to::text AS sale_to, s.active,
            ARRAY(SELECT r.room_id FROM special_offer_rooms r WHERE r.special_offer_id = s.id) AS room_ids
       FROM special_offers s WHERE s.hotel_id = ANY($1::uuid[])`, [hotelIds])).rows;
  for (const r of rows) {
    const offer: SpecialOffer = {
      id: r.id, type: r.type, pct: r.pct, minNights: r.min_nights, stayFrom: r.stay_from, stayTo: r.stay_to,
      saleFrom: r.sale_from, saleTo: r.sale_to, active: r.active, roomIds: r.room_ids
    };
    const list = byHotel.get(r.hotel_id);
    if (list) list.push(offer); else byHotel.set(r.hotel_id, [offer]);
  }
  return byHotel;
}

async function bestOfferFor(client: PoolClient, hotelId: string, roomId: string, checkIn: string, checkOut: string) {
  const byHotel = await loadSpecialOffers(client, [hotelId]);
  return bestOffer(byHotel.get(hotelId) ?? [], roomId, checkIn, checkOut, todayUtc());
}

/** The agency's active publication of exactly this rate plan, or 404. */
async function publishedSale(client: PoolClient, agencyId: string, ratePlanId: string): Promise<Sale> {
  const row = (await client.query(
    `SELECT s.markup_type, s.markup_value::text AS markup_value, rp.currency, cur.minor_units, rp.board_name,
            h.id AS hotel_id, r.id AS room_id, r.max_adults, r.max_children,
            hc.id AS contract_id, hc.code AS contract_code, hc.name AS contract_name, hc.seller_legal_name, hc.max_stay_nights,
            s.source,
            CASE WHEN s.source = 'distribution_rule' THEN
              coalesce(marketplace_applicable_margin(h.owner_agency_id, buyer.parent_agency_id, h.id), 0)::text
              ELSE '0' END AS platform_margin_percent,
            CASE WHEN s.source = 'distribution_rule' THEN parent.marketplace_markup_percent::text
              ELSE '0' END AS buyer_markup_percent,
            CASE WHEN s.source = 'publication' AND h.owner_agency_id = buyer.parent_agency_id
              THEN coalesce(parent.platform_fee_percent, 0)::text ELSE '0' END AS platform_fee_percent
       FROM effective_agency_sales($1) s
       JOIN agencies buyer ON buyer.id = s.agency_id AND buyer.active
       LEFT JOIN agencies parent ON parent.id = buyer.parent_agency_id
       JOIN rate_plans rp ON rp.id = s.rate_plan_id AND rp.active
       JOIN currencies cur ON cur.code = rp.currency AND cur.active
       JOIN contract_rate_plans crp ON crp.rate_plan_id = rp.id
       JOIN hotel_contracts hc ON hc.id = crp.contract_id
       JOIN rooms r ON r.id = rp.room_id AND r.active
       JOIN hotels h ON h.id = r.hotel_id AND h.status = 'active'
       JOIN agencies oa ON oa.id = h.owner_agency_id AND oa.active
      WHERE s.agency_id = $1 AND s.rate_plan_id = $2 AND s.active`,
    [agencyId, ratePlanId])).rows[0];
  if (!row) throw httpError(404, "PRODUCT_NOT_PUBLISHED");
  return {
    markup: { type: row.markup_type, value: row.markup_value }, currency: String(row.currency).trim(), minorUnits: Number(row.minor_units),
    hotelId: row.hotel_id, roomId: row.room_id, maxAdults: row.max_adults, maxChildren: row.max_children,
    contractId: row.contract_id, contractCode: row.contract_code, contractName: row.contract_name, sellerLegalName: row.seller_legal_name,
    maxStayNights: row.max_stay_nights === null ? null : Number(row.max_stay_nights),
    source: row.source, platformMarginPercent: row.platform_margin_percent, buyerMarkupPercent: row.buyer_markup_percent,
    platformFeePercent: row.platform_fee_percent,
    board: row.board_name
  };
}

/** Contract still the quoted one, active and valid for every night; every nationality still eligible. */
async function revalidateContract(client: PoolClient, sale: Sale, quotedContractId: string, checkIn: string, checkOut: string,
                                  nationalities: string[]) {
  if (sale.contractId !== quotedContractId) throw httpError(409, "CONTRACT_CHANGED");
  const contract = (await client.query(
    `SELECT max_stay_nights FROM hotel_contracts WHERE id = $1 AND status = 'active'
        AND (valid_from IS NULL OR valid_from <= $2::date) AND (valid_to IS NULL OR valid_to >= $3::date - 1)`,
    [sale.contractId, checkIn, checkOut])).rows[0];
  if (!contract) throw httpError(409, "CONTRACT_NOT_AVAILABLE");
  const maxStay = contract.max_stay_nights === null ? DEFAULT_MAX_STAY_NIGHTS : Number(contract.max_stay_nights);
  if (daysBetween(checkIn, checkOut) > maxStay) throw httpError(409, "STAY_RESTRICTED", { reason: "MAX_STAY" });
  const e = evaluateContract(await loadRules(client, [sale.contractId]), nationalities);
  if (!e.eligible) throw httpError(409, "NATIONALITY_NOT_ELIGIBLE", { nationalities: e.matches.filter(m => !m.eligible).map(m => m.nationality) });
  return e;
}

interface FrozenFx { contract: FxRate; payment: FxRate; paymentMinorUnits: number }

/** The FX rates the quote was priced with must still be the current fresh rates; otherwise PRICE_CHANGED. */
async function revalidateFx(client: PoolClient, contractCurrency: string, fxRateId: number | null,
                            paymentCurrency: string, paymentFxRateId: number | null): Promise<FrozenFx> {
  const fx = await loadFreshRates(client);
  const contract = fx.get(contractCurrency), payment = fx.get(paymentCurrency);
  if (!contract || contract.historyId !== fxRateId) throw httpError(409, "PRICE_CHANGED", { reason: "FX_RATE_CHANGED" });
  if (!payment || payment.historyId !== paymentFxRateId) throw httpError(409, "PRICE_CHANGED", { reason: "FX_RATE_CHANGED" });
  const cur = await activeCurrency(client, paymentCurrency);
  if (!cur) throw httpError(409, "PAYMENT_CURRENCY_NOT_SUPPORTED");
  return { contract, payment, paymentMinorUnits: cur.minorUnits };
}

/** Shared pricing for both booking and draft paths; publications retain their original markup. */
function saleNightMinor(netMinor: number, sale: Sale, date?: string): number {
  const net = sale.specialOffer && date ? applyOfferToNet(netMinor, date, sale.specialOffer) : netMinor;
  return sale.source === "distribution_rule"
    ? priceMarketplaceChain(net, sale.platformMarginPercent, sale.buyerMarkupPercent, sale.minorUnits).saleMinor
    : nightlySellMinor(net, sale.markup, sale.minorUnits) + platformFeeMinor(net, sale.platformFeePercent, sale.minorUnits);
}

/** Atomically decrements every night and writes the nightly price snapshot. Throws 409 on any failure. */
/** Per-room nets of one inventory night: [price] x rooms for classic plans, one occupancy price per room otherwise. */
function nightNets(row: { price: string; occupancy_prices: OccupancyPrices | null }, rooms: number, occupancies: RoomOcc[] | null | undefined, digits: number) {
  const per = roomNets(row.occupancy_prices, occupancies);
  if (per === null) throw httpError(409, "OCCUPANCY_NOT_PRICED");
  return per === undefined ? null : per.map(v => Math.round(v * 10 ** digits));
}

/** Atomically decrements every night and writes the nightly price snapshot. Throws 409 on any failure. */
async function reserveNights(client: PoolClient, bookingId: string, ratePlanId: string, checkIn: string, checkOut: string,
                             rooms: number, sale: Sale, expectedTotalMinor: number, occupancies?: RoomOcc[] | null) {
  const digits = sale.minorUnits;
  const offer = await bestOfferFor(client, sale.hotelId, sale.roomId, checkIn, checkOut);
  const priced = offer ? { ...sale, specialOffer: offer } : { ...sale, specialOffer: null };
  
  // Load compulsory event supplements for this hotel
  const supplements = await loadEventSupplements(client, [sale.hotelId], checkIn, checkOut);
  
  const nightsList = nightsBetween(checkIn, checkOut);
  // Calculate supplements per night (added after markup, consistent with search/quote)
  const supplementPerNight = nightsList.map(night => {
    let suppTotalMinor = 0;
    for (const supp of supplements) {
      const eventStart = supp.eventDate;
      const eventEnd = supp.eventDateTo ?? supp.eventDate;
      if (night >= eventStart && night <= eventEnd) {
        for (const occ of (occupancies ?? [])) {
          suppTotalMinor += roomSupplementTotal(supp, occ.adults, occ.childAges ?? [], sale.board);
        }
      }
    }
    return suppTotalMinor;
  });
  
  const nights: { date: string; inventoryId: string; netMinor: number; sellMinor: number; perRoom: number[] | null; suppSell: number }[] = [];
  for (let i = 0; i < nightsList.length; i++) {
    const date = nightsList[i]!;
    const updated = await client.query(
      `UPDATE inventory_daily SET reserved = reserved + $3
        WHERE rate_plan_id = $1 AND stay_date = $2::date AND allotment - reserved >= $3
          -- Same refusal as no allotment: a night stopped after the search must not be sold.
          AND NOT EXISTS (SELECT 1 FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id
                           JOIN hotel_stop_sales ss ON ss.hotel_id = r.hotel_id AND (ss.room_id IS NULL OR ss.room_id = r.id)
                          WHERE rp.id = inventory_daily.rate_plan_id AND $2::date BETWEEN ss.from_date AND ss.to_date)
      RETURNING id, price::text AS price, occupancy_prices, min_stay AS min, release_days AS rel`,
      [ratePlanId, date, rooms]);
    if (updated.rowCount !== 1) throw httpError(409, "ALLOTMENT_UNAVAILABLE");
    if (!nights.length) {
      const reason = stayRestriction(updated.rows[0], checkIn, checkOut, sale.maxStayNights);
      if (reason) throw httpError(409, "STAY_RESTRICTED", { reason });
    }
    let netMinor = parseMinor(updated.rows[0].price, digits);
    
    const perRoom = nightNets(updated.rows[0], rooms, occupancies, digits);
    // For classic pricing, sellMinor is per-room; for per-room pricing, it's sum of all rooms
    const sellMinor = (perRoom ? perRoom.reduce((s, v) => s + saleNightMinor(v, priced, date), 0) : saleNightMinor(netMinor, priced, date));
    
    // Add supplement before markup so it flows through the pricing chain like room price
    const baseSell = sellMinor;
    const suppNet = Math.round((supplementPerNight[i] ?? 0) * 10 ** digits);
    const suppSell = suppNet === 0 ? 0 : nightlySellMinor(suppNet, sale.markup, digits) + platformFeeMinor(suppNet, sale.platformFeePercent, digits);
    
    nights.push({ date, inventoryId: updated.rows[0].id, netMinor, sellMinor: baseSell, perRoom, suppSell });
  }
  
  const totalMinor = nights.reduce((s, n, i) => s + n.sellMinor * (n.perRoom ? 1 : rooms) + n.suppSell, 0);
  if (totalMinor !== expectedTotalMinor) throw httpError(409, "PRICE_CHANGED");
  for (const night of nights) {
    const suppSell = night.suppSell;
    for (const [roomNo, n] of (night.perRoom
        ? night.perRoom.map((net, i) => {
            const base = saleNightMinor(net, priced, night.date);
            const suppForRoom = i === 0 ? suppSell : 0;
            return [i + 1, { ...night, netMinor: net, sellMinor: base + suppForRoom, rooms: 1 }] as const;
          })
        : [[1, { ...night, rooms }] as const])) {
    const discountedNet = offer ? applyOfferToNet(n.netMinor, n.date, offer) : n.netMinor;
    const breakdown = sale.source === "distribution_rule"
      ? priceMarketplaceChain(discountedNet, sale.platformMarginPercent, sale.buyerMarkupPercent, digits)
      : null;
    await client.query(
      `INSERT INTO booking_nights(booking_id, stay_date, inventory_id, rooms, net_price, markup_type, markup_value, sell_price, currency,
        marketplace_platform_margin_percent, marketplace_platform_margin, marketplace_buyer_cost,
        marketplace_buyer_markup_percent, marketplace_buyer_markup, marketplace_platform_fee_percent, marketplace_platform_fee, room_no)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [bookingId, n.date, n.inventoryId, n.rooms, formatMinor(discountedNet, digits),
       sale.markup.type, normalizeDecimal(sale.markup.value), formatMinor(n.sellMinor, digits), sale.currency,
       breakdown?.platformMarginPercent ?? null,
       breakdown ? formatMinor(breakdown.platformMarginMinor, digits) : null,
       breakdown ? formatMinor(breakdown.buyerCostMinor, digits) : null,
       breakdown?.buyerMarkupPercent ?? null,
       breakdown ? formatMinor(breakdown.buyerMarkupMinor, digits) : null,
       sale.source === "publication" ? sale.platformFeePercent : null,
       sale.source === "publication" ? formatMinor(platformFeeMinor(discountedNet, sale.platformFeePercent, digits), digits) : null, roomNo]);
    }
  }
  return totalMinor;
}

/** The current price of the quoted nights without touching inventory (used for drafts). */
async function currentTotalMinor(client: PoolClient, ratePlanId: string, checkIn: string, checkOut: string, rooms: number, sale: Sale, occupancies?: RoomOcc[] | null) {
  const offer = await bestOfferFor(client, sale.hotelId, sale.roomId, checkIn, checkOut);
  const priced = offer ? { ...sale, specialOffer: offer } : { ...sale, specialOffer: null };
  
  // Load compulsory event supplements for this hotel
  const supplements = await loadEventSupplements(client, [sale.hotelId], checkIn, checkOut);
  
  const rows = (await client.query(
    `SELECT price::text AS price, stay_date::text AS stay_date, occupancy_prices, min_stay AS min, release_days AS rel FROM inventory_daily d
      WHERE d.rate_plan_id = $1 AND d.stay_date >= $2::date AND d.stay_date < $3::date
        AND NOT EXISTS (SELECT 1 FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id
                         JOIN hotel_stop_sales ss ON ss.hotel_id = r.hotel_id AND (ss.room_id IS NULL OR ss.room_id = r.id)
                        WHERE rp.id = d.rate_plan_id AND d.stay_date BETWEEN ss.from_date AND ss.to_date)
      ORDER BY d.stay_date`,
    [ratePlanId, checkIn, checkOut])).rows;
  if (rows.length !== nightsBetween(checkIn, checkOut).length) throw httpError(409, "ALLOTMENT_UNAVAILABLE");
  const restricted = stayRestriction(rows[0], checkIn, checkOut);
  if (restricted) throw httpError(409, "STAY_RESTRICTED", { reason: restricted });
  
  const nights = nightsBetween(checkIn, checkOut);
  // Calculate supplements per night
  const supplementPerNight = nights.map(night => {
    let suppTotalMinor = 0;
    for (const supp of supplements) {
      const eventStart = supp.eventDate;
      const eventEnd = supp.eventDateTo ?? supp.eventDate;
      if (night >= eventStart && night <= eventEnd) {
        for (const occ of (occupancies ?? [])) {
          suppTotalMinor += roomSupplementTotal(supp, occ.adults, occ.childAges ?? [], sale.board);
        }
      }
    }
    return suppTotalMinor;
  });
  
  const baseTotal = rows.reduce((s: number, r: any, i: number) => {
    let netMinor = parseMinor(r.price, sale.minorUnits);
    
    const perRoom = nightNets(r, rooms, occupancies, sale.minorUnits);
    const sellMinor = (perRoom ? perRoom.reduce((t, v) => t + saleNightMinor(v, priced, r.stay_date), 0) : saleNightMinor(netMinor, priced, r.stay_date) * rooms);
    
    // Add supplement before markup so it flows through the pricing chain like room price
    const baseSell = sellMinor;
    const suppNet = Math.round((supplementPerNight[i] ?? 0) * 10 ** sale.minorUnits);
    const suppSell = suppNet === 0 ? 0 : nightlySellMinor(suppNet, sale.markup, sale.minorUnits) + platformFeeMinor(suppNet, sale.platformFeePercent, sale.minorUnits);
    return s + baseSell + suppSell;
  }, 0);
  
  return baseTotal;
}

async function writeSnapshot(client: PoolClient, bookingId: string, sale: Sale, ratePlanId: string, nationalities: string[],
                             eligibility: ContractEligibility, totalMinor: number, fx: FrozenFx, paymentAmountMinor: number,
                             eventSupplementTotalMinor: number, eventSupplementDetails: Array<{ supplementId: string; name: string; amount: number }>,
                             offer?: SpecialOffer | null) {
  await client.query(
    `INSERT INTO booking_price_snapshots(booking_id, contract_id, contract_code, contract_name, seller_legal_name, rate_plan_id, nationalities,
        eligibility, contract_currency, contract_minor_units, total, eur_per_unit, fx_rate_history_id, fx_source, fx_valid_at,
        payment_currency, payment_minor_units, payment_eur_per_unit, payment_fx_rate_history_id, payment_amount,
        special_offer_id, special_offer_pct, event_supplement_total, event_supplements)
     VALUES ($1,$2,$3,$4,$5,$6,$7::char(2)[],$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
    [bookingId, sale.contractId, sale.contractCode, sale.contractName, sale.sellerLegalName, ratePlanId, nationalities,
     JSON.stringify(eligibility.matches), sale.currency, sale.minorUnits, formatMinor(totalMinor, sale.minorUnits),
     fx.contract.eurPerUnit, fx.contract.historyId, fx.contract.source, fx.contract.validAt || null,
     fx.payment.currency, fx.paymentMinorUnits, fx.payment.eurPerUnit, fx.payment.historyId,
     formatMinor(paymentAmountMinor, fx.paymentMinorUnits), offer?.id ?? null, offer ? String(offer.pct) : null,
     formatMinor(eventSupplementTotalMinor, sale.minorUnits), JSON.stringify(eventSupplementDetails)]);
}

/** The credit line a new booking would cross, and who decides it. A sub-agency's own limit belongs to its DMC;
 *  the DMC's operator-set limit covers the DMC plus every sub-agency below it (total open exposure) and belongs
 *  to the operator. Both compare the frozen payment amount at its frozen EUR rate. No line crossed: null. */
async function creditGate(client: PoolClient, agencyId: string, paymentAmount: string, paymentEurPerUnit: string) {
  const r = await client.query(
    `SELECT a.credit_limit_eur IS NOT NULL AND own.v + $2::numeric * $3::numeric > a.credit_limit_eur AS own_over,
            p.credit_limit_eur IS NOT NULL AND grp.v + $2::numeric * $3::numeric > p.credit_limit_eur AS dmc_over
       FROM agencies a
       LEFT JOIN agencies p ON p.id = a.parent_agency_id
       CROSS JOIN LATERAL (SELECT coalesce(sum(s.payment_amount * s.payment_eur_per_unit), 0) AS v
                             FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
                            WHERE b.agency_id = a.id AND b.status IN ('pending', 'approved')) own
       CROSS JOIN LATERAL (SELECT coalesce(sum(s.payment_amount * s.payment_eur_per_unit), 0) AS v
                             FROM bookings b JOIN booking_price_snapshots s ON s.booking_id = b.id
                            WHERE b.status IN ('pending', 'approved')
                              AND (b.agency_id = coalesce(a.parent_agency_id, a.id)
                                   OR b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = coalesce(a.parent_agency_id, a.id)))) grp
      WHERE a.id = $1`, [agencyId, paymentAmount, paymentEurPerUnit]);
  const row = r.rows[0];
  return (row?.own_over === true ? "sub" : row?.dmc_over === true ? "dmc" : null) as "sub" | "dmc" | null;
}

// S1-035: the credit line covers the whole DMC group, so a burst of bookings for one group collides on every
// attempt and can exhaust the SERIALIZABLE retry budget (the 25-way perf gate did). Bookings of one group take
// their turn in this process before opening the transaction. Correctness still comes from SERIALIZABLE — the
// queue only stops the burst from re-colliding on each attempt.
const creditGroupTurns = new Map<string, Promise<void>>();
function inCreditGroupTurn<T>(groupKey: string, run: () => Promise<T>): Promise<T> {
  const previous = creditGroupTurns.get(groupKey) ?? Promise.resolve();
  const turn = previous.then(run, run);
  const tail = turn.then(() => undefined, () => undefined);
  creditGroupTurns.set(groupKey, tail);
  void tail.then(() => { if (creditGroupTurns.get(groupKey) === tail) creditGroupTurns.delete(groupKey); });
  return turn;
}

app.post("/api/agency/bookings", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  const agencyId = req.auth!.agencyId!;
  const idempotencyKey = String(req.header("Idempotency-Key") || "");
  if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: "IDEMPOTENCY_KEY_REQUIRED" });

  // All nine lead-guest fields are mandatory. Occupancy lives in the guest object; dates and rooms come from the
  // signed quote. Every other guest is listed in otherGuests with a name and passport nationality.
  const errors: FieldErrors = {};
  const guest = validateGuest(req.body, errors);
  const occupancy = validateOccupancy(req.body?.guest, errors, "guest.");
  const otherGuests = occupancy ? validateOtherGuests(req.body?.otherGuests, occupancy, errors) : null;
  if (!req.body?.quoteId) errors.quoteId = "REQUIRED";
  if (req.body?.draft !== undefined && typeof req.body.draft !== "boolean") errors.draft = "BOOLEAN";
  if (!guest || !occupancy || !otherGuests || Object.keys(errors).length) return res.status(400).json({ error: "VALIDATION_FAILED", fields: errors });
  const { adults, children, childAges } = occupancy;
  const asDraft = req.body.draft === true;

  const checked = verifyQuote(req.body.quoteId, sessionSecret());
  if (!checked.ok) return res.status(checked.error === "QUOTE_EXPIRED" ? 409 : 400).json({ error: checked.error });
  const q = checked.quote;
  if (q.agencyId !== agencyId) return res.status(404).json({ error: "PRODUCT_NOT_PUBLISHED" });
  const sameAges = [...childAges].sort((a, b) => a - b).join(",") === [...q.childAges].sort((a, b) => a - b).join(",");
  const quoteRooms = q.roomOccupancies;
  const quoteAdults = quoteRooms.reduce((sum, room) => sum + room.adults, 0);
  const quoteChildren = quoteRooms.reduce((sum, room) => sum + room.children, 0);
  const quoteAges = quoteRooms.flatMap(room => room.childAges).sort((a, b) => a - b);
  if (adults !== q.adults || children !== q.children || !sameAges ||
      quoteRooms.length !== q.rooms || quoteAdults !== adults || quoteChildren !== children ||
      quoteAges.join(",") !== [...childAges].sort((a, b) => a - b).join(","))
    return res.status(409).json({ error: "QUOTE_OCCUPANCY_MISMATCH" });
  // Family nationality is the single nationality captured and signed at search time.
  const nationalities = [guest.nationality];
  if (nationalities.join(",") !== [...q.nationalities].sort().join(","))
    return res.status(409).json({ error: "QUOTE_NATIONALITY_MISMATCH" });

  const requestHash = createHash("sha256").update(JSON.stringify({ quoteId: req.body.quoteId, guest: req.body.guest, otherGuests: req.body.otherGuests ?? null, operationNote: req.body.operationNote, draft: asDraft })).digest("hex");
  try {
    const create = () => withTransaction(async client => {
      // Claim the idempotency key first. A concurrent request with the same key waits on the unique
      // index and then replays the committed response instead of creating a second booking.
      const claim = await client.query(
        "INSERT INTO idempotency_keys(agency_id, key, response, request_hash) VALUES ($1,$2,'{}'::jsonb,$3) ON CONFLICT DO NOTHING",
        [agencyId, idempotencyKey, requestHash]);
      if (claim.rowCount === 0) {
        const row = (await client.query("SELECT response, request_hash FROM idempotency_keys WHERE agency_id=$1 AND key=$2", [agencyId, idempotencyKey])).rows[0];
        if (row.request_hash === null || row.request_hash === undefined) {
          // B4B-04: key stored before migration 002 (no fingerprint). Never create a second booking under it.
          // Replay only if the stored booking matches this request (rate plan, dates, rooms, lead guest name,
          // contact and nationality); otherwise the key is being reused for different content. A match binds the
          // fingerprint so later requests with this key take the normal path.
          const legacyId = row.response && typeof row.response === "object" ? row.response.id : undefined;
          const same = typeof legacyId === "string" && (await client.query(
            `SELECT 1 FROM bookings WHERE id::text = $1 AND agency_id = $2 AND rate_plan_id = $3 AND check_in = $4::date
                AND check_out = $5::date AND room_count = $6 AND lower(guest_first_name) = lower($7) AND lower(guest_last_name) = lower($8)
                AND (guest_email IS NULL OR lower(guest_email) = lower($9)) AND (guest_phone IS NULL OR guest_phone = $10)
                AND (guest_nationality IS NULL OR guest_nationality = $11) AND (operation_note IS NULL OR operation_note = $12)`,
            [legacyId, agencyId, q.ratePlanId, q.checkIn, q.checkOut, q.rooms, guest.firstName, guest.lastName,
             guest.email, guest.phone, guest.nationality, guest.operationNote])).rowCount === 1;
          if (!same) throw httpError(422, "IDEMPOTENCY_KEY_REUSED");
          await client.query("UPDATE idempotency_keys SET request_hash=$3 WHERE agency_id=$1 AND key=$2 AND request_hash IS NULL",
            [agencyId, idempotencyKey, requestHash]);
          return { status: 201, body: row.response };
        }
        if (row.request_hash !== requestHash) throw httpError(422, "IDEMPOTENCY_KEY_REUSED");
        return { status: 201, body: row.response };
      }

      const sale = await publishedSale(client, agencyId, q.ratePlanId); // re-check only the quoted winner
      if (sale.currency !== q.currency || sale.minorUnits !== q.minorUnits) throw httpError(409, "PRICE_CHANGED");
      // S1 SPO: the offer that priced the quote must still be the best offer now; otherwise the price changed.
      const offer = await bestOfferFor(client, sale.hotelId, sale.roomId, q.checkIn, q.checkOut);
      if ((offer?.id ?? null) !== (q.specialOfferId ?? null)) throw httpError(409, "PRICE_CHANGED", { reason: "SPECIAL_OFFER_CHANGED" });
      sale.specialOffer = offer;
      if (!q.roomOccupancies.every(room => room.adults <= sale.maxAdults && room.children <= sale.maxChildren)) throw httpError(409, "OCCUPANCY_EXCEEDS_CAPACITY");
      const eligibility = await revalidateContract(client, sale, q.contractId, q.checkIn, q.checkOut, nationalities);
      const fx = await revalidateFx(client, q.currency, q.fxRateId, q.paymentCurrency, q.paymentFxRateId);
      if (fx.paymentMinorUnits !== q.paymentMinorUnits) throw httpError(409, "PRICE_CHANGED");

      const bookingId = randomUUID();
      const seq = (await client.query("SELECT nextval('booking_no_seq') AS n")).rows[0].n;
      const bookingNo = `B4B-${String(seq).padStart(8, "0")}`;
      const scope = asDraft ? null : await creditGate(client, agencyId, formatMinor(q.paymentAmountMinor, fx.paymentMinorUnits), String(fx.payment.eurPerUnit));
      const awaitingApproval = scope !== null;
      const status = asDraft ? "draft" : awaitingApproval ? "awaiting_credit_approval" : "pending";
      const quotedTotal = formatMinor(q.totalMinor, q.minorUnits);
      await client.query(
        `INSERT INTO bookings(id, booking_no, agency_id, hotel_id, rate_plan_id, check_in, check_out, room_count, total, quoted_total, currency, status, credit_approval_scope,
                              submitted_at, guest_first_name, guest_last_name, guest_email, guest_phone, guest_nationality, adults, children, child_ages, operation_note, room_occupancies)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$22, CASE WHEN $11 = 'pending' THEN now() END, $12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb)`,
        [bookingId, bookingNo, agencyId, sale.hotelId, q.ratePlanId, q.checkIn, q.checkOut, q.rooms, quotedTotal, q.currency, status,
         guest.firstName, guest.lastName, guest.email, guest.phone, guest.nationality, adults, children, childAges, guest.operationNote, JSON.stringify(q.roomOccupancies), scope]);
      if (!asDraft && !awaitingApproval) await reserveNights(client, bookingId, q.ratePlanId, q.checkIn, q.checkOut, q.rooms, sale, q.totalMinor, q.roomOccupancies);
      else if ((await currentTotalMinor(client, q.ratePlanId, q.checkIn, q.checkOut, q.rooms, sale, q.roomOccupancies)) !== q.totalMinor) throw httpError(409, "PRICE_CHANGED");
      const guests = [{ firstName: guest.firstName, lastName: guest.lastName, type: "adult", age: null as number | null, nationality: guest.nationality, isLead: true },
                      ...otherGuests.map(g => ({ ...g, nationality: guest.nationality, isLead: false }))];
      for (const [i, g] of guests.entries())
        await client.query(
          `INSERT INTO booking_guests(booking_id, guest_index, first_name, last_name, guest_type, age, nationality, is_lead) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [bookingId, i, g.firstName, g.lastName, g.type, g.age, g.nationality, g.isLead]);
      const supp = await loadEventSupplements(client, [sale.hotelId], q.checkIn, q.checkOut);
      const { total: suppTotalMajor, details: suppDetailsMajor } = calculateEventSupplementTotal(
        supp, q.checkIn, q.checkOut,
        q.roomOccupancies.map(r => ({ adults: r.adults, childAges: r.childAges ?? [] })), sale.board);
      const suppTotalMinor = Math.round(suppTotalMajor * 10 ** sale.minorUnits);
      const suppDetails = suppDetailsMajor.map(d => ({ ...d, amount: Math.round(d.amount * 10 ** sale.minorUnits) }));
      await writeSnapshot(client, bookingId, sale, q.ratePlanId, nationalities, eligibility, q.totalMinor, fx, q.paymentAmountMinor, suppTotalMinor, suppDetails, offer);
      await client.query("INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,NULL,$2,$3,'Created by sub-agency')",
        [bookingId, status, req.auth!.sub]);
      await audit(client, req.auth!.sub, agencyId, asDraft ? "booking.draft_created" : awaitingApproval ? "booking.awaiting_credit_approval" : "booking.created", "booking", bookingId, {
        targetAgencyId: agencyId,
        after: { contract: sale.contractCode, nationalities, eligibility: eligibility.matches, total: quotedTotal, currency: q.currency,
                 fxRateId: q.fxRateId, paymentCurrency: q.paymentCurrency, paymentAmount: formatMinor(q.paymentAmountMinor, q.paymentMinorUnits),
                 paymentFxRateId: q.paymentFxRateId } });
      const response = { id: bookingId, bookingNo, status, total: quotedTotal, currency: q.currency,
                         payment: { currency: q.paymentCurrency, total: formatMinor(q.paymentAmountMinor, q.paymentMinorUnits) } };
      await client.query("UPDATE idempotency_keys SET response=$3::jsonb WHERE agency_id=$1 AND key=$2", [agencyId, idempotencyKey, JSON.stringify(response)]);
      return { status: 201, body: response };
    }, agencyId, "SERIALIZABLE");
    // S1-035: two concurrent bookings must not both pass a one-slot limit. Serializable isolation turns the
    // race into a 40001 serialization failure, so the retry re-reads the exposure the winner committed. The
    // jittered backoff keeps a burst of contenders (allotment races) from colliding again on every attempt.
    const attemptCreate = async () => {
      for (let attempt = 0; ; attempt++) {
        try { return await create(); }
        catch (error) {
          if ((error as { code?: string }).code !== "40001" || attempt >= 7) throw error;
          await new Promise(r => setTimeout(r, 5 + Math.floor(Math.random() * 15) * (attempt + 1)));
        }
      }
    };
    const groupKey = asDraft ? null
      : String((await pool.query("SELECT coalesce(parent_agency_id, id) AS id FROM agencies WHERE id = $1", [agencyId])).rows[0]?.id ?? agencyId);
    const result = groupKey ? await inCreditGroupTurn(groupKey, attemptCreate) : await attemptCreate();
    res.status(result.status).json(result.body);
    if (q.searchId) linkQueryLogBooking(q.searchId, result.body.id);
  } catch (error) { next(error); }
});

// Submitting a draft: draft -> pending. Re-checks contract, eligibility of every guest nationality, the FX rates
// frozen in the draft's snapshot and the quoted price, then decrements allotment atomically; on any failure the
// booking stays a draft and nothing changes.
app.post("/api/agency/bookings/:id/submit", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND"), agencyId = req.auth!.agencyId!;
    const result = await withTransaction(async client => {
      const b = (await client.query(
        `UPDATE bookings SET status = 'pending', submitted_at = now(), updated_at = now()
          WHERE id = $1 AND agency_id = $2 AND status = 'draft'
        RETURNING rate_plan_id, check_in::text AS check_in, check_out::text AS check_out, room_count, quoted_total::text AS quoted_total, currency, adults, children, room_occupancies`,
        [bookingId, agencyId])).rows[0];
      if (!b) {
        const own = await client.query("SELECT status FROM bookings WHERE id=$1 AND agency_id=$2", [bookingId, agencyId]);
        if (!own.rowCount) throw httpError(404, "BOOKING_NOT_FOUND");
        throw httpError(409, "ONLY_DRAFT_CAN_BE_SUBMITTED", { status: own.rows[0].status });
      }
      const snap = (await client.query(
        `SELECT contract_id, nationalities, fx_rate_history_id, payment_currency, payment_fx_rate_history_id, special_offer_id
           FROM booking_price_snapshots WHERE booking_id = $1`, [bookingId])).rows[0];
      if (!snap) throw httpError(409, "DRAFT_REQUIRES_NEW_QUOTE"); // draft created before nationality pricing existed
      const sale = await publishedSale(client, agencyId, b.rate_plan_id);
      if (sale.currency !== String(b.currency).trim()) throw httpError(409, "PRICE_CHANGED");
      if (Array.isArray(b.room_occupancies) && b.room_occupancies.length === b.room_count) {
        if (!b.room_occupancies.every((room: { adults: number; children: number }) => room.adults <= sale.maxAdults && room.children <= sale.maxChildren))
          throw httpError(409, "OCCUPANCY_EXCEEDS_CAPACITY");
      } else if (b.adults > sale.maxAdults * b.room_count || b.children > sale.maxChildren * b.room_count) {
        // Legacy drafts have no per-room distribution; preserve the historical aggregate check.
        throw httpError(409, "OCCUPANCY_EXCEEDS_CAPACITY");
      }
      await revalidateContract(client, sale, snap.contract_id, b.check_in, b.check_out, (snap.nationalities as string[]).map(x => x.trim()));
      await revalidateFx(client, sale.currency, snap.fx_rate_history_id === null ? null : Number(snap.fx_rate_history_id),
                         String(snap.payment_currency).trim(), snap.payment_fx_rate_history_id === null ? null : Number(snap.payment_fx_rate_history_id));
      const offer = await bestOfferFor(client, sale.hotelId, sale.roomId, b.check_in, b.check_out);
      if ((offer?.id ?? null) !== (snap.special_offer_id ?? null)) throw httpError(409, "PRICE_CHANGED", { reason: "SPECIAL_OFFER_CHANGED" });
      await reserveNights(client, bookingId, b.rate_plan_id, b.check_in, b.check_out, b.room_count, sale, parseMinor(b.quoted_total, sale.minorUnits), b.room_occupancies);
      await client.query("INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,'draft','pending',$2,'Submitted by sub-agency')",
        [bookingId, req.auth!.sub]);
      await audit(client, req.auth!.sub, agencyId, "booking.submitted", "booking", bookingId,
        { targetAgencyId: agencyId, before: { status: "draft" }, after: { status: "pending" } });
      return { id: bookingId, status: "pending" };
    }, agencyId);
    res.json(result);
  } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
// Credit approval: a sub-agency's own limit belongs to its parent DMC; the DMC's operator-set limit (which
// covers the DMC and every sub below it) belongs to the operator. A foreign, already-decided or wrong-queue
// booking answers 404 identically. Approval re-validates exactly like a draft submission, then takes stock.
// ---------------------------------------------------------------------------------------------
const operatorAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (req.auth?.role !== "system_admin") return res.status(404).json({ error: "NOT_FOUND" });
  next();
};

const OWN_SUB = "b.agency_id IN (SELECT id FROM agencies WHERE type = 'sub' AND parent_agency_id = $X)";
// A booking queued before migration 135 has no scope; the DMC always decided those, so NULL reads as 'sub'.
const SUB_CREDIT_SCOPE = (agencyParam: string) => `coalesce(b.credit_approval_scope, 'sub') = 'sub' AND ${OWN_SUB.replace("$X", agencyParam)}`;
const DMC_CREDIT_SCOPE = "b.credit_approval_scope = 'dmc'";

// S1-257: the operator handles the credit of the sub-agencies it opened, exactly like a DMC handles its own.
// saleTargetParentId resolves the caller's buyer scope (DMC -> itself, operator -> BED4BOOK).
async function creditScope(req: AuthedRequest): Promise<string> {
  const scope = await saleTargetParentId(req.auth!.role, req.auth!.agencyId);
  if (!scope) throw httpError(404, "NOT_FOUND");
  return scope;
}
const creditApprovers = roles("system_admin", "back_office", "master_agency");

app.get("/api/dmc/credit-approvals", authenticate, creditApprovers, async (req: AuthedRequest, res, next) => {
  try {
    const scope = await creditScope(req);
    const result = await pool.query(
      `SELECT b.id, b.booking_no, b.check_in::text, b.check_out::text, b.total, b.currency, b.created_at, h.name AS hotel_name, a.name AS agency_name
         FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
        WHERE b.status = 'awaiting_credit_approval' AND ${SUB_CREDIT_SCOPE("$1")}
        ORDER BY b.created_at, b.id`, [scope]);
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/operator/credit-approvals", authenticate, operatorAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.booking_no, b.check_in::text, b.check_out::text, b.total, b.currency, b.created_at,
              h.name AS hotel_name, a.name AS agency_name, p.name AS dmc_name
         FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
         LEFT JOIN agencies p ON p.id = a.parent_agency_id
        WHERE b.status = 'awaiting_credit_approval' AND ${DMC_CREDIT_SCOPE}
        ORDER BY b.created_at, b.id`);
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

/** Approval shared by the two queues: the scope column in scopeSql decides whose request is being decided. */
async function approveCreditBooking(bookingId: string, actorId: string, note: string, scopeSql: string, scopeParams: unknown[], txAgencyId: string | null) {
  return withTransaction(async client => {
    const b = (await client.query(
      `UPDATE bookings b SET status = 'pending', submitted_at = now(), updated_at = now()
        WHERE b.id = $1 AND b.status = 'awaiting_credit_approval' AND ${scopeSql}
      RETURNING b.agency_id, b.rate_plan_id, b.check_in::text AS check_in, b.check_out::text AS check_out, b.room_count,
                b.quoted_total::text AS quoted_total, b.currency, b.adults, b.children, b.room_occupancies`, [bookingId, ...scopeParams])).rows[0];
    if (!b) throw httpError(404, "BOOKING_NOT_FOUND");
    const snap = (await client.query(
      `SELECT contract_id, nationalities, fx_rate_history_id, payment_currency, payment_fx_rate_history_id,
              payment_eur_per_unit::text AS payment_eur_per_unit
         FROM booking_price_snapshots WHERE booking_id = $1`, [bookingId])).rows[0];
    if (!snap) throw httpError(409, "DRAFT_REQUIRES_NEW_QUOTE");
    const sale = await publishedSale(client, b.agency_id, b.rate_plan_id);
    if (sale.currency !== String(b.currency).trim()) throw httpError(409, "PRICE_CHANGED");
    if (Array.isArray(b.room_occupancies) && b.room_occupancies.length === b.room_count) {
      if (!b.room_occupancies.every((room: { adults: number; children: number }) => room.adults <= sale.maxAdults && room.children <= sale.maxChildren))
        throw httpError(409, "OCCUPANCY_EXCEEDS_CAPACITY");
    }
    await revalidateContract(client, sale, snap.contract_id, b.check_in, b.check_out, (snap.nationalities as string[]).map(x => x.trim()));
    await revalidateFx(client, sale.currency, snap.fx_rate_history_id === null ? null : Number(snap.fx_rate_history_id),
                       String(snap.payment_currency).trim(), snap.payment_fx_rate_history_id === null ? null : Number(snap.payment_fx_rate_history_id));
    await reserveNights(client, bookingId, b.rate_plan_id, b.check_in, b.check_out, b.room_count, sale, parseMinor(b.quoted_total, sale.minorUnits), b.room_occupancies);
    // S1-035: keep the limit, the exposure and the frozen rate (with its valid time) that the decision was made on.
    const credit = (await client.query(
      `SELECT a.credit_limit_eur::text AS limit_eur, h.valid_at AS fx_valid_at,
              (SELECT coalesce(sum(s2.payment_amount * s2.payment_eur_per_unit), 0)
                 FROM bookings b2 JOIN booking_price_snapshots s2 ON s2.booking_id = b2.id
                WHERE b2.agency_id = a.id AND b2.status IN ('pending', 'approved'))::text AS exposure_eur
         FROM agencies a LEFT JOIN fx_rate_history h ON h.id = $2
        WHERE a.id = $1`, [b.agency_id, snap.payment_fx_rate_history_id])).rows[0];
    await client.query("INSERT INTO booking_status_history(booking_id,from_status,to_status,actor_id,note) VALUES ($1,'awaiting_credit_approval','pending',$2,$3)",
      [bookingId, actorId, note]);
    await audit(client, actorId, b.agency_id, "booking.credit_approved", "booking", bookingId,
      { targetAgencyId: b.agency_id, before: { status: "awaiting_credit_approval" },
        after: { status: "pending", creditLimitEur: credit.limit_eur, exposureEur: credit.exposure_eur,
                 fxRate: snap.payment_eur_per_unit, fxValidAt: credit.fx_valid_at,
                 fxRateHistoryId: snap.payment_fx_rate_history_id } });
    return { id: bookingId, status: "pending" };
  }, txAgencyId);
}

app.post("/api/dmc/credit-approvals/:id/approve", authenticate, creditApprovers, async (req: AuthedRequest, res, next) => {
  try {
    const dmcId = await creditScope(req);
    res.json(await approveCreditBooking(uuidParam(req, "BOOKING_NOT_FOUND"), req.auth!.sub,
      "Credit approved by DMC", SUB_CREDIT_SCOPE("$2"), [dmcId], dmcId));
  } catch (error) { next(error); }
});

app.post("/api/operator/credit-approvals/:id/approve", authenticate, operatorAdmin, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await approveCreditBooking(uuidParam(req, "BOOKING_NOT_FOUND"), req.auth!.sub,
      "Credit approved by operator", DMC_CREDIT_SCOPE, [], null));
  } catch (error) { next(error); }
});

app.post("/api/dmc/credit-approvals/:id/reject", authenticate, creditApprovers, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND"), dmcId = await creditScope(req);
    const result = await withTransaction(async client => {
      const from = await transition(client, {
        bookingId, to: "rejected", from: ["awaiting_credit_approval"], scopeSql: SUB_CREDIT_SCOPE("$4"), scopeParams: [dmcId],
        actorId: req.auth!.sub, note: "Credit rejected by DMC"
      });
      if (!from) throw httpError(404, "BOOKING_NOT_FOUND");
      return { id: bookingId, status: "rejected" };
    }, dmcId);
    res.json(result);
  } catch (error) { next(error); }
});

app.post("/api/operator/credit-approvals/:id/reject", authenticate, operatorAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    const result = await withTransaction(async client => {
      const from = await transition(client, {
        bookingId, to: "rejected", from: ["awaiting_credit_approval"], scopeSql: DMC_CREDIT_SCOPE, scopeParams: [],
        actorId: req.auth!.sub, note: "Credit rejected by operator"
      });
      if (!from) throw httpError(404, "BOOKING_NOT_FOUND");
      return { id: bookingId, status: "rejected" };
    });
    res.json(result);
  } catch (error) { next(error); }
});

// Sub-agency: own bookings only.
app.get("/api/agency/bookings", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.room_count, b.total, b.currency, b.created_at, h.name AS hotel_name
         FROM bookings b JOIN hotels h ON h.id = b.hotel_id
        WHERE b.agency_id = $1 ORDER BY b.created_at DESC LIMIT 500`, [req.auth!.agencyId]);
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

async function bookingDetail(bookingId: string, scopeSql: string, scopeParams: unknown[]) {
  const b = (await pool.query(
    `SELECT b.id, b.booking_no, b.status, b.agency_id, a.name AS agency_name, a.document_language AS document_language,
            b.hotel_id, b.rate_plan_id, b.check_in::text, b.check_out::text, b.room_count, b.total, b.currency,
            b.guest_first_name, b.guest_last_name, b.guest_email, b.guest_phone, b.guest_nationality,
            b.adults, b.children, b.child_ages, b.room_occupancies, b.operation_note, b.created_at, b.updated_at,
            (SELECT sb.client_reference FROM supplier_bookings sb WHERE sb.booking_id = b.id ORDER BY sb.created_at LIMIT 1) AS client_reference,
            (SELECT sb.customer_ref FROM supplier_bookings sb WHERE sb.booking_id = b.id ORDER BY sb.created_at LIMIT 1) AS customer_ref,
            h.name AS hotel_name, h.location AS hotel_location, r.name AS room_name, rp.board_name, rp.cancellation_policy, rp.payment_terms,
            h.owner_agency_id AS hotel_owner_agency_id, a.parent_agency_id AS agency_parent_id
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
       JOIN rate_plans rp ON rp.id = b.rate_plan_id JOIN rooms r ON r.id = rp.room_id
      WHERE b.id = $1 AND ${scopeSql}`, [bookingId, ...scopeParams])).rows[0];
  if (!b) return null;
  const nights = (await pool.query(
    `SELECT stay_date::text AS date, sum(rooms)::int AS rooms, (sum(sell_price * rooms) / sum(rooms))::numeric(14,2)::text AS sell_price,
            sum(sell_price * rooms)::numeric(14,2)::text AS night_total, currency
       FROM booking_nights WHERE booking_id=$1 GROUP BY stay_date, currency ORDER BY stay_date`, [bookingId])).rows;
  // S1-112: one timeline — status changes from booking_status_history plus audited booking changes.
  // Both sources key on the same booking, so the union is per-booking and never spans tenants.
  const history = (await pool.query(
    `SELECT 'status'::text AS kind, h.from_status, h.to_status, h.actor_id,
            CASE WHEN h.actor_id IS NULL THEN 'system' ELSE NULL END AS actor, h.note,
            NULL::text AS action, NULL::jsonb AS before, NULL::jsonb AS after, h.created_at
       FROM booking_status_history h WHERE h.booking_id = $1
     UNION ALL
     SELECT 'audit'::text AS kind, NULL::text, NULL::text, l.actor_id, NULL::text, NULL::text,
            l.action, l.before, l.after, l.created_at
       FROM audit_logs l
      WHERE l.entity_type = 'booking' AND l.entity_id = $1::text
        AND l.action IN ('booking.taken_over', 'booking.price_corrected', 'booking.penalty_waived', 'booking.supplier_changed', 'booking.note_updated')
      ORDER BY created_at, kind DESC`, [bookingId])).rows;
  const guests = (await pool.query(
    `SELECT guest_index AS index, first_name, last_name, guest_type AS type, age, nationality, is_lead
       FROM booking_guests WHERE booking_id = $1 ORDER BY guest_index`, [bookingId])).rows;
  const snapshot = (await pool.query(
    `SELECT contract_code, contract_name, seller_legal_name, nationalities, eligibility, contract_currency, contract_minor_units, total::text AS total,
            eur_per_unit::text AS eur_per_unit, fx_source, fx_valid_at, payment_currency, payment_amount::text AS payment_amount,
            payment_eur_per_unit::text AS payment_eur_per_unit, rounding, created_at,
            event_supplement_total::text AS event_supplement_total, event_supplements
       FROM booking_price_snapshots WHERE booking_id = $1`, [bookingId])).rows[0] ?? null;
  return { ...b, nights, history, guests, priceSnapshot: snapshot };
}

// Read only after the existing booking scope check succeeds.
async function bookingPayments(bookingId: string, req: AuthedRequest) {
  const { role, agencyId } = req.auth!;
  const platform = isPlatformWide(role);
  const result = await pool.query(
    `SELECT e.posted_at AS date, e.kind AS type, e.currency, e.reverses_id IS NOT NULL AS reversal,
            round(sum(CASE
              WHEN NOT $2::boolean THEN l.debit - l.credit
              WHEN e.kind = 'reversal' THEN -l.credit
              ELSE l.debit END) * power(10::numeric, cur.minor_units))::float8 AS "amountMinor"
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
       JOIN currencies cur ON cur.code = e.currency
      WHERE e.booking_id = $1 AND (
        ($2::boolean AND e.book_owner_id IS NULL) OR
        (NOT $2::boolean AND l.party_agency_id = $3::uuid)
      )
      GROUP BY e.id, cur.minor_units
      ORDER BY e.posted_at, e.kind, e.id`, [bookingId, platform, agencyId]);
  return result.rows;
}

// Agency-facing booking detail. The seller's legal name never leaves the platform. On a marketplace sale (the
// hotel belongs to another DMC than the viewer's) the contract code and name are the seller's own labels and are
// withheld too, so nothing identifies the seller DMC. Hierarchy columns are internal and never returned.
async function visibleBooking(detail: any, req: AuthedRequest) {
  // S1-113: supplier identity and the intervening operator are internal to BED4BOOK, never returned here.
  const { hotel_owner_agency_id: owner, agency_parent_id: parent,
          supplier_agency_id: _supplier, taken_over_by: _takeover, penalty_waived_by: _waiver, ...rest } = detail;
  const role = req.auth!.role;
  if (role !== "master_agency" && role !== "sub_agency") return rest;
  const { agency_id, priceSnapshot, ...safe } = rest;
  // S1-112: a DMC learns that something happened on its booking, not who did it or which supplier
  // was behind a marketplace sale. Status rows and audit rows are sanitised the same way.
  const history = Array.isArray(safe.history) ? safe.history.map((row: any) => {
    const { actor_id: _actor, ...kept } = row;
    for (const side of ["before", "after"] as const) {
      if (kept[side] && typeof kept[side] === "object") {
        const { supplier_agency_id: _s, taken_over_by: _t, penalty_waived_by: _w, ...restOfSide } = kept[side];
        kept[side] = restOfSide;
      }
    }
    return kept;
  }) : safe.history;
  const viewerDmc = role === "master_agency" ? req.auth!.agencyId : parent;
  let snapshot: any = null;
  if (priceSnapshot) {
    const { seller_legal_name, ...kept } = priceSnapshot;
    snapshot = kept;
    if (owner !== viewerDmc) { delete snapshot.contract_code; delete snapshot.contract_name; }
  }
  if (role === "master_agency")
    return { ...safe, history, priceSnapshot: snapshot, agency_name: parent === req.auth!.agencyId ? detail.agency_name : "BED4BOOK" };
  return { ...safe, history, priceSnapshot: snapshot };
}

app.get("/api/agency/bookings/:id", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const detail = await bookingDetail(uuidParam(req, "BOOKING_NOT_FOUND"), "b.agency_id = $2", [req.auth!.agencyId]);
    if (!detail) return res.status(404).json({ error: "BOOKING_NOT_FOUND" });
    res.json({ ...await visibleBooking(detail, req), payments: await bookingPayments(detail.id, req) });
  } catch (error) { next(error); }
});

// Sub-agency may cancel only its own booking, and only while it is a draft or pending.
app.post("/api/agency/bookings/:id/cancel", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    const result = await withTransaction(async client => {
      const from = await transition(client, {
        bookingId, to: "cancelled", from: ["draft", "awaiting_credit_approval", "pending"], scopeSql: "b.agency_id = $4", scopeParams: [req.auth!.agencyId],
        actorId: req.auth!.sub, note: String(req.body?.note || "Cancelled by sub-agency")
      });
      if (from) return { id: bookingId, status: "cancelled", previousStatus: from };
      const own = await client.query("SELECT status FROM bookings WHERE id=$1 AND agency_id=$2", [bookingId, req.auth!.agencyId]);
      if (!own.rowCount) throw httpError(404, "BOOKING_NOT_FOUND");
      throw httpError(409, "CANCEL_NOT_ALLOWED", { status: own.rows[0].status });
    }, req.auth!.agencyId);
    res.json(result);
  } catch (error) { next(error); }
});

// Back Office and system administrator: platform-wide. Master agency: bookings of its own hotels only.
const backofficeScope = (req: AuthedRequest) => isPlatformWide(req.auth!.role)
  ? { sql: "true", params: [] as unknown[] }
  : { sql: "EXISTS (SELECT 1 FROM hotels hs WHERE hs.id = b.hotel_id AND hs.owner_agency_id = $X) AND b.status <> 'awaiting_credit_approval'", params: [req.auth!.agencyId] as unknown[] };
const withParamIndex = (sql: string, index: number) => sql.replace("$X", `$${index}`);
const backoffice = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

const BOOKING_LIST_STATUSES = ["pending", "approved", "rejected", "cancelled", "draft", "awaiting_credit_approval"];
/** S1-114 drill-down filters; validated before any query, like the report filters. */
function bookingListFilters(q: Record<string, unknown>) {
  const str = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
  const f = { status: str(q.status), from: str(q.from), to: str(q.to) };
  if ((f.from && !isCalendarDate(f.from)) || (f.to && !isCalendarDate(f.to)) || (f.from && f.to && f.to < f.from)
      || (f.status && !BOOKING_LIST_STATUSES.includes(f.status))) throw httpError(400, "INVALID_FILTER");
  return f;
}

const BOOKING_EXPORT_COLUMNS = ["id", "booking_no", "status", "check_in", "check_out", "total", "currency", "created_at", "hotel_name", "agency_name"];

app.get("/api/backoffice/bookings", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const q = req.query as Record<string, unknown>, format = exportFormat(q);
    const scope = backofficeScope(req), f = bookingListFilters(q);
    const base = 3 + scope.params.length;
    const result = await pool.query(
      `SELECT b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text, b.total, b.currency, b.created_at,
              h.name AS hotel_name, CASE WHEN $1::boolean OR a.parent_agency_id = $2 THEN a.name ELSE 'BED4BOOK' END AS agency_name
         FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
        WHERE ${withParamIndex(scope.sql, 3)}
          AND ($${base}::text IS NULL OR b.status = $${base})
          AND ($${base + 1}::date IS NULL OR b.check_in >= $${base + 1}::date)
          AND ($${base + 2}::date IS NULL OR b.check_in <= $${base + 2}::date)
        ORDER BY b.created_at DESC LIMIT ${format ? exportRowCap() + 1 : 500}`, [isPlatformWide(req.auth!.role), req.auth!.agencyId, ...scope.params, f.status, f.from, f.to]);
    if (format) return exportRows(req, res, { name: "bookings", columns: BOOKING_EXPORT_COLUMNS, rows: result.rows, format, filters: exportFilters(q) });
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/backoffice/bookings/:id", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const scope = backofficeScope(req);
    const detail = await bookingDetail(uuidParam(req, "BOOKING_NOT_FOUND"), withParamIndex(scope.sql, 2), scope.params);
    if (!detail) return res.status(404).json({ error: "BOOKING_NOT_FOUND" });
    res.json({ ...await visibleBooking(detail, req), payments: await bookingPayments(detail.id, req) });
  } catch (error) { next(error); }
});

app.get("/api/backoffice/hotels", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const platform = isPlatformWide(req.auth!.role);
    const result = await pool.query(
      `SELECT h.id, h.name, h.location, h.category, h.status, h.owner_agency_id, a.name AS owner_agency_name
         FROM hotels h JOIN agencies a ON a.id = h.owner_agency_id
        WHERE $1::boolean OR h.owner_agency_id = $2
        ORDER BY h.name LIMIT 1000`, [platform, req.auth!.agencyId]);
    res.json({ items: result.rows });
  } catch (error) { next(error); }
});

// Hotel room inventory overview. Platform operators see all hotels; DMCs see only their own.
// Deliberately read-only: changing inventory or prices requires separate validated workflows.
app.get("/api/backoffice/hotels/:id/rooms", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const hotelId = uuidParam(req, "HOTEL_NOT_FOUND");
    const platform = isPlatformWide(req.auth!.role);
    const hotel = await pool.query(
      `SELECT h.id, h.name, h.location, h.status, h.owner_agency_id
         FROM hotels h
        WHERE h.id = $1 AND ($2::boolean OR h.owner_agency_id = $3)`,
      [hotelId, platform, req.auth!.agencyId]
    );
    if (!hotel.rowCount) return res.status(404).json({ error: "HOTEL_NOT_FOUND" });
    const rooms = await pool.query(
      `SELECT r.id, r.hotel_id, r.name, r.description, r.max_adults, r.max_children, r.active,
              COUNT(DISTINCT rp.id)::integer AS rate_plan_count
         FROM rooms r LEFT JOIN rate_plans rp ON rp.room_id = r.id
        WHERE r.hotel_id = $1
        GROUP BY r.id
        ORDER BY r.name, r.id`, [hotelId]
    );
    res.json({ hotel: hotel.rows[0], items: rooms.rows });
  } catch (error) { next(error); }
});

// Status changes. approve/reject (pending only): Back Office, system admin, master agency (own hotels).
// cancel (draft, pending or approved): Back Office and system admin only. Master agency has no cancel right.
app.patch("/api/backoffice/bookings/:id/status", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    const nextStatus = req.body?.status;
    if (!["approved", "rejected", "cancelled"].includes(nextStatus)) return res.status(400).json({ error: "INVALID_STATUS" });
    if (nextStatus === "cancelled" && !isPlatformWide(req.auth!.role)) return res.status(403).json({ error: "CANCEL_NOT_ALLOWED" });
    const scope = backofficeScope(req);
    const result = await withTransaction(async client => {
      const from = await transition(client, {
        bookingId, to: nextStatus, from: nextStatus === "cancelled" ? ["draft", "pending", "approved"] : ["pending"],
        scopeSql: withParamIndex(scope.sql, 4), scopeParams: scope.params,
        actorId: req.auth!.sub, note: String(req.body?.note || "")
      });
      if (from) return { id: bookingId, status: nextStatus, previousStatus: from };
      const visible = await client.query(`SELECT b.status FROM bookings b WHERE b.id = $1 AND ${withParamIndex(scope.sql, 2)}`, [bookingId, ...scope.params]);
      if (!visible.rowCount) throw httpError(404, "BOOKING_NOT_FOUND");
      throw httpError(409, "INVALID_STATUS_TRANSITION", { status: visible.rows[0].status });
    });
    res.json(result);
  } catch (error) { next(error); }
});

app.patch("/api/backoffice/bookings/:id/note", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    const scope = backofficeScope(req);
    const input = req.body?.note;
    const note = typeof input === "string" ? input.trim() : null;
    const noteError = note === null ? "INVALID_NOTE" : [...note].length > 2000 ? "NOTE_TOO_LONG" : null;
    if (!isPlatformWide(req.auth!.role) || noteError) {
      const visible = await pool.query(
        `SELECT 1 FROM bookings b WHERE b.id = $1 AND ${withParamIndex(scope.sql, 2)}`,
        [bookingId, ...scope.params]);
      if (!visible.rowCount) throw httpError(404, "BOOKING_NOT_FOUND");
      if (!isPlatformWide(req.auth!.role)) throw httpError(403, "FORBIDDEN");
      throw httpError(400, noteError!);
    }

    const ctx = currentContext();
    // A concurrent update can invalidate the previous note in this statement's snapshot.
    // Retry with a fresh snapshot so the audit entry always records the actual previous note.
    for (;;) {
      const { rows: [result] } = await pool.query(
        `WITH previous AS MATERIALIZED (
           SELECT b.operation_note FROM bookings b WHERE b.id = $1
         ), changed AS (
           UPDATE bookings b SET operation_note = $2, updated_at = now()
           FROM previous
           WHERE b.id = $1
             AND b.operation_note IS NOT DISTINCT FROM previous.operation_note
             AND b.operation_note IS DISTINCT FROM $2
           RETURNING b.id, b.agency_id, previous.operation_note AS before_note, b.operation_note
         ), history AS (
           INSERT INTO audit_logs
             (actor_id, agency_id, action, entity_type, entity_id, target_agency_id, before, after, ip, user_agent, request_id)
           SELECT $3, CASE WHEN $4::uuid IS NULL THEN agency_id END, 'booking.note_updated', 'booking', id, $4,
                  jsonb_build_object('operation_note', before_note),
                  jsonb_build_object('operation_note', operation_note), $5, $6, $7
           FROM changed
         )
         SELECT previous.operation_note IS NOT DISTINCT FROM $2 AS unchanged,
                EXISTS (SELECT 1 FROM changed) AS applied
         FROM previous`,
        [bookingId, note, req.auth!.sub, ctx?.supportTenantId ?? null,
          ctx?.ip ?? null, ctx?.userAgent ?? null, ctx?.requestId ?? null]);
      if (!result) throw httpError(404, "BOOKING_NOT_FOUND");
      if (result.applied || result.unchanged) break;
    }
    res.json({ id: bookingId, operation_note: note });
  } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
// S1.11 / S1-113: booking interventions. Takeover, manual price correction, penalty waiver and supplier
// change each need an explicit per-user grant (the operator role alone is not enough). Every accepted use
// is audited with the actor and before/after, and the internal columns (supplier, takeover, waiver) never
// reach a DMC — see visibleBooking().
// ---------------------------------------------------------------------------------------------
const interventionGrants = async (userId: string, db: Pick<typeof pool, "query"> = pool) => {
  const grants: Record<string, boolean> = Object.fromEntries(INTERVENTION_ACTIONS.map(action => [action, false]));
  for (const row of (await db.query(INTERVENTION_SQL, [userId])).rows) grants[row.action] = row.granted;
  return grants;
};

const interventionRightsPath = "/api/operator/users/:id/intervention-rights";

app.get(interventionRightsPath, authenticate, operatorAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const id = uuidParam(req);
    const user = await pool.query("SELECT id FROM users WHERE id = $1 AND role IN ('system_admin', 'back_office')", [id]);
    if (!user.rows.length) throw httpError(404, "NOT_FOUND");
    res.json(await interventionGrants(id));
  } catch (error) { next(error); }
});

app.put(interventionRightsPath, authenticate, operatorAdmin, async (req: AuthedRequest, res, next) => {
  try {
    const id = uuidParam(req);
    const body = req.body ?? {};
    if (Object.keys(body).length !== INTERVENTION_ACTIONS.length ||
        INTERVENTION_ACTIONS.some(action => typeof body[action] !== "boolean"))
      throw httpError(400, "INVALID_INTERVENTION_RIGHTS");
    const after = Object.fromEntries(INTERVENTION_ACTIONS.map(action => [action, body[action]]));
    const context = currentContext();
    // Retry conflicting edits so each audit entry reflects the permissions immediately before its update.
    for (let attempt = 0; ; attempt++) {
      try {
        await withTransaction(async client => {
          await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
          const result = await client.query(
            `WITH target AS (
               SELECT id FROM users WHERE id = $1 AND role IN ('system_admin', 'back_office')
             ), requested AS (
               SELECT target.id, rights.key AS action, rights.value::boolean AS granted,
                      COALESCE(previous.granted, false) AS was_granted
               FROM target
               CROSS JOIN jsonb_each_text($2::jsonb) AS rights
               LEFT JOIN user_intervention_permissions previous
                 ON previous.user_id = target.id AND previous.action = rights.key
             ), changed AS (
               INSERT INTO user_intervention_permissions (user_id, action, granted)
               SELECT id, action, granted FROM requested WHERE granted <> was_granted ORDER BY action
               ON CONFLICT (user_id, action) DO UPDATE SET granted = EXCLUDED.granted, granted_at = now()
               RETURNING action
             ), logged AS (
               INSERT INTO audit_logs (
                 actor_id, action, entity_type, entity_id, target_agency_id, before, after, ip, user_agent, request_id
               )
               SELECT $3, 'user.intervention_rights_updated', 'user', target.id, $4,
                      (SELECT jsonb_object_agg(action, was_granted) FROM requested),
                      $2::jsonb, $5, $6, $7
               FROM target WHERE EXISTS (SELECT 1 FROM changed)
             )
             SELECT id FROM target`,
            [id, after, req.auth!.sub, context?.supportTenantId ?? null, context?.ip ?? null,
              context?.userAgent ?? null, context?.requestId ?? null]);
          if (!result.rows.length) throw httpError(404, "NOT_FOUND");
        });
        break;
      } catch (error) {
        if ((error as { code?: string }).code !== "40001" || attempt >= 2) throw error;
      }
    }
    res.json(after);
  } catch (error) { next(error); }
});

const MONEY_RE = /^\d{1,12}(?:\.\d{1,2})?$/;

/** An intervention amount is a decimal string in whole currency units with at most two decimals. It is
 *  parsed exactly by parseMinor (integer minor units) and stored as the canonical two-decimal text — never
 *  through Number()/toFixed(), which would silently accept 175.555 or lose a cent. */
const moneyMinor = (value: unknown): { minor: number; text: string } => {
  const raw = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  if (!MONEY_RE.test(raw)) throw httpError(400, "INVALID_AMOUNT");
  return { minor: parseMinor(raw, 2), text: normalizeDecimal(raw, 2, 2) };
};

app.post("/api/backoffice/bookings/:id/interventions", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    const action = String(req.body?.action || "");
    if (!isInterventionAction(action)) return res.status(400).json({ error: "INVALID_INTERVENTION_ACTION" });
    const scope = backofficeScope(req);
    const result = await withTransaction(async client => {
      const current = (await client.query(
        `SELECT b.agency_id, b.status, b.total::text AS total, b.supplier_agency_id, b.taken_over_by, b.penalty_waived_by
           FROM bookings b WHERE b.id = $1 AND ${withParamIndex(scope.sql, 2)}`, [bookingId, ...scope.params])).rows[0];
      if (!current) throw httpError(404, "BOOKING_NOT_FOUND");
      const actorId = req.auth!.sub;
      if (!canIntervene({ role: req.auth!.role, action, grants: await interventionGrants(actorId, client) }))
        throw httpError(403, "INTERVENTION_PERMISSION_REQUIRED", { action });
      // The audit row always names the changed column and the value that was really there before,
      // including when that value is null — an empty `before` would hide the previous holder.
      const write = async (before: Record<string, unknown>, after: Record<string, unknown>, auditAction: string) => {
        await audit(client, actorId, current.agency_id, auditAction, "booking", bookingId,
          { targetAgencyId: current.agency_id, before, after });
      };
      if (action === "takeover") {
        await client.query("UPDATE bookings SET taken_over_by = $2, updated_at = now() WHERE id = $1", [bookingId, actorId]);
        await write({ taken_over_by: current.taken_over_by }, { taken_over_by: actorId }, "booking.taken_over");
      } else if (action === "penalty_waiver") {
        await client.query("UPDATE bookings SET penalty_waived_by = $2, updated_at = now() WHERE id = $1", [bookingId, actorId]);
        await write({ penalty_waived_by: current.penalty_waived_by }, { penalty_waived_by: actorId }, "booking.penalty_waived");
      } else if (action === "price_correction") {
        const total = moneyMinor(req.body?.total);
        await client.query("UPDATE bookings SET total = $2::numeric, updated_at = now() WHERE id = $1", [bookingId, total.text]);
        await write({ total: current.total }, { total: total.text }, "booking.price_corrected");
      } else {
        const supplierAgencyId = String(req.body?.supplierAgencyId || "");
        if (!UUID_RE.test(supplierAgencyId)) throw httpError(400, "INVALID_SUPPLIER_AGENCY");
        const supplier = (await client.query("SELECT id FROM agencies WHERE id = $1 AND type = 'master' AND active", [supplierAgencyId])).rows[0];
        if (!supplier) throw httpError(400, "INVALID_SUPPLIER_AGENCY");
        await client.query("UPDATE bookings SET supplier_agency_id = $2, updated_at = now() WHERE id = $1", [bookingId, supplierAgencyId]);
        await write({ supplier_agency_id: current.supplier_agency_id }, { supplier_agency_id: supplierAgencyId }, "booking.supplier_changed");
      }
      return { id: bookingId, action };
    });
    res.json(result);
  } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
// PDF voucher: only for approved bookings. Sub-agency: own bookings; Back Office / system admin:
// platform-wide; master agency: own hotels. Every generation is logged with the PDF hash.
// ---------------------------------------------------------------------------------------------
async function sendVoucher(req: AuthedRequest, res: Response, scopeSql: string, scopeParams: unknown[]) {
  const bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
  const b = await bookingDetail(bookingId, scopeSql, scopeParams);
  if (!b) throw httpError(404, "BOOKING_NOT_FOUND");
  if (b.status !== "approved") throw httpError(409, "VOUCHER_REQUIRES_APPROVED_BOOKING", { status: b.status });
  const pdf = await renderVoucher({
    bookingNo: b.booking_no, status: b.status, hotelName: b.hotel_name, hotelLocation: b.hotel_location,
    checkIn: b.check_in, checkOut: b.check_out, nights: nightsBetween(b.check_in, b.check_out).length,
    roomName: b.room_name, board: b.board_name, rooms: b.room_count, roomOccupancies: b.room_occupancies,
    cancellationPolicy: b.cancellation_policy, paymentTerms: b.payment_terms,
    guestName: `${b.guest_first_name} ${b.guest_last_name}`, adults: b.adults, children: b.children, childAges: b.child_ages,
    nationality: b.guest_nationality, operationNote: b.operation_note, agencyName: (await visibleBooking(b, req)).agency_name,
    clientReference: b.client_reference, customerReference: b.customer_ref,
    issuedAt: new Date(), docLang: b.document_language,
    eventSupplementTotalMinor: b.priceSnapshot?.event_supplement_total != null
      ? parseMinor(String(b.priceSnapshot.event_supplement_total), Number(b.priceSnapshot?.contract_minor_units ?? 2))
      : null,
    eventSupplements: b.priceSnapshot?.event_supplements ?? null,
    minorUnits: Number(b.priceSnapshot?.contract_minor_units ?? 2)
  });
  const sha256 = createHash("sha256").update(pdf).digest("hex");
  await withTransaction(async client => {
    await client.query("INSERT INTO vouchers(booking_id, sha256, generated_by) VALUES ($1,$2,$3)", [bookingId, sha256, req.auth!.sub]);
    await audit(client, req.auth!.sub, b.agency_id, "voucher.generated", "booking", bookingId);
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="BED4BOOK-${b.booking_no}.pdf"`);
  res.setHeader("X-Voucher-SHA256", sha256);
  res.send(pdf);
}

app.get("/api/agency/bookings/:id/voucher", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try { await sendVoucher(req, res, "b.agency_id = $2", [req.auth!.agencyId]); } catch (error) { next(error); }
});

app.get("/api/backoffice/bookings/:id/voucher", ...backoffice, async (req: AuthedRequest, res, next) => {
  try { const scope = backofficeScope(req); await sendVoucher(req, res, withParamIndex(scope.sql, 2), scope.params); }
  catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
// Proforma (not a tax invoice): for pending and approved bookings only, generated from the immutable price
// snapshot. The first request issues version 1 with a per-year sequential number (PF-YYYY-000001); later
// requests return the stored document unchanged. Back Office / system admin may reissue a new version (new
// number, linked to the previous one). Same access scope as vouchers.
// ---------------------------------------------------------------------------------------------
const PROFORMA_STATUSES = new Set(["pending", "approved"]);

async function issueProforma(bookingId: string, actorId: string, scopeSql: string, scopeParams: unknown[], reason: string | null, role?: string, agencyId?: string | null) {
  const b = await bookingDetail(bookingId, scopeSql, scopeParams);
  if (!b) throw httpError(404, "BOOKING_NOT_FOUND");
  // A cancelled or rejected booking gets no proforma, not even a previously issued one (its history stays
  // listed for Back Office via /proformas).
  if (!PROFORMA_STATUSES.has(b.status)) throw httpError(409, "PROFORMA_REQUIRES_PENDING_OR_APPROVED_BOOKING", { status: b.status });
  const latest = (await pool.query("SELECT id, number, version, pdf, sha256 FROM proformas WHERE booking_id = $1 ORDER BY version DESC LIMIT 1", [bookingId])).rows[0];
  if (latest && reason === null) return { pdf: latest.pdf as Buffer, sha256: latest.sha256 as string, number: latest.number as string, created: false };
  const snap = (await pool.query(
    `SELECT contract_code, seller_legal_name, contract_currency, contract_minor_units, total::text AS total, eur_per_unit::text AS eur_per_unit, fx_source, fx_valid_at,
            payment_currency, payment_amount::text AS payment_amount, payment_eur_per_unit::text AS payment_eur_per_unit
       FROM booking_price_snapshots WHERE booking_id = $1`, [bookingId])).rows[0];
  if (!snap) throw httpError(409, "PROFORMA_REQUIRES_PRICE_SNAPSHOT");
  const contractCurrency = String(snap.contract_currency).trim(), paymentCurrency = String(snap.payment_currency).trim();
  try {
    return await withTransaction(async client => {
      const settings = (await client.query("SELECT legal_name,address,tax_office,tax_number,phone,email FROM platform_settings WHERE id=1")).rows[0];
      // J24/GL4 (PRODUCTION_READINESS §7): a legally incomplete proforma must never be issued. The issuer is the
      // platform_settings row, with PROFORMA_ISSUER_* env values as the bootstrap fallback. Checked before the
      // counter upsert so a blocked attempt does not consume a number.
      const { identity: issuer, missing } = resolveIssuerIdentity(settings);
      if (missing.length) throw httpError(409, "PROFORMA_ISSUER_INCOMPLETE", { missing });
      const platformSeller = issuer.legal_name!;
      const year = new Date().getUTCFullYear();
      // Atomic per-year counter: one conditional upsert, no explicit lock; concurrent issues get distinct numbers.
      const seq = (await client.query(
        `INSERT INTO proforma_counters(year, last_seq) VALUES ($1, 1)
         ON CONFLICT (year) DO UPDATE SET last_seq = proforma_counters.last_seq + 1 RETURNING last_seq`, [year])).rows[0].last_seq as number;
      const number = `PF-${year}-${String(seq).padStart(6, "0")}`, version = latest ? latest.version + 1 : 1, issuedAt = new Date();
      const pdf = await renderProforma({
        number, version, supersedesNumber: latest?.number ?? null, issuedAt, sellerLegalName: platformSeller,
        sellerAddress: issuer.address ?? undefined, sellerTaxOffice: issuer.tax_office ?? undefined, sellerTaxNumber: issuer.tax_number ?? undefined,
        sellerPhone: issuer.phone ?? undefined, sellerEmail: issuer.email ?? undefined,
        bookingNo: b.booking_no, bookingStatus: b.status, agencyName: role === "master_agency" && (await pool.query("SELECT parent_agency_id FROM agencies WHERE id=$1", [b.agency_id])).rows[0]?.parent_agency_id !== agencyId ? "BED4BOOK" : b.agency_name, hotelName: b.hotel_name, hotelLocation: b.hotel_location,
        checkIn: b.check_in, checkOut: b.check_out, nights: nightsBetween(b.check_in, b.check_out).length,
        roomName: b.room_name, board: b.board_name, rooms: b.room_count, roomOccupancies: b.room_occupancies,
        cancellationPolicy: b.cancellation_policy, paymentTerms: b.payment_terms,
        guests: b.guests.map((g: any) => ({ name: `${g.first_name} ${g.last_name}`, type: g.type, age: g.age, nationality: String(g.nationality).trim() })),
        contractCode: snap.contract_code, contractCurrency, contractAmount: snap.total, paymentCurrency, paymentAmount: snap.payment_amount,
        fx: paymentCurrency === contractCurrency ? null : { contractEurPerUnit: snap.eur_per_unit, paymentEurPerUnit: snap.payment_eur_per_unit,
                                                          source: snap.fx_source, validAt: snap.fx_valid_at ? new Date(snap.fx_valid_at).toISOString() : null },
        docLang: b.document_language,
        eventSupplementTotalMinor: snap.event_supplement_total != null
          ? parseMinor(String(snap.event_supplement_total), Number(snap.contract_minor_units ?? 2))
          : null,
        eventSupplements: snap.event_supplements ?? null,
        minorUnits: Number(snap.contract_minor_units ?? 2)
      });
      const sha256 = createHash("sha256").update(pdf).digest("hex");
      const id = randomUUID();
      await client.query(
        `INSERT INTO proformas(id, booking_id, number, year, seq, version, supersedes, reason, booking_status, payment_currency, payment_amount,
                               contract_currency, contract_amount, seller_legal_name, issued_by, issued_at, pdf, sha256, seller_settings)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb)`,
        [id, bookingId, number, year, seq, version, latest?.id ?? null, reason ?? "", b.status, paymentCurrency, snap.payment_amount,
         contractCurrency, snap.total, platformSeller, actorId, issuedAt.toISOString(), pdf, sha256, JSON.stringify({legal_name:platformSeller,address:issuer.address,tax_office:issuer.tax_office,tax_number:issuer.tax_number,phone:issuer.phone,email:issuer.email})]);
      await audit(client, actorId, b.agency_id, version === 1 ? "proforma.issued" : "proforma.reissued", "booking", bookingId,
        { targetAgencyId: b.agency_id, after: { number, version, supersedes: latest?.number ?? null, reason, paymentCurrency, paymentAmount: snap.payment_amount, sha256 } });
      return { pdf, sha256, number, created: true };
    });
  } catch (error: any) {
    // Two first requests for the same booking at once: the loser of the (booking_id, version) race returns the winner's document.
    if (error?.code === "23505" && reason === null) {
      const row = (await pool.query("SELECT number, pdf, sha256 FROM proformas WHERE booking_id = $1 ORDER BY version DESC LIMIT 1", [bookingId])).rows[0];
      if (row) return { pdf: row.pdf as Buffer, sha256: row.sha256 as string, number: row.number as string, created: false };
    }
    throw error;
  }
}

function sendProforma(res: Response, p: { pdf: Buffer; sha256: string; number: string; created: boolean }) {
  res.status(p.created ? 201 : 200);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="BED4BOOK-${p.number}.pdf"`);
  res.setHeader("X-Proforma-Number", p.number);
  res.setHeader("X-Proforma-SHA256", p.sha256);
  res.send(p.pdf);
}

app.get("/api/agency/bookings/:id/proforma", authenticate, roles("sub_agency"), requireAgency, async (req: AuthedRequest, res, next) => {
  try { sendProforma(res, await issueProforma(uuidParam(req, "BOOKING_NOT_FOUND"), req.auth!.sub, "b.agency_id = $2", [req.auth!.agencyId], null)); }
  catch (error) { next(error); }
});

app.get("/api/backoffice/bookings/:id/proforma", ...backoffice, async (req: AuthedRequest, res, next) => {
  try { const scope = backofficeScope(req); sendProforma(res, await issueProforma(uuidParam(req, "BOOKING_NOT_FOUND"), req.auth!.sub, withParamIndex(scope.sql, 2), scope.params, null, req.auth!.role, req.auth!.agencyId)); }
  catch (error) { next(error); }
});

app.post("/api/backoffice/bookings/:id/proforma/reissue", authenticate, roles("system_admin", "back_office"), async (req: AuthedRequest, res, next) => {
  try {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason || reason.length > 500) return res.status(400).json({ error: "REASON_REQUIRED" });
    sendProforma(res, await issueProforma(uuidParam(req, "BOOKING_NOT_FOUND"), req.auth!.sub, "true", [], reason));
  } catch (error) { next(error); }
});

app.get("/api/backoffice/bookings/:id/proformas", ...backoffice, async (req: AuthedRequest, res, next) => {
  try {
    const scope = backofficeScope(req), bookingId = uuidParam(req, "BOOKING_NOT_FOUND");
    if (!(await bookingDetail(bookingId, withParamIndex(scope.sql, 2), scope.params))) return res.status(404).json({ error: "BOOKING_NOT_FOUND" });
    const items = (await pool.query(
      `SELECT number, version, reason, booking_status, payment_currency, payment_amount::text AS payment_amount, contract_currency,
              contract_amount::text AS contract_amount, seller_legal_name, issued_by, issued_at, sha256
         FROM proformas WHERE booking_id = $1 ORDER BY version`, [bookingId])).rows;
    res.json({ items: req.auth!.role === "master_agency" ? items.map(({ seller_legal_name, ...safe }: any) => safe) : items });
  } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------------------------
app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "INVALID_JSON" });
  const pgClient: Record<string, number> = { "22P02": 400, "22007": 400, "22008": 400, "23503": 400, "23505": 409, "23514": 409 };
  const status = Number(error?.status) || pgClient[error?.code] || 500;
  if (status >= 500) console.error("BED4BOOK API error", error);
  const message = error?.status ? error.message : status >= 500 ? "INTERNAL_SERVER_ERROR" : "INVALID_REQUEST";
  res.status(status).json({ error: message, ...(error?.extra || {}) });
});

const port = Number(process.env.PORT || 3000);

if (require.main === module) {
  if (!process.env.DATABASE_URL || sessionSecret().length < 32) throw new Error("DATABASE_URL and SESSION_SECRET (32+ chars) are required.");
  // A failed admin bootstrap must never keep the API down: log the reason (never the password) and start anyway.
  bootstrapAdmin().catch((error: any) => {
    console.error(`Yönetici başlangıç adımı başarısız: ${error?.message || "bilinmeyen hata"}`);
  }).finally(() => {
    app.listen(port, () => console.log(`BED4BOOK API listening on :${port}`));
    startMailWorker();
    startOwnerDigestWorker();
    startAiWorker();
    startReminderWorker(pool);
    startCrmReminderWorker(pool);
    startHotelbedsTestBookingWorker();
    startCrmStallWorker(pool);
    startCrmCaseWorker(pool);
  });
}
export default app;
