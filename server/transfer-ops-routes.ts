// TRF-OPS-1 (S1.27 §2-§8; S1-262..S1-269): transfer operations panel.
// Every route is scoped to the caller's own operation; a foreign id answers 404 (S1-268).
// Sold transfers arrive as jobs through the transfer_bookings trigger; manual jobs are allowed (S1-269).
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, roles, uuidParam } from "./http";
import { h } from "./admin-routes";
import { transferScope } from "./transfer-sale";
import { enqueueMail, tenantOf } from "./mail/outbox";

export const transferOpsRouter = Router();

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

type Cli = { query: (sql: string, params?: unknown[]) => Promise<any> };
const scopeOf = (req: AuthedRequest) => isPlatformWide(req.auth!.role) ? null : req.auth!.agencyId;

/** S1-268: a platform-wide caller must name the operation it acts for, as the manual-job route does. */
const ownerFrom = (req: AuthedRequest, source: any = {}) => {
  const owner = scopeOf(req) ?? (uuidOk(source?.ownerAgencyId) ? source.ownerAgencyId : null);
  if (!owner) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  return owner;
};

/** Both sides can be a pg Date or an ISO string: compare the instant, never the text. */
const msOf = (value: unknown) => (value === null || value === undefined ? null : new Date(value as any).getTime());

/** S1-268: the caller's contract must carry Transfer scope and the module must be on. */
const requireTransferModule = async (req: AuthedRequest) => {
  if (isPlatformWide(req.auth!.role)) return;
  await transferScope(pool, req.auth!.agencyId!);
};

