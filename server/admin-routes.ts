// Management API: hotels, rooms, rate plans, daily price/allotment calendar, agency publications, users.
// Authorization (backend): system_admin and back_office manage the whole platform; master_agency manages
// only hotels it owns; sub_agency has no access.
import { Router, Response, NextFunction } from "express";
import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { hashPassword } from "./security";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, Role, roles, uuidParam } from "./http";
import { isCalendarDate, nightsBetween, UUID_RE, validateRatePlanTerms } from "./validation";
import { formatMinor, normalizeDecimal, parseMinor } from "./pricing";
import { combinationPrices } from "./occupancy-pricing";
import { MODULES, Module } from "./permissions";
import { platformOwnerAgency } from "./platform-owner";

import { authenticateSupport } from "./support-mode";

export const adminRouter = Router();

export const managers = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;
export const supportManagers = [authenticateSupport, managers[1]] as const;

/**
 * S1-347 (S1.30 §2b.4): the parent DMC through which a sub-agency user may write products, or null when
 * the sub-agency may not write at all. The parent owns the switch (074) and the scope (S1.26): a product
 * loaded by a sub-agency lands on the parent DMC, never on the sub-agency itself.
 */
export async function productParentAgencyId(req: AuthedRequest): Promise<string | null> {
  if (req.auth!.role !== "sub_agency" || !req.auth!.agencyId) return null;
  const row = (await pool.query(
    "SELECT parent_agency_id FROM agencies WHERE id = $1 AND can_load_products AND parent_agency_id IS NOT NULL",
    [req.auth!.agencyId])).rows[0];
  return (row?.parent_agency_id as string | undefined) ?? null;
}

/** S1-347: the request carries the guard's parent lookup, so the owner lookup can reject a revoke that raced it. */
type CachedProductOwner = AuthedRequest & { productOwnerAgencyId?: string };

/** Product write guard: the DMC admin on its own tenant, plus a sub-agency whose parent allowed loading. */
export const productWriters = [authenticate, (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (isPlatformWide(req.auth!.role) || req.auth!.role === "master_agency") return next();
  productParentAgencyId(req).then(
    parentId => {
      if (!parentId) return res.status(403).json({ error: "FORBIDDEN" });
      (req as CachedProductOwner).productOwnerAgencyId = parentId;
      res.locals.productOwnerAgencyId = parentId;
      next();
    },
    next);
}] as const;
/** Product read guard: the DMC admin on its own tenant, plus a sub-agency whose parent allowed loading. */
export const productReaders = [authenticateSupport, (req: AuthedRequest, res: Response, next: NextFunction) => {
  if (isPlatformWide(req.auth!.role) || req.auth!.role === "master_agency") return next();
  productParentAgencyId(req).then(
    parentId => {
      if (!parentId) return res.status(403).json({ error: "FORBIDDEN" });
      (req as CachedProductOwner).productOwnerAgencyId = parentId;
      res.locals.productOwnerAgencyId = parentId;
      next();
    },
    next);
}] as const;

/**
 * S1-347 read scope: the agency whose products the caller may read. Reads re-read the parent like
 * uploadOwnerAgencyId does, so a revoke that raced the guard fails closed instead of narrowing the read to
 * the sub-agency's own id.
 */
export async function productReadScopeAgencyId(req: AuthedRequest): Promise<string | null> {
  if (req.auth!.role !== "sub_agency") return req.auth!.agencyId ?? null;
  const parent = await productParentAgencyId(req);
  if (!parent) throw httpError(403, "PRODUCT_READ_REVOKED");
  const cached = (req as CachedProductOwner).productOwnerAgencyId;
  if (cached !== undefined && cached !== parent) throw httpError(403, "PRODUCT_READ_REVOKED");
  return parent;
}
type Handler = (req: AuthedRequest, res: Response) => Promise<unknown>;
export const h = (fn: Handler) => async (req: AuthedRequest, res: Response, next: NextFunction) => {
  try { await fn(req, res); } catch (error) { next(error); }
};
const settingsKeys = ["legal_name","address","tax_office","tax_number","phone","email"] as const;
const settingsLimits: Record<string,number> = {legal_name:200,address:1000,tax_office:200,tax_number:40,phone:40,email:254};
adminRouter.get("/api/admin/platform-settings",authenticate,roles("system_admin","back_office"),h(async (_req,res)=>{
  const row=(await pool.query("SELECT legal_name,address,tax_office,tax_number,phone,email,updated_at,updated_by FROM platform_settings WHERE id=1")).rows[0];
  res.json(row || {legal_name:null,address:null,tax_office:null,tax_number:null,phone:null,email:null,updated_at:null,updated_by:null});
}));
adminRouter.put("/api/admin/platform-settings",authenticate,roles("system_admin"),h(async (req,res)=>{
  const body=req.body;
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!settingsKeys.includes(k as any)))throw httpError(400,"INVALID_PLATFORM_SETTINGS");
  const values: Record<string,string|null>={};
  for(const k of settingsKeys){
    const v=body[k];
    if(v!==undefined&&v!==null&&typeof v!=="string")throw httpError(400,"INVALID_PLATFORM_SETTINGS");
    if(typeof v==="string"&&v.length>(settingsLimits[k] ?? 0))throw httpError(400,"INVALID_PLATFORM_SETTINGS");
    values[k]=typeof v==="string"?v.trim()||null:null;
  }
  if(values.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))throw httpError(400,"INVALID_PLATFORM_SETTINGS");
  if(values.phone&&!/^[+\d\s().\-]{5,40}$/.test(values.phone))throw httpError(400,"INVALID_PLATFORM_SETTINGS");
  if(values.tax_number&&!/^[\p{L}\d\s.\-\/]{2,40}$/u.test(values.tax_number))throw httpError(400,"INVALID_PLATFORM_SETTINGS");
  const result=await withTransaction(async client=>{
    const before=(await client.query("SELECT legal_name,address,tax_office,tax_number,phone,email,updated_at,updated_by FROM platform_settings WHERE id=1")).rows[0];
    const after=(await client.query("UPDATE platform_settings SET legal_name=$1,address=$2,tax_office=$3,tax_number=$4,phone=$5,email=$6,updated_at=now(),updated_by=$7 WHERE id=1 RETURNING legal_name,address,tax_office,tax_number,phone,email,updated_at,updated_by",[...settingsKeys.map(k=>values[k]),req.auth!.sub])).rows[0];
    await audit(client,req.auth!.sub,null,"platform_settings.updated","platform_settings","00000000-0000-4000-8000-000000000001",{before,after});
    return after;
  });
  res.json(result);
}));


const text = (v: unknown, max = 500) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
const optText = (v: unknown, max = 5000) => v === undefined || (typeof v === "string" && v.length <= max);
const optBool = (v: unknown) => v === undefined || typeof v === "boolean";
const isObj = (v: unknown) => v === undefined || (v !== null && typeof v === "object" && !Array.isArray(v));
const CURRENCY_RE = /^[A-Z]{3}$/;

