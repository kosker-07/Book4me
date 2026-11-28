// TOUR-OPS-1 (S1.29 §4-§6; S1-308..S1-310): the tour operations data layer.
//
// Tour operations read the TOUR-1 tables (tours, tour_departures, tour_bookings, tour_pickups) and
// reuse the transfer resource store (transfer_crew, transfer_vehicles): a guide is a greeter row with
// languages and a licence number, so one person serves both lines and no second store exists.
import { audit, httpError } from "./http";
import { enqueueMail, tenantOf } from "./mail/outbox";
import { CancelableTourBooking, cancelTourBookingWithFee, holdTourSeats, releaseTourSeats } from "./tour-sale";

type Db = { query: (sql: string, params?: unknown[]) => Promise<any> };

export const TOUR_OPS_STATUSES = ["planned", "guide_assigned", "started", "completed", "no_show", "cancelled"] as const;
export type TourOpsStatus = (typeof TOUR_OPS_STATUSES)[number];

/** S1-309: the chain runs in order; no_show and cancelled end it. */
export const TOUR_OPS_TRANSITIONS: Record<TourOpsStatus, TourOpsStatus[]> = {
  planned: ["guide_assigned", "cancelled"],
  guide_assigned: ["started", "cancelled", "no_show"],
  started: ["completed", "no_show"],
  completed: [],
  no_show: [],
  cancelled: []
};

const uuidOk = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const DEPARTURE_SQL = `SELECT d.id, d.tour_id AS "tourId", d.depart_date::text AS "departDate", d.capacity, d.booked,
       d.ops_status AS status, t.owner_agency_id AS "ownerAgencyId", t.name AS "tourName", t.region,
       to_char(t.start_time, 'HH24:MI') AS "startTime",
       COALESCE(px.pax, 0)::int AS pax
  FROM tour_departures d
  JOIN tours t ON t.id = d.tour_id
  LEFT JOIN LATERAL (
    SELECT sum(tb.pax_adult + tb.pax_child + tb.pax_infant) AS pax
      FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
     WHERE tb.departure_id = d.id AND b.status NOT IN ('cancelled', 'rejected')) px ON true
 WHERE d.id = $1 AND ($2::uuid IS NULL OR t.owner_agency_id = $2::uuid)`;