const text = (value: unknown, max = 300) => typeof value === "string" ? value.trim().slice(0, max) : "";
const int = (value: unknown, min: number, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const bool = (value: unknown) => value === true || value === "1" || value === "true";

const uuidOk = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const iso = (value: unknown): string | null => {
  if (typeof value !== "string" || !value.trim()) return null;
  const when = Date.parse(value);
  return Number.isFinite(when) ? new Date(when).toISOString() : null;
};
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

const JOB_COLUMNS = `j.id, j.source, j.booking_id AS "bookingId", j.transfer_booking_id AS "transferBookingId",
  j.direction, j.service_date AS "serviceDate", j.airport, j.region, j.hotel_name AS "hotel", j.flight_number AS "flightNumber",
  j.flight_at AS "flightAt", j.pickup_at AS "pickupAt", j.pickup_source AS "pickupSource",
  j.pickup_review AS "pickupReview", j.from_point AS "fromPoint", j.to_point AS "toPoint",
  j.pax_adult AS "paxAdult", j.pax_child AS "paxChild", j.pax_infant AS "paxInfant",
  j.luggage, j.service_class AS "serviceClass", j.guest_name AS "guestName",
  j.guest_phone AS "guestPhone", j.note, j.status,
  j.vehicle_id AS "vehicleId", j.driver_id AS "driverId", j.greeter_id AS "greeterId",
  j.supplier_name AS "supplierName", j.supplier_contact AS "supplierContact", j.created_at AS "createdAt"`;

const scopedJob = async (db: Cli, id: string, owner: string | null) =>
  (await db.query(
    `SELECT ${JOB_COLUMNS}, j.owner_agency_id AS "ownerAgencyId" FROM transfer_ops_jobs j
      WHERE j.id = $1 AND ($2::uuid IS NULL OR j.owner_agency_id = $2::uuid)`, [id, owner])).rows[0];

const jobOr404 = async (db: Cli, id: string, owner: string | null) => {
  const job = await scopedJob(db, id, owner);
  if (!job) throw httpError(404, "NOT_FOUND");
  return job;
};

/**
 * S1-266 uses no row locks (repo invariant): every status or assignment write is one conditional
 * UPDATE keyed on the status that was read, so only one of two parallel requests changes the row.
 */
const crewOr404 = async (db: Cli, table: "transfer_vehicles" | "transfer_crew", id: unknown, owner: string) => {
  if (!uuidOk(id)) throw httpError(404, "NOT_FOUND");
  const row = (await db.query(`SELECT * FROM ${table} WHERE id = $1 AND owner_agency_id = $2`, [id, owner])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
};

/** S1-264 (G6): a fleet row scoped to the caller; a platform-wide caller may edit any operation's row. */
const fleetOr404 = async (db: Cli, table: "transfer_vehicles" | "transfer_crew", id: unknown, owner: string | null) => {
  if (!uuidOk(id)) throw httpError(404, "NOT_FOUND");
  const row = (await db.query(
    `SELECT * FROM ${table} WHERE id = $1 AND ($2::uuid IS NULL OR owner_agency_id = $2)`, [id, owner])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
};

/** Minutes before the flight for this airport-region pair (S1-265). */
const suggestionMinutes = async (db: Cli, owner: string, airport: string, region: string) =>
  (await db.query(
    `SELECT minutes_before FROM transfer_pickup_times
      WHERE owner_agency_id = $1 AND airport = $2 AND region = $3`, [owner, airport, region])).rows[0]?.minutes_before ?? null;

/** A departure needs an airport-region value; without one there is no suggestion, never the flight time. */
const suggestedPickup = (job: { direction: string; flightAt: string | Date | null }, minutes: number | null) => {
  if (!job.flightAt) return null;
  const at = new Date(job.flightAt).getTime();
  if (job.direction === "departure") return minutes === null ? null : new Date(at - minutes * 60_000).toISOString();
  return new Date(at).toISOString();
};

/** Region of the chosen hotel, for a manual job that does not name the region itself (S1-265). */
const hotelRegion = async (db: Cli, owner: string, hotelName: string) =>
  (await db.query(
    `SELECT upper(btrim(location)) AS region FROM hotels
      WHERE owner_agency_id = $1 AND lower(name) = lower($2)
      ORDER BY (status = 'active') DESC, created_at DESC LIMIT 1`, [owner, hotelName])).rows[0]?.region ?? "";

const history = (db: Cli, jobId: string, from: string | null, to: string, actor: string, note = "") =>
  db.query(`INSERT INTO transfer_job_status_history(job_id, from_status, to_status, actor_id, note) VALUES ($1,$2,$3,$4,$5)`,
    [jobId, from, to, actor, note]);

/** S1-267: the guest is told the new pick-up time through the existing mail outbox; no address, no mail. */
const notifyPickupChanged = async (db: Cli, jobId: string, owner: string, pickupAt: string, review: boolean) => {
  const to = (await db.query(
    `SELECT b.guest_email AS email FROM transfer_ops_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`,
    [jobId])).rows[0]?.email;
  if (!to) return;
  const line = `Your transfer pick-up time is ${pickupAt}${review ? " (the flight changed; the operation will confirm)" : ""}.`;
  try {
    await enqueueMail(db as any, {
      tenantId: await tenantOf(db as any, owner), kind: "transfer_pickup_time", to,
      idempotencyKey: `transfer-pickup:${jobId}:${pickupAt}`,
      mail: { subject: "Transfer pick-up time", text: line, html: `<p>${line}</p>` }
    });
  } catch { /* a mail problem must not fail the pick-up edit */ }
};

const TRANSITIONS: Record<string, string[]> = {
  planned: ["vehicle_assigned", "en_route", "cancelled"],
  vehicle_assigned: ["en_route", "cancelled", "no_show"],
  en_route: ["picked_up", "no_show", "cancelled"],
  picked_up: ["completed", "no_show"],
  completed: [],
  no_show: [],
  cancelled: []
};

const STATUSES = Object.keys(TRANSITIONS);

// ---------------------------------------------------------------------------------------------
// Fleet: vehicles, drivers and greeters (S1-264). Owned by the party that runs the operation.
// ---------------------------------------------------------------------------------------------
transferOpsRouter.get("/api/transfer-ops/vehicles", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const rows = (await pool.query(
    `SELECT id, plate, vehicle_type AS "vehicleType", capacity, active FROM transfer_vehicles
      WHERE owner_agency_id = $1 AND ($2::boolean OR active) ORDER BY plate`,
    [ownerFrom(req, req.query), bool(req.query.includeInactive)])).rows;
  res.json({ items: rows });
}));

transferOpsRouter.post("/api/transfer-ops/vehicles", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const body = req.body || {};
  const owner = ownerFrom(req, body);
  const plate = text(body.plate, 20).toUpperCase(), type = text(body.vehicleType, 40);
  const capacity = int(body.capacity, 1, 100);
  if (!plate || !type || capacity === null) throw httpError(400, "VALIDATION_FAILED");
  const row = await withTransaction(async client => {
    let inserted;
    try {
      inserted = (await client.query(
        `INSERT INTO transfer_vehicles(owner_agency_id, plate, vehicle_type, capacity)
         VALUES ($1,$2,$3,$4) RETURNING id, plate, vehicle_type AS "vehicleType", capacity`, [owner, plate, type, capacity])).rows[0];
    } catch (error: any) {
      if (error?.code === "23505") throw httpError(409, "PLATE_EXISTS");
      throw error;
    }
    await audit(client, req.auth!.sub, owner, "transfer_ops.vehicle.created", "transfer_vehicle", inserted.id, { after: inserted });
    return inserted;
  });
  res.status(201).json(row);
}));