/** Owner agency of a hotel / room / rate plan; 404 when it does not exist or the actor may not manage it. */
export async function ownedHotel(db: { query: PoolClient["query"] }, req: AuthedRequest, sql: string, id: string) {
  const row = (await db.query(sql, [id])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  if (!isPlatformWide(req.auth!.role)) {
    // S1-347: one owner lookup, never the child id. A sub-agency is scoped to its parent DMC;
    // productReadScopeAgencyId refuses a missing or raced parent (403) instead of falling back.
    const scope = req.auth!.role === "sub_agency"
      ? await productReadScopeAgencyId(req)
      : req.auth!.agencyId;
    if (row.owner_agency_id !== scope) throw httpError(404, "NOT_FOUND");
  }
  return row as { owner_agency_id: string; hotel_id: string };
}
export const HOTEL_SQL = "SELECT id AS hotel_id, owner_agency_id FROM hotels WHERE id = $1";
const ROOM_SQL = "SELECT h.id AS hotel_id, h.owner_agency_id FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = $1";
export const RATE_PLAN_SQL = `SELECT h.id AS hotel_id, h.owner_agency_id FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id
                       JOIN hotels h ON h.id = r.hotel_id WHERE rp.id = $1`;
const PUBLICATION_SQL = `SELECT h.id AS hotel_id, h.owner_agency_id FROM agency_hotel_sales s JOIN rate_plans rp ON rp.id = s.rate_plan_id
                         JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id WHERE s.id = $1`;

/** Current state of one row as JSON, for audit before/after values. Never selects password hashes. */
const AUDITED_TABLES = new Set(["hotels", "rooms", "rate_plans", "agency_hotel_sales", "agencies", "users", "hotel_contracts", "market_groups", "marketplace_distribution_rules"]);
export async function rowJson(client: { query: PoolClient["query"] }, table: string, id: string) {
  if (!AUDITED_TABLES.has(table)) throw new Error(`rowJson: table ${table} not allowed`);
  const r = (await client.query(`SELECT to_jsonb(t) - 'password_hash' AS j FROM ${table} t WHERE id = $1`, [id])).rows[0];
  return r ? r.j : null;
}

/** Minor units of the rate plan's currency (EUR 2, JPY 0, KWD 3). */
async function currencyDigitsOfRatePlan(ratePlanId: string): Promise<number> {
  const r = (await pool.query("SELECT c.minor_units FROM rate_plans rp JOIN currencies c ON c.code = rp.currency WHERE rp.id = $1", [ratePlanId])).rows[0];
  if (!r) throw httpError(409, "CURRENCY_NOT_SUPPORTED");
  return Number(r.minor_units);
}
const hasAtMostDecimals = (v: number, digits: number) => Math.abs(v * 10 ** digits - Math.round(v * 10 ** digits)) < 1e-6;

/** Builds "SET a = $2, b = $3" from the provided fields only. */
function patchSet(fields: Record<string, unknown>, columns: Record<string, string>) {
  const sets: string[] = [], values: unknown[] = [];
  for (const [key, column] of Object.entries(columns))
    if (fields[key] !== undefined) { values.push(fields[key]); sets.push(`${column} = $${values.length + 1}`); }
  if (!sets.length) throw httpError(400, "NO_FIELDS_TO_UPDATE");
  return { sets: sets.join(", "), values };
}

// List hotels visible to the caller: platform-wide or owned by their agency.
adminRouter.get("/api/admin/hotels", ...productReaders, h(async (req, res) => {
  const scopeAgencyId = (await productReadScopeAgencyId(req)) ?? req.auth!.agencyId;
  const result = await pool.query(
    `SELECT h.id, h.name, h.location, h.category, h.status, h.created_at, h.updated_at,
            h.owner_agency_id, a.name AS owner_agency_name, a.type AS owner_agency_type,
            (SELECT count(*)::int FROM rooms r WHERE r.hotel_id = h.id) AS room_count,
            (SELECT count(*)::int FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id WHERE r.hotel_id = h.id) AS rate_plan_count,
            (SELECT count(*)::int FROM agency_hotel_sales s JOIN rate_plans rp ON rp.id = s.rate_plan_id
              JOIN rooms r ON r.id = rp.room_id WHERE r.hotel_id = h.id AND s.active) AS publication_count
       FROM hotels h JOIN agencies a ON a.id = h.owner_agency_id
      WHERE $1::boolean OR h.owner_agency_id = $2
      ORDER BY h.name`,
    [isPlatformWide(req.auth!.role), scopeAgencyId]
  );
  res.json({ items: result.rows });
}));

// S1.26 (S1-250/S1-251): whoever loads a product owns it. A DMC upload belongs to the uploading DMC; an
// operator upload belongs to the single BED4BOOK owner record (migration 153). ownerAgencyId in the body is
// never read — a form or API caller cannot move a product onto another agency.
export async function uploadOwnerAgencyId(req: AuthedRequest) {
  // S1-347: a product-enabled sub-agency loads onto its parent DMC, never onto itself. The parent link and the
  // flag are re-read here (the guard may have raced a revoke) and a missing parent fails closed.
  if (req.auth!.role === "sub_agency") {
    const parent = await productParentAgencyId(req);
    if (!parent) throw httpError(403, "PRODUCT_LOAD_REVOKED");
    const cached = (req as CachedProductOwner).productOwnerAgencyId;
    if (cached !== undefined && cached !== parent) throw httpError(403, "PRODUCT_LOAD_REVOKED");
    return parent;
  }
  if (!isPlatformWide(req.auth!.role)) {
    if (typeof req.auth!.agencyId !== "string") throw httpError(400, "OWNER_AGENCY_REQUIRED");
    return req.auth!.agencyId;
  }
  const platform = await platformOwnerAgency();
  if (!platform) throw httpError(500, "PLATFORM_OWNER_MISSING");
  return platform.id;
}

adminRouter.post("/api/admin/hotels", ...productWriters, h(async (req, res) => {
  const { name, location, category, description, amenities, images, operationalNotes } = req.body || {};
  if (!text(name, 200) || !text(location, 200)) throw httpError(400, "HOTEL_NAME_AND_LOCATION_REQUIRED");
  const ownerAgencyId = await uploadOwnerAgencyId(req);
  const id = randomUUID();
  await withTransaction(async client => {
    await client.query(
      `INSERT INTO hotels(id, owner_agency_id, name, location, category, description, amenities, images, operational_notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9)`,
      [id, ownerAgencyId, name.trim(), location.trim(), category || null, description || "", JSON.stringify(amenities || []), JSON.stringify(images || []), operationalNotes || ""]);
    await audit(client, req.auth!.sub, ownerAgencyId, "hotel.created", "hotel", id, { after: await rowJson(client, "hotels", id) });
  });
  // S1-250: the upload response exposes no owner selection; ownership is derived from the caller.
  res.status(201).json({ id, name: name.trim(), status: "draft" });
}));

adminRouter.get("/api/admin/hotels/:id", ...productReaders, h(async (req, res) => {
  const id = uuidParam(req);
  const scopeAgencyId = await productReadScopeAgencyId(req);
  await ownedHotel(pool, req, HOTEL_SQL, id);
  const hotel = (await pool.query("SELECT * FROM hotels WHERE id = $1", [id])).rows[0];
  const rooms = (await pool.query("SELECT * FROM rooms WHERE hotel_id = $1 ORDER BY name", [id])).rows;
  const ratePlans = (await pool.query(
    "SELECT rp.* FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id WHERE r.hotel_id = $1 ORDER BY rp.board_name", [id])).rows;
  const publications = (await pool.query(
    `SELECT s.id, s.agency_id, a.name AS agency_name, s.rate_plan_id, s.markup_type, s.markup_value, s.active, 'publication'::text AS source
       FROM agency_hotel_sales s JOIN agencies a ON a.id = s.agency_id JOIN rate_plans rp ON rp.id = s.rate_plan_id
       JOIN rooms r ON r.id = rp.room_id WHERE r.hotel_id = $1 AND ($2::boolean OR a.parent_agency_id = $3)`, [id, isPlatformWide(req.auth!.role), scopeAgencyId])).rows;
  // S1-254: the market is a buyer too. A DMC product opened to the market is one allow rule; the owner sees it
  // next to its normal publications and can switch it off in place.
  const marketPublications = (await pool.query(
    `SELECT d.id, coalesce(d.buyer_agency_id, po.id) AS agency_id, coalesce(b.name, po.name) AS agency_name,
            NULL::uuid AS rate_plan_id, 'percent'::text AS markup_type, 0::numeric AS markup_value,
            d.active, 'market'::text AS source
       FROM marketplace_distribution_rules d
       LEFT JOIN agencies b ON b.id = d.buyer_agency_id
       LEFT JOIN agencies po ON po.is_platform_owner
      WHERE d.effect = 'allow' AND d.seller_agency_id = $2 AND (d.hotel_id IS NULL OR d.hotel_id = $1)
      ORDER BY agency_name, d.id`, [id, hotel.owner_agency_id])).rows;
  res.json({ ...hotel, rooms, ratePlans, publications: [...publications, ...marketPublications] });
}));

adminRouter.delete("/api/admin/hotels/:id", ...managers, h(async (req, res) => {
  const id = uuidParam(req);
  const owner = await ownedHotel(pool, req, HOTEL_SQL, id);
  // A hotel is deletable only while it is empty and draft/inactive. Everything that would otherwise
  // silently vanish (contracts, inventory, publications, bookings) blocks it. Guard and delete are a
  // single statement, so two concurrent callers cannot both pass the check.
  const result = await withTransaction(async client => {
    const del = await client.query(
      `DELETE FROM hotels h
        WHERE h.id = $1
          AND h.status IN ('draft','inactive')
          AND NOT EXISTS (SELECT 1 FROM hotel_contracts hc WHERE hc.hotel_id = h.id)
          AND NOT EXISTS (SELECT 1 FROM inventory_daily i
                            JOIN rate_plans rp ON rp.id = i.rate_plan_id
                            JOIN rooms r ON r.id = rp.room_id
                           WHERE r.hotel_id = h.id)
          AND NOT EXISTS (SELECT 1 FROM agency_hotel_sales s WHERE s.hotel_id = h.id)
          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.hotel_id = h.id)`, [id]);
    if (del.rowCount !== 1) {
      const b = (await client.query(
        `SELECT h.status,
                (SELECT count(*)::int FROM hotel_contracts hc WHERE hc.hotel_id = h.id) AS contracts,
                (SELECT count(*)::int FROM inventory_daily i
                   JOIN rate_plans rp ON rp.id = i.rate_plan_id JOIN rooms r ON r.id = rp.room_id
                  WHERE r.hotel_id = h.id) AS inventory_days,
                (SELECT count(*)::int FROM agency_hotel_sales s WHERE s.hotel_id = h.id) AS publications,
                (SELECT count(*)::int FROM bookings bo WHERE bo.hotel_id = h.id) AS bookings
           FROM hotels h WHERE h.id = $1`, [id])).rows[0];
      throw httpError(409, "HOTEL_NOT_EMPTY", {
        contracts: b?.contracts ?? 0, inventoryDays: b?.inventory_days ?? 0,
        publications: b?.publications ?? 0, bookings: b?.bookings ?? 0, status: b?.status ?? null
      });
    }
    await audit(client, req.auth!.sub, owner.owner_agency_id, "hotel.deleted", "hotel", id);
    return { ok: true, id };
  });
  res.json(result);
}));

adminRouter.patch("/api/admin/hotels/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  if (b.status !== undefined && !["draft", "active", "inactive"].includes(b.status)) throw httpError(400, "INVALID_STATUS");
  if ((b.name !== undefined && !text(b.name, 200)) || (b.location !== undefined && !text(b.location, 200))
      || !optText(b.description) || !optText(b.operationalNotes) || !optText(b.category, 50)) throw httpError(400, "INVALID_HOTEL_FIELDS");
  const owner = await ownedHotel(pool, req, HOTEL_SQL, id);
  const { sets, values } = patchSet(b, { status: "status", name: "name", location: "location", category: "category", description: "description", operationalNotes: "operational_notes" });
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "hotels", id);
    const r = (await client.query(`UPDATE hotels SET ${sets}, updated_at = now() WHERE id = $1 RETURNING id, name, status`, [id, ...values])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, b.status ? `hotel.status.${b.status}` : "hotel.updated", "hotel", id,
      { before, after: await rowJson(client, "hotels", id) });
    return r;
  });
  res.json(row);
}));

// ---------------------------------------------------------------- rooms
adminRouter.post("/api/admin/hotels/:id/rooms", ...productWriters, h(async (req, res) => {
  const hotelId = uuidParam(req), { name, description, maxAdults, maxChildren } = req.body || {};
  if (!text(name, 100) || !optText(description) || !Number.isInteger(maxAdults) || maxAdults < 1 || maxAdults > 10
      || !Number.isInteger(maxChildren) || maxChildren < 0 || maxChildren > 10) throw httpError(400, "INVALID_ROOM");
  const owner = await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  const id = randomUUID();
  await withTransaction(async client => {
    await client.query("INSERT INTO rooms(id, hotel_id, name, description, max_adults, max_children) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, hotelId, name.trim(), description || "", maxAdults, maxChildren]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "room.created", "room", id, { after: await rowJson(client, "rooms", id) });
  });
  res.status(201).json({ id, hotelId, name: name.trim(), maxAdults, maxChildren, active: true });
}));

adminRouter.delete("/api/admin/rooms/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  const owner = await ownedHotel(pool, req, ROOM_SQL, id);
  // Refuse if there are rate plans or bookings referencing this room.
  const hasRatePlans = (await pool.query("SELECT 1 FROM rate_plans WHERE room_id = $1 LIMIT 1", [id])).rowCount;
  if (hasRatePlans) throw httpError(409, "ROOM_HAS_RATE_PLANS");
  await withTransaction(async client => {
    try {
      await client.query("DELETE FROM rooms WHERE id = $1", [id]);
    } catch (error) {
      if ((error as { constraint?: string }).constraint === "special_offer_rooms_room_fk")
        throw httpError(409, "ROOM_HAS_SPECIAL_OFFERS");
      throw error;
    }
    await audit(client, req.auth!.sub, owner.owner_agency_id, "room.deleted", "room", id);
  });
  res.json({ ok: true, id });
}));

adminRouter.patch("/api/admin/rooms/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  if ((b.name !== undefined && !text(b.name, 100)) || !optBool(b.active)
      || (b.maxAdults !== undefined && !(Number.isInteger(b.maxAdults) && b.maxAdults >= 1 && b.maxAdults <= 10))
      || (b.maxChildren !== undefined && !(Number.isInteger(b.maxChildren) && b.maxChildren >= 0 && b.maxChildren <= 10)))
    throw httpError(400, "INVALID_ROOM");
  const owner = await ownedHotel(pool, req, ROOM_SQL, id);
  const { sets, values } = patchSet(b, { name: "name", active: "active", maxAdults: "max_adults", maxChildren: "max_children" });
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "rooms", id);
    const r = (await client.query(`UPDATE rooms SET ${sets} WHERE id = $1 RETURNING id, name, active, max_adults, max_children`, [id, ...values])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "room.updated", "room", id, { before, after: await rowJson(client, "rooms", id) });
    return r;
  });
  res.json(row);
}));

