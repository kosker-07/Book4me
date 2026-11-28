// DASH-1 (S1.11, S1-111, S1-114): one role-scoped summary for the dashboard.
// Every figure comes from data that already exists. A block a role may not see is ABSENT from the payload,
// not zero. Money stays per currency; the EUR figure uses the rate frozen in each booking's price snapshot.
// Scope is the sales-report scope (platform sees all, a DMC sees its own hotels as seller and its own
// sub-agencies as buyer, a sub-agency sees its own bookings), so a foreign tenant is never counted and a
// buyer from another DMC stays hidden as "Marketplace" (S1-070).
import { Router } from "express";
import { pool } from "./db";
import { authenticate, AuthedRequest, httpError, isPlatformWide } from "./http";
import { h } from "./admin-routes";
import { isCalendarDate } from "./validation";
import { Filters, previousPeriod, salesRows, totals } from "./report-routes";
import { listAiCosts } from "./ai/cost";

export const dashboardRouter = Router();

const ROLES = ["system_admin", "back_office", "master_agency", "sub_agency"];
const OPEN_STATUSES = ["pending", "approved", "awaiting_credit_approval"];
/** Every booking status except cancelled and rejected: the set the work counts and their drill-downs use. */
const COUNTED_STATUSES = ["draft", ...OPEN_STATUSES];
const COUNTED_STATUS_QUERY = `status=${COUNTED_STATUSES.join(",")}`;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (days: number) => iso(new Date(Date.now() + days * 86400000));
// `cents`/`money` are for EUR figures only (2 decimals). Other currencies keep their own minor units
// and are summed in SQL, as /api/finance/balances does.
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const money = (c: number) => (c / 100).toFixed(2);
/** A cancelled or rejected booking is not a sale: it never counts in a sales roll-up. */
const counted = (rows: any[]) => rows.filter(r => r.status !== "cancelled" && r.status !== "rejected");

/** The booking scope of one caller, as a SQL predicate over b (bookings), h (hotels) and a (buyers). */
function scope(role: string, agencyId: string | null, first = 1): { sql: string; params: unknown[] } {
  if (isPlatformWide(role as any)) return { sql: "TRUE", params: [] };
  const n = "$" + first;
  if (role === "sub_agency") return { sql: `b.agency_id = ${n}`, params: [agencyId] };
  return {
    sql: `(h.owner_agency_id = ${n} OR a.parent_agency_id = ${n})
          AND (h.owner_agency_id <> ${n} OR b.status <> 'awaiting_credit_approval' OR a.parent_agency_id = ${n})`,
    params: [agencyId],
  };
}

function period(q: Record<string, unknown>) {
  const from = typeof q.from === "string" ? q.from : "", to = typeof q.to === "string" ? q.to : "";
  if (!isCalendarDate(from) || !isCalendarDate(to) || to < from) throw httpError(400, "INVALID_PERIOD");
  return { from, to };
}

/** Work and arrivals use the live clock (a booking pending next month still needs action). */
async function workAndArrivals(req: AuthedRequest, today: string) {
  const s = scope(req.auth!.role, req.auth!.agencyId ?? null, 3);
  const r = (await pool.query(
    `SELECT
       count(DISTINCT b.id) FILTER (WHERE b.status = 'pending')::int AS pending_approval,
       count(DISTINCT b.id) FILTER (WHERE b.status = 'awaiting_credit_approval')::int AS credit_approval,
       count(DISTINCT b.id) FILTER (WHERE b.status = ANY($1::text[]) AND b.check_in BETWEEN $2::date AND $2::date + 2)::int AS payment_due_soon,
       count(DISTINCT b.id) FILTER (WHERE btrim(COALESCE(b.guest_first_name, '')) = '' OR btrim(COALESCE(b.guest_last_name, '')) = '')::int AS missing_guest,
       count(DISTINCT b.id) FILTER (WHERE sb.state = 'SUPPLIER_UNKNOWN')::int AS supplier_unknown,
       count(DISTINCT b.id) FILTER (WHERE b.check_in = $2::date)::int AS arrivals_today,
       count(DISTINCT b.id) FILTER (WHERE b.check_in = $2::date + 1)::int AS arrivals_tomorrow,
       count(DISTINCT b.id) FILTER (WHERE b.check_in BETWEEN $2::date + 2 AND $2::date + 7)::int AS arrivals_next7
     FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
     LEFT JOIN supplier_bookings sb ON sb.booking_id = b.id
     WHERE b.status = ANY($${3 + s.params.length}::text[]) AND (${s.sql})`,
    [OPEN_STATUSES, today, ...s.params, COUNTED_STATUSES])).rows[0];
  // Each count opens the list it counted. A sub-agency cannot read /api/reports/sales, so it gets no link
  // rather than a dead one. `pending_approval` and `credit_approval` have no date bound, like their counts.
  const drill = (query: string) => req.auth!.role === "sub_agency" ? null : `/api/reports/sales?${query}`;
  const work = [
    { code: "pending_approval", count: r.pending_approval, filter: drill("status=pending") },
    { code: "credit_approval", count: r.credit_approval, filter: drill("status=awaiting_credit_approval") },
    { code: "payment_due_soon", count: r.payment_due_soon,
      filter: drill(`from=${today}&to=${shift(2)}&status=${OPEN_STATUSES.join(",")}`) },
    { code: "missing_guest", count: r.missing_guest, filter: drill(`missingGuest=1&${COUNTED_STATUS_QUERY}`) },
    { code: "supplier_unknown", count: r.supplier_unknown, filter: drill(`supplierState=SUPPLIER_UNKNOWN&${COUNTED_STATUS_QUERY}`) },
  ];
  return { work, arrivals: { today: r.arrivals_today, tomorrow: r.arrivals_tomorrow, next7Days: r.arrivals_next7 } };
}

