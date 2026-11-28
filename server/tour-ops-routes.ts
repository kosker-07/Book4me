// TOUR-OPS-1 (S1.29 §4-§6; S1-308..S1-310): tour operations routes.
//
// Every route runs the Tour module gate first and is scoped to the operation's own tours, so a
// foreign departure answers 404 (S1.29 §7). Resources come from the transfer store: a guide is a
// greeter row, a vehicle is a transfer vehicle, and no second store exists.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { authenticate, AuthedRequest, httpError, isPlatformWide, roles } from "./http";
import { h } from "./admin-routes";
import { tourAllowed } from "./tours";
import {
  assignDeparture, boardRows, cancelBelowMin, changeStatus, collectGuideCash, departureOr404, guideCashBalance, mergeBelowMin,
  mailSupplierSheet, outputRows, queuePickupNotice, recordHandover, sellVoucher, statusHistoryRows, voucherRows
} from "./tour-ops";

export const tourOpsRouter = Router();

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The operation a read works for: the caller's own, or the DMC a platform-wide caller names. */
function ownerFrom(req: AuthedRequest, source: any = {}) {
  if (!isPlatformWide(req.auth!.role)) return req.auth!.agencyId ?? "";
  const named = text(source?.ownerAgencyId, 40);
  if (!named) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  if (!UUID_RE.test(named)) throw httpError(400, "INVALID_OWNER_AGENCY");
  return named;
}

/** S1.29 §7: the Tour module gate, the same check the product routes use. */
async function requireTourModule(req: AuthedRequest, owner: string) {
  if (!owner) throw httpError(403, "TOUR_NOT_ENABLED");
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await tourAllowed(owner, req.auth!.role, req.auth!.sub))) throw httpError(403, "TOUR_NOT_ENABLED");
}

const scopeOf = (req: AuthedRequest) => (isPlatformWide(req.auth!.role) ? undefined : req.auth!.agencyId ?? "");

tourOpsRouter.get("/api/tour-ops/board", ...access, h(async (req, res) => {
  const owner = ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const tourId = text(req.query.tourId, 40);
  const items = await boardRows(pool, owner, date, {
    region: text(req.query.region, 80) || undefined,
    tourId: tourId && UUID_RE.test(tourId) ? tourId : undefined,
    language: text(req.query.language, 20) || undefined,
    status: text(req.query.status, 20) || undefined,
    unassigned: req.query.unassigned === "true" || req.query.unassigned === "1"
  });
  res.json({ date, items });
}));

tourOpsRouter.post("/api/tour-ops/departures/:id/assign", ...access, h(async (req, res) => {
  const owner = ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  const body = req.body || {};
  const result = await withTransaction(async client =>
    assignDeparture(client, { departureId: id, owner, input: body, actor: req.auth!.sub! }), owner);
  res.json(result);
}));

tourOpsRouter.post("/api/tour-ops/departures/:id/status", ...access, h(async (req, res) => {
  const owner = scopeOf(req);
  const gateOwner = owner ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, gateOwner);
  const id = String(req.params.id);
  const status = text(req.body?.status, 20);
  const note = text(req.body?.note, 500);
  const result = await withTransaction(async client =>
    changeStatus(client, { departureId: id, owner: owner ?? gateOwner, status, note, actor: req.auth!.sub! }),
    owner ?? gateOwner);
  res.json(result);
}));

/** S1-307: cancel a departure that sold below its minimum pax; the fee follows the uploader. */
tourOpsRouter.post("/api/tour-ops/departures/:id/cancel-below-min", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const result = await withTransaction(async client =>
    cancelBelowMin(client, { departureId: String(req.params.id), owner, actor: req.auth!.sub!,
      note: text(req.body?.note, 500) }), owner);
  res.json(result);
}));

/** S1-307m: merge a below-minimum departure into another departure of the same tour. */
tourOpsRouter.post("/api/tour-ops/departures/:id/merge-below-min", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const targetDepartureId = text(req.body?.targetDepartureId, 40);
  if (!UUID_RE.test(targetDepartureId)) throw httpError(400, "INVALID_TARGET");
  const result = await withTransaction(async client =>
    mergeBelowMin(client, { departureId: String(req.params.id), targetDepartureId, owner,
      actor: req.auth!.sub!, note: text(req.body?.note, 500) }), owner);
  res.json(result);
}));

tourOpsRouter.get("/api/tour-ops/departures/:id/history", ...access, h(async (req, res) => {
  const owner = ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  await departureOr404(pool, id, owner);
  res.json({ items: await statusHistoryRows(pool, id) });
}));

tourOpsRouter.post("/api/tour-ops/departures/:id/pickup-notice", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  const result = await withTransaction(async client => queuePickupNotice(client, { departureId: id, owner }), owner);
  res.json(result);
}));

