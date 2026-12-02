// Excel contract import. Step 1 (preview): upload the workbook as raw bytes, nothing is written except the stored
// preview. Step 2 (confirm): with mandatory cancellation and payment terms, hotels/rooms/rate plans/contracts and
// nightly inventory are created or updated in one transaction. The loader is the platform's own code (no AI).
// Access: master_agency for its own DMC; a sub-agency whose parent DMC has can_load_products (S1-347);
// system_admin/back_office as the BED4BOOK owner record (migration 153). The owner is always the parent DMC.
// Neither the query nor the body selects an owner. Another DMC's import answers exactly like a missing one (404).
import express, { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { h, productParentAgencyId, productWriters, uploadOwnerAgencyId } from "./admin-routes";
import { validateRatePlanTerms } from "./validation";
import { readGridPreview } from "./contract-import/grid-reader";
import { HotelPlan, MAX_ROWS_PER_IMPORT, MarketGroupRef, planHotel, resolveMarket, rowCount } from "./contract-import/plan";
import { UUID_RE } from "./validation";
import { ListQuery, ListSpec, listPage, parseListQuery } from "./list-query";

export const contractImportRouter = Router();
const MAX_BYTES = 10 * 1024 * 1024;
const raw = express.raw({ type: () => true, limit: MAX_BYTES + 1 });

const ownerFor = (req: AuthedRequest) => uploadOwnerAgencyId(req);

// S1-347: the list is scoped to the parent DMC; a sub-agency with no parent link is denied, never
// scoped to its own id.
const scope = async (req: AuthedRequest) => {
  if (isPlatformWide(req.auth!.role)) return { sql: "true", params: [] as unknown[] };
  if (req.auth!.role === "sub_agency") {
    const parent = await productParentAgencyId(req);
    if (!parent) throw httpError(403, "PRODUCT_LOAD_REVOKED");
    return { sql: "owner_agency_id = $2", params: [parent] };
  }
  return { sql: "owner_agency_id = $2", params: [req.auth!.agencyId] };
};

function summarize(plans: HotelPlan[]) {
  return plans.map((p, index) => ({
    index, name: p.name, region: p.region, concept: p.concept, currency: p.currency, market: p.market, validFrom: p.validFrom, validTo: p.validTo,
    rooms: p.rooms.map(r => ({ name: r.name, nights: r.dates.length, firstNight: r.dates[0], lastNight: r.dates[r.dates.length - 1],
      minPrice: Math.min(...r.prices.map(Number)).toFixed(2), maxPrice: Math.max(...r.prices.map(Number)).toFixed(2) })),
    errors: p.errors, warnings: p.warnings
  }));
}

contractImportRouter.post("/api/contracts/import/preview", ...productWriters, raw, h(async (req, res) => {
  const owner = await ownerFor(req);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  let grid;
  try { grid = readGridPreview(file); }
  catch (e) { const code = String((e as Error).message); throw httpError(422, code === "FILE_TOO_LARGE" ? code : "INVALID_XLSX"); }
  const plans = grid.hotels.map(planHotel);
  const groups = (await pool.query("SELECT id, code, name FROM market_groups ORDER BY code")).rows as MarketGroupRef[];
  for (const p of plans) {
    const market = resolveMarket(p.market, groups);
    if (market.kind === "error" && market.code === "MARKET_UNKNOWN") p.errors.push({ room: "", from: "", to: "", code: market.code, message: market.message });
  }
  if (!plans.length) throw httpError(422, "NO_HOTELS_FOUND", { skipped: grid.skipped });
  if (rowCount(plans) > MAX_ROWS_PER_IMPORT) throw httpError(413, "TOO_MANY_NIGHTS");
  const sha = createHash("sha256").update(file).digest("hex");
  const done = (await pool.query("SELECT id FROM contract_imports WHERE owner_agency_id = $1 AND file_sha256 = $2 AND status = 'confirmed'", [owner, sha])).rows[0];
  if (done) throw httpError(409, "DUPLICATE_IMPORT", { importId: done.id });
  let fileName = String(req.headers["x-file-name"] ?? "");
  try { fileName = decodeURIComponent(fileName); } catch { /* keep as sent */ }
  fileName = fileName.slice(0, 200);
  const id = (await pool.query(
    "INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [owner, req.auth!.sub, fileName, sha, JSON.stringify({ plans, skipped: grid.skipped, readerWarnings: grid.warnings })])).rows[0].id;
  res.status(201).json({ importId: id, sha256: sha, hotels: summarize(plans), skipped: grid.skipped, readerWarnings: grid.warnings.slice(0, 500) });
}));

const IMPORT_LIST_SPEC: ListSpec = {
  enums: { status: ["preview", "confirmed"] },
  ids: ["hotelId"],
  flags: ["hasExceptions"],
  sort: ["created_at", "status", "file_name"],
  defaultSort: "-created_at"
};
const IMPORT_SORT_COLUMNS: Record<string, string> = { created_at: "ci.created_at", status: "ci.status", file_name: "ci.file_name" };
const planErrorsSql = `EXISTS (SELECT 1 FROM jsonb_array_elements(ci.preview->'plans') p
  WHERE jsonb_array_length(coalesce(p->'errors', '[]'::jsonb)) > 0)`;
// Confirmed imports point at the hotel they wrote; a preview has no ids yet, so it matches by the workbook name.
// The preview-name match applies only before confirmation: a confirmed import must match via its result hotel id.
const importHotelSql = (id: string) => `(EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(ci.result->'hotels', '[]'::jsonb)) r WHERE r->>'hotelId' = ${id}::text)
  OR (ci.status = 'preview' AND EXISTS (SELECT 1 FROM jsonb_array_elements(ci.preview->'plans') p
    WHERE lower(p->>'name') = lower(coalesce((SELECT name FROM hotels WHERE id = ${id}::uuid), '')))))`;

function importListFilters(q: ListQuery) {
  const preds: Array<(bind: (value: unknown) => string) => string> = [];
  const { status, hotelId, hasExceptions } = q.values;
  if (q.from) preds.push(bind => `ci.created_at >= ${bind(q.from)}::date`);
  if (q.to) preds.push(bind => `ci.created_at < (${bind(q.to)}::date + 1)`);
  if (status) preds.push(bind => `ci.status = ANY(${bind(status)}::text[])`);
  if (hotelId) preds.push(bind => importHotelSql(bind(hotelId)));
  if (hasExceptions !== undefined) preds.push(() => hasExceptions ? planErrorsSql : `NOT ${planErrorsSql}`);
  return preds;
}

function importWhere(scopeSql: string, scopeParams: unknown[], preds: ReturnType<typeof importListFilters>) {
  const params = [...scopeParams];
  const bind = (value: unknown) => { params.push(value); return `$${params.length}`; };
  return { sql: [`(${scopeSql})`, ...preds.map(p => p(bind))].join(" AND "), params, nextIndex: params.length + 1 };
}

contractImportRouter.get("/api/contracts/imports", ...productWriters, h(async (req, res) => {
  const s = await scope(req);
  const scopeSql = s.sql === "true" ? "true" : "owner_agency_id = $1";
  const scopeParams: unknown[] = s.sql === "true" ? [] : s.params;
  // S1-111: filters and paging narrow the owner scope; no paging parameter keeps the old LIMIT 100.
  const paging = req.query.limit !== undefined || req.query.offset !== undefined || req.query.cursor !== undefined;
  const q = parseListQuery(req.query as Record<string, unknown>, paging ? IMPORT_LIST_SPEC : { ...IMPORT_LIST_SPEC, defaultLimit: 100 });
  const preds = importListFilters(q);
  const page = importWhere(scopeSql, scopeParams, preds);
  const count = importWhere(scopeSql, scopeParams, preds);
  const key = IMPORT_SORT_COLUMNS[q.sort?.key ?? "created_at"];
  const rows = (await pool.query(
    `SELECT ci.id, ci.owner_agency_id, ci.file_name, ci.status, ci.created_at, ci.confirmed_at, ci.result
       FROM contract_imports ci WHERE ${page.sql}
      ORDER BY ${key} ${q.sort?.dir === "asc" ? "ASC" : "DESC"}, ci.id
      LIMIT $${page.nextIndex}::int OFFSET $${page.nextIndex + 1}::int`,
    [...page.params, q.limit, q.offset])).rows;
  const total = (await pool.query(`SELECT count(*)::int AS c FROM contract_imports ci WHERE ${count.sql}`, count.params)).rows[0].c;
  res.json(listPage(rows, total, q));
}));

contractImportRouter.post("/api/contracts/import/:id/confirm", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req), b = req.body || {};
  const imp = (await pool.query("SELECT * FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  const errors: Record<string, string> = {};
  if (!validateRatePlanTerms(b.cancellationPolicy, b.paymentTerms, errors)) throw httpError(400, "INVALID_RATE_PLAN_TERMS", { fields: errors });
  const plans: HotelPlan[] = imp.preview.plans;
  let selected: number[] = plans.map((_, i) => i);
  if (b.hotels !== undefined) {
    if (!Array.isArray(b.hotels) || !b.hotels.length || b.hotels.some((i: unknown) => !Number.isInteger(i) || (i as number) < 0 || (i as number) >= plans.length))
      throw httpError(400, "INVALID_HOTEL_SELECTION");
    selected = [...new Set(b.hotels as number[])];
  }
  const ownerAgency = (await pool.query("SELECT name FROM agencies WHERE id = $1", [imp.owner_agency_id])).rows[0];
  const code = "XLS-" + String(imp.file_sha256).slice(0, 12).toUpperCase();
  const result = await withTransaction(async (client): Promise<{ hotels: unknown[]; skipped: unknown[] }> => {
    const lock = await client.query("UPDATE contract_imports SET status = 'confirmed', confirmed_at = now() WHERE id = $1 AND status = 'preview' RETURNING id", [id]);
    if (!lock.rowCount) throw httpError(409, "ALREADY_CONFIRMED");
    const groups = (await client.query("SELECT id, code, name FROM market_groups ORDER BY code")).rows as MarketGroupRef[];
    const hotels: unknown[] = [], skipped: unknown[] = [];
    for (const index of selected) {
      const p = plans[index]!;
      const market = resolveMarket(p.market, groups);
      if (market.kind === "error") { skipped.push({ index, name: p.name, reason: "INVALID_MARKET" }); continue; }
      if (p.errors.some(e => e.code === "INVALID_CURRENCY" || e.code === "NO_HOTEL_NAME") || !p.rooms.length) { skipped.push({ index, name: p.name, reason: "NOTHING_TO_IMPORT" }); continue; }
      if (!(await client.query("SELECT 1 FROM currencies WHERE code = $1 AND active", [p.currency])).rowCount) { skipped.push({ index, name: p.name, reason: "CURRENCY_NOT_SUPPORTED" }); continue; }
      let hotel = (await client.query("SELECT id FROM hotels WHERE owner_agency_id = $1 AND lower(name) = lower($2) ORDER BY created_at LIMIT 1", [imp.owner_agency_id, p.name])).rows[0];
      const createdHotel = !hotel;
      if (!hotel) hotel = (await client.query("INSERT INTO hotels(owner_agency_id, name, location, status) VALUES ($1,$2,$3,'draft') RETURNING id", [imp.owner_agency_id, p.name, p.region || "-"])).rows[0];
      const contract = (await client.query(
        `INSERT INTO hotel_contracts(hotel_id, code, name, currency, valid_from, valid_to, seller_legal_name, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'active')
         ON CONFLICT (hotel_id, code) DO UPDATE SET updated_at = now() RETURNING id`,
        [hotel.id, code, (imp.file_name || "Excel import").slice(0, 200), p.currency, p.validFrom, p.validTo, ownerAgency?.name ?? ""])).rows[0];
      let nationalityRule: Record<string, unknown> | null = null;
      if (market.kind === "country" || market.kind === "group") {
        const countryCode = market.kind === "country" ? market.countryCode : null;
        const marketGroupId = market.kind === "group" ? market.marketGroupId : null;
        // A later import of the same contract replaces the earlier market: keep exactly one include rule (Q4-T1b).
        await client.query(
          `DELETE FROM contract_nationality_rules WHERE contract_id = $1 AND rule_type = 'include'
             AND NOT (country_code IS NOT DISTINCT FROM $2::char(2) AND market_group_id IS NOT DISTINCT FROM $3::uuid)`,
          [contract.id, countryCode, marketGroupId]);
        const existing = await client.query(
          `SELECT id FROM contract_nationality_rules WHERE contract_id = $1 AND rule_type = 'include'
             AND country_code IS NOT DISTINCT FROM $2::char(2) AND market_group_id IS NOT DISTINCT FROM $3::uuid`,
          [contract.id, countryCode, marketGroupId]);
        const ruleId = existing.rows[0]?.id ?? (await client.query(
          `INSERT INTO contract_nationality_rules(id, contract_id, rule_type, country_code, market_group_id, created_by)
           VALUES ($1,$2,'include',$3::char(2),$4::uuid,$5) RETURNING id`,
          [randomUUID(), contract.id, countryCode, marketGroupId, req.auth!.sub])).rows[0].id;
        nationalityRule = { id: ruleId, ruleType: "include", countryCode, marketGroupId, created: !existing.rowCount };
      }
      let nightsWritten = 0, ratePlans = 0;
      for (const r of p.rooms) {
        let room = (await client.query("SELECT id FROM rooms WHERE hotel_id = $1 AND lower(name) = lower($2) LIMIT 1", [hotel.id, r.name])).rows[0];
        if (!room) room = (await client.query("INSERT INTO rooms(hotel_id, name) VALUES ($1,$2) RETURNING id", [hotel.id, r.name])).rows[0];
        let plan = (await client.query(
          "SELECT p.id FROM rate_plans p JOIN contract_rate_plans c ON c.rate_plan_id = p.id WHERE p.room_id = $1 AND c.contract_id = $2 LIMIT 1", [room.id, contract.id])).rows[0];
        if (!plan) {
          plan = (await client.query(
            `INSERT INTO rate_plans(room_id, board_name, currency, cancellation_policy, payment_terms, import_meta)
             VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb) RETURNING id`,
            [room.id, (p.concept || "Contract rate").slice(0, 200), p.currency, JSON.stringify(b.cancellationPolicy), JSON.stringify(b.paymentTerms),
             JSON.stringify({ source: "excel-import", importId: id, occupancyPrices: r.occupancyPrices })])).rows[0];
          // A trigger attaches every new rate plan to the hotel's default contract; move it to this import's contract.
          await client.query("UPDATE contract_rate_plans SET contract_id = $2 WHERE rate_plan_id = $1", [plan.id, contract.id]);
          ratePlans++;
        } else {
          // Re-import of the same contract: the terms confirmed now apply to its rate plans too.
          await client.query("UPDATE rate_plans SET cancellation_policy = $2::jsonb, payment_terms = $3::jsonb WHERE id = $1",
            [plan.id, JSON.stringify(b.cancellationPolicy), JSON.stringify(b.paymentTerms)]);
        }
        await client.query(
          `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment, occupancy_prices, min_stay, release_days)
           SELECT $1, d, p, a, o, m, rl FROM unnest($2::date[], $3::numeric[], $4::int[], $5::jsonb[], $6::smallint[], $7::smallint[]) AS t(d, p, a, o, m, rl)
           ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = EXCLUDED.price, allotment = GREATEST(EXCLUDED.allotment, inventory_daily.reserved),
             occupancy_prices = EXCLUDED.occupancy_prices, min_stay = EXCLUDED.min_stay, release_days = EXCLUDED.release_days`,
          [plan.id, r.dates, r.prices, r.allotments, (r.occupancy ?? []).map(o => o ? JSON.stringify(o) : null), r.minStays ?? [], r.releases ?? []]);
        nightsWritten += r.dates.length;
      }
      hotels.push({ index, name: p.name, hotelId: hotel.id, createdHotel, contractId: contract.id, rooms: p.rooms.length, ratePlans, nights: nightsWritten,
        market: p.market, nationalityRule });
    }
    const out = { hotels, skipped };
    await client.query("UPDATE contract_imports SET result = $2 WHERE id = $1", [id, JSON.stringify(out)]);
    await audit(client, req.auth!.sub, imp.owner_agency_id, "contract_import.confirmed", "contract_import", id, { targetAgencyId: imp.owner_agency_id, after: out });
    return out;
  }).catch((e: any) => { if (e?.code === "23505") throw httpError(409, "DUPLICATE_IMPORT"); throw e; });
  res.json({ importId: id, ...result });
}));
