// Department monitors (DMC appendix rule 13): tile counts, each opening its filtered list (S1-199).
// Counts reuse the exact scope and filters of the list endpoints, so a count always equals the list length.
import { Router } from "express";
import { pool } from "./db";
import { AuthedRequest, httpError } from "./http";
import { h } from "./admin-routes";
import { backoffice, backofficeScope, withParamIndex } from "./backoffice-scope";
import { countBalances, scopeOf } from "./finance-routes";

export const departmentMonitorRouter = Router();

const BOOKING_LIST_LIMIT = 500;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function countBookings(req: AuthedRequest, status: string | null, created: string | null) {
  const scope = backofficeScope(req);
  const params: unknown[] = [...scope.params];
  const where = [withParamIndex(scope.sql, 1)];
  if (status) { params.push(status); where.push(`b.status = $${params.length}`); }
  if (created) { params.push(created); where.push(`b.created_at >= $${params.length}::date AND b.created_at < $${params.length}::date + 1`); }
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM (SELECT 1 FROM bookings b WHERE ${where.join(" AND ")} LIMIT ${BOOKING_LIST_LIMIT}) q`, params);
  return result.rows[0].n as number;
}

function bookSuffix(req: AuthedRequest): string {
  const book = typeof req.query.book === "string" ? req.query.book : "";
  return book ? `&book=${encodeURIComponent(book)}` : "";
}

departmentMonitorRouter.get("/api/backoffice/departments/:department/monitor", ...backoffice, h(async (req, res) => {
  const department = String(req.params.department), t = today();
  if (department === "reservations") {
    return res.json({ department, items: [
      { key: "today", count: await countBookings(req, null, t), list: `/api/backoffice/bookings?created=${t}` },
      { key: "pending", count: await countBookings(req, "pending", null), list: "/api/backoffice/bookings?status=pending" },
      { key: "awaiting_credit_approval", count: await countBookings(req, "awaiting_credit_approval", null), list: "/api/backoffice/bookings?status=awaiting_credit_approval" }
    ] });
  }
  if (department === "finance") {
    const scope = await scopeOf(req), suffix = bookSuffix(req);
    return res.json({ department, items: [
      { key: "open_balance_parties", count: await countBalances(scope, { open: true }), list: `/api/finance/balances?open=1${suffix}` },
      { key: "overdue", count: await countBalances(scope, { overdue: true }), list: `/api/finance/balances?overdue=1${suffix}` }
    ] });
  }
  throw httpError(404, "NOT_FOUND");
}));