// ---------------------------------------------------------------------------------------------
// TOUR-OPS-2 (S1.29 §6; S1-091/S1-092): guide voucher sale, guide cash and the supplier sheet.
// Records only: the sale and the cash never post to the ledger; the ledger stays owner-gated.
// ---------------------------------------------------------------------------------------------
tourOpsRouter.post("/api/tour-ops/departures/:id/vouchers", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  const result = await withTransaction(async client =>
    sellVoucher(client, { departureId: id, owner, actor: req.auth!.sub!, input: req.body || {} }), owner || undefined);
  res.json(result);
}));

tourOpsRouter.get("/api/tour-ops/departures/:id/vouchers", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  res.json({ vouchers: await voucherRows(pool, String(req.params.id), owner) });
}));

tourOpsRouter.post("/api/tour-ops/departures/:id/guide-cash", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  const result = await withTransaction(async client =>
    collectGuideCash(client, { departureId: id, owner, actor: req.auth!.sub!, input: req.body || {} }), owner || undefined);
  res.json(result);
}));

tourOpsRouter.post("/api/tour-ops/guide-cash/handovers", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const result = await withTransaction(async client =>
    recordHandover(client, { owner, actor: req.auth!.sub!, input: req.body || {} }), owner || undefined);
  res.json(result);
}));

tourOpsRouter.get("/api/tour-ops/guides/:id/cash-balance", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  const currency = text(req.query.currency, 3) || "EUR";
  res.json(await guideCashBalance(pool, String(req.params.id), owner, currency));
}));

tourOpsRouter.post("/api/tour-ops/departures/:id/supplier-mail", ...access, h(async (req, res) => {
  const owner = scopeOf(req) ?? ownerFrom(req, { ...(req.body || {}), ...(req.query || {}) });
  await requireTourModule(req, owner);
  const id = String(req.params.id);
  const result = await withTransaction(async client =>
    mailSupplierSheet(client, { departureId: id, owner, actor: req.auth!.sub! }), owner || undefined);
  res.json(result);
}));

// ---------------------------------------------------------------------------------------------
// Outputs (S1-310): CSV only, same BOM + Content-Disposition convention as the report layer.
// ---------------------------------------------------------------------------------------------
const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const sendCsv = (res: any, filename: string, cols: string[], rows: Record<string, unknown>[]) => {
  const body = [cols.join(","), ...rows.map(r => cols.map(c => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
  res.setHeader("content-type", "text/csv; charset=utf-8");
  res.setHeader("content-disposition", `attachment; filename="${filename}"`);
  res.send("\uFEFF" + body);
};

const dated = async (req: AuthedRequest) => {
  const owner = ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  return { rows: await outputRows(pool, owner, date), date };
};

tourOpsRouter.get("/api/tour-ops/outputs/guide-sheet.csv", ...access, h(async (req, res) => {
  const { rows, date } = await dated(req);
  sendCsv(res, `tour-guide-sheet-${date}.csv`,
    ["tour", "departDate", "startTime", "guide", "guidePhone", "vehicle", "driver", "driverPhone", "pax"],
    rows.map((r: any) => ({ ...r, guide: r.guide || "UNASSIGNED" })));
}));

tourOpsRouter.get("/api/tour-ops/outputs/hotel-list.csv", ...access, h(async (req, res) => {
  const owner = ownerFrom(req, req.query);
  await requireTourModule(req, owner);
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const { rows } = await pool.query(
    `SELECT COALESCE(h.name, tb.pickup_region, '') AS hotel, COALESCE(tb.pickup_time, '') AS "pickupTime",
            t.name AS tour, sum(tb.pax_adult + tb.pax_child + tb.pax_infant)::int AS pax
       FROM tour_bookings tb
       JOIN bookings b ON b.id = tb.booking_id
       JOIN tour_departures d ON d.id = tb.departure_id
       JOIN tours t ON t.id = d.tour_id
       LEFT JOIN hotels h ON h.id = tb.pickup_hotel_id
      WHERE t.owner_agency_id = $1 AND d.depart_date = $2::date AND b.status NOT IN ('cancelled', 'rejected')
      GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, [owner, date]);
  sendCsv(res, `tour-hotel-pickups-${date}.csv`, ["hotel", "pickupTime", "tour", "pax"], rows);
}));

tourOpsRouter.get("/api/tour-ops/outputs/daily-report.csv", ...access, h(async (req, res) => {
  const { rows, date } = await dated(req);
  sendCsv(res, `tour-daily-${date}.csv`,
    ["tour", "departDate", "startTime", "capacity", "booked", "pax", "guide", "vehicle", "driver", "supplier", "status"], rows);
}));