// ---------------------------------------------------------------- rate plans
adminRouter.post("/api/admin/rooms/:id/rate-plans", ...productWriters, h(async (req, res) => {
  const roomId = uuidParam(req), { boardName, currency, cancellationPolicy, paymentTerms, salesConditions, contractId } = req.body || {};
  if (!text(boardName, 50) || typeof currency !== "string" || !CURRENCY_RE.test(currency)
      || !isObj(salesConditions)) throw httpError(400, "INVALID_RATE_PLAN");
  const termErrors: Record<string, string> = {};
  if (!validateRatePlanTerms(cancellationPolicy, paymentTerms, termErrors)) throw httpError(400, "VALIDATION_FAILED", { fields: termErrors });
  const owner = await ownedHotel(pool, req, ROOM_SQL, roomId);
  if (!(await pool.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [currency])).rowCount) throw httpError(400, "CURRENCY_NOT_SUPPORTED");
  if (contractId !== undefined) {
    const c = typeof contractId === "string" && UUID_RE.test(contractId)
      ? (await pool.query("SELECT hotel_id, currency FROM hotel_contracts WHERE id = $1", [contractId])).rows[0] : undefined;
    if (!c || c.hotel_id !== owner.hotel_id) throw httpError(400, "CONTRACT_NOT_FOUND");
    if (String(c.currency).trim() !== currency) throw httpError(400, "CONTRACT_CURRENCY_MISMATCH");
  }
  const id = randomUUID();
  await withTransaction(async client => {
    await client.query(
      `INSERT INTO rate_plans(id, room_id, board_name, currency, cancellation_policy, payment_terms, sales_conditions)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)`,
      [id, roomId, boardName.trim(), currency, JSON.stringify(cancellationPolicy || {}), JSON.stringify(paymentTerms || {}), JSON.stringify(salesConditions || {})]);
    // the rate plan joined the hotel's default general-market contract (trigger); move it if a contract was given
    if (contractId !== undefined) await client.query("UPDATE contract_rate_plans SET contract_id = $2 WHERE rate_plan_id = $1", [id, contractId]);
    const contract = (await client.query("SELECT contract_id FROM contract_rate_plans WHERE rate_plan_id = $1", [id])).rows[0]?.contract_id ?? null;
    await audit(client, req.auth!.sub, owner.owner_agency_id, "rate_plan.created", "rate_plan", id,
      { after: { ...(await rowJson(client, "rate_plans", id)), contract_id: contract } });
  });
  const contract = (await pool.query("SELECT contract_id FROM contract_rate_plans WHERE rate_plan_id = $1", [id])).rows[0]?.contract_id ?? null;
  res.status(201).json({ id, roomId, boardName: boardName.trim(), currency, active: true, contractId: contract });
}));

adminRouter.delete("/api/admin/rate-plans/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  const owner = await ownedHotel(pool, req, RATE_PLAN_SQL, id);
  // Refuse if there are inventory rows or publications referencing this rate plan.
  const hasInventory = (await pool.query("SELECT 1 FROM inventory_daily WHERE rate_plan_id = $1 LIMIT 1", [id])).rowCount;
  if (hasInventory) throw httpError(409, "RATE_PLAN_HAS_INVENTORY");
  const hasPublications = (await pool.query("SELECT 1 FROM agency_hotel_sales WHERE rate_plan_id = $1 LIMIT 1", [id])).rowCount;
  if (hasPublications) throw httpError(409, "RATE_PLAN_HAS_PUBLICATIONS");
  await withTransaction(async client => {
    await client.query("DELETE FROM rate_plans WHERE id = $1", [id]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "rate_plan.deleted", "rate_plan", id);
  });
  res.json({ ok: true, id });
}));

adminRouter.patch("/api/admin/rate-plans/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  if (!optBool(b.active)) throw httpError(400, "INVALID_RATE_PLAN");
  if (b.cancellationPolicy !== undefined || b.paymentTerms !== undefined) {
    const current = (await pool.query("SELECT cancellation_policy, payment_terms FROM rate_plans WHERE id = $1", [id])).rows[0];
    const termErrors: Record<string, string> = {};
    if (!validateRatePlanTerms(b.cancellationPolicy ?? current?.cancellation_policy, b.paymentTerms ?? current?.payment_terms, termErrors))
      throw httpError(400, "VALIDATION_FAILED", { fields: termErrors });
  }
  const owner = await ownedHotel(pool, req, RATE_PLAN_SQL, id);
  const fields = { active: b.active, cancellationPolicy: b.cancellationPolicy && JSON.stringify(b.cancellationPolicy), paymentTerms: b.paymentTerms && JSON.stringify(b.paymentTerms) };
  const { sets, values } = patchSet(fields, { active: "active", cancellationPolicy: "cancellation_policy", paymentTerms: "payment_terms" });
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "rate_plans", id);
    const r = (await client.query(`UPDATE rate_plans SET ${sets} WHERE id = $1 RETURNING id, board_name, currency, active`, [id, ...values])).rows[0];
    // A stop-sale is the operationally significant event; record it as such instead of burying it
    // in a generic update, mirroring hotel.status.*. Other edits stay "rate_plan.updated".
    const activeChanged = b.active !== undefined && before.active !== r.active;
    const action = activeChanged ? (r.active ? "rate_plan.reactivated" : "rate_plan.stop_sale") : "rate_plan.updated";
    await audit(client, req.auth!.sub, owner.owner_agency_id, action, "rate_plan", id, { before, after: await rowJson(client, "rate_plans", id) });
    return r;
  });
  res.json(row);
}));

// ---------------------------------------------------------------- special offers
const SPECIAL_OFFER_TYPES = new Set(["early_booking", "last_minute", "long_stay", "honeymoon", "discount"]);
const MAX_SPECIAL_OFFER_PERCENT = 100;
const SPECIAL_OFFER_COLUMNS = {
  type: "type", pct: "pct", minNights: "min_nights", stayFrom: "stay_from", stayTo: "stay_to",
  saleFrom: "sale_from", saleTo: "sale_to", active: "active",
} as const;
const SPECIAL_OFFER_SQL = `SELECT h.id AS hotel_id, h.owner_agency_id
  FROM special_offers s JOIN hotels h ON h.id = s.hotel_id WHERE s.id = $1`;
const SPECIAL_OFFER_VIEW = `SELECT s.id, s.hotel_id AS "hotelId", s.type, s.pct::float8 AS pct,
    s.min_nights AS "minNights", s.stay_from::text AS "stayFrom", s.stay_to::text AS "stayTo",
    s.sale_from::text AS "saleFrom", s.sale_to::text AS "saleTo", s.active,
    ARRAY(SELECT room_id FROM special_offer_rooms WHERE special_offer_id = s.id ORDER BY room_id) AS "roomIds"
  FROM special_offers s`;

function specialOfferBody(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)
      || Object.keys(body).some(key => key !== "roomIds" && !Object.hasOwn(SPECIAL_OFFER_COLUMNS, key)))
    throw httpError(400, "INVALID_SPECIAL_OFFER");
  return body;
}

function validateSpecialOffer(offer: Record<string, any>) {
  const { type, pct, minNights, stayFrom, stayTo, saleFrom, saleTo, active, roomIds } = offer;
  if (!SPECIAL_OFFER_TYPES.has(type) || !Number.isFinite(pct) || pct <= 0 || pct > MAX_SPECIAL_OFFER_PERCENT
      || !Number.isInteger(minNights) || minNights < 1 || minNights > 2147483647
      || !isCalendarDate(stayFrom) || !isCalendarDate(stayTo) || stayFrom > stayTo
      || !isCalendarDate(saleFrom) || !isCalendarDate(saleTo) || saleFrom > saleTo
      || typeof active !== "boolean" || !Array.isArray(roomIds)
      || roomIds.some(id => typeof id !== "string" || !UUID_RE.test(id)))
    throw httpError(400, "INVALID_SPECIAL_OFFER");
}

async function replaceSpecialOfferRooms(client: PoolClient, id: string, hotelId: string, roomIds: string[]) {
  const ids = [...new Set(roomIds.map(roomId => roomId.toLowerCase()))];
  await client.query("DELETE FROM special_offer_rooms WHERE special_offer_id = $1", [id]);
  try {
    const inserted = await client.query(
      `INSERT INTO special_offer_rooms(special_offer_id, hotel_id, room_id)
       SELECT $1, hotel_id, id FROM rooms WHERE hotel_id = $2 AND id = ANY($3::uuid[]) ORDER BY id`,
      [id, hotelId, ids]);
    if (inserted.rowCount !== ids.length) throw httpError(400, "INVALID_SPECIAL_OFFER_ROOMS");
  } catch (error) {
    if ((error as { constraint?: string }).constraint === "special_offer_rooms_room_fk")
      throw httpError(400, "INVALID_SPECIAL_OFFER_ROOMS");
    throw error;
  }
}

async function ownedSpecialOfferForWrite(client: PoolClient, req: AuthedRequest, id: string) {
  const owner = await ownedHotel(client, req, SPECIAL_OFFER_SQL, id);
  // Serialize changes to the offer and its room links through a write to the parent.
  const result = await client.query("UPDATE special_offers SET active = active WHERE id = $1", [id]);
  if (!result.rowCount) throw httpError(404, "NOT_FOUND");
  return owner;
}

adminRouter.get("/api/admin/hotels/:id/special-offers", ...productReaders, h(async (req, res) => {
  const hotelId = uuidParam(req);
  await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  const { rows } = await pool.query(`${SPECIAL_OFFER_VIEW} WHERE s.hotel_id = $1 ORDER BY s.id`, [hotelId]);
  res.json({ items: rows });
}));