/** A foreign or unknown departure is 404 (S1.29 §7). */
export async function departureOr404(db: Db, id: string, owner: string | null) {
  if (!uuidOk(id)) throw httpError(404, "NOT_FOUND");
  const row = (await db.query(DEPARTURE_SQL, [id, owner])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
}

/** One guide/driver/vehicle row from the shared store, scoped to the operation. */
async function crewOr404(db: Db, id: string, owner: string, role: "greeter" | "driver") {
  if (!uuidOk(id)) throw httpError(404, "NOT_FOUND");
  const row = (await db.query(
    "SELECT id, role, name, phone, languages, licence_no AS \"licenceNo\" FROM transfer_crew WHERE id = $1 AND owner_agency_id = $2 AND role = $3",
    [id, owner, role])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
}

async function vehicleOr404(db: Db, id: string, owner: string) {
  if (!uuidOk(id)) throw httpError(404, "NOT_FOUND");
  const row = (await db.query(
    "SELECT id, plate, vehicle_type AS \"vehicleType\", capacity FROM transfer_vehicles WHERE id = $1 AND owner_agency_id = $2",
    [id, owner])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
}

/**
 * S1-308b: one resource store, so an overlap is checked across tour departures and transfer jobs.
 * A tour has no duration window, so the anchor is the start time on the same date and a 2-hour band,
 * the same band the transfer assignment uses.
 */
async function clashWarnings(db: Db, opts: {
  departureId: string; owner: string; departDate: string; startTime: string | null;
  guideId?: string | null; driverId?: string | null; vehicleId?: string | null;
}): Promise<string[]> {
  const warnings: string[] = [];
  if (!opts.startTime) return warnings;
  const { departureId, owner, departDate, startTime, guideId = null, driverId = null, vehicleId = null } = opts;

  const tourClash = (await db.query(
    `SELECT DISTINCT a2.kind
       FROM tour_ops_assignments a2
       JOIN tour_departures d2 ON d2.id = a2.departure_id
       JOIN tours t2 ON t2.id = d2.tour_id
      WHERE d2.id <> $1 AND t2.owner_agency_id = $2 AND d2.depart_date = $3::date
        AND d2.ops_status NOT IN ('completed', 'cancelled')
        AND t2.start_time IS NOT NULL
        AND abs(extract(epoch from (t2.start_time - $4::time))) <= 7200
        AND (($5::uuid IS NOT NULL AND a2.kind = 'guide' AND a2.crew_id = $5::uuid)
          OR ($6::uuid IS NOT NULL AND a2.kind = 'driver' AND a2.crew_id = $6::uuid)
          OR ($7::uuid IS NOT NULL AND a2.kind = 'vehicle' AND a2.vehicle_id = $7::uuid))`,
    [departureId, owner, departDate, startTime, guideId, driverId, vehicleId])).rows.map((r: any) => r.kind);

  const transferClash = (await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM transfer_ops_jobs x WHERE x.owner_agency_id = $1 AND x.service_date = $2::date
         AND x.status NOT IN ('completed', 'cancelled') AND $3::uuid IS NOT NULL AND x.greeter_id = $3::uuid
         AND COALESCE(x.flight_at, x.pickup_at) IS NOT NULL
         AND abs(extract(epoch from ((COALESCE(x.flight_at, x.pickup_at) AT TIME ZONE 'UTC')::time - $6::time))) <= 7200) AS guide,
       EXISTS (SELECT 1 FROM transfer_ops_jobs x WHERE x.owner_agency_id = $1 AND x.service_date = $2::date
         AND x.status NOT IN ('completed', 'cancelled') AND $4::uuid IS NOT NULL AND x.driver_id = $4::uuid
         AND COALESCE(x.flight_at, x.pickup_at) IS NOT NULL
         AND abs(extract(epoch from ((COALESCE(x.flight_at, x.pickup_at) AT TIME ZONE 'UTC')::time - $6::time))) <= 7200) AS driver,
       EXISTS (SELECT 1 FROM transfer_ops_jobs x WHERE x.owner_agency_id = $1 AND x.service_date = $2::date
         AND x.status NOT IN ('completed', 'cancelled') AND $5::uuid IS NOT NULL AND x.vehicle_id = $5::uuid
         AND COALESCE(x.flight_at, x.pickup_at) IS NOT NULL
         AND abs(extract(epoch from ((COALESCE(x.flight_at, x.pickup_at) AT TIME ZONE 'UTC')::time - $6::time))) <= 7200) AS vehicle`,
    [owner, departDate, guideId, driverId, vehicleId, startTime])).rows[0] ?? {};

  const hit = new Set<string>([...tourClash]);
  if (transferClash.guide) hit.add("guide");
  if (transferClash.driver) hit.add("driver");
  if (transferClash.vehicle) hit.add("vehicle");
  if (hit.has("guide")) warnings.push("GUIDE_OVERLAP");
  if (hit.has("driver")) warnings.push("DRIVER_OVERLAP");
  if (hit.has("vehicle")) warnings.push("VEHICLE_OVERLAP");
  return warnings;
}

export interface AssignmentInput {
  guideId?: unknown; driverId?: unknown; vehicleId?: unknown;
  supplier?: { name?: unknown; contact?: unknown } | null;
}

/** S1-308: assign a guide, a vehicle, a driver or a supplier; over capacity is refused (S1-308c). */
export async function assignDeparture(db: Db, opts: {
  departureId: string; owner: string | null; input: AssignmentInput; actor: string;
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const owner = dep.ownerAgencyId as string;
  const input = opts.input ?? {};
  const updates: { kind: string; crewId?: string; vehicleId?: string; name?: string; contact?: string }[] = [];

  if (input.guideId !== undefined && input.guideId !== null)
    updates.push({ kind: "guide", crewId: (await crewOr404(db, String(input.guideId), owner, "greeter")).id });
  if (input.driverId !== undefined && input.driverId !== null)
    updates.push({ kind: "driver", crewId: (await crewOr404(db, String(input.driverId), owner, "driver")).id });
  if (input.vehicleId !== undefined && input.vehicleId !== null) {
    const vehicle = await vehicleOr404(db, String(input.vehicleId), owner);
    if (Number(vehicle.capacity) < Number(dep.pax)) throw httpError(409, "CAPACITY_EXCEEDED");
    updates.push({ kind: "vehicle", vehicleId: vehicle.id });
  }
  if (input.supplier) {
    const name = typeof input.supplier.name === "string" ? input.supplier.name.trim().slice(0, 160) : "";
    const contact = typeof input.supplier.contact === "string" ? input.supplier.contact.trim().slice(0, 160) : "";
    if (name) updates.push({ kind: "supplier", name, contact });
  }

  for (const update of updates) {
    await db.query(
      `INSERT INTO tour_ops_assignments(departure_id, kind, crew_id, vehicle_id, supplier_name, supplier_contact)
       VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT (departure_id, kind) DO UPDATE SET crew_id = EXCLUDED.crew_id, vehicle_id = EXCLUDED.vehicle_id,
         supplier_name = EXCLUDED.supplier_name, supplier_contact = EXCLUDED.supplier_contact, updated_at = now()`,
      [dep.id, update.kind, update.crewId ?? null, update.vehicleId ?? null, update.name ?? "", update.contact ?? ""]);
  }

  const assignments = await assignmentRows(db, dep.id);
  let status = dep.status as TourOpsStatus;
  if (status === "planned" && assignments.guide) {
    await db.query("UPDATE tour_departures SET ops_status = 'guide_assigned' WHERE id = $1 AND ops_status = 'planned'", [dep.id]);
    await statusHistory(db, dep.id, "planned", "guide_assigned", opts.actor, "");
    status = "guide_assigned";
  }

  const warnings = await clashWarnings(db, {
    departureId: dep.id, owner, departDate: dep.departDate, startTime: dep.startTime,
    guideId: assignments.guide?.id ?? null, driverId: assignments.driver?.id ?? null, vehicleId: assignments.vehicle?.id ?? null
  });
  await audit(db, opts.actor, owner, "tour_ops.assignment.updated", "tour_departure", dep.id,
    { after: { guideId: assignments.guide?.id ?? null, driverId: assignments.driver?.id ?? null,
      vehicleId: assignments.vehicle?.id ?? null, supplierName: assignments.supplier?.name ?? "",
      status, warnings } });
  return { departureId: dep.id, status, ...assignments, warnings };
}

async function assignmentRows(db: Db, departureId: string) {
  const rows = (await db.query(
    `SELECT a.kind, a.crew_id AS "crewId", a.vehicle_id AS "vehicleId", a.supplier_name AS "supplierName",
            a.supplier_contact AS "supplierContact",
            c.name AS "crewName", c.phone AS "crewPhone", c.languages, c.licence_no AS "licenceNo",
            v.plate, v.capacity AS "vehicleCapacity"
       FROM tour_ops_assignments a
       LEFT JOIN transfer_crew c ON c.id = a.crew_id
       LEFT JOIN transfer_vehicles v ON v.id = a.vehicle_id
      WHERE a.departure_id = $1`, [departureId])).rows;
  const out: any = { guide: null, vehicle: null, driver: null, supplier: null };
  for (const row of rows) {
    if (row.kind === "guide")
      out.guide = { id: row.crewId, name: row.crewName, phone: row.crewPhone, languages: row.languages ?? [], licenceNo: row.licenceNo };
    else if (row.kind === "driver") out.driver = { id: row.crewId, name: row.crewName, phone: row.crewPhone };
    else if (row.kind === "vehicle") out.vehicle = { id: row.vehicleId, plate: row.plate, capacity: row.vehicleCapacity };
    else if (row.kind === "supplier") out.supplier = { name: row.supplierName, contact: row.supplierContact };
  }
  return out;
}

const statusHistory = (db: Db, departureId: string, from: string | null, to: string, actor: string, note = "") =>
  db.query("INSERT INTO tour_ops_status_history(departure_id, from_status, to_status, actor_id, note) VALUES($1,$2,$3,$4,$5)",
    [departureId, from, to, actor, note]);

/** S1-309: one conditional UPDATE on the status that was read, then history + audit in one transaction. */
export async function changeStatus(db: Db, opts: {
  departureId: string; owner: string | null; status: string; note?: string; actor: string;
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const target = opts.status as TourOpsStatus;
  const from = dep.status as TourOpsStatus;
  if (!TOUR_OPS_STATUSES.includes(target)) throw httpError(400, "INVALID_STATUS");
  if (!TOUR_OPS_TRANSITIONS[from].includes(target))
    throw httpError(409, "INVALID_TRANSITION", { from, to: target });
  const moved = await db.query(
    "UPDATE tour_departures SET ops_status = $2 WHERE id = $1 AND ops_status = $3", [dep.id, target, from]);
  if (moved.rowCount === 0) throw httpError(409, "CONCURRENT_UPDATE");
  await statusHistory(db, dep.id, from, target, opts.actor, opts.note ?? "");
  await audit(db, opts.actor, dep.ownerAgencyId, "tour_ops.status.changed", "tour_departure", dep.id,
    { before: { status: from }, after: { status: target } });
  return { departureId: dep.id, status: target };
}

/**
 * S1-307 (S1.29 §3.3): operations cancel a departure that did not reach its minimum pax. The
 * percentage is the uploader's below-min condition, never the buyer's cancellation terms. The
 * claim is one conditional UPDATE, so two operators cannot both take the departure; every live
 * booking is then cancelled through the shared tour-sale write (seats, history, audit).
 */
export async function cancelBelowMin(db: Db, opts: {
  departureId: string; owner: string | null; actor: string; note?: string;
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const from = dep.status as TourOpsStatus;
  if (from !== "planned" && from !== "guide_assigned") throw httpError(409, "INVALID_STATUS", { status: from });
  const tour = (await db.query("SELECT min_pax, below_min_fee_percent FROM tours WHERE id = $1", [dep.tourId])).rows[0];
  const minPax = Number(tour?.min_pax ?? 1);
  const feePercent = Number(tour?.below_min_fee_percent ?? 0);

  // Claim first: the conditional UPDATE takes the tour_departures row lock, so a concurrent
  // seat hold (`booked = booked + n`) waits until this transaction finishes and cannot be missed.
  const claimed = await db.query(
    "UPDATE tour_departures SET ops_status = 'cancelled' WHERE id = $1 AND ops_status = $2", [dep.id, from]);
  if (claimed.rowCount === 0) throw httpError(409, "CONCURRENT_UPDATE");

  // The row is locked now: re-read the live pax so a booking that landed just before the claim
  // (and pushed the departure back to/above the minimum) is not cancelled below the minimum.
  const live = (await db.query(
    `SELECT COALESCE(sum(tb.pax_adult + tb.pax_child + tb.pax_infant), 0)::int AS pax
       FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
      WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')`, [dep.id])).rows[0];
  const pax = Number(live?.pax ?? dep.pax);
  if (!(pax < minPax)) throw httpError(409, "BELOW_MIN_NOT_MET", { minPax, pax });

  // The recipients are read before the bookings leave their live state.
  const parties = await belowMinRecipients(db, dep.id);

  const bookings = (await db.query(
    `SELECT b.id, b.booking_no, b.status, b.total::text AS total, b.currency, b.agency_id,
            tb.departure_id, tb.pax_adult, tb.pax_child, tb.pax_infant
       FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
      WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')
      ORDER BY b.booking_no`, [dep.id])).rows;
  const cancelled: { bookingId: string; bookingNo: string; fee: string; feePercent: number; currency: string; total: string }[] = [];
  for (const b of bookings) {
    const result = await cancelTourBookingWithFee(db as any, b as CancelableTourBooking, {
      actorId: opts.actor, agencyId: b.agency_id,
      feePercent, note: `Tour cancelled below minimum (${pax}/${minPax}), fee ${feePercent}%`
    });
    cancelled.push({ bookingId: result.id, bookingNo: result.bookingNo, fee: result.fee,
      feePercent: result.feePercent, currency: result.currency, total: result.total });
  }

  await statusHistory(db, dep.id, from, "cancelled", opts.actor, opts.note ?? "");
  await audit(db, opts.actor, dep.ownerAgencyId, "tour_ops.below_min.cancelled", "tour_departure", dep.id,
    { before: { status: from }, after: { status: "cancelled", pax, minPax, feePercent, bookings: cancelled.length } });

  const tenantId = await tenantOf(db as any, dep.ownerAgencyId);
  for (const to of parties) {
    const line = `Tour ${dep.tourName} on ${dep.departDate} is cancelled: ${pax} of the minimum ${minPax} seats were sold. ` +
      `The cancellation fee follows the uploaded condition (${feePercent}%).`;
    await enqueueMail(db as any, {
      tenantId, kind: "tour_below_min", to,
      idempotencyKey: `tour-below-min:${dep.id}:${to}`,
      mail: { subject: "Tour cancelled below minimum", text: line, html: `<p>${line}</p>` }
    });
  }
  return { departureId: dep.id, status: "cancelled", pax, minPax, feePercent,
           cancelled: cancelled.length, mailsQueued: parties.length, bookings: cancelled };
}

/**
 * S1-307m (S1.29 §3.3): instead of cancelling a below-minimum departure, operations move its live
 * bookings to another departure of the same tour. The claim is the same conditional UPDATE as the
 * cancel path, the target is checked for room with the shared seat hold, and nothing is re-priced:
 * the sale, its totals and the ledger stay exactly as sold.
 */
export async function mergeBelowMin(db: Db, opts: {
  departureId: string; targetDepartureId: string; owner: string | null; actor: string; note?: string;
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const from = dep.status as TourOpsStatus;
  if (from !== "planned" && from !== "guide_assigned") throw httpError(409, "INVALID_STATUS", { status: from });
  const target = await departureOr404(db, opts.targetDepartureId, opts.owner);
  if (target.id === dep.id) throw httpError(409, "INVALID_TARGET", { reason: "same_departure" });
  if (target.tourId !== dep.tourId) throw httpError(409, "INVALID_TARGET", { reason: "other_tour" });
  if (["cancelled", "started", "completed", "no_show"].includes(String(target.status)))
    throw httpError(409, "INVALID_TARGET", { reason: "target_closed", status: target.status });

  const tour = (await db.query("SELECT min_pax FROM tours WHERE id = $1", [dep.tourId])).rows[0];
  const minPax = Number(tour?.min_pax ?? 1);

  // Claim first, exactly like the cancel path: the conditional UPDATE takes the row lock, so a
  // concurrent seat hold or merge waits and cannot be missed.
  const claimed = await db.query(
    "UPDATE tour_departures SET ops_status = 'cancelled' WHERE id = $1 AND ops_status = $2", [dep.id, from]);
  if (claimed.rowCount === 0) throw httpError(409, "CONCURRENT_UPDATE");

  const pax = await livePax(db, dep.id);
  if (!(pax < minPax)) throw httpError(409, "BELOW_MIN_NOT_MET", { minPax, pax });

  const parties = await belowMinRecipients(db, dep.id);
  const bookings = (await db.query(
    `SELECT b.id, b.booking_no, b.status, b.total::text AS total, b.currency, b.agency_id, b.guest_email,
            tb.pax_adult, tb.pax_child, tb.pax_infant
       FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
      WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')
      ORDER BY b.booking_no`, [dep.id])).rows;
  const movedPax = bookings.reduce((n: number, b: any) =>
    n + Number(b.pax_adult) + Number(b.pax_child) + Number(b.pax_infant), 0);
  if (!bookings.length) throw httpError(409, "BELOW_MIN_NOT_MET", { minPax, pax });

  // The target hold answers 409 TOUR_SOLD_OUT / DEPARTURE_CANCELLED; the route's transaction then
  // rolls the claim back, so a refused merge leaves both departures untouched.
  await holdTourSeats(db as any, target.id, movedPax);
  await releaseTourSeats(db as any, dep.id, movedPax);
  await db.query(
    "UPDATE tour_bookings SET departure_id = $2, tour_date = $3 WHERE departure_id = $1 AND booking_id = ANY($4::uuid[])",
    [dep.id, target.id, target.departDate, bookings.map((b: any) => b.id)]);

  await statusHistory(db, dep.id, from, "cancelled", opts.actor, opts.note ?? "");
  await audit(db, opts.actor, dep.ownerAgencyId, "tour_ops.below_min.merged", "tour_departure", dep.id,
    { before: { status: from }, after: { status: "cancelled", targetDepartureId: target.id, pax, minPax, moved: bookings.length } });

  const tenantId = await tenantOf(db as any, dep.ownerAgencyId);
  // Every guest moves, so every guest hears it once; the agency address comes from belowMinRecipients.
  const guests = bookings.map((b: any) => String(b.guest_email ?? "")).filter((e: string) => /.+@.+/.test(e));
  const recipients = [...new Set<string>([...guests, ...parties])].sort();
  for (const to of recipients) {
    const line = `Tour ${dep.tourName} on ${dep.departDate} is merged into ${target.departDate}: ` +
      `${pax} of the minimum ${minPax} seats were sold, so your booking moves to the other departure unchanged.`;
    await enqueueMail(db as any, {
      tenantId, kind: "tour_merge", to,
      idempotencyKey: `tour-merge:${dep.id}:${to}`,
      mail: { subject: "Tour departure merged", text: line, html: `<p>${line}</p>` }
    });
  }
  return {
    departureId: dep.id, status: "cancelled", targetDepartureId: target.id, pax, minPax,
    moved: bookings.length, mailsQueued: recipients.length,
    bookings: bookings.map((b: any) => ({ bookingId: b.id, bookingNo: b.booking_no, status: b.status,
      total: b.total, currency: b.currency, fee: "0.00" }))
  };
}

/** Live (not cancelled or rejected) pax of one departure, read under the caller's row lock. */
async function livePax(db: Db, departureId: string): Promise<number> {
  const row = (await db.query(
    `SELECT COALESCE(sum(tb.pax_adult + tb.pax_child + tb.pax_infant), 0)::int AS pax
       FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
      WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')`, [departureId])).rows[0];
  return Number(row?.pax ?? 0);
}

/**
 * The trunk has no contact e-mail column on agencies or hotels (see queuePickupNotice), so the
 * agency address is the booking agency's first active user and the hotel address is the pickup
 * hotel owner's first active user. A hotel with no owner user is skipped; one address per agency.
 */
async function belowMinRecipients(db: Db, departureId: string): Promise<string[]> {
  const { rows } = await db.query(
    `WITH parties AS (
       SELECT b.agency_id FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
        WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')
       UNION
       SELECT h.owner_agency_id FROM tour_bookings tb JOIN hotels h ON h.id = tb.pickup_hotel_id
        WHERE tb.departure_id = $1)
     SELECT DISTINCT ON (u.agency_id) u.email
       FROM users u JOIN parties p ON p.agency_id = u.agency_id
      WHERE u.active
      ORDER BY u.agency_id, u.created_at, u.id`, [departureId]) as { rows: { email: string }[] };
  const emails = rows.map((r) => String(r.email)).filter((e) => /.+@.+/.test(e));
  return [...new Set<string>(emails)].sort();
}

export async function statusHistoryRows(db: Db, departureId: string) {
  return (await db.query(
    `SELECT from_status AS "from", to_status AS "to", actor_id AS "actorId", note, created_at AS "createdAt"
       FROM tour_ops_status_history WHERE departure_id = $1 ORDER BY created_at, id`, [departureId])).rows;
}

/** S1-308: the daily board, filtered by region, tour, language, status and unassigned. */
export async function boardRows(db: Db, owner: string, date: string, filters: {
  region?: string; tourId?: string; language?: string; status?: string; unassigned?: boolean;
}) {
  const params: unknown[] = [owner, date];
  const where = ["t.owner_agency_id = $1", "d.depart_date = $2::date"];
  if (filters.region) { params.push(filters.region.toUpperCase()); where.push(`upper(t.region) = $${params.length}`); }
  if (filters.tourId) { params.push(filters.tourId); where.push(`t.id = $${params.length}::uuid`); }
  if (filters.status) { params.push(filters.status); where.push(`d.ops_status = $${params.length}`); }
  if (filters.language) {
    params.push(filters.language.toUpperCase());
    where.push(`(EXISTS (SELECT 1 FROM unnest(t.languages) l WHERE upper(l) = $${params.length})
      OR EXISTS (SELECT 1 FROM tour_bookings tb2 WHERE tb2.departure_id = d.id AND upper(COALESCE(tb2.language, '')) = $${params.length}))`);
  }
  if (filters.unassigned) {
    where.push(`NOT EXISTS (SELECT 1 FROM tour_ops_assignments a3 WHERE a3.departure_id = d.id
      AND a3.kind IN ('guide', 'vehicle', 'driver', 'supplier'))`);
  }
  const rows = (await db.query(
    `SELECT d.id AS "departureId", d.tour_id AS "tourId", d.depart_date::text AS "departDate", d.capacity, d.booked,
            d.ops_status AS status, t.name AS "tourName", t.region, to_char(t.start_time, 'HH24:MI') AS "startTime",
            t.languages, COALESCE(px.pax, 0)::int AS pax
       FROM tour_departures d
       JOIN tours t ON t.id = d.tour_id
       LEFT JOIN LATERAL (
         SELECT sum(tb.pax_adult + tb.pax_child + tb.pax_infant) AS pax
           FROM tour_bookings tb JOIN bookings b ON b.id = tb.booking_id
          WHERE tb.departure_id = d.id AND b.status NOT IN ('cancelled', 'rejected')) px ON true
      WHERE ${where.join(" AND ")}
      ORDER BY t.start_time NULLS LAST, t.name, d.id`, params)).rows;

  const pickups = (await db.query(
    `SELECT tb.departure_id AS "departureId", COALESCE(h.name, tb.pickup_region, '') AS hotel,
            COALESCE(tb.pickup_time, '') AS "pickupTime",
            sum(tb.pax_adult + tb.pax_child + tb.pax_infant)::int AS pax
       FROM tour_bookings tb
       JOIN bookings b ON b.id = tb.booking_id
       JOIN tour_departures d ON d.id = tb.departure_id
       JOIN tours t ON t.id = d.tour_id
       LEFT JOIN hotels h ON h.id = tb.pickup_hotel_id
      WHERE t.owner_agency_id = $1 AND d.depart_date = $2::date AND b.status NOT IN ('cancelled', 'rejected')
      GROUP BY 1, 2, 3 ORDER BY 2, 3`, [owner, date])).rows;

  const items = [];
  for (const row of rows) {
    items.push({
      ...row,
      ...(await assignmentRows(db, row.departureId)),
      pickups: pickups.filter((p: any) => p.departureId === row.departureId)
        .map((p: any) => ({ hotel: p.hotel, pickupTime: p.pickupTime, pax: p.pax }))
    });
  }
  return items;
}

/** S1-310: the three CSV shapes share one row source so the numbers cannot drift. */
export async function outputRows(db: Db, owner: string, date: string) {
  const rows = await boardRows(db, owner, date, {});
  return rows.map((r: any) => ({
    departDate: r.departDate, startTime: r.startTime ?? "", tour: r.tourName, region: r.region,
    capacity: r.capacity, booked: r.booked, pax: r.pax, status: r.status,
    guide: r.guide?.name ?? "", guidePhone: r.guide?.phone ?? "",
    vehicle: r.vehicle?.plate ?? "", driver: r.driver?.name ?? "", driverPhone: r.driver?.phone ?? "",
    supplier: r.supplier?.name ?? ""
  }));
}

/**
 * S1-310: the pick-up time goes to the guest and to the supplier. The trunk has no agency or hotel
 * e-mail column, so the recipients are the booking guest addresses plus the supplier contact when it
 * is an address; the route reports how many rows were queued.
 */
export async function queuePickupNotice(db: Db, opts: { departureId: string; owner: string | null }) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const assignments = await assignmentRows(db, dep.id);
  const { rows } = await db.query(
    `SELECT b.guest_email AS email, COALESCE(h.name, tb.pickup_region, '') AS hotel, COALESCE(tb.pickup_time, '') AS "pickupTime"
       FROM tour_bookings tb
       JOIN bookings b ON b.id = tb.booking_id
       LEFT JOIN hotels h ON h.id = tb.pickup_hotel_id
      WHERE tb.departure_id = $1 AND b.status NOT IN ('cancelled', 'rejected')`, [dep.id]);
  const recipients: { to: string; hotel: string; pickupTime: string }[] = rows
    .filter((r: any) => typeof r.email === "string" && /.+@.+/.test(r.email))
    .map((r: any) => ({ to: r.email, hotel: r.hotel, pickupTime: r.pickupTime }));
  const supplier = assignments.supplier?.contact ?? "";
  if (/.+@.+/.test(supplier)) recipients.push({ to: supplier, hotel: "", pickupTime: "" });

  const tenantId = await tenantOf(db as any, dep.ownerAgencyId);
  for (const recipient of recipients) {
    const line = `Tour pick-up ${dep.tourName} on ${dep.departDate}${recipient.hotel ? ` at ${recipient.hotel}` : ""}: ${recipient.pickupTime || "see the pick-up list"}.`;
    await enqueueMail(db as any, {
      tenantId, kind: "tour_pickup_time", to: recipient.to,
      idempotencyKey: `tour-pickup:${dep.id}:${recipient.to}`,
      mail: { subject: "Tour pick-up time", text: line, html: `<p>${line}</p>` }
    });
  }
  return { queued: recipients.length };
}

// ---------------------------------------------------------------------------------------------
// TOUR-OPS-2 (S1.29 §6; S1-091/S1-092): guide voucher sale, guide cash and the supplier sheet.
// Records only. Neither a voucher sale nor a cash hand-over posts to the ledger; the ledger stays
// owner-gated, so the departure read links the existing tour-booking entries and never writes.
// ---------------------------------------------------------------------------------------------
/** Minor units stay exact end to end: a bigint is parsed, compared and answered as a string. */
const MINOR_MAX = 9223372036854775807n;
const minorOrNull = (v: unknown): string | null => {
  const raw = typeof v === "number" ? (Number.isSafeInteger(v) ? String(v) : "")
    : typeof v === "string" ? v.trim() : "";
  if (!/^-?\d{1,19}$/.test(raw)) return null;
  const n = BigInt(raw);
  if (n < -MINOR_MAX || n > MINOR_MAX) return null;
  return n.toString();
};

const currencyOrThrow = (v: unknown): string => {
  const currency = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(currency)) throw httpError(400, "INVALID_CURRENCY");
  return currency;
};

const textOrNull = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/** bigint columns arrive as strings from pg; the API answers minor units as strings too. */
const minorAsString = <T extends Record<string, any>>(row: T): T =>
  ({ ...row, amountMinor: String(row.amountMinor) });

export interface GuideVoucherRow {
  id: string; departureId: string; guideId: string | null; voucherNo: string;
  amountMinor: string; currency: string; note: string | null; soldBy: string | null; soldAt: string;
}

/** S1-091a/b: record a voucher sale on the caller's own departure. Duplicate number = 409. */
export async function sellVoucher(db: Db, opts: {
  departureId: string; owner: string | null; actor: string;
  input: { voucherNo?: unknown; amountMinor?: unknown; currency?: unknown; guideId?: unknown; note?: unknown };
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const owner = dep.ownerAgencyId as string;
  const voucherNo = textOrNull(opts.input.voucherNo, 60);
  if (!voucherNo) throw httpError(400, "INVALID_VOUCHER");
  const amountMinor = minorOrNull(opts.input.amountMinor);
  if (amountMinor === null || BigInt(amountMinor) < 0n) throw httpError(400, "INVALID_VOUCHER");
  const currency = currencyOrThrow(opts.input.currency);
  let guideId: string | null = null;
  const rawGuide = opts.input.guideId;
  if (rawGuide !== undefined && rawGuide !== null && rawGuide !== "")
    guideId = (await crewOr404(db, String(rawGuide), owner, "greeter")).id;

  const dup = (await db.query(
    "SELECT 1 FROM tour_guide_vouchers WHERE owner_agency_id = $1 AND voucher_no = $2", [owner, voucherNo])).rows[0];
  if (dup) throw httpError(409, "VOUCHER_EXISTS");

  const row = (await db.query(
    `INSERT INTO tour_guide_vouchers(owner_agency_id, departure_id, guide_id, voucher_no, amount_minor, currency, note, sold_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id, departure_id AS "departureId", guide_id AS "guideId", voucher_no AS "voucherNo",
       amount_minor AS "amountMinor", currency, note, sold_by AS "soldBy", sold_at AS "soldAt"`,
    [owner, dep.id, guideId, voucherNo, amountMinor, currency, textOrNull(opts.input.note, 500), opts.actor])).rows[0];
  await audit(db, opts.actor, owner, "tour.voucher.sold", "tour_guide_voucher", row.id,
    { after: { voucherNo, amountMinor, currency, departureId: dep.id } });
  return { voucher: minorAsString(row) };
}

/** S1-091b: the voucher list for one departure, scoped to the caller (foreign = 404). */
export async function voucherRows(db: Db, departureId: string, owner: string | null): Promise<GuideVoucherRow[]> {
  const dep = await departureOr404(db, departureId, owner);
  const { rows } = await db.query(
    `SELECT id, departure_id AS "departureId", guide_id AS "guideId", voucher_no AS "voucherNo",
       amount_minor AS "amountMinor", currency, note, sold_by AS "soldBy", sold_at AS "soldAt"
       FROM tour_guide_vouchers WHERE departure_id = $1 ORDER BY sold_at`, [dep.id]);
  return rows.map(minorAsString);
}

/**
 * S1-091d/e: the per-guide/currency balance row is the contended state. Both writes touch it inside
 * the caller's transaction, so two concurrent hand-overs serialize on this row and cannot both pass
 * the open-balance check. Amounts stay bigint strings end to end.
 */
async function cashBalanceRows(db: Db, guideId: string, currency: string) {
  const row = (await db.query(
    `SELECT collected_minor::text AS "collectedMinor",
            handed_over_minor::text AS "handedOverMinor",
            (collected_minor - handed_over_minor)::text AS "openMinor"
       FROM tour_guide_cash_balances WHERE guide_id = $1 AND currency = $2`,
    [guideId, currency])).rows[0];
  return row ?? { collectedMinor: "0", handedOverMinor: "0", openMinor: "0" };
}

/** S1-091d: record cash the guide took on a departure. No ledger posting. */
export async function collectGuideCash(db: Db, opts: {
  departureId: string; owner: string | null; actor: string;
  input: { guideId?: unknown; amountMinor?: unknown; currency?: unknown };
}) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const owner = dep.ownerAgencyId as string;
  const guide = await crewOr404(db, String(opts.input.guideId ?? ""), owner, "greeter");
  const amountMinor = minorOrNull(opts.input.amountMinor);
  if (amountMinor === null || BigInt(amountMinor) <= 0n) throw httpError(400, "INVALID_CASH");
  const currency = currencyOrThrow(opts.input.currency);
  // Raise the collected total first: the upsert creates the balance row or adds to it atomically.
  await db.query(
    `INSERT INTO tour_guide_cash_balances(guide_id, currency, collected_minor, handed_over_minor)
     VALUES ($1,$2,$3::bigint,0)
     ON CONFLICT (guide_id, currency) DO UPDATE
       SET collected_minor = tour_guide_cash_balances.collected_minor + EXCLUDED.collected_minor`,
    [guide.id, currency, amountMinor]);
  const row = (await db.query(
    `INSERT INTO tour_guide_cash(owner_agency_id, departure_id, guide_id, kind, amount_minor, currency, state, recorded_by)
     VALUES ($1,$2,$3,'collected',$4,$5,'open',$6)
     RETURNING id, departure_id AS "departureId", guide_id AS "guideId", kind, amount_minor AS "amountMinor",
       currency, state, created_at AS "createdAt"`,
    [owner, dep.id, guide.id, amountMinor, currency, opts.actor])).rows[0];
  await audit(db, opts.actor, owner, "tour.guide_cash.collected", "tour_departure", dep.id,
    { after: { guideId: guide.id, amountMinor, currency } });
  return { entry: minorAsString(row) };
}

/** S1-091d/e: office receipt for guide cash. Cannot exceed the guide's open balance for that currency. */
export async function recordHandover(db: Db, opts: {
  owner: string | null; actor: string;
  input: { guideId?: unknown; currency?: unknown; amountMinor?: unknown; reference?: unknown };
}) {
  const owner = opts.owner ?? "";
  if (!owner) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  const guide = await crewOr404(db, String(opts.input.guideId ?? ""), owner, "greeter");
  const amountMinor = minorOrNull(opts.input.amountMinor);
  if (amountMinor === null || BigInt(amountMinor) <= 0n) throw httpError(400, "INVALID_CASH");
  const currency = currencyOrThrow(opts.input.currency);
  // One conditional UPDATE on the balance row: the row lock makes concurrent hand-overs contend, so
  // the open balance cannot be spent twice. No row updated = no balance row or not enough cash.
  const held = (await db.query(
    `UPDATE tour_guide_cash_balances
        SET handed_over_minor = handed_over_minor + $3::bigint
      WHERE guide_id = $1 AND currency = $2
        AND collected_minor - handed_over_minor >= $3::bigint
      RETURNING (collected_minor - handed_over_minor)::text AS "openMinor"`,
    [guide.id, currency, amountMinor])).rows[0];
  if (!held) throw httpError(409, "HANDOVER_EXCEEDS_BALANCE");
  const row = (await db.query(
    `INSERT INTO tour_guide_cash(owner_agency_id, departure_id, guide_id, kind, amount_minor, currency, state, handover_ref, recorded_by)
     VALUES ($1,NULL,$2,'handover',$3,$4,'handed_over',$5,$6)
     RETURNING id, guide_id AS "guideId", kind, amount_minor AS "amountMinor", currency, state,
       handover_ref AS "handoverRef", created_at AS "createdAt"`,
    [owner, guide.id, amountMinor, currency, textOrNull(opts.input.reference, 60), opts.actor])).rows[0];
  await audit(db, opts.actor, owner, "tour.guide_cash.handed_over", "transfer_crew", guide.id,
    { after: { amountMinor, currency, reference: textOrNull(opts.input.reference, 60) } });
  return { handover: minorAsString(row) };
}

/** S1-091d: the guide's open cash balance for one currency, scoped to the operation. */
export async function guideCashBalance(db: Db, guideId: string, owner: string | null, currency: string) {
  const ownerId = owner ?? "";
  if (!ownerId) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  const guide = await crewOr404(db, guideId, ownerId, "greeter");
  const cur = currencyOrThrow(currency);
  return { guideId: guide.id, currency: cur, ...(await cashBalanceRows(db, guide.id, cur)) };
}

/** S1-092a/b: mail the departure sheet to the tour supplier; no contact is a 409. */
export async function mailSupplierSheet(db: Db, opts: { departureId: string; owner: string | null; actor: string }) {
  const dep = await departureOr404(db, opts.departureId, opts.owner);
  const owner = dep.ownerAgencyId as string;
  const contact = (await db.query(
    "SELECT email FROM tour_supplier_contacts WHERE owner_agency_id = $1 ORDER BY created_at LIMIT 1", [owner])).rows[0];
  if (!contact) throw httpError(409, "NO_SUPPLIER_CONTACT");
  const tenantId = await tenantOf(db as any, owner);
  const subject = `Tour departure ${dep.tourName} on ${dep.departDate}`;
  const text = `${dep.tourName} departs ${dep.departDate} at ${dep.startTime || "see the sheet"} with ${dep.pax} pax.`;
  await enqueueMail(db as any, {
    tenantId, kind: "tour_supplier_departure", to: contact.email,
    idempotencyKey: `tour-supplier-departure:${dep.id}:${contact.email}`,
    mail: { subject, text, html: `<p>${text}</p>` }
  });
  await audit(db, opts.actor, owner, "tour.supplier_mail.sent", "tour_departure", dep.id,
    { after: { to: contact.email } });
  return { queued: 1, to: contact.email };
}