/** A sub-agency sees its own bookings only — the sales report scope does not cover them, so one lean query. */
async function ownRows(agencyId: string, f: { from: string; to: string }) {
  return (await pool.query(
    `SELECT b.status, b.currency, b.total::text AS total, h.name AS hotel_name,
            round(s.total * s.eur_per_unit, 2)::text AS total_eur
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id
       LEFT JOIN booking_price_snapshots s ON s.booking_id = b.id
      WHERE b.agency_id = $1 AND b.check_in >= $2::date AND b.check_in <= $3::date`,
    [agencyId, f.from, f.to])).rows;
}

/** Per-currency sales totals, summed in SQL with each currency's own minor units (JPY 0, KWD 3). */
async function currencyTotals(req: AuthedRequest, f: { from: string; to: string }) {
  const s = scope(req.auth!.role, req.auth!.agencyId ?? null, 3);
  const rows = (await pool.query(
    `SELECT trim(b.currency) AS currency, count(*)::int AS bookings,
            round(sum(b.total), COALESCE(cur.minor_units, 2))::text AS total
       FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies a ON a.id = b.agency_id
       LEFT JOIN currencies cur ON cur.code = b.currency
      WHERE b.check_in >= $1::date AND b.check_in <= $2::date
        AND b.status NOT IN ('cancelled', 'rejected') AND (${s.sql})
      GROUP BY b.currency, cur.minor_units ORDER BY 1`,
    [f.from, f.to, ...s.params])).rows;
  return rows.map(r => ({ currency: r.currency as string, bookings: r.bookings as number, total: r.total as string }));
}

function topHotels(rows: any[]) {
  const map = new Map<string, { name: string; bookings: number; cents: number }>();
  for (const r of rows) {
    const name = String(r.hotel_name);
    const row = map.get(name) ?? { name, bookings: 0, cents: 0 };
    row.bookings += 1;
    row.cents += cents(r.total_eur);
    map.set(name, row);
  }
  return [...map.values()].sort((a, b) => b.bookings - a.bookings || b.cents - a.cents || a.name.localeCompare(b.name))
    .slice(0, 5).map(x => ({ name: x.name, bookings: x.bookings, totalEur: money(x.cents) }));
}

/** Top buyers that are the caller's own child agencies. Names outside that scope are never read. */
async function topChildAgencies(role: string, agencyId: string | null, rows: any[]) {
  if (!isPlatformWide(role as any) && role !== "master_agency") return undefined;
  const children = (isPlatformWide(role as any)
    ? await pool.query("SELECT name FROM agencies WHERE parent_agency_id IS NOT NULL")
    : await pool.query("SELECT name FROM agencies WHERE parent_agency_id = $1", [agencyId])).rows;
  const items = children.map(c => {
    const own = rows.filter(r => r.buyer === c.name);
    return { name: c.name as string, bookings: own.length, totalEur: money(own.reduce((s, r) => s + cents(r.total_eur), 0)) };
  }).filter(x => x.bookings > 0).sort((a, b) => cents(b.totalEur) - cents(a.totalEur) || a.name.localeCompare(b.name));
  return items.slice(0, 5);
}

const creditView = (r: any) => {
  const limit = r.limit_eur === null || r.limit_eur === undefined ? null : cents(r.limit_eur);
  const used = cents(r.used_eur);
  return {
    name: r.name,
    limitEur: limit === null ? null : money(limit),
    usedEur: money(used),
    availableEur: limit === null ? null : money(Math.max(0, limit - used)),
    overLimit: limit !== null && used > limit,
  };
};

