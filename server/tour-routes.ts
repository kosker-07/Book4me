// TOUR-1 (S1.29 §1, S1-300..302): tour product loading routes.
//
// Scope: a DMC loads tours for itself and sees only its own; the owner is never read from the body
// (S1.26). A platform-wide caller (system_admin / back_office) may load or read for one DMC and must
// name it. The Tour module gate runs before any read or write, so a DMC without the contract scope
// answers 403 TOUR_NOT_ENABLED (S1-002, S1.6).
import { createHash } from "node:crypto";
import express, { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide } from "./http";
import { h } from "./admin-routes";
import { MAX_TOURS_PER_IMPORT, createTour, insertTour, parseTourInput, tourAllowed, tourJson, updateTour, visibleTour } from "./tours";
import { readTourWorkbook } from "./tour-import/excel-reader";
import { platformOwnerAgency } from "./platform-owner";

export const tourRouter = Router();
const access = [authenticate] as const;
const MAX_BYTES = 10 * 1024 * 1024;
const raw = express.raw({ type: () => true, limit: MAX_BYTES + 1 });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The agency a read works for: the caller's own, or the DMC a platform-wide caller names. */
function readScope(req: AuthedRequest, source: any): string {
  const named = text(source?.ownerAgencyId) || text(req.query.ownerAgencyId);
  if (!isPlatformWide(req.auth!.role)) return req.auth!.agencyId ?? "";
  if (!named) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  if (!UUID_RE.test(named)) throw httpError(400, "INVALID_OWNER_AGENCY");
  return named;
}

/** The agency a write belongs to: the caller's own, or BED4BOOK for a platform-wide caller (S1.26). */
async function writeScope(req: AuthedRequest): Promise<string> {
  if (!isPlatformWide(req.auth!.role)) return req.auth!.agencyId ?? "";
  const platform = await platformOwnerAgency();
  if (!platform) throw httpError(409, "PLATFORM_OWNER_MISSING");
  return platform.id;
}

async function requireTour(req: AuthedRequest, agencyId: string) {
  if (!agencyId) throw httpError(403, "TOUR_NOT_ENABLED");
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await tourAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, "TOUR_NOT_ENABLED");
}

tourRouter.post("/api/admin/tours", ...access, h(async (req, res) => {
  const owner = await writeScope(req);
  await requireTour(req, owner);
  const parsed = parseTourInput(req.body);
  if (!parsed.value) return res.status(400).json({ error: "TOUR_INVALID", fields: parsed.fields });
  const id = await createTour(owner, parsed.value, req.auth!.sub);
  res.status(201).json({ tour: await tourJson(pool, id) });
}));

tourRouter.put("/api/admin/tours/:id", ...access, h(async (req, res) => {
  const id = String(req.params.id);
  const owner = await writeScope(req);
  if (!UUID_RE.test(id)) throw httpError(404, "NOT_FOUND");
  const existing = await tourJson(pool, id);
  if (!existing || existing.owner_agency_id !== owner) throw httpError(404, "NOT_FOUND");
  await requireTour(req, owner);
  const parsed = parseTourInput(req.body);
  if (!parsed.value) return res.status(400).json({ error: "TOUR_INVALID", fields: parsed.fields });
  await updateTour(owner, id, parsed.value, req.auth!.sub);
  res.json({ tour: await tourJson(pool, id) });
}));

tourRouter.get("/api/admin/tours", ...access, h(async (req, res) => {
  const owner = readScope(req, req.query);
  await requireTour(req, owner);
  const { rows } = await pool.query(
    `SELECT id FROM tours WHERE owner_agency_id = $1 AND ($2::boolean IS NULL OR active = $2) ORDER BY name`,
    [owner, req.query.active === undefined ? null : req.query.active === "true"]
  );
  res.json({ tours: await Promise.all(rows.map((r: any) => tourJson(pool, r.id))) });
}));

tourRouter.get("/api/admin/tours/:id", ...access, h(async (req, res) => {
  const tour = await visibleTour(req, String(req.params.id));
  await requireTour(req, tour.owner_agency_id);
  res.json({ tour });
}));

tourRouter.post("/api/admin/tours/import/preview", ...access, raw, h(async (req, res) => {
  const owner = await writeScope(req);
  await requireTour(req, owner);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const { rows, error } = readTourWorkbook(file);
  if (error) return res.status(400).json({ error });
  const preview = {
    rows: rows.map((r) => ({
      row: r.row, input: r.input,
      errors: Object.entries(r.errors).map(([field, message]) => ({ field, message }))
    }))
  };
  const sha256 = createHash("sha256").update(file).digest("hex");
  const { rows: saved } = await pool.query(
    `INSERT INTO tour_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview)
     VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id`,
    [owner, req.auth!.sub, text(req.query.fileName).slice(0, 200), sha256, JSON.stringify(preview)]
  );
  res.status(201).json({
    importId: saved[0].id,
    tours: rows.map((r) => ({ row: r.row, errors: Object.entries(r.errors).map(([field, message]) => ({ field, message })) }))
  });
}));

tourRouter.post("/api/admin/tours/import/:id/confirm", ...access, h(async (req, res) => {
  const owner = await writeScope(req);
  await requireTour(req, owner);
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw httpError(404, "NOT_FOUND");
  const created = await withTransaction(async (client) => {
    // Claim the preview first: the conditional update is the only guard, so a second confirm answers 404
    // instead of publishing the same rows twice.
    const claim = await client.query(
      "UPDATE tour_imports SET status = 'confirmed', confirmed_at = now() WHERE id = $1 AND owner_agency_id = $2 AND status = 'preview' RETURNING preview",
      [id, owner]
    );
    if (!claim.rows[0]) throw httpError(404, "NOT_FOUND");
    const valid = (claim.rows[0].preview?.rows ?? [])
      .filter((r: any) => r.input && !(r.errors ?? []).length)
      .slice(0, MAX_TOURS_PER_IMPORT);
    const ids: string[] = [];
    for (const row of valid) ids.push(await insertTour(client, owner, row.input, req.auth!.sub));
    await client.query("UPDATE tour_imports SET result = $2::jsonb WHERE id = $1",
      [id, JSON.stringify({ created: ids.length, tourIds: ids })]);
    // The audit row commits with the claim and the inserts: a failed audit must not leave published
    // tours the caller cannot retry (the claim already moved the preview to confirmed).
    await audit(client, req.auth!.sub, owner, "tour.import.confirmed", "tour_import", id, { after: { created: ids.length } });
    return ids;
  }, owner);
  res.json({ created: created.length, tourIds: created });
}));