adminRouter.post("/api/admin/hotels/:id/special-offers", ...productWriters, h(async (req, res) => {
  const hotelId = uuidParam(req), id = randomUUID();
  const row = await withTransaction(async client => {
    const owner = await ownedHotel(client, req, HOTEL_SQL, hotelId);
    const offer = { minNights: 1, active: true, roomIds: [] as string[], ...specialOfferBody(req.body) };
    validateSpecialOffer(offer);
    try {
      await client.query(
        `INSERT INTO special_offers(id, hotel_id, type, pct, min_nights, stay_from, stay_to, sale_from, sale_to, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, hotelId, ...Object.keys(SPECIAL_OFFER_COLUMNS).map(key => (offer as Record<string, unknown>)[key])]);
    } catch (error) {
      if ((error as { constraint?: string }).constraint === "special_offers_hotel_id_fkey")
        throw httpError(404, "NOT_FOUND");
      throw error;
    }
    await replaceSpecialOfferRooms(client, id, hotelId, offer.roomIds);
    const after = (await client.query(`${SPECIAL_OFFER_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "special_offer.created", "special_offer", id, { after });
    return after;
  });
  res.status(201).json(row);
}));

adminRouter.patch("/api/admin/special-offers/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  const row = await withTransaction(async client => {
    const owner = await ownedSpecialOfferForWrite(client, req, id);
    const body = specialOfferBody(req.body) as Record<string, unknown>;
    if (!Object.keys(body).length) throw httpError(400, "NO_FIELDS_TO_UPDATE");
    const before = (await client.query(`${SPECIAL_OFFER_VIEW} WHERE s.id = $1`, [id])).rows[0];
    const offer = { ...before, ...body };
    validateSpecialOffer(offer);
    if (body.roomIds !== undefined) await replaceSpecialOfferRooms(client, id, owner.hotel_id, offer.roomIds);
    if (Object.keys(SPECIAL_OFFER_COLUMNS).some(key => body[key] !== undefined)) {
      const { sets, values } = patchSet(body, SPECIAL_OFFER_COLUMNS);
      await client.query(`UPDATE special_offers SET ${sets} WHERE id = $1`, [id, ...values]);
    }
    const after = (await client.query(`${SPECIAL_OFFER_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "special_offer.updated", "special_offer", id, { before, after });
    return after;
  });
  res.json(row);
}));

adminRouter.delete("/api/admin/special-offers/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  await withTransaction(async client => {
    const owner = await ownedSpecialOfferForWrite(client, req, id);
    const before = (await client.query(`${SPECIAL_OFFER_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await client.query("DELETE FROM special_offers WHERE id = $1", [id]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "special_offer.deleted", "special_offer", id, { before });
  });
  res.json({ ok: true, id });
}));


// ---------------------------------------------------------------- event supplements (S1-352)
const EVENT_SUPP_SQL = `SELECT h.id AS hotel_id, h.owner_agency_id
  FROM event_supplements s JOIN hotels h ON h.id = s.hotel_id WHERE s.id = $1`;
const EVENT_SUPP_VIEW = `SELECT s.id, s.hotel_id AS "hotelId", s.name, s.event_date::text AS "eventDate",
    s.event_date_to::text AS "eventDateTo", s.is_compulsory AS "isCompulsory",
    s.adult_price::float8 AS "adultPrice", s.child_prices AS "childPrices",
    s.board_basis AS "boardBasis",
    s.created_at::text AS "createdAt", s.updated_at::text AS "updatedAt"
  FROM event_supplements s`;

type EventSupplementBody = { name: string; eventDate: string; eventDateTo: string | null; isCompulsory: boolean; adultPrice: number; childPrices: Record<string, number>; boardBasis: string[] };
function eventSupplementBody(body: unknown): EventSupplementBody {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw httpError(400, "INVALID_EVENT_SUPPLEMENT");
  const allowed = new Set(["name", "eventDate", "eventDateTo", "isCompulsory", "adultPrice", "childPrices", "boardBasis"]);
  if (Object.keys(body).some(key => !allowed.has(key)))
    throw httpError(400, "INVALID_EVENT_SUPPLEMENT");
  return body as EventSupplementBody;
}

function validateEventSupplement(offer: Record<string, any>, isCreate: boolean) {
  const { name, eventDate, eventDateTo, isCompulsory, adultPrice, childPrices, boardBasis } = offer;
  if (isCreate) {
    if (typeof name !== "string" || !name.trim()) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "name" });
    if (!isCalendarDate(eventDate)) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "eventDate" });
    if (typeof isCompulsory !== "boolean") throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "isCompulsory" });
    if (typeof adultPrice !== "number" || !Number.isFinite(adultPrice) || adultPrice < 0) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "adultPrice" });
  }
  if (eventDateTo !== undefined && eventDateTo !== null && !isCalendarDate(eventDateTo)) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "eventDateTo" });
  if (eventDateTo !== undefined && eventDate !== undefined && eventDateTo < eventDate) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "eventDateTo" });
  if (childPrices !== undefined) {
    if (!childPrices || typeof childPrices !== "object" || Array.isArray(childPrices)) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "childPrices" });
    for (const [key, value] of Object.entries(childPrices)) {
      if (!/^\d+_\d+$/.test(key)) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "childPrices", detail: "key format" });
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "childPrices", detail: "value" });
    }
    const maxChildPrice = Math.max(0, ...Object.values(childPrices).map(Number));
    if (typeof adultPrice === "number" && Number.isFinite(adultPrice) && adultPrice < maxChildPrice) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "adultPrice", detail: "adultPrice below max child band" });
  }
  if (boardBasis !== undefined) {
    if (!Array.isArray(boardBasis) || boardBasis.some(b => typeof b !== "string")) throw httpError(400, "INVALID_EVENT_SUPPLEMENT", { field: "boardBasis" });
  }
}

async function ownedEventSupplementForWrite(client: PoolClient, req: AuthedRequest, id: string) {
  const owner = await ownedHotel(client, req, EVENT_SUPP_SQL, id);
  const result = await client.query("UPDATE event_supplements SET updated_at = updated_at WHERE id = $1", [id]);
  if (!result.rowCount) throw httpError(404, "NOT_FOUND");
  return owner;
}

adminRouter.get("/api/admin/hotels/:id/event-supplements", ...productReaders, h(async (req, res) => {
  const hotelId = uuidParam(req);
  await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  const { rows } = await pool.query(`${EVENT_SUPP_VIEW} WHERE s.hotel_id = $1 ORDER BY s.event_date, s.name`, [hotelId]);
  res.json({ items: rows });
}));