/** S1-264 (G6): edit and retire a vehicle. Assigned jobs keep the vehicle they already have. */
transferOpsRouter.patch("/api/transfer-ops/vehicles/:id", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const body = req.body || {};
  const allowed = ["plate", "vehicleType", "capacity", "active"];
  if (!Object.keys(body).length || Object.keys(body).some(k => !allowed.includes(k))) throw httpError(400, "VALIDATION_FAILED");
  if (body.active !== undefined && typeof body.active !== "boolean") throw httpError(400, "VALIDATION_FAILED");
  const updated = await withTransaction(async client => {
    const before = await fleetOr404(client, "transfer_vehicles", id, scopeOf(req));
    const plate = body.plate !== undefined ? text(body.plate, 20).toUpperCase() : before.plate;
    const vehicleType = body.vehicleType !== undefined ? text(body.vehicleType, 40) : before.vehicle_type;
    const capacity = body.capacity !== undefined ? int(body.capacity, 1, 100) : before.capacity;
    if (!plate || !vehicleType || capacity === null) throw httpError(400, "VALIDATION_FAILED");
    const active = body.active !== undefined ? body.active : before.active;
    let row;
    try {
      row = (await client.query(
        `UPDATE transfer_vehicles SET plate = $2, vehicle_type = $3, capacity = $4, active = $5
          WHERE id = $1 AND owner_agency_id = $6
          RETURNING id, plate, vehicle_type AS "vehicleType", capacity, active`,
        [id, plate, vehicleType, capacity, active, before.owner_agency_id])).rows[0];
    } catch (error: any) {
      if (error?.code === "23505") throw httpError(409, "PLATE_EXISTS");
      throw error;
    }
    await audit(client, req.auth!.sub, before.owner_agency_id, "transfer_ops.vehicle.updated", "transfer_vehicle", id,
      { before: { plate: before.plate, vehicleType: before.vehicle_type, capacity: before.capacity, active: before.active }, after: row });
    return row;
  });
  res.json(updated);
}));

transferOpsRouter.get("/api/transfer-ops/crew", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const role = text(req.query.role, 20);
  if (role && role !== "driver" && role !== "greeter") throw httpError(400, "VALIDATION_FAILED");
  const rows = (await pool.query(
    `SELECT id, role, name, phone, active FROM transfer_crew
      WHERE owner_agency_id = $1 AND ($2 = '' OR role = $2) AND ($3::boolean OR active) ORDER BY role, name`,
    [ownerFrom(req, req.query), role, bool(req.query.includeInactive)])).rows;
  res.json({ items: rows });
}));

transferOpsRouter.post("/api/transfer-ops/crew", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const body = req.body || {};
  const owner = ownerFrom(req, body);
  const role = text(body.role, 20), name = text(body.name, 120), phone = text(body.phone, 40);
  if (!["driver", "greeter"].includes(role) || !name) throw httpError(400, "VALIDATION_FAILED");
  const row = await withTransaction(async client => {
    const inserted = (await client.query(
      `INSERT INTO transfer_crew(owner_agency_id, role, name, phone) VALUES ($1,$2,$3,$4)
       RETURNING id, role, name, phone`, [owner, role, name, phone])).rows[0];
    await audit(client, req.auth!.sub, owner, "transfer_ops.crew.created", "transfer_crew", inserted.id, { after: inserted });
    return inserted;
  });
  res.status(201).json(row);
}));