// Exposure is the credit rule the booking flow already uses: open bookings priced at the frozen
// payment amount and payment EUR rate (server/app.ts creditExceeded), so both views agree.
// A DMC's own view counts its own bookings; the operator list counts a DMC together with its sub-agencies,
// because the DMC carries their exposure.
const exposure = (withChildren: boolean) => `COALESCE((SELECT sum(round(s.payment_amount * s.payment_eur_per_unit, 2))
                 FROM bookings b LEFT JOIN booking_price_snapshots s ON s.booking_id = b.id
                WHERE b.status = ANY(ARRAY['pending','approved','awaiting_credit_approval'])
                  AND (b.agency_id = a.id${withChildren ? " OR b.agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = a.id)" : ""})), 0)`;

async function creditBlock(req: AuthedRequest) {
  const role = req.auth!.role, agencyId = req.auth!.agencyId ?? null;
  if (isPlatformWide(role as any)) {
    const rows = (await pool.query(
      `SELECT a.name, a.credit_limit_eur::text AS limit_eur, ${exposure(true)}::text AS used_eur
         FROM agencies a WHERE a.parent_agency_id IS NULL AND a.type = 'master' ORDER BY a.name`)).rows;
    return { agencies: rows.map(creditView) };
  }
  const row = (await pool.query(
    `SELECT a.name, a.credit_limit_eur::text AS limit_eur, ${exposure(false)}::text AS used_eur
       FROM agencies a WHERE a.id = $1`, [agencyId])).rows[0];
  return row ? creditView(row) : null;
}

async function approvalsBlock(req: AuthedRequest) {
  const role = req.auth!.role, agencyId = req.auth!.agencyId ?? null;
  const count = (await pool.query(
    `SELECT count(*)::int AS n FROM approval_queue
      WHERE state = 'pending' AND ($1::boolean OR tenant_id = $2) AND (owner_only = false OR $3::boolean)`,
    [isPlatformWide(role as any), agencyId, role === "system_admin"])).rows[0].n;
  return { items: [{ code: "assistant_proposals", count }] };
}

dashboardRouter.get("/api/dashboard/summary", authenticate, h(async (req, res) => {
  const auth = req.auth!;
  if (!ROLES.includes(auth.role)) throw httpError(403, "FORBIDDEN");
  const agencyId = auth.agencyId ?? null;
  if (!isPlatformWide(auth.role) && !agencyId) throw httpError(403, "AGENCY_CONTEXT_REQUIRED");

  const f = period(req.query as Record<string, unknown>), prev = previousPeriod(f as Filters);
  const today = shift(0);
  const platform = isPlatformWide(auth.role);

  const rows = auth.role === "sub_agency"
    ? await ownRows(agencyId!, f)
    : await salesRows(req, { from: f.from, to: f.to, status: null, hotelId: null, missingGuest: false, supplierState: null });
  const previousRows = auth.role === "sub_agency"
    ? await ownRows(agencyId!, prev)
    : await salesRows(req, { from: prev.from, to: prev.to, status: null, hotelId: null, missingGuest: false, supplierState: null });
  const salesRowsNow = counted(rows), salesRowsBefore = counted(previousRows);
  const current = totals(rows), before = totals(previousRows);
  const [currencies, previousCurrencies] = await Promise.all([currencyTotals(req, f), currencyTotals(req, prev)]);
  const sales: any = {
    current: { bookings: salesRowsNow.length, currencies, totalEur: current.totalEur },
    topHotels: topHotels(salesRowsNow),
    previous: { bookings: salesRowsBefore.length, currencies: previousCurrencies, totalEur: before.totalEur },
    delta: { bookings: salesRowsNow.length - salesRowsBefore.length,
             totalEur: money(cents(current.totalEur) - cents(before.totalEur)) },
  };
  const children = await topChildAgencies(auth.role, agencyId, salesRowsNow);
  if (children) sales.topChildAgencies = children;

  const [{ work, arrivals }, credit, approvals] = await Promise.all([
    workAndArrivals(req, today), creditBlock(req), approvalsBlock(req),
  ]);

  const body: any = {
    role: auth.role,
    period: { from: f.from, to: f.to, previousFrom: prev.from, previousTo: prev.to },
    work: { items: work },
    arrivals,
    sales,
    credit,
    approvals,
  };
  if (auth.role === "system_admin") {
    const [ai, lost] = await Promise.all([
      listAiCosts(pool as any, { tenantId: null, from: today, to: today }),
      pool.query("SELECT count(*)::int AS n FROM query_log WHERE zero_result = true AND created_at >= $1::date", [today]),
    ]);
    body.operator = { aiCostTodayEur: ai.totalEur, lostDemandCount: lost.rows[0].n };
  }
  res.json(body);
}));