adminRouter.post("/api/admin/hotels/:id/event-supplements", ...productWriters, h(async (req, res) => {
  const hotelId = uuidParam(req), id = randomUUID();
  const row = await withTransaction(async client => {
    const owner = await ownedHotel(client, req, HOTEL_SQL, hotelId);
    const body = eventSupplementBody(req.body);
    const offer = { ...body };
    validateEventSupplement(offer, true);
    try {
      await client.query(
        `INSERT INTO event_supplements(id, hotel_id, name, event_date, event_date_to, is_compulsory, adult_price, child_prices, board_basis)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, hotelId, offer.name.trim(), offer.eventDate, offer.eventDateTo ?? null, offer.isCompulsory, offer.adultPrice, JSON.stringify(offer.childPrices), offer.boardBasis]);
    } catch (error) {
      if ((error as { constraint?: string }).constraint === "event_supplements_hotel_id_fkey")
        throw httpError(404, "NOT_FOUND");
      throw error;
    }
    const after = (await client.query(`${EVENT_SUPP_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "event_supplement.created", "event_supplement", id, { after });
    return after;
  });
  res.status(201).json(row);
}));

adminRouter.patch("/api/admin/event-supplements/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  const row = await withTransaction(async client => {
    const owner = await ownedEventSupplementForWrite(client, req, id);
    const body = eventSupplementBody(req.body) as Record<string, unknown>;
    if (!Object.keys(body).length) throw httpError(400, "NO_FIELDS_TO_UPDATE");
    const before = (await client.query(`${EVENT_SUPP_VIEW} WHERE s.id = $1`, [id])).rows[0];
    const offer = { ...before, ...body };
    validateEventSupplement(offer, false);
    const { sets, values } = patchSet(body, {
      name: "name", eventDate: "event_date", eventDateTo: "event_date_to",
      isCompulsory: "is_compulsory", adultPrice: "adult_price",
      childPrices: "child_prices", boardBasis: "board_basis"
    });
    await client.query(`UPDATE event_supplements SET ${sets} WHERE id = $1`, [id, ...values]);
    const after = (await client.query(`${EVENT_SUPP_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "event_supplement.updated", "event_supplement", id, { before, after });
    return after;
  });
  res.json(row);
}));

adminRouter.delete("/api/admin/event-supplements/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req);
  await withTransaction(async client => {
    const owner = await ownedEventSupplementForWrite(client, req, id);
    const before = (await client.query(`${EVENT_SUPP_VIEW} WHERE s.id = $1`, [id])).rows[0];
    await client.query("DELETE FROM event_supplements WHERE id = $1", [id]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "event_supplement.deleted", "event_supplement", id, { before });
  });
  res.json({ ok: true, id });
}));

// Daily net price and allotment for one or more inclusive date ranges (bulk upsert).
adminRouter.put("/api/admin/rate-plans/:id/calendar", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req), { dateFrom, dateTo, price, allotment } = req.body || {};
  const extra = req.body?.extra_ranges === undefined ? [] : req.body.extra_ranges;
  if (!Array.isArray(extra)) throw httpError(400, "INVALID_EXTRA_RANGE");
  if (!isCalendarDate(dateFrom) || !isCalendarDate(dateTo) || dateTo < dateFrom) throw httpError(400, "INVALID_DATE_RANGE");
  const priceSent = typeof price !== "undefined";
  const allotmentSent = typeof allotment !== "undefined";
  if (!priceSent && !allotmentSent) throw httpError(400, "NOTHING_TO_UPDATE");
  if (allotmentSent && (!Number.isInteger(allotment) || allotment < 0 || allotment > 10000))
    throw httpError(400, "INVALID_ALLOTMENT");
  if (extra.length > 20) throw httpError(400, "TOO_MANY_EXTRA_RANGES", { max: 20 });
  const owner = await ownedHotel(pool, req, RATE_PLAN_SQL, id);
  let digits: number | undefined;
  if (priceSent) {
    digits = await currencyDigitsOfRatePlan(id);
    if (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 1e9 || !hasAtMostDecimals(price, digits))
      throw httpError(400, "INVALID_PRICE", { maxDecimals: digits });
  }

  // Optional bulk recompute (P5-G3): every occupancy key becomes base × coefficient on the same write.
  const recompute = req.body?.recomputeCombinations;
  let coefficients: Record<string, number> | null = null;
  if (recompute !== undefined && recompute !== null) {
    if (!priceSent) throw httpError(400, "INVALID_RECOMPUTE_COMBINATIONS");
    const keys = typeof recompute === "object" && !Array.isArray(recompute) ? Object.keys(recompute) : null;
    if (!keys || keys.length === 0 || keys.length > 50) throw httpError(400, "INVALID_RECOMPUTE_COMBINATIONS");
    for (const v of Object.values(recompute))
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1000) throw httpError(400, "INVALID_RECOMPUTE_COMBINATIONS");
    coefficients = recompute as Record<string, number>;
  }
  const storedPrice = priceSent ? formatMinor(parseMinor(price!, digits!), digits!) : undefined;
  const combinations = coefficients ? combinationPrices(parseMinor(price!, digits!), coefficients, digits!) : null;
  if (combinations?.unknown.length) throw httpError(400, "UNKNOWN_OCCUPANCY", { keys: combinations.unknown });

  const ranges: { dateFrom: string; dateTo: string }[] = [{ dateFrom, dateTo }];
  for (const e of extra) {
    if (!e || !isCalendarDate(e.dateFrom) || !isCalendarDate(e.dateTo) || e.dateTo < e.dateFrom)
      throw httpError(400, "INVALID_EXTRA_RANGE");
    ranges.push({ dateFrom: e.dateFrom, dateTo: e.dateTo });
  }
  const totalDays = ranges.reduce((sum, r) => sum + nightsBetween(r.dateFrom, r.dateTo).length + 1, 0);
  if (totalDays > 400) throw httpError(400, "DATE_RANGE_TOO_LONG", { days: totalDays, max: 400 });

  const starts = ranges.map(r => r.dateFrom), ends = ranges.map(r => r.dateTo);
  const result = await withTransaction(async client => {
    // Reserved nights across every range must fit the new allotment before anything is written.
    // Allotment only changes when it was sent; otherwise the stored allotment already covers reserved.
    if (allotmentSent) {
      const below = await client.query(
        `SELECT stay_date::text AS date, reserved FROM inventory_daily
          WHERE rate_plan_id = $1 AND reserved > $4
            AND EXISTS (SELECT 1 FROM unnest($2::date[], $3::date[]) AS r(f, t)
                       WHERE inventory_daily.stay_date BETWEEN r.f AND r.t)
          ORDER BY stay_date`, [id, starts, ends, allotment!]);
      if (below.rowCount) throw httpError(409, "ALLOTMENT_BELOW_RESERVED", { dates: below.rows });
    }

    const auditRows = async () => (await client.query(
      `SELECT stay_date::text AS date, price::text AS price, allotment, reserved FROM inventory_daily
        WHERE rate_plan_id = $1
          AND EXISTS (SELECT 1 FROM unnest($2::date[], $3::date[]) AS r(f, t)
                     WHERE inventory_daily.stay_date BETWEEN r.f AND r.t)
        ORDER BY stay_date`, [id, starts, ends])).rows;
    const before = await auditRows();

    // Dates are generated inside SQL; the union of ranges is expanded and de-duplicated there.
    // Only the fields that were sent are overwritten; unsent fields keep their stored value.
    const written = await client.query(
      combinations
        ? `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment, occupancy_prices)
           SELECT $1, d::date, COALESCE($4::numeric, ex.price), COALESCE($5, ex.allotment, 0), $6::jsonb
             FROM unnest($2::date[], $3::date[]) AS r(f, t)
           CROSS JOIN LATERAL generate_series(r.f::timestamp, r.t::timestamp, interval '1 day') AS d
           LEFT JOIN LATERAL (
             SELECT price, allotment FROM inventory_daily
             WHERE rate_plan_id = $1 AND stay_date = d::date
           ) ex ON true
           WHERE NOT (ex.price IS NULL AND $4 IS NULL)
           ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = CASE WHEN $4 IS NOT NULL THEN COALESCE(EXCLUDED.price, inventory_daily.price) ELSE inventory_daily.price END,
             allotment = CASE WHEN $5 IS NOT NULL THEN COALESCE(EXCLUDED.allotment, inventory_daily.allotment) ELSE inventory_daily.allotment END,
             occupancy_prices = EXCLUDED.occupancy_prices
           RETURNING stay_date`
         : `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment)
            SELECT $1, d::date, COALESCE($4::numeric, ex.price), COALESCE($5, ex.allotment, 0)
              FROM unnest($2::date[], $3::date[]) AS r(f, t)
            CROSS JOIN LATERAL generate_series(r.f::timestamp, r.t::timestamp, interval '1 day') AS d
            LEFT JOIN LATERAL (
              SELECT price, allotment FROM inventory_daily
              WHERE rate_plan_id = $1 AND stay_date = d::date
            ) ex ON true
            WHERE NOT (ex.price IS NULL AND $4 IS NULL)
            ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = CASE WHEN $4 IS NOT NULL THEN COALESCE(EXCLUDED.price, inventory_daily.price) ELSE inventory_daily.price END,
              allotment = CASE WHEN $5 IS NOT NULL THEN COALESCE(EXCLUDED.allotment, inventory_daily.allotment) ELSE inventory_daily.allotment END
            RETURNING stay_date`,
      combinations ? [id, starts, ends, storedPrice, allotment, JSON.stringify(combinations.prices)] : [id, starts, ends, storedPrice, allotment]);

    // A bulk recompute audits its shape once (cell count + coefficients), not every generated amount.
    const combinations_summary = { cells: written.rowCount ?? 0, coefficients: coefficients ?? {} };
    if (combinations) await audit(client, req.auth!.sub, owner.owner_agency_id, "calendar.updated", "rate_plan", id, { after: { combinations: combinations_summary } });
    else await audit(client, req.auth!.sub, owner.owner_agency_id, "calendar.updated", "rate_plan", id, { before, after: await auditRows() });
    const daysWritten = written.rowCount ?? 0;
    return { ratePlanId: id, ranges, days: totalDays, price: storedPrice, allotment,
      skippedNoPrice: totalDays - daysWritten,
      ...(combinations ? { combinations: combinations_summary } : {}) };
  });
  res.json(result);
}));

adminRouter.get("/api/admin/rate-plans/:id/calendar", ...productReaders, h(async (req, res) => {
  const id = uuidParam(req);
  await ownedHotel(pool, req, RATE_PLAN_SQL, id);
  const rows = (await pool.query(
    "SELECT stay_date::text AS date, price, allotment, reserved FROM inventory_daily WHERE rate_plan_id = $1 ORDER BY stay_date LIMIT 1000", [id])).rows;
  res.json({ items: rows });
}));

// ---------------------------------------------------------------- stop-sales (date × room, S1-021)
// An inclusive date range with an optional room; NULL room means every room of the hotel. Search hides the
// stopped nights and booking creation re-checks them. inventory_daily is never written, so deleting a
// stop-sale restores exactly the previous availability. Nested route ids (hotel id, then room) must all
// belong to the caller's tenant: foreign, missing and out-of-hotel ids answer the same 404.
const stopSaleJson = (row: any) => ({
  id: row.id, hotelId: row.hotel_id, roomId: row.room_id,
  fromDate: row.from_date, toDate: row.to_date, reason: row.reason,
  createdBy: row.created_by, createdAt: row.created_at
});
const STOP_SALE_SQL = `SELECT id, hotel_id, room_id, from_date::text AS from_date, to_date::text AS to_date,
                              reason, created_by, created_at
                         FROM hotel_stop_sales`;

async function ownedStopSale(hotelId: string, stopSaleId: string) {
  const row = (await pool.query(`${STOP_SALE_SQL} WHERE id = $1 AND hotel_id = $2`, [stopSaleId, hotelId])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
}

adminRouter.post("/api/admin/hotels/:id/stop-sales", ...productWriters, h(async (req, res) => {
  const hotelId = uuidParam(req), b = req.body || {};
  const { roomId, fromDate, toDate } = b;
  if (!isCalendarDate(fromDate) || !isCalendarDate(toDate) || toDate < fromDate) throw httpError(400, "INVALID_DATE_RANGE");
  if (!text(b.reason, 500)) throw httpError(400, "STOP_SALE_REASON_REQUIRED");
  if (roomId !== undefined && roomId !== null && (typeof roomId !== "string" || !UUID_RE.test(roomId)))
    throw httpError(400, "INVALID_ROOM");
  const owner = await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  if (roomId) {
    const room = await pool.query("SELECT 1 FROM rooms WHERE id = $1 AND hotel_id = $2", [roomId, hotelId]);
    if (!room.rowCount) throw httpError(404, "NOT_FOUND");
  }
  const id = randomUUID();
  const row = await withTransaction(async client => {
    const inserted = (await client.query(
      `INSERT INTO hotel_stop_sales(id, hotel_id, room_id, from_date, to_date, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, hotelId, roomId || null, fromDate, toDate, b.reason.trim(), req.auth!.sub])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "stop_sale.created", "stop_sale", id,
      { after: { hotelId, roomId: roomId || null, fromDate, toDate, reason: b.reason.trim() } });
    return inserted;
  });
  res.status(201).json(stopSaleJson({ ...row, from_date: fromDate, to_date: toDate }));
}));

adminRouter.get("/api/admin/hotels/:id/stop-sales", ...supportManagers, h(async (req, res) => {
  const hotelId = uuidParam(req);
  await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  const rows = (await pool.query(`${STOP_SALE_SQL} WHERE hotel_id = $1 ORDER BY from_date, to_date, created_at`, [hotelId])).rows;
  res.json({ items: rows.map(stopSaleJson) });
}));

adminRouter.delete("/api/admin/hotels/:id/stop-sales/:stopSaleId", ...productWriters, h(async (req, res) => {
  const hotelId = uuidParam(req);
  const rawStopSaleId = String(req.params.stopSaleId || "");
  if (!UUID_RE.test(rawStopSaleId)) throw httpError(404, "NOT_FOUND");
  const stopSaleId = rawStopSaleId;
  const owner = await ownedHotel(pool, req, HOTEL_SQL, hotelId);
  const existing = await ownedStopSale(hotelId, stopSaleId);
  await withTransaction(async client => {
    await client.query("DELETE FROM hotel_stop_sales WHERE id = $1 AND hotel_id = $2", [stopSaleId, hotelId]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "stop_sale.deleted", "stop_sale", stopSaleId,
      { before: stopSaleJson(existing) });
  });
  res.json({ ok: true, id: stopSaleId });
}));

// ---------------------------------------------------------------- publications (open a rate plan to a sub-agency)
async function requirePublishableRatePlan(ratePlanId: string) {
  const plan = (await pool.query("SELECT cancellation_policy, payment_terms FROM rate_plans WHERE id = $1", [ratePlanId])).rows[0];
  if (!plan || !validateRatePlanTerms(plan.cancellation_policy, plan.payment_terms))
    throw httpError(409, "RATE_PLAN_TERMS_REQUIRED");
}

const MARKUP_TYPES = ["percent", "fixed"];
const validMarkup = (type: unknown, value: unknown) =>
  MARKUP_TYPES.includes(type as string) && typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= (type === "percent" ? 1000 : 1e9);
/** A marketplace sell margin, same shape as the distribution-rule input (server/distribution-routes.ts). */
const validMargin = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-7;