/** S1-264 (G6): edit a crew member's name, phone or active flag; role is fixed by the assignments. */
transferOpsRouter.patch("/api/transfer-ops/crew/:id", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const body = req.body || {};
  const allowed = ["name", "phone", "active"];
  if (!Object.keys(body).length || Object.keys(body).some(k => !allowed.includes(k))) throw httpError(400, "VALIDATION_FAILED");
  if (body.active !== undefined && typeof body.active !== "boolean") throw httpError(400, "VALIDATION_FAILED");
  const updated = await withTransaction(async client => {
    const before = await fleetOr404(client, "transfer_crew", id, scopeOf(req));
    const name = body.name !== undefined ? text(body.name, 120) : before.name;
    const phone = body.phone !== undefined ? text(body.phone, 40) : before.phone;
    if (!name) throw httpError(400, "VALIDATION_FAILED");
    const active = body.active !== undefined ? body.active : before.active;
    const row = (await client.query(
      `UPDATE transfer_crew SET name = $2, phone = $3, active = $4
        WHERE id = $1 AND owner_agency_id = $5
        RETURNING id, role, name, phone, active`,
      [id, name, phone, active, before.owner_agency_id])).rows[0];
    await audit(client, req.auth!.sub, before.owner_agency_id, "transfer_ops.crew.updated", "transfer_crew", id,
      { before: { name: before.name, phone: before.phone, active: before.active }, after: row });
    return row;
  });
  res.json(updated);
}));

// ---------------------------------------------------------------------------------------------
// Pick-up minutes per airport-region (S1-265).
// ---------------------------------------------------------------------------------------------
transferOpsRouter.get("/api/transfer-ops/pickup-times", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const rows = (await pool.query(
    `SELECT airport, region, minutes_before AS "minutesBefore" FROM transfer_pickup_times
      WHERE owner_agency_id = $1 ORDER BY airport, region`, [ownerFrom(req, req.query)])).rows;
  res.json({ items: rows });
}));

transferOpsRouter.put("/api/transfer-ops/pickup-times", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const body = req.body || {};
  const owner = ownerFrom(req, body);
  const airport = text(body.airport, 40).toUpperCase(), region = text(body.region, 80).toUpperCase();
  const minutes = int(body.minutesBefore, 0, 720);
  if (!airport || !region || minutes === null) throw httpError(400, "VALIDATION_FAILED");
  const row = await withTransaction(async client => {
    const row = (await client.query(
      `INSERT INTO transfer_pickup_times(owner_agency_id, airport, region, minutes_before, updated_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (owner_agency_id, airport, region)
       DO UPDATE SET minutes_before = EXCLUDED.minutes_before, updated_at = now(), updated_by = EXCLUDED.updated_by
       RETURNING airport, region, minutes_before AS "minutesBefore"`, [owner, airport, region, minutes, req.auth!.sub])).rows[0];
    await audit(client, req.auth!.sub, owner, "transfer_ops.pickup_time.updated", "transfer_pickup_time", `${airport}:${region}`, { after: row });
    return row;
  });
  res.json(row);
}));

