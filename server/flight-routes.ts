// FL1a (S1-150, S1-153 API): flight contracts loaded by a DMC. This router is the management surface for
// POST /api/admin/flights/contracts (form input), the owner-scoped list and the detail read.
// Authorization: platform roles are platform-wide; master_agency needs the effective Flight permission
// (contract services ∩ package matrix ∩ department role ∩ agency toggle). Every other role is refused.
// A foreign contract hides behind the same 404 as an absent one. Each write is transactional and audited.
import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, roles, uuidParam } from "./http";
import { h } from "./admin-routes";
import { fromRow, PERMISSION_SQL } from "./permissions";
import { isCalendarDate, UUID_RE } from "./validation";

export const flightRouter = Router();

const managers = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;
const CODE_RE = /^[A-Z0-9_-]{1,40}$/;
const IATA_RE = /^[A-Z]{3}$/;
const CANCELLATION_TYPES = ["no_show", "cancellable", "partially_cancellable"];
const KINDS = ["charter", "scheduled"];
const STATUSES = ["draft", "active", "inactive"];

type Db = { query: PoolClient["query"] };

/** Owner agency of a flight contract; 404 when it is absent or the actor may not manage it. */
export async function ownedFlight(db: Db, req: AuthedRequest, sql: string, id: string) {
  const row = (await db.query(sql, [id])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  if (!isPlatformWide(req.auth!.role) && row.owner_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  return row as { owner_agency_id: string; flight_id: string };
}
export const FLIGHT_SQL = "SELECT id AS flight_id, owner_agency_id FROM flight_contracts WHERE id = $1";

/** S1-153: Flight is toggle-gated, so a DMC without the effective module sees no flight route at all.
 *  Platform roles are platform-wide by role and pass without a matrix lookup. */
export async function requireFlight(db: Db, req: AuthedRequest) {
  if (isPlatformWide(req.auth!.role)) return;
  if (req.auth!.role !== "master_agency" || !req.auth!.agencyId) throw httpError(403, "FORBIDDEN");
  const row = (await db.query(PERMISSION_SQL, [req.auth!.agencyId, req.auth!.role, req.auth!.sub, ["flight"]])).rows[0];
  if (!row || !fromRow(row)) throw httpError(403, "FLIGHT_SCOPE_MISSING");
}

const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const optDate = (v: unknown) => v === undefined || v === null || isCalendarDate(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

interface FareInput {
  kind: string; flight_no: string; airline_name: string; origin_iata: string; destination_iata: string;
  aircraft_type: string | null; capacity: number | null; baggage_kg: number | null; cabin_class: string;
  net_fare_minor: number; release_days: number | null; status: string;
}

/** Validates one fare row. Returns null when any field is wrong, so the caller can answer 400 without a write. */
function parseFare(raw: unknown): FareInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const f = raw as Record<string, unknown>;
  const kind = text(f.kind), flightNo = text(f.flightNo), origin = text(f.originIata), destination = text(f.destinationIata);
  const cabin = text(f.cabinClass);
  const aircraft = f.aircraftType === undefined || f.aircraftType === null ? null : text(f.aircraftType);
  const capacity = f.capacity === undefined || f.capacity === null ? null : f.capacity;
  const baggage = f.baggageKg === undefined || f.baggageKg === null ? null : f.baggageKg;
  const release = f.releaseDays === undefined || f.releaseDays === null ? null : f.releaseDays;
  if (!KINDS.includes(kind) || !flightNo || flightNo.length > 20) return null;
  if (!IATA_RE.test(origin) || !IATA_RE.test(destination) || origin === destination) return null;
  if (!cabin || cabin.length > 60) return null;
  if (aircraft !== null && aircraft.length > 60) return null;
  if (capacity !== null && !isInt(capacity, 1, 900)) return null;
  if (baggage !== null && !isInt(baggage, 0, 100)) return null;
  if (release !== null && !isInt(release, 0, 365)) return null;
  if (!isInt(f.netFareMinor, 0, Number.MAX_SAFE_INTEGER)) return null;
  const status = f.status === undefined ? "draft" : String(f.status);
  if (!STATUSES.includes(status)) return null;
  return {
    kind, flight_no: flightNo, airline_name: text(f.airlineName), origin_iata: origin, destination_iata: destination,
    aircraft_type: aircraft, capacity: capacity as number | null, baggage_kg: baggage as number | null,
    cabin_class: cabin, net_fare_minor: f.netFareMinor as number, release_days: release as number | null, status
  };
}

flightRouter.post("/api/admin/flights/contracts", ...managers, h(async (req, res) => {
  await requireFlight(pool, req);
  const b = (req.body || {}) as Record<string, unknown>;
  const fields: Record<string, boolean> = {};

  const code = text(b.code), name = text(b.name);
  if (!CODE_RE.test(code)) fields.code = true;
  if (!name || name.length > 200) fields.name = true;
  if (typeof b.currency !== "string" || !/^[A-Z]{3}$/.test(b.currency)) fields.currency = true;
  if (!optDate(b.validFrom)) fields.validFrom = true;
  if (!optDate(b.validTo)) fields.validTo = true;
  if (isCalendarDate(b.validFrom) && isCalendarDate(b.validTo) && b.validTo < b.validFrom) fields.validTo = true;
  if (typeof b.cancellationType !== "string" || !CANCELLATION_TYPES.includes(b.cancellationType)) fields.cancellationType = true;
  if (b.status !== undefined && !STATUSES.includes(String(b.status))) fields.status = true;
  if (b.cancellationPolicy !== undefined && (b.cancellationPolicy === null || typeof b.cancellationPolicy !== "object"
      || Array.isArray(b.cancellationPolicy))) fields.cancellationPolicy = true;
  if (!Array.isArray(b.fares) || !b.fares.length) fields.fares = true;

  const fares: FareInput[] = [];
  if (Array.isArray(b.fares)) {
    for (const raw of b.fares) {
      const fare = parseFare(raw);
      if (!fare) { fields.fares = true; break; }
      fares.push(fare);
    }
  }
  if (Object.keys(fields).length) throw httpError(400, "INVALID_FLIGHT_CONTRACT", { fields });

  const platformActor = isPlatformWide(req.auth!.role);
  const ownerId = platformActor ? text(b.ownerAgencyId) : req.auth!.agencyId!;
  if (!UUID_RE.test(ownerId)) throw httpError(400, "INVALID_FLIGHT_CONTRACT", { fields: { ownerAgencyId: true } });

  if (!(await pool.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [b.currency])).rowCount)
    throw httpError(400, "CURRENCY_NOT_SUPPORTED", { fields: { currency: true } });

  const id = randomUUID();
  const row = await withTransaction(async client => {
    const owner = (await client.query("SELECT id FROM agencies WHERE id = $1", [ownerId])).rows[0];
    if (!owner) throw httpError(400, "INVALID_FLIGHT_CONTRACT", { fields: { ownerAgencyId: true } });
    if ((await client.query("SELECT 1 FROM flight_contracts WHERE owner_agency_id = $1 AND code = $2",
                            [ownerId, code])).rowCount) throw httpError(409, "FLIGHT_CONTRACT_DUPLICATE");

    await client.query(
      `INSERT INTO flight_contracts(id, owner_agency_id, loaded_by_agency_id, dmc_contract_id, code, name, currency,
              valid_from, valid_to, cancellation_type, cancellation_policy, status, import_meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13::jsonb)`,
      [id, ownerId, req.auth!.agencyId ?? ownerId,
       typeof b.dmcContractId === "string" && UUID_RE.test(b.dmcContractId) ? b.dmcContractId : null,
       code, name, b.currency, isCalendarDate(b.validFrom) ? b.validFrom : null,
       isCalendarDate(b.validTo) ? b.validTo : null, b.cancellationType,
       JSON.stringify(b.cancellationPolicy ?? {}), b.status ?? "draft",
       b.importMeta === undefined ? null : JSON.stringify(b.importMeta)]);

    for (const f of fares) {
      await client.query(
        `INSERT INTO flight_fares(flight_contract_id, kind, flight_no, airline_name, origin_iata, destination_iata,
                aircraft_type, capacity, baggage_kg, cabin_class, net_fare_minor, release_days, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [id, f.kind, f.flight_no, f.airline_name, f.origin_iata, f.destination_iata, f.aircraft_type, f.capacity,
         f.baggage_kg, f.cabin_class, f.net_fare_minor, f.release_days, f.status]);
    }

    await audit(client, req.auth!.sub, ownerId, "flight_contract.created", "flight_contract", id,
                { after: { id, code, name, status: b.status ?? "draft", fareCount: fares.length } });
    return (await client.query("SELECT * FROM flight_contracts WHERE id = $1", [id])).rows[0];
  });
  res.status(201).json(row);
}));

// List is an array of the caller's contracts; the platform roles see every agency, a DMC only its own.
flightRouter.get("/api/admin/flights/contracts", ...managers, h(async (req, res) => {
  await requireFlight(pool, req);
  const platformActor = isPlatformWide(req.auth!.role);
  const rows = (await pool.query(
    `SELECT c.*, (SELECT count(*)::int FROM flight_fares f WHERE f.flight_contract_id = c.id) AS fare_count
       FROM flight_contracts c
      WHERE $1::boolean OR c.owner_agency_id = $2
      ORDER BY c.created_at DESC, c.code`, [platformActor, req.auth!.agencyId])).rows;
  res.json(rows);
}));

flightRouter.get("/api/admin/flights/contracts/:id", ...managers, h(async (req, res) => {
  await requireFlight(pool, req);
  const id = uuidParam(req);
  await ownedFlight(pool, req, FLIGHT_SQL, id);
  const contract = (await pool.query("SELECT * FROM flight_contracts WHERE id = $1", [id])).rows[0];
  const fares = (await pool.query(
    "SELECT * FROM flight_fares WHERE flight_contract_id = $1 ORDER BY kind, flight_no, origin_iata, destination_iata",
    [id])).rows;
  res.json({ ...contract, fares });
}));