adminRouter.post("/api/admin/publications", ...managers, h(async (req, res) => {
  const { ratePlanId, agencyId, markupType, markupValue, platformMarginPercent } = req.body || {};
  if (typeof ratePlanId !== "string" || typeof agencyId !== "string") throw httpError(400, "INVALID_PUBLICATION");
  if (!UUID_RE.test(ratePlanId)) throw httpError(404, "NOT_FOUND");
  const owner = await ownedHotel(pool, req, RATE_PLAN_SQL, ratePlanId);
  // S1-254: the BED4BOOK record is the market, not a buyer agency. Opening a product to the whole market
  // writes one allow rule for this hotel; an agency_hotel_sales row keyed by BED4BOOK would never be read.
  const platform = await platformOwnerAgency();
  const market = Boolean(platform) && agencyId === platform!.id;
  if (market) {
    // BED4BOOK does not buy from itself (S1-253); the market target belongs to the DMCs it sells to.
    if (owner.owner_agency_id === platform!.id) throw httpError(404, "NOT_FOUND");
    if (!validMargin(platformMarginPercent)) throw httpError(400, "INVALID_PUBLICATION", { reason: "PLATFORM_MARGIN_REQUIRED" });
  } else {
    if (!validMarkup(markupType, markupValue)) throw httpError(400, "INVALID_PUBLICATION");
    if (!hasAtMostDecimals(markupValue, markupType === "fixed" ? await currencyDigitsOfRatePlan(ratePlanId) : 3))
      throw httpError(400, "INVALID_PUBLICATION", { reason: "MARKUP_PRECISION" });
  }
  await requirePublishableRatePlan(ratePlanId);
  if (market) {
    const row = await withTransaction(async client => {
      const r = (await client.query(
        `INSERT INTO marketplace_distribution_rules(seller_agency_id, buyer_agency_id, hotel_id, effect, active, note, created_by, platform_margin_percent)
         VALUES ($1, NULL, $2, 'allow', true, '', $3, $4)
         ON CONFLICT (coalesce(seller_agency_id, '00000000-0000-0000-0000-000000000000'::uuid),
                      coalesce(supplier, ''),
                      coalesce(buyer_agency_id, '00000000-0000-0000-0000-000000000000'::uuid),
                      coalesce(hotel_id, '00000000-0000-0000-0000-000000000000'::uuid))
         DO UPDATE SET active = true, platform_margin_percent = EXCLUDED.platform_margin_percent, updated_at = now()
         RETURNING id, active`,
        [owner.owner_agency_id, owner.hotel_id, req.auth!.sub, platformMarginPercent])).rows[0];
      await audit(client, req.auth!.sub, owner.owner_agency_id, "publication.market_updated", "distribution_rule", r.id,
        { targetAgencyId: owner.owner_agency_id, after: await rowJson(client, "marketplace_distribution_rules", r.id) });
      return { id: r.id, agency_id: platform!.id, agency_name: platform!.name, rate_plan_id: null,
               markup_type: "percent", markup_value: 0, active: r.active, source: "market" };
    });
    return res.status(201).json(row);
  }
  await assertSaleTarget(req.auth!.role, owner.owner_agency_id, ratePlanId, agencyId);
  const row = await withTransaction(async client => {
    const r = (await client.query(
      `INSERT INTO agency_hotel_sales(agency_id, hotel_id, rate_plan_id, markup_type, markup_value, active)
       VALUES ($1, $2, $3, $4, $5, true)
       ON CONFLICT (agency_id, rate_plan_id) DO UPDATE SET markup_type = EXCLUDED.markup_type, markup_value = EXCLUDED.markup_value, active = true, hotel_id = EXCLUDED.hotel_id
       RETURNING id, agency_id, rate_plan_id, markup_type, markup_value, active`,
      [agencyId, owner.hotel_id, ratePlanId, markupType, normalizeDecimal(markupValue)])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "publication.upserted", "publication", r.id,
      { targetAgencyId: agencyId, after: await rowJson(client, "agency_hotel_sales", r.id) });
    return r;
  });
  res.status(201).json(row);
}));

adminRouter.delete("/api/admin/publications/:id", ...managers, h(async (req, res) => {
  const id = uuidParam(req);
  const owner = await ownedHotel(pool, req, PUBLICATION_SQL, id);
  // Refuse if there are bookings referencing this publication's rate plan.
  const ratePlanId = (await pool.query("SELECT rate_plan_id FROM agency_hotel_sales WHERE id = $1", [id])).rows[0]?.rate_plan_id;
  if (ratePlanId) {
    const hasBookings = (await pool.query("SELECT 1 FROM bookings WHERE rate_plan_id = $1 LIMIT 1", [ratePlanId])).rowCount;
    if (hasBookings) throw httpError(409, "PUBLICATION_HAS_BOOKINGS");
  }
  await withTransaction(async client => {
    await client.query("DELETE FROM agency_hotel_sales WHERE id = $1", [id]);
    await audit(client, req.auth!.sub, owner.owner_agency_id, "publication.deleted", "publication", id);
  });
  res.json({ ok: true, id });
}));

adminRouter.patch("/api/admin/publications/:id", ...managers, h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  if (!optBool(b.active) || ((b.markupType !== undefined || b.markupValue !== undefined) && !validMarkup(b.markupType, b.markupValue)))
    throw httpError(400, "INVALID_PUBLICATION");
  // S1-254: a market publication is a distribution rule, not an agency_hotel_sales row. Its owner switches the
  // product on or off for the whole market; nobody switches it for another seller (404, S1.1).
  const isPublication = (await pool.query("SELECT 1 FROM agency_hotel_sales WHERE id = $1", [id])).rowCount === 1;
  if (!isPublication) {
    if (b.active === undefined || b.markupType !== undefined || b.markupValue !== undefined) throw httpError(400, "INVALID_PUBLICATION");
    const rule = (await pool.query(
      `SELECT d.id, d.seller_agency_id, d.buyer_agency_id, d.active FROM marketplace_distribution_rules d
        WHERE d.id = $1 AND d.effect = 'allow'`, [id])).rows[0];
    if (!rule || (!isPlatformWide(req.auth!.role) && rule.seller_agency_id !== req.auth!.agencyId)) throw httpError(404, "NOT_FOUND");
    const row = await withTransaction(async client => {
      const before = (await client.query("SELECT id, seller_agency_id, buyer_agency_id, hotel_id, effect, active FROM marketplace_distribution_rules WHERE id = $1", [id])).rows[0];
      await client.query("UPDATE marketplace_distribution_rules SET active = $2, updated_at = now() WHERE id = $1", [id, b.active]);
      const po = (await client.query("SELECT id, name FROM agencies WHERE is_platform_owner")).rows[0];
      const buyer = rule.buyer_agency_id ? (await client.query("SELECT name FROM agencies WHERE id = $1", [rule.buyer_agency_id])).rows[0] : null;
      await audit(client, req.auth!.sub, rule.seller_agency_id, "publication.market_updated", "distribution_rule", id,
        { targetAgencyId: rule.seller_agency_id, before, after: { ...before, active: b.active } });
      return { id, agency_id: rule.buyer_agency_id ?? po?.id ?? null, agency_name: buyer?.name ?? po?.name ?? null,
               rate_plan_id: null, markup_type: "percent", markup_value: 0, active: b.active, source: "market" };
    });
    return res.json(row);
  }
  const owner = await ownedHotel(pool, req, PUBLICATION_SQL, id);
  if (b.active === true) {
    const rp = (await pool.query("SELECT rate_plan_id FROM agency_hotel_sales WHERE id = $1", [id])).rows[0]?.rate_plan_id;
    await requirePublishableRatePlan(rp);
    const target = (await pool.query("SELECT agency_id FROM agency_hotel_sales WHERE id = $1", [id])).rows[0];
    await publicationHierarchy(rp, target.agency_id, req.auth!.role === "master_agency");
  }
  if (b.markupValue !== undefined) {
    const rp = (await pool.query("SELECT rate_plan_id FROM agency_hotel_sales WHERE id = $1", [id])).rows[0].rate_plan_id;
    if (!hasAtMostDecimals(b.markupValue, b.markupType === "fixed" ? await currencyDigitsOfRatePlan(rp) : 3))
      throw httpError(400, "INVALID_PUBLICATION", { reason: "MARKUP_PRECISION" });
  }
  const { sets, values } = patchSet({ ...b, markupValue: b.markupValue === undefined ? undefined : normalizeDecimal(b.markupValue) },
                                    { active: "active", markupType: "markup_type", markupValue: "markup_value" });
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "agency_hotel_sales", id);
    const r = (await client.query(`UPDATE agency_hotel_sales SET ${sets} WHERE id = $1 RETURNING id, agency_id, rate_plan_id, markup_type, markup_value, active`, [id, ...values])).rows[0];
    await audit(client, req.auth!.sub, owner.owner_agency_id, "publication.updated", "publication", id,
      { targetAgencyId: r.agency_id, before, after: await rowJson(client, "agency_hotel_sales", id) });
    return r;
  });
  res.json(row);
}));

// Active sub-agencies eligible for publication selectors. Master agencies only see
// sub-agencies already associated with hotels they own through publications.
// S1.26 (S1-252/S1-253): each seller selects only its own buyers. A DMC sees its own sub-agencies plus
// the BED4BOOK market for a DMC-owned product; the operator (back_office) sees only the sub-agencies it
// opened itself, for every product. A DMC's sub-agency is never an operator target (S1-253). system_admin
// keeps the legacy hierarchy view for its technical tooling.
adminRouter.get("/api/admin/publication-agencies", ...supportManagers, h(async (req, res) => {
  const ratePlanId = req.query.ratePlanId;
  if (typeof ratePlanId !== "string" || !UUID_RE.test(ratePlanId)) throw httpError(400, "RATE_PLAN_REQUIRED");
  const owner = await ownedHotel(pool, req, RATE_PLAN_SQL, ratePlanId);
  const platform = await platformOwnerAgency();
  const platformWide = isPlatformWide(req.auth!.role);
  const operator = req.auth!.role === "back_office";
  let result;
  if (operator || (platformWide && platform && owner.owner_agency_id === platform.id)) {
    result = await pool.query(
      "SELECT id, name FROM agencies WHERE type = 'sub' AND active AND parent_agency_id = $1 ORDER BY name, id",
      [platform?.id ?? null]);
  } else if (platformWide) {
    result = await pool.query(
      "SELECT id, name FROM agencies WHERE type = 'sub' AND active AND parent_agency_id IS NOT NULL ORDER BY name, id");
  } else {
    result = await pool.query(
      `SELECT id, name FROM agencies WHERE type = 'sub' AND active AND parent_agency_id = $1
       UNION ALL SELECT id, name FROM agencies WHERE $2::boolean AND id = $3
       ORDER BY name, id`,
      [owner.owner_agency_id, Boolean(platform), platform?.id ?? null]);
  }
  res.json({ items: result.rows });
}));

// One hierarchy scope gate for agency and user management. Out-of-scope IDs are 404.
async function hierarchyAgency(req: AuthedRequest, agencyId: string, allowSelf = false) {
  const agency = (await pool.query("SELECT id, type, parent_agency_id, active FROM agencies WHERE id::text = $1", [agencyId])).rows[0];
  if (!agency || (req.auth!.role === "master_agency" &&
    !(agency.type === "sub" && agency.parent_agency_id === req.auth!.agencyId) &&
    !(allowSelf && agency.id === req.auth!.agencyId))) throw httpError(404, "NOT_FOUND");
  return agency;
}
async function publicationHierarchy(ratePlanId: string, targetAgencyId: string, restrictToOwner: boolean) {
  const row = (await pool.query(
    `SELECT a.parent_agency_id, h.owner_agency_id
       FROM agencies a CROSS JOIN rate_plans rp
       JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
      WHERE a.id::text = $1 AND rp.id = $2`, [targetAgencyId, ratePlanId])).rows[0];
  if (!row || !row.parent_agency_id || (restrictToOwner && row.parent_agency_id !== row.owner_agency_id))
    throw httpError(409, "TARGET_NOT_IN_HIERARCHY");
}
/**
 * S1-252/S1-253: the product may be opened for sale only to the seller's own buyers. A DMC targets its
 * own sub-agencies; the operator (back_office) targets the sub-agencies it opened itself, whoever owns
 * the product. Any other target is a foreign identity and answers 404, so a DMC's sub-agency can never
 * be opened to an operator. The BED4BOOK market is not an agency target: the publication route turns it
 * into a marketplace_distribution_rules allow rule before this check. system_admin keeps the legacy
 * cross-DMC behaviour and the 409 hierarchy guard for its technical tooling.
 */