// ---------------------------------------------------------------------------------------------
// Manual job (S1-269) and the daily board (S1-263).
// ---------------------------------------------------------------------------------------------
transferOpsRouter.post("/api/transfer-ops/jobs", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const body = req.body || {};
  const owner = scopeOf(req) ?? (uuidOk(body.ownerAgencyId) ? body.ownerAgencyId : null);
  if (!owner) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  const direction = text(body.direction, 20);
  if (!["arrival", "departure", "inter_hotel"].includes(direction)) throw httpError(400, "VALIDATION_FAILED");
  const fromPoint = text(body.fromPoint, 160), toPoint = text(body.toPoint, 160);
  const paxAdult = int(body.pax?.adults ?? body.paxAdult, 1, 99);
  const paxChild = int(body.pax?.children ?? body.paxChild, 0, 99) ?? 0;
  const paxInfant = int(body.pax?.infants ?? body.paxInfant, 0, 99) ?? 0;
  const luggage = int(body.luggage, 0, 99) ?? 0;
  const serviceClass = text(body.serviceClass, 20) || "private";
  const flightNumber = text(body.flightNumber, 40).toUpperCase() || null;
  const flightAt = iso(body.flightAt);
  const fields: Record<string, string> = {};
  if (!fromPoint) fields.fromPoint = "REQUIRED";
  if (!toPoint) fields.toPoint = "REQUIRED";
  if (paxAdult === null) fields.pax = "REQUIRED";
  if (!["private", "shared", "vip"].includes(serviceClass)) fields.serviceClass = "INVALID";
  if ((flightNumber === null) !== (flightAt === null)) fields.flight = "PAIR_REQUIRED";
  if (Object.keys(fields).length) throw httpError(400, "VALIDATION_FAILED", { fields });
  const bookingId = uuidOk(body.bookingId) ? body.bookingId : null;
  if (bookingId) {
    const exists = (await pool.query("SELECT 1 FROM bookings WHERE id = $1 AND agency_id = $2", [bookingId, owner])).rowCount;
    if (!exists) throw httpError(404, "NOT_FOUND");
  }
  const airport = text(body.airport, 40).toUpperCase();
  const hotelName = text(body.hotelName, 160);
  const region = text(body.region, 80).toUpperCase() || (hotelName ? await hotelRegion(pool, owner, hotelName) : "");
  const manualPickup = iso(body.pickupAt);
  const created = await withTransaction(async client => {
    const minutes = await suggestionMinutes(client, owner, airport, region);
    const suggested = suggestedPickup({ direction, flightAt }, typeof minutes === "number" ? minutes : null);
    const pickupAt = manualPickup ?? suggested;
    // A job always belongs to a service date: explicit, else the flight day, else the pick-up day.
    const serviceDate = isDate(body.serviceDate) ? body.serviceDate
      : flightAt ? flightAt.slice(0, 10)
      : pickupAt ? new Date(pickupAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const row = (await client.query(
      `INSERT INTO transfer_ops_jobs(owner_agency_id, source, booking_id, direction, airport, region, service_date, hotel_name,
         flight_number, flight_at, pickup_at, pickup_source, from_point, to_point,
         pax_adult, pax_child, pax_infant, luggage, service_class, guest_name, guest_phone, note, created_by)
       VALUES ($1,'manual',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       RETURNING id`,
      [owner, bookingId, direction, airport, region, serviceDate, hotelName,
        flightNumber, flightAt, pickupAt, manualPickup ? "manual" : "suggested",
        fromPoint, toPoint, paxAdult, paxChild, paxInfant, luggage, serviceClass,
        text(body.guestName, 160), text(body.guestPhone, 40), text(body.note, 1000), req.auth!.sub])).rows[0];
    await history(client, row.id, null, "planned", req.auth!.sub!);
    await audit(client, req.auth!.sub, owner, "transfer_ops.job.created", "transfer_ops_job", row.id, { after: { source: "manual", direction } });
    return row;
  });
  res.status(201).json(await scopedJob(pool, created.id, owner));
}));

/** S1-263: arrivals and departures grouped by flight, inter-hotel separately. */
transferOpsRouter.get("/api/transfer-ops/board", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const owner = ownerFrom(req, req.query);
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const filters: unknown[] = [owner, date];
  const where = ["j.owner_agency_id = $1"];
  if (text(req.query.airport, 40)) { filters.push(text(req.query.airport, 40).toUpperCase()); where.push(`j.airport = $${filters.length}`); }
  if (text(req.query.region, 80)) { filters.push(text(req.query.region, 80).toUpperCase()); where.push(`j.region = $${filters.length}`); }
  if (text(req.query.hotel, 160)) { filters.push(text(req.query.hotel, 160)); where.push(`j.hotel_name ILIKE '%' || $${filters.length} || '%'`); }
  if (text(req.query.type, 20)) { filters.push(text(req.query.type, 20)); where.push(`j.service_class = $${filters.length}`); }
  if (text(req.query.status, 20)) { filters.push(text(req.query.status, 20)); where.push(`j.status = $${filters.length}`); }
  if (bool(req.query.unassigned)) where.push("j.vehicle_id IS NULL AND j.driver_id IS NULL");
  if (bool(req.query.pickupMissing)) where.push("j.pickup_at IS NULL");
  const rows = (await pool.query(
    `SELECT ${JOB_COLUMNS},
            v.plate, v.vehicle_type AS "vehicleType", v.capacity,
            d.name AS "driverName", d.phone AS "driverPhone", g.name AS "greeterName"
       FROM transfer_ops_jobs j
       LEFT JOIN transfer_vehicles v ON v.id = j.vehicle_id
       LEFT JOIN transfer_crew d ON d.id = j.driver_id
       LEFT JOIN transfer_crew g ON g.id = j.greeter_id
      WHERE ${where.join(" AND ")}
        AND j.service_date = $2::date
      ORDER BY coalesce(j.flight_at, j.pickup_at), j.guest_name`, filters)).rows;
  const groups = (direction: string) => {
    const out = new Map<string, { flightNumber: string | null; flightAt: string | null; items: any[] }>();
    for (const row of rows.filter(r => r.direction === direction)) {
      const key = `${row.flightNumber ?? ""}|${row.flightAt ? new Date(row.flightAt).toISOString() : ""}`;
      if (!out.has(key)) out.set(key, { flightNumber: row.flightNumber, flightAt: row.flightAt, items: [] });
      out.get(key)!.items.push(row);
    }
    return [...out.values()];
  };
  res.json({ date, airport: text(req.query.airport, 40).toUpperCase() || null, arrivals: groups("arrival"), departures: groups("departure"), interHotel: groups("inter_hotel") });
}));

