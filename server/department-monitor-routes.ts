// Department monitors (DMC appendix rule 13): tile counts, each opening its filtered list (S1-199).
// Counts reuse the exact scope and filters of the list endpoints, so a count always equals the list length.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, httpError, isPlatformWide } from "./http";
import { h } from "./admin-routes";
import { backoffice, backofficeScope, withParamIndex } from "./backoffice-scope";
import { countBalances, scopeOf } from "./finance-routes";

export const departmentMonitorRouter = Router();

const BOOKING_LIST_LIMIT = 500;
const CONTRACT_EXPIRY_DAYS = 30;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

type BookingCountFilter = { status?: string | null; created?: string | null; checkIn?: string | null; checkOut?: string | null };

async function countBookings(req: AuthedRequest, f: BookingCountFilter) {
  const scope = backofficeScope(req);
  const params: unknown[] = [...scope.params];
  const where = [withParamIndex(scope.sql, 1)];
  const add = (sql: (i: string) => string, value: unknown) => { params.push(value); where.push(sql(`$${params.length}`)); };
  if (f.status) add(i => `b.status = ${i}`, f.status);
  if (f.created) add(i => `b.created_at >= ${i}::date AND b.created_at < ${i}::date + 1`, f.created);
  if (f.checkIn) add(i => `b.check_in = ${i}::date`, f.checkIn);
  if (f.checkOut) add(i => `b.check_out = ${i}::date`, f.checkOut);
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM (SELECT 1 FROM bookings b WHERE ${where.join(" AND ")} LIMIT ${BOOKING_LIST_LIMIT}) q`, params);
  return result.rows[0].n as number;
}

function bookSuffix(req: AuthedRequest): string {
  const book = typeof req.query.book === "string" ? req.query.book : "";
  return book ? `&book=${encodeURIComponent(book)}` : "";
}

/** Commercial contracts are hotel data: platform operators see all hotels, a DMC only its own. */
function hotelScope(req: AuthedRequest) {
  const platform = isPlatformWide(req.auth!.role);
  return { sql: platform ? "true" : "h.owner_agency_id = $1", params: platform ? [] as unknown[] : [req.auth!.agencyId] as unknown[] };
}

function expiringDays(raw: unknown): number {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!/^\d{1,3}$/.test(value) || Number(value) < 1 || Number(value) > 365) throw httpError(400, "INVALID_FILTER");
  return Number(value);
}

async function countContracts(req: AuthedRequest, days: number) {
  const scope = hotelScope(req);
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM hotel_contracts c JOIN hotels h ON h.id = c.hotel_id
      WHERE ${scope.sql} AND c.valid_to BETWEEN current_date AND current_date + $${scope.params.length + 1}::int`,
    [...scope.params, days]);
  return result.rows[0].n as number;
}

departmentMonitorRouter.get("/api/backoffice/departments/commercial/dmcs", ...backoffice, h(async (req, res) => {
  if (!isPlatformWide(req.auth!.role)) throw httpError(403, "FORBIDDEN");
  const open = req.query.open === undefined ? null : String(req.query.open);
  if (open !== null && open !== "0" && open !== "1") throw httpError(400, "INVALID_FILTER");
  const result = await pool.query(
    `SELECT a.id AS agency_id, a.name, o.admin_email, o.subdomain, o.documents_approved, o.admin_approved, o.created_at
       FROM dmc_onboarding o JOIN agencies a ON a.id = o.agency_id
      WHERE $1::text IS NULL OR o.panel_open = ($1 = '1')
      ORDER BY o.created_at DESC LIMIT 500`, [open]);
  res.json({ items: result.rows });
}));

departmentMonitorRouter.get("/api/backoffice/departments/commercial/contracts", ...backoffice, h(async (req, res) => {
  const days = expiringDays(req.query.expiring);
  const scope = hotelScope(req);
  const result = await pool.query(
    `SELECT c.id, c.hotel_id, h.name AS hotel_name, c.code, c.name, c.currency, c.valid_to::text, c.status
       FROM hotel_contracts c JOIN hotels h ON h.id = c.hotel_id
      WHERE ${scope.sql} AND c.valid_to BETWEEN current_date AND current_date + $${scope.params.length + 1}::int
      ORDER BY c.valid_to, h.name, c.code LIMIT 500`, [...scope.params, days]);
  res.json({ items: result.rows });
}));

departmentMonitorRouter.get("/api/backoffice/departments/:department/monitor", ...backoffice, h(async (req, res) => {
  const department = String(req.params.department), t = today();
  if (department === "reservations") {
    return res.json({ department, items: [
      { key: "today", count: await countBookings(req, { created: t }), list: `/api/backoffice/bookings?created=${t}` },
      { key: "pending", count: await countBookings(req, { status: "pending" }), list: "/api/backoffice/bookings?status=pending" },
      { key: "awaiting_credit_approval", count: await countBookings(req, { status: "awaiting_credit_approval" }), list: "/api/backoffice/bookings?status=awaiting_credit_approval" }
    ] });
  }
  if (department === "finance") {
    const scope = await scopeOf(req), suffix = bookSuffix(req);
    return res.json({ department, items: [
      { key: "open_balance_parties", count: await countBalances(scope, { open: true }), list: `/api/finance/balances?open=1${suffix}` },
      { key: "overdue", count: await countBalances(scope, { overdue: true }), list: `/api/finance/balances?overdue=1${suffix}` }
    ] });
  }
  if (department === "operations") {
    return res.json({ department, items: [
      { key: "arrivals_today", count: await countBookings(req, { status: "approved", checkIn: t }),
        list: `/api/backoffice/bookings?status=approved&from=${t}&to=${t}` },
      { key: "departures_today", count: await countBookings(req, { status: "approved", checkOut: t }),
        list: `/api/backoffice/bookings?status=approved&check_out=${t}` }
    ] });
  }
  if (department === "commercial") {
    // dmc_onboarding_open is operator-only: a DMC never sees how many panels wait at the platform.
    const items: { key: string; count: number; list: string }[] = isPlatformWide(req.auth!.role)
      ? [{ key: "dmc_onboarding_open", count: (await pool.query("SELECT count(*)::int AS n FROM dmc_onboarding WHERE NOT panel_open")).rows[0].n as number,
           list: "/api/backoffice/departments/commercial/dmcs?open=0" }]
      : [];
    items.push({ key: "contracts_expiring_30d", count: await countContracts(req, CONTRACT_EXPIRY_DAYS),
      list: `/api/backoffice/departments/commercial/contracts?expiring=${CONTRACT_EXPIRY_DAYS}` });
    return res.json({ department, items });
  }
  throw httpError(404, "NOT_FOUND");
}));