async function assertSaleTarget(role: Role, ownerAgencyId: string, ratePlanId: string, targetAgencyId: string) {
  const platform = await platformOwnerAgency();
  const target = (await pool.query(
    "SELECT id, type, active, parent_agency_id FROM agencies WHERE id::text = $1", [targetAgencyId])).rows[0];
  if (!target) throw httpError(404, "NOT_FOUND");
  if (isPlatformWide(role)) {
    if (role === "back_office" || ownerAgencyId === platform?.id) {
      // Only the sub-agencies the operator opened, which hang off BED4BOOK (S1-253).
      if (target.type !== "sub" || target.parent_agency_id !== platform?.id) throw httpError(404, "NOT_FOUND");
      if (!target.active) throw httpError(400, "TARGET_MUST_BE_ACTIVE_SUB_AGENCY");
      return;
    }
    if (!target || target.type !== "sub" || !target.active) throw httpError(400, "TARGET_MUST_BE_ACTIVE_SUB_AGENCY");
    await publicationHierarchy(ratePlanId, targetAgencyId, false);
    return;
  }
  const own = target.type === "sub" && target.parent_agency_id === ownerAgencyId;
  if (!own) throw httpError(404, "NOT_FOUND");
  if (!target.active) throw httpError(400, "TARGET_MUST_BE_ACTIVE_SUB_AGENCY");
}

// Read-only lists for management selectors; never expose password hashes.
adminRouter.get("/api/admin/agencies", ...supportManagers, h(async (req, res) => {
  const result = await pool.query(
    `SELECT a.id, a.name, a.type, a.active, a.parent_agency_id, p.name AS parent_agency_name,
           a.suspension_reason, a.suspended_at,
           CASE WHEN $1::boolean OR a.id = $2 THEN a.marketplace_markup_percent::text ELSE NULL END AS marketplace_markup_percent,
           CASE WHEN $1::boolean OR a.id = $2 THEN a.platform_fee_percent::text ELSE NULL END AS platform_fee_percent
       FROM agencies a LEFT JOIN agencies p ON p.id = a.parent_agency_id
      WHERE $1::boolean OR a.parent_agency_id = $2 OR a.id = $2
      ORDER BY a.name, a.id`,
    [isPlatformWide(req.auth!.role), req.auth!.agencyId]);
  res.json({ items: result.rows });
}));

// F2 (S1.6, S1-050, S1-051): package x module matrix. The operator sets it per package; every agency in
// that package inherits it, and a module switched off here is off even for an open session (S1-053).
// system_admin only: the platform-wide catalogue authority (S1-015 keeps flight a per-DMC toggle).
adminRouter.get("/api/admin/packages", authenticate, roles("system_admin"), h(async (_req, res) => {
  const items = (await pool.query(
    `SELECT p.id, p.name, COALESCE(json_object_agg(pm.module, pm.enabled) FILTER (WHERE pm.module IS NOT NULL), '{}'::json) AS modules
       FROM packages p LEFT JOIN package_modules pm ON pm.package_id = p.id
      GROUP BY p.id, p.name ORDER BY p.name, p.id`)).rows;
  res.json({ items });
}));

const moduleToggles = (body: unknown) => {
  const entries = Object.entries((body || {}) as Record<string, unknown>);
  if (!entries.length || entries.some(([m, v]) => !MODULES.includes(m as Module) || typeof v !== "boolean"))
    throw httpError(400, "INVALID_MODULES");
  return entries as [string, boolean][];
};

adminRouter.put("/api/admin/packages/:id/modules", authenticate, roles("system_admin"), h(async (req, res) => {
  const id = uuidParam(req), entries = moduleToggles(req.body);
  const out = await withTransaction(async client => {
    if (!(await client.query("SELECT 1 FROM packages WHERE id = $1", [id])).rows[0]) throw httpError(404, "NOT_FOUND");
    for (const [module, enabled] of entries)
      await client.query(
        `INSERT INTO package_modules (package_id, module, enabled) VALUES ($1, $2, $3)
           ON CONFLICT (package_id, module) DO UPDATE SET enabled = EXCLUDED.enabled`, [id, module, enabled]);
    const rows = (await client.query("SELECT module, enabled FROM package_modules WHERE package_id = $1 ORDER BY module", [id])).rows;
    await audit(client, req.auth!.sub, null, "package.modules_updated", "package", id, { after: rows });
    return rows;
  });
  res.json({ id, modules: out });
}));

// F2 (S1.3, S1.6, S1-013): operator per-agency module toggle, operator role only. Flight/HR/benchmark
// default to off; the resolver treats an absent row for a non-gated module as open. A DMC (master_agency)
// may never widen its own or its sub-agencies' scope, so the route stays platform-only.
adminRouter.put("/api/admin/agencies/:id/modules", authenticate, roles("system_admin","back_office"), h(async (req, res) => {
  const id = uuidParam(req), entries = moduleToggles(req.body);
  const out = await withTransaction(async client => {
    if (!(await client.query("SELECT 1 FROM agencies WHERE id = $1", [id])).rows[0]) throw httpError(404, "NOT_FOUND");
    for (const [module, enabled] of entries)
      await client.query(
        `INSERT INTO agency_module_toggles (agency_id, module, enabled) VALUES ($1, $2, $3)
           ON CONFLICT (agency_id, module) DO UPDATE SET enabled = EXCLUDED.enabled`, [id, module, enabled]);
    const rows = (await client.query("SELECT module, enabled FROM agency_module_toggles WHERE agency_id = $1 ORDER BY module", [id])).rows;
    await audit(client, req.auth!.sub, id, "agency.modules_updated", "agency", id, { targetAgencyId: id, after: rows });
    return rows;
  });
  res.json({ id, modules: out });
}));

adminRouter.get("/api/admin/agencies/:id", ...supportManagers, h(async (req, res) => {
  const agency = await hierarchyAgency(req, uuidParam(req));
  res.json(agency);
}));

adminRouter.get("/api/admin/users/:id", ...managers, h(async (req, res) => {
  const id = uuidParam(req);
  const user = (await pool.query("SELECT id, email, role, agency_id, active, full_name FROM users WHERE id = $1", [id])).rows[0];
  if (!user) throw httpError(404, "NOT_FOUND");
  if (req.auth!.role === "master_agency") {
    if (!user.agency_id) throw httpError(404, "NOT_FOUND");
    await hierarchyAgency(req, user.agency_id, true);
  }
  res.json({ id: user.id, email: user.email, role: user.role, agency_id: user.agency_id, active: user.active, fullName: user.full_name ?? null });
}));

adminRouter.get("/api/admin/users", ...managers, h(async (req, res) => {
  const result = await pool.query(
    `SELECT u.id, u.email, u.role, u.agency_id, u.active, u.full_name FROM users u
       LEFT JOIN agencies a ON a.id = u.agency_id
      WHERE $1::boolean OR u.agency_id = $2 OR a.parent_agency_id = $2
      ORDER BY u.email, u.id`,
    [isPlatformWide(req.auth!.role), req.auth!.agencyId]);
  res.json({ items: result.rows.map(({ full_name, ...u }: any) => ({ ...u, fullName: full_name ?? null })) });
}));

adminRouter.post("/api/admin/agencies", authenticate, roles("system_admin", "back_office", "master_agency"), h(async (req, res) => {
  const { name } = req.body || {};
  const type = req.auth!.role === "master_agency" ? "sub" : req.body?.type;
  let parentAgencyId = req.auth!.role === "master_agency" ? req.auth!.agencyId : req.body?.parentAgencyId ?? null;
  if (!text(name, 200) || !["master", "sub"].includes(type)) throw httpError(400, "INVALID_AGENCY");
  // A back-office user runs the operator's onboarding: it opens sub-agencies only, never a DMC.
  if (req.auth!.role === "back_office" && type !== "sub") throw httpError(403, "FORBIDDEN");
  // S1-257: a sub-agency the operator opens always hangs off the BED4BOOK record, never off a DMC.
  if (isPlatformWide(req.auth!.role) && type === "sub") {
    const platform = await platformOwnerAgency();
    if (!platform) throw httpError(500, "PLATFORM_OWNER_MISSING");
    parentAgencyId = platform.id;
  }
  if (type === "master" && parentAgencyId !== null) throw httpError(400, "INVALID_PARENT");
  if (type === "sub" && parentAgencyId === null) throw httpError(400, "PARENT_AGENCY_REQUIRED", { fields: { parentAgencyId: "REQUIRED" } });
  if (parentAgencyId !== null) {
    if (typeof parentAgencyId !== "string" || !UUID_RE.test(parentAgencyId)) throw httpError(400, "INVALID_PARENT");
    const parent = await hierarchyAgency(req, parentAgencyId, true);
    if (parent.type !== "master") throw httpError(400, "INVALID_PARENT");
  }
  const id = randomUUID();
  await withTransaction(async client => {
    await client.query("INSERT INTO agencies(id,name,type,parent_agency_id) VALUES ($1,$2,$3,$4)", [id, name.trim(), type, parentAgencyId]);
    await audit(client, req.auth!.sub, id, "agency.created", "agency", id, { targetAgencyId: id, after: await rowJson(client, "agencies", id) });
  });
  res.status(201).json({ id, name: name.trim(), type, parentAgencyId });
}));