/** S1-263 (G5): one job by id, tenant-scoped like every other job route. */
transferOpsRouter.get("/api/transfer-ops/jobs/:id", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  res.json(await jobOr404(pool, uuidParam(req, "NOT_FOUND"), scopeOf(req)));
}));

// ---------------------------------------------------------------------------------------------
// Flight info edit (S1-262): audited; a manual pick-up is flagged "review", never overwritten.
// ---------------------------------------------------------------------------------------------
transferOpsRouter.patch("/api/transfer-ops/jobs/:id", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const owner = scopeOf(req);
  const id = uuidParam(req, "NOT_FOUND");
  const body = req.body || {};
  const allowed = ["flightNumber", "flightAt", "pickupAt", "note", "guestPhone", "luggage"];
  if (Object.keys(body).some(k => !allowed.includes(k))) throw httpError(400, "VALIDATION_FAILED");
  const updated = await withTransaction(async client => {
    const before = await jobOr404(client, id, owner);
    const flightNumber = body.flightNumber !== undefined ? text(body.flightNumber, 40).toUpperCase() || null : before.flightNumber;
    const flightAt = body.flightAt !== undefined ? iso(body.flightAt) : before.flightAt;
    if ((flightNumber === null) !== (flightAt === null)) throw httpError(400, "FLIGHT_PAIR_REQUIRED");
    const flightChanged = flightNumber !== before.flightNumber || msOf(flightAt) !== msOf(before.flightAt);
    const manualPickup = body.pickupAt !== undefined ? iso(body.pickupAt) : null;
    if (body.pickupAt !== undefined && !manualPickup) throw httpError(400, "VALIDATION_FAILED");
    const minutes = await suggestionMinutes(client, before.ownerAgencyId, before.airport, before.region);
    const suggested = suggestedPickup({ direction: before.direction, flightAt }, typeof minutes === "number" ? minutes : null);
    let pickupAt = manualPickup ?? before.pickupAt;
    let pickupSource = manualPickup ? "manual" : before.pickupSource;
    let pickupReview = manualPickup ? false : before.pickupReview;
    if (flightChanged && !manualPickup) {
      if (before.pickupSource === "manual") pickupReview = true;
      else { pickupAt = suggested; pickupSource = "suggested"; pickupReview = false; }
    }
    const row = (await client.query(
      `UPDATE transfer_ops_jobs SET flight_number = $2, flight_at = $3, pickup_at = $4, pickup_source = $5,
         pickup_review = $6, note = $7, guest_phone = $8, luggage = $9, updated_at = now(),
         flight_updated_at = CASE WHEN $10 THEN now() ELSE flight_updated_at END,
         flight_updated_by = CASE WHEN $10 THEN $11::uuid ELSE flight_updated_by END
       WHERE id = $1 RETURNING id`,
      [id, flightNumber, flightAt, pickupAt, pickupSource, pickupReview,
        body.note !== undefined ? text(body.note, 1000) : before.note,
        body.guestPhone !== undefined ? text(body.guestPhone, 40) : before.guestPhone,
        body.luggage !== undefined ? (int(body.luggage, 0, 99) ?? before.luggage) : before.luggage,
        flightChanged, req.auth!.sub])).rows[0];
    if (flightChanged)
      await audit(client, req.auth!.sub, before.ownerAgencyId, "transfer_ops.flight.updated", "transfer_ops_job", id,
        { before: { flightNumber: before.flightNumber, flightAt: before.flightAt }, after: { flightNumber, flightAt } });
    if (manualPickup)
      await audit(client, req.auth!.sub, before.ownerAgencyId, "transfer_ops.pickup.updated", "transfer_ops_job", id,
        { before: { pickupAt: before.pickupAt }, after: { pickupAt: manualPickup } });
    if (pickupAt && msOf(pickupAt) !== msOf(before.pickupAt))
      await notifyPickupChanged(client, id, before.ownerAgencyId, pickupAt, pickupReview);
    return row;
  });
  res.json(await scopedJob(pool, updated.id, owner));
}));

