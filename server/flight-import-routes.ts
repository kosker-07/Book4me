// FL1c (S1-151): Excel import of a flight contract. Step 1 (preview) stores the parsed plan and writes no
// contract. Step 2 (confirm) writes the valid rows as one flight contract plus its fares in one transaction;
// invalid rows stay offline. The loader is platform code (no AI).
// Access mirrors the flight management surface: system_admin/back_office on behalf of a DMC, master_agency
// for its own DMC with the effective Flight permission. A foreign import answers exactly like a missing one.
import express, { Router } from "express";
import { createHash } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { h, managers } from "./admin-routes";
import { UUID_RE } from "./validation";
import { requireFlight } from "./flight-routes";
import { ContractPlan, FlightSheet, readFlightSheet } from "./flight-import/flight-sheet";

export const flightImportRouter = Router();
const MAX_BYTES = 10 * 1024 * 1024;
const raw = express.raw({ type: () => true, limit: MAX_BYTES + 1 });

async function ownerFor(req: AuthedRequest, requested: unknown): Promise<string> {
  if (!isPlatformWide(req.auth!.role)) return req.auth!.agencyId!;
  if (typeof requested !== "string" || !UUID_RE.test(requested)) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  const dmc = (await pool.query("SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [requested])).rowCount;
  if (!dmc) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  return requested;
}

const scope = (req: AuthedRequest) => isPlatformWide(req.auth!.role)
  ? { sql: "true", params: [] as unknown[] } : { sql: "owner_agency_id = $2", params: [req.auth!.agencyId] };

const summarize = (contracts: ContractPlan[]) => contracts.map(c => ({
  code: c.code, name: c.name, currency: c.currency, cancellationType: c.cancellationType,
  validFrom: c.validFrom, validTo: c.validTo,
  fares: c.fares.map(f => ({ row: f.row, flightNo: f.flightNo, kind: f.kind, origin: f.origin, destination: f.destination,
    cabinClass: f.cabinClass, netFareMinor: f.netFareMinor, capacity: f.capacity, allotment: f.allotment }))
}));

flightImportRouter.post("/api/flights/import/preview", ...managers, raw, h(async (req, res) => {
  await requireFlight(pool, req);
  const owner = await ownerFor(req, req.query.ownerAgencyId);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  let sheet: FlightSheet;
  try { sheet = readFlightSheet(file); }
  catch (e) {
    const code = String((e as Error).message);
    if (code === "FILE_TOO_LARGE") throw httpError(413, code);
    throw httpError(400, "UNSUPPORTED_FLIGHT_SHEET");
  }
  const sha = createHash("sha256").update(file).digest("hex");
  const done = (await pool.query(
    "SELECT id FROM contract_imports WHERE owner_agency_id = $1 AND file_sha256 = $2 AND kind = 'flight' AND status = 'confirmed'",
    [owner, sha])).rows[0];
  if (done) throw httpError(409, "DUPLICATE_IMPORT", { importId: done.id });
  let fileName = String(req.headers["x-file-name"] ?? "");
  try { fileName = decodeURIComponent(fileName); } catch { /* keep as sent */ }
  fileName = fileName.slice(0, 200);
  const id = (await pool.query(
    `INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview, kind)
     VALUES ($1,$2,$3,$4,$5,'flight') RETURNING id`,
    [owner, req.auth!.sub, fileName, sha, JSON.stringify(sheet)])).rows[0].id;
  res.status(201).json({ importId: id, sha256: sha, contracts: summarize(sheet.contracts), errors: sheet.errors,
    rowCount: sheet.rowCount });
}));

flightImportRouter.get("/api/flights/imports", ...managers, h(async (req, res) => {
  await requireFlight(pool, req);
  const s = scope(req);
  const rows = (await pool.query(
    `SELECT id, owner_agency_id, file_name, status, created_at, confirmed_at, result FROM contract_imports
      WHERE kind = 'flight' AND ${s.sql === "true" ? "true" : "owner_agency_id = $1"} ORDER BY created_at DESC LIMIT 100`,
    s.sql === "true" ? [] : s.params)).rows;
  res.json({ items: rows });
}));

flightImportRouter.post("/api/flights/import/:id/confirm", ...managers, h(async (req, res) => {
  await requireFlight(pool, req);
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), s = scope(req);
  const imp = (await pool.query(
    `SELECT * FROM contract_imports WHERE id = $1 AND kind = 'flight' AND ${s.sql}`, [id, ...s.params])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");

  const sheet: FlightSheet = imp.preview;
  const importMeta = { source: "excel-import", importId: id, fileName: imp.file_name, sha256: imp.file_sha256 };
  const result = await withTransaction(async (client) => {
    const lock = await client.query(
      "UPDATE contract_imports SET status = 'confirmed', confirmed_at = now() WHERE id = $1 AND status = 'preview' RETURNING id",
      [id]);
    if (!lock.rowCount) throw httpError(409, "ALREADY_CONFIRMED");
    let loaded = 0;
    const contracts: unknown[] = [];
    for (const c of sheet.contracts) {
      if (!(await client.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [c.currency])).rowCount)
        throw httpError(400, "CURRENCY_NOT_SUPPORTED", { fields: { currency: c.currency } });
      const contract = (await client.query(
        `INSERT INTO flight_contracts(owner_agency_id, loaded_by_agency_id, code, name, currency, valid_from, valid_to,
                cancellation_type, status, import_meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9::jsonb)
         ON CONFLICT (owner_agency_id, code) DO UPDATE SET name = EXCLUDED.name, currency = EXCLUDED.currency,
           valid_from = EXCLUDED.valid_from, valid_to = EXCLUDED.valid_to,
           cancellation_type = EXCLUDED.cancellation_type, import_meta = EXCLUDED.import_meta, updated_at = now()
         RETURNING id`,
        [imp.owner_agency_id, req.auth!.agencyId ?? imp.owner_agency_id, c.code, c.name, c.currency,
         c.validFrom, c.validTo, c.cancellationType, JSON.stringify(importMeta)])).rows[0];
      for (const f of c.fares) {
        await client.query(
          `INSERT INTO flight_fares(flight_contract_id, kind, flight_no, airline_name, origin_iata, destination_iata,
                  aircraft_type, capacity, baggage_kg, cabin_class, net_fare_minor, release_days, status, import_meta)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active',$13::jsonb)
           ON CONFLICT (flight_contract_id, flight_no, origin_iata, destination_iata, cabin_class) DO UPDATE SET
             kind = EXCLUDED.kind, airline_name = EXCLUDED.airline_name, aircraft_type = EXCLUDED.aircraft_type,
             capacity = EXCLUDED.capacity, baggage_kg = EXCLUDED.baggage_kg, net_fare_minor = EXCLUDED.net_fare_minor,
             release_days = EXCLUDED.release_days, import_meta = EXCLUDED.import_meta, updated_at = now()`,
          [contract.id, f.kind, f.flightNo, f.airlineName, f.origin, f.destination, f.aircraftType, f.capacity,
           f.baggageKg, f.cabinClass, f.netFareMinor, f.releaseDays, JSON.stringify({ ...importMeta, row: f.row })]);
        loaded++;
      }
      contracts.push({ code: c.code, contractId: contract.id, fares: c.fares.length });
    }
    const out = { loaded, rejected: sheet.errors.length, contracts };
    await client.query("UPDATE contract_imports SET result = $2 WHERE id = $1", [id, JSON.stringify(out)]);
    await audit(client, req.auth!.sub, imp.owner_agency_id, "flight_import.confirmed", "contract_import", id,
      { targetAgencyId: imp.owner_agency_id, after: out });
    return out;
  });
  res.json({ importId: id, ...result });
}));