adminRouter.patch("/api/admin/agencies/:id", authenticate, roles("system_admin", "back_office", "master_agency"), h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  const selfMarkup = req.auth!.role === "master_agency" && id === req.auth!.agencyId;
  const agency = await hierarchyAgency(req, id, selfMarkup);
  // S1.26: the BED4BOOK record exists only as migration 153 seeds it. No request renames, deactivates
  // or re-parents it, and no agency delete route exists.
  if ((await pool.query("SELECT is_platform_owner FROM agencies WHERE id = $1", [id])).rows[0]?.is_platform_owner)
    throw httpError(403, "PLATFORM_OWNER_PROTECTED");
  // A master DMC may edit its own marketplace markup, and nothing else.
  if (selfMarkup && (b.marketplaceMarkupPercent === undefined ||
      Object.keys(b).some(key => key !== "marketplaceMarkupPercent")))
    throw httpError(403, "FORBIDDEN");
  // A DMC may switch one of its own sub-agencies off, and nothing else: the name and the parent of a
  // sub-agency belong to the party that opened it, not to the parent.
  if (req.auth!.role === "master_agency" && b.parentAgencyId !== undefined)
    throw httpError(403, "FORBIDDEN");
  if (b.active !== undefined && typeof b.active !== "boolean") throw httpError(400, "ACTIVE_REQUIRED");
  if (b.parentAgencyId !== undefined) {
    if (agency.type !== "sub") throw httpError(400, "INVALID_PARENT");
    if (b.parentAgencyId !== null) {
      if (typeof b.parentAgencyId !== "string" || !UUID_RE.test(b.parentAgencyId)) throw httpError(400, "INVALID_PARENT");
      const parent = await hierarchyAgency(req, b.parentAgencyId);
      if (parent.type !== "master") throw httpError(400, "INVALID_PARENT");
    }
  }
  // DMC financial settings belong to the platform operator or the DMC itself, never a sub-agency.
  const financialFields = ["marketplaceMarkupPercent", "platformFeePercent"] as const;
  const hasFinancial = financialFields.some(k => b[k] !== undefined);
  if (hasFinancial && (agency.type !== "master" ||
      (req.auth!.role === "master_agency" && id !== req.auth!.agencyId)))
    throw httpError(403, "FORBIDDEN");
  if (b.platformFeePercent !== undefined && !isPlatformWide(req.auth!.role))
    throw httpError(403, "FORBIDDEN");
  const percentages: Record<string, string> = {};
  for (const key of financialFields) {
    if (b[key] === undefined) continue;
    const value = b[key];
    if ((typeof value !== "string" && typeof value !== "number") ||
        !/^(?:100(?:\.0{1,3})?|(?:\d|[1-9]\d)(?:\.\d{1,3})?)$/.test(String(value)))
      throw httpError(400, "INVALID_PERCENTAGE", { field: key });
    percentages[key] = String(value);
  }
  if (b.documentLanguage !== undefined && !["en","tr","ar","ru"].includes(b.documentLanguage))
    throw httpError(400, "INVALID_DOCUMENT_LANGUAGE");
  if (b.active === undefined && b.parentAgencyId === undefined && !hasFinancial &&
      b.documentLanguage === undefined)
    throw httpError(400, "INVALID_AGENCY");
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "agencies", id);
    const result = (await client.query(
      `UPDATE agencies SET active = COALESCE($2, active), parent_agency_id = CASE WHEN $3::boolean THEN $4 ELSE parent_agency_id END,
          marketplace_markup_percent = COALESCE($5::numeric, marketplace_markup_percent),
          platform_fee_percent = COALESCE($6::numeric, platform_fee_percent),
          document_language = COALESCE($7, document_language)
        WHERE id = $1 RETURNING id, name, type, active, parent_agency_id,
          marketplace_markup_percent::text, platform_fee_percent::text, document_language`,
      [id, b.active ?? null, b.parentAgencyId !== undefined, b.parentAgencyId ?? null,
       percentages.marketplaceMarkupPercent ?? null, percentages.platformFeePercent ?? null,
       b.documentLanguage ?? null])).rows[0];
    await audit(client, req.auth!.sub, id, "agency.updated", "agency", id,
      { targetAgencyId: id, before, after: await rowJson(client, "agencies", id) });
    return result;
  });
  res.json(row);
}));

// O5 (S1-046): one-click suspension of a DMC. `active` stays the single state flag; `suspension_reason`
// and `suspended_at` are the audit-facing detail, cleared on resume. Platform operators only: a master
// DMC must not suspend itself or a peer, and a sub-agency never suspends anything.
adminRouter.post("/api/admin/agencies/:id/suspend", authenticate, roles("system_admin", "back_office"), h(async (req, res) => {
  const id = uuidParam(req);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!reason || reason.length > 500) throw httpError(400, "SUSPENSION_REASON_REQUIRED");
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "agencies", id);
    if (!before) throw httpError(404, "NOT_FOUND");
    // S1.26: the platform owner record is never suspended; ownership has no other anchor.
    if (before.is_platform_owner) throw httpError(403, "PLATFORM_OWNER_PROTECTED");
    const result = (await client.query(
      `UPDATE agencies SET active=false, suspension_reason=$2, suspended_at=now()
        WHERE id=$1 RETURNING id, name, type, active, suspension_reason, suspended_at`,
      [id, reason])).rows[0];
    // S1-046 G6: a suspended DMC closes with its children. Bumping token_version revokes every live
    // session of the DMC's own users and of its sub-agencies' users in the same transaction.
    const revoked = (await client.query(
      `UPDATE users SET token_version = token_version + 1
        WHERE agency_id = $1 OR agency_id IN (SELECT id FROM agencies WHERE parent_agency_id = $1)`, [id])).rowCount;
    await audit(client, req.auth!.sub, id, "agency.suspended", "agency", id,
      { targetAgencyId: id, before, after: { ...before, active: false, reason, suspended_at: result.suspended_at, revokedSessions: revoked } });
    return result;
  });
  res.json(row);
}));

adminRouter.post("/api/admin/agencies/:id/resume", authenticate, roles("system_admin", "back_office"), h(async (req, res) => {
  const id = uuidParam(req);
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "agencies", id);
    if (!before) throw httpError(404, "NOT_FOUND");
    // Resuming only clears the suspension. It never touches dmc_onboarding.panel_open, so a panel that
    // was closed before the suspension stays closed (the DB gate constraint still applies).
    const result = (await client.query(
      `UPDATE agencies SET active=true, suspension_reason=NULL, suspended_at=NULL
        WHERE id=$1 RETURNING id, name, type, active, suspension_reason, suspended_at`,
      [id])).rows[0];
    if (before.active === false)
      await audit(client, req.auth!.sub, id, "agency.resumed", "agency", id,
        { targetAgencyId: id, before, after: { ...before, active: true, suspension_reason: null, suspended_at: null } });
    return result;
  });
  res.json(row);
}));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** S1-350: optional display name. Trimmed; blank means "clear" (NULL); max 120 characters.
 * null clears the name; any other non-string value is rejected (INVALID_FULL_NAME). */
function parseFullName(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw httpError(400, "INVALID_FULL_NAME");
  const trimmed = value.trim();
  if (trimmed.length > 120) throw httpError(400, "INVALID_FULL_NAME");
  return trimmed === "" ? null : trimmed;
}
adminRouter.post("/api/admin/users", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const { email, password, role, agencyId } = req.body || {};
  const fullName = parseFullName(req.body?.fullName);
  if (typeof email !== "string" || !EMAIL_RE.test(email.trim()) || typeof password !== "string" || password.length < 12
      || !["system_admin", "back_office", "master_agency", "sub_agency"].includes(role)) throw httpError(400, "INVALID_USER");
  const platform = role === "system_admin" || role === "back_office";
  if (platform && agencyId != null) throw httpError(400, "PLATFORM_ROLE_HAS_NO_AGENCY");
  if (!platform && typeof agencyId !== "string") throw httpError(400, "AGENCY_REQUIRED");
  if (!platform) {
    const agency = (await pool.query("SELECT type FROM agencies WHERE id::text = $1", [agencyId])).rows[0];
    if (!agency) throw httpError(400, "AGENCY_NOT_FOUND");
    if (agency.type !== (role === "master_agency" ? "master" : "sub")) throw httpError(400, "ROLE_AGENCY_TYPE_MISMATCH");
  }
  if (req.auth!.role === "master_agency") {
    if (role !== "master_agency" && role !== "sub_agency") throw httpError(403, "FORBIDDEN");
    const agency = await hierarchyAgency(req, agencyId, true);
    if (role === "master_agency" && agency.id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
    if (role === "sub_agency" && (agency.type !== "sub" || agency.parent_agency_id !== req.auth!.agencyId))
      throw httpError(404, "NOT_FOUND");
  }
  const id = randomUUID();
  await withTransaction(async client => {
    const dup = await client.query("SELECT 1 FROM users WHERE lower(email) = lower($1)", [email.trim()]);
    if (dup.rowCount) throw httpError(409, "EMAIL_ALREADY_EXISTS");
    await client.query("INSERT INTO users(id, email, password_hash, role, agency_id, full_name) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, email.trim().toLowerCase(), hashPassword(password), role, platform ? null : agencyId, fullName ?? null]);
    await audit(client, req.auth!.sub, platform ? null : agencyId, "user.created", "user", id,
      { targetAgencyId: platform ? null : agencyId, after: await rowJson(client, "users", id) });
  });
  res.status(201).json({ id, email: email.trim().toLowerCase(), role, agencyId: platform ? null : agencyId, fullName: fullName ?? null });
}));

adminRouter.patch("/api/admin/users/:id", authenticate, roles("system_admin", "master_agency"), h(async (req, res) => {
  const id = uuidParam(req), b = req.body || {};
  if (typeof b.active !== "boolean") throw httpError(400, "ACTIVE_REQUIRED");
  const fullName = parseFullName(b.fullName);
  if (req.auth!.role === "master_agency") {
    const user = (await pool.query("SELECT agency_id, role FROM users WHERE id = $1", [id])).rows[0];
    if (!user) throw httpError(404, "NOT_FOUND");
    const agency = await hierarchyAgency(req, user.agency_id, true);
    if (user.role === "master_agency" ? agency.id !== req.auth!.agencyId :
        user.role !== "sub_agency" || agency.parent_agency_id !== req.auth!.agencyId)
      throw httpError(404, "NOT_FOUND");
  }
  const row = await withTransaction(async client => {
    const before = await rowJson(client, "users", id);
    const current = (await client.query("SELECT active FROM users WHERE id = $1", [id])).rows[0];
    if (!current) throw httpError(404, "NOT_FOUND");
    const setFullName = fullName !== undefined;
    // A name-only edit is not an activation: no token_version bump (the session stays valid),
    // and the audit action is user.updated. Any active change keeps today's revoke behaviour.
    const nameOnly = setFullName && b.active === current.active;
    // The name-only branch never writes `active`: the status decision is taken by the UPDATE
    // predicate, which Postgres re-evaluates on the locked row. An activation committed after the
    // read above therefore cannot be undone by this edit (S1-350k); no explicit row lock is used.
    const r = (await client.query(nameOnly
      ? "UPDATE users SET full_name = $3 WHERE id = $1 AND active = $2 RETURNING id, email, role, agency_id, active, full_name"
      : setFullName
        ? "UPDATE users SET active = $2, token_version = token_version + 1, full_name = $3 WHERE id = $1 RETURNING id, email, role, agency_id, active, full_name"
        : "UPDATE users SET active = $2, token_version = token_version + 1 WHERE id = $1 RETURNING id, email, role, agency_id, active, full_name",
      nameOnly ? [id, b.active, fullName] : setFullName ? [id, b.active, fullName] : [id, b.active])).rows[0];
    if (!r) {
      const stillThere = await client.query("SELECT 1 FROM users WHERE id = $1", [id]);
      throw httpError(stillThere.rowCount ? 409 : 404, stillThere.rowCount ? "CONCURRENT_UPDATE" : "NOT_FOUND");
    }
    await audit(client, req.auth!.sub, r.agency_id, nameOnly ? "user.updated" : b.active ? "user.activated" : "user.deactivated", "user", id,
      { targetAgencyId: r.agency_id, before, after: await rowJson(client, "users", id) });
    return r;
  });
  res.json({ id: row.id, email: row.email, role: row.role, agency_id: row.agency_id, active: row.active, fullName: row.full_name ?? null });
}));