// ---------------------------------------------------------------------------------------------
// Assignment (S1-264): capacity overflow is refused, overlapping vehicle/driver is flagged.
// ---------------------------------------------------------------------------------------------
transferOpsRouter.post("/api/transfer-ops/jobs/:id/assign", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const body = req.body || {};
  const result = await withTransaction(async client => {
    const job = await jobOr404(client, id, scopeOf(req));
    const owner = job.ownerAgencyId;
    const pax = Number(job.paxAdult) + Number(job.paxChild) + Number(job.paxInfant);
    let vehicleId = job.vehicleId, driverId = job.driverId, greeterId = job.greeterId;
    const warnings: string[] = [];
    if (body.vehicleId !== undefined) {
      if (body.vehicleId === null) vehicleId = null;
      else {
        const vehicle = await crewOr404(client, "transfer_vehicles", body.vehicleId, owner);
        if (Number(vehicle.capacity) < pax) throw httpError(409, "CAPACITY_EXCEEDED");
        vehicleId = vehicle.id;
      }
    }
    if (body.driverId !== undefined) driverId = body.driverId === null ? null : (await crewOr404(client, "transfer_crew", body.driverId, owner)).id;
    if (body.greeterId !== undefined) greeterId = body.greeterId === null ? null : (await crewOr404(client, "transfer_crew", body.greeterId, owner)).id;
    const anchor = job.flightAt ?? job.pickupAt;
    if (anchor && (vehicleId || driverId || greeterId)) {
      const clash = (await client.query(
        `SELECT 1 FROM transfer_ops_jobs x
          WHERE x.id <> $1 AND x.owner_agency_id = $2 AND x.status NOT IN ('completed','cancelled')
            AND (($3::uuid IS NOT NULL AND x.vehicle_id = $3::uuid)
              OR ($4::uuid IS NOT NULL AND x.driver_id = $4::uuid)
              OR ($6::uuid IS NOT NULL AND x.greeter_id = $6::uuid))
            AND COALESCE(x.flight_at, x.pickup_at) IS NOT NULL
            AND COALESCE(x.flight_at, x.pickup_at) BETWEEN $5::timestamptz - interval '2 hours' AND $5::timestamptz + interval '2 hours'`,
        [id, owner, vehicleId, driverId, anchor, greeterId])).rowCount;
      if (clash) {
        if (vehicleId) warnings.push("VEHICLE_OVERLAP");
        if (driverId) warnings.push("DRIVER_OVERLAP");
        if (greeterId) warnings.push("GREETER_OVERLAP");
      }
    }
    const supplierName = body.supplier?.name !== undefined ? text(body.supplier.name, 160) : job.supplierName;
    const supplierContact = body.supplier?.contact !== undefined ? text(body.supplier.contact, 160) : job.supplierContact;
    const status = job.status === "planned" && (vehicleId || driverId || supplierName) ? "vehicle_assigned" : job.status;
    const moved = await client.query(
      `UPDATE transfer_ops_jobs SET vehicle_id = $2, driver_id = $3, greeter_id = $4,
         supplier_name = $5, supplier_contact = $6, status = $7, updated_at = now()
       WHERE id = $1 AND status = $8`,
      [id, vehicleId, driverId, greeterId, supplierName, supplierContact, status, job.status]);
    if (moved.rowCount === 0) throw httpError(409, "CONCURRENT_UPDATE");
    if (status !== job.status) await history(client, id, job.status, status, req.auth!.sub!);
    await audit(client, req.auth!.sub, owner, "transfer_ops.assignment.updated", "transfer_ops_job", id,
      { after: { vehicleId, driverId, greeterId, supplierName, warnings } });
    return { warnings };
  });
  res.json({ ...(await scopedJob(pool, id, scopeOf(req))), warnings: result.warnings });
}));

// ---------------------------------------------------------------------------------------------
// Status transitions (S1-266): planned -> vehicle assigned -> en route -> picked up -> completed,
// plus no-show and cancel. Every transition keeps the actor and the time.
// ---------------------------------------------------------------------------------------------
transferOpsRouter.post("/api/transfer-ops/jobs/:id/status", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  const status = text(req.body?.status, 20);
  if (!STATUSES.includes(status)) throw httpError(400, "INVALID_STATUS");
  await withTransaction(async client => {
    const job = await jobOr404(client, id, scopeOf(req));
    if (!TRANSITIONS[job.status]!.includes(status)) throw httpError(409, "INVALID_TRANSITION", { from: job.status, to: status });
    const moved = await client.query(
      "UPDATE transfer_ops_jobs SET status = $2, updated_at = now() WHERE id = $1 AND status = $3", [id, status, job.status]);
    if (moved.rowCount === 0) throw httpError(409, "INVALID_TRANSITION", { from: job.status, to: status });
    await history(client, id, job.status, status, req.auth!.sub!, text(req.body?.note, 500));
    await audit(client, req.auth!.sub, job.ownerAgencyId, "transfer_ops.status.changed", "transfer_ops_job", id,
      { before: { status: job.status }, after: { status } });
  });
  res.json(await scopedJob(pool, id, scopeOf(req)));
}));

transferOpsRouter.get("/api/transfer-ops/jobs/:id/history", ...access, h(async (req, res) => {
  await requireTransferModule(req);
  const id = uuidParam(req, "NOT_FOUND");
  await jobOr404(pool, id, scopeOf(req));
  const rows = (await pool.query(
    `SELECT from_status AS "from", to_status AS "to", actor_id AS "actorId", note, created_at AS "createdAt"
       FROM transfer_job_status_history WHERE job_id = $1 ORDER BY created_at, id`, [id])).rows;
  res.json({ items: rows });
}));

// ---------------------------------------------------------------------------------------------
// Outputs (S1-267). CSV only, same BOM + Content-Disposition convention as the report layer.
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

const outputRows = async (req: AuthedRequest) => {
  await requireTransferModule(req);
  const owner = ownerFrom(req, req.query);
  const date = isDate(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
  const airport = text(req.query.airport, 40).toUpperCase();
  const rows = (await pool.query(
    `SELECT ${JOB_COLUMNS}, v.plate, d.name AS "driverName", d.phone AS "driverPhone"
       FROM transfer_ops_jobs j
       LEFT JOIN transfer_vehicles v ON v.id = j.vehicle_id
       LEFT JOIN transfer_crew d ON d.id = j.driver_id
      WHERE j.owner_agency_id = $1 AND j.service_date = $2::date
        AND ($3 = '' OR j.airport = $3) AND j.status <> 'cancelled'
      ORDER BY v.plate NULLS LAST, j.pickup_at, j.hotel_name`, [owner, date, airport])).rows;
  return { rows, date };
};

transferOpsRouter.get("/api/transfer-ops/outputs/driver-sheet.csv", ...access, h(async (req, res) => {
  const { rows, date } = await outputRows(req);
  sendCsv(res, `driver-sheet-${date}.csv`,
    ["plate", "driverName", "driverPhone", "flightNumber", "pickupAt", "hotel", "guestName", "guestPhone", "paxAdult", "paxChild", "paxInfant", "note"], rows);
}));

transferOpsRouter.get("/api/transfer-ops/outputs/hotel-list.csv", ...access, h(async (req, res) => {
  const { rows, date } = await outputRows(req);
  sendCsv(res, `hotel-pickup-${date}.csv`,
    ["hotel", "pickupAt", "flightNumber", "guestName", "paxAdult", "plate", "driverName", "status"], rows);
}));

transferOpsRouter.get("/api/transfer-ops/outputs/signs.csv", ...access, h(async (req, res) => {
  const { rows, date } = await outputRows(req);
  sendCsv(res, `greeting-signs-${date}.csv`, ["guestName", "flightNumber", "flightAt", "hotel", "paxAdult"], rows);
}));

transferOpsRouter.get("/api/transfer-ops/outputs/daily-report.csv", ...access, h(async (req, res) => {
  const { rows, date } = await outputRows(req);
  sendCsv(res, `transfer-daily-${date}.csv`,
    ["direction", "flightNumber", "flightAt", "pickupAt", "hotel", "guestName", "paxAdult", "status", "note"], rows);
}));
