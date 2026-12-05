// Excel contract import. Step 1 (preview): upload the workbook as raw bytes, nothing is written except the stored
// preview. Step 2 (confirm): with mandatory cancellation and payment terms, hotels/rooms/rate plans/contracts and
// nightly inventory are created or updated in one transaction. The loader is the platform's own code (no AI).
// Access: master_agency for its own DMC; a sub-agency whose parent DMC has can_load_products (S1-347);
// system_admin/back_office as the BED4BOOK owner record (migration 153). The owner is always the parent DMC.
// Neither the query nor the body selects an owner. Another DMC's import answers exactly like a missing one (404).
import express, { Router } from "express";
import type { PoolClient } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { h, productParentAgencyId, productWriters, uploadOwnerAgencyId } from "./admin-routes";
import { validateRatePlanTerms } from "./validation";
import { COUNTRY_CODES } from "./reference";
import { contractToGrid, isSejourLayout, parseSheets, questionAnswerType, readContract, readGridPreview, type ContractHotel, type GridHotel, type GridSource } from "./contract-import/grid-reader";
import { readOffers, type OfferRule } from "./contract-import/offers";
import { excludedMarketNames, HotelPlan, MAX_ROWS_PER_IMPORT, MarketGroupRef, nights, planHotel, resolveExcludedMarket, resolveMarket, rowCount, type AllotmentResolution } from "./contract-import/plan";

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
      minPrice: Math.min(...r.prices.map(Number)).toFixed(2), maxPrice: Math.max(...r.prices.map(Number)).toFixed(2),
      capacity: r.capacity ?? null,
      roomType: r.name, header: r.header, prices: r.priceCells ?? [] })),
    capacityMissing: p.rooms.filter(r => !r.capacity).map(r => r.name),
    errors: p.errors, warnings: p.warnings
  }));
}

// S1.36: a question the reader had to ask is answered by the user at confirm. The answer names the
// open cell and its value; the value is recorded, so the decision lives with the import.
type ContractAnswer = { sheet: string; cell: string; value: string; id: string };
type OpenQuestion = { sheet: string; cell: string; id: string; code?: string; answerType?: string; choices?: string[];
  allotment?: number; roomSource?: GridSource };
/** An answer must arrive in the shape the question asked for (number / date range / ISO currency /
 *  one of the listed choices); anything else is 400 INVALID_ANSWER, never stored. A number answers a
 *  price, an allotment, a capacity or a min stay, so its sign is never taken: 0 is a real value
 *  (closed days, no allotment), a negative is not. */
export const validAnswerValue = (type: string | undefined, value: string, choices?: string[]): boolean => {
  if (type === "number") return /^\d+(?:[.,]\d+)?$/.test(value);
  if (type === "currency") return /^[A-Z]{3}$/.test(value);
  if (type === "date_range") {
    const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(value);
    return !!m && nights(m[1]!, m[2]!) !== null;
  }
  if (type === "choice") return !choices?.length || choices.includes(value);
  return true;
};
function normalizeAnswer(raw: unknown, type: string): string {
  if (typeof raw === "string") return raw.trim();
  if (type === "date_range" && raw && typeof raw === "object" && !Array.isArray(raw)) {
    const { from, to } = raw as { from?: unknown; to?: unknown };
    if (typeof from === "string" && typeof to === "string") return `${from.trim()}..${to.trim()}`;
  }
  return "";
}
function answersFromBody(body: Record<string, unknown>, open: OpenQuestion[]): ContractAnswer[] {
  const raw = body.answers;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw httpError(400, "INVALID_ANSWER");
  // Use full question ID (sheet!cell!code) to handle multiple questions on the same cell
  // Also support sheet+cell format (like /resolve does), but reject ambiguous matches
  const openById = new Map(open.map((q) => [q.id, q]));
  const openByCell = new Map<string, OpenQuestion[]>();
  for (const q of open) {
    const key = `${q.sheet}!${q.cell}`;
    const arr = openByCell.get(key) ?? [];
    arr.push(q);
    openByCell.set(key, arr);
  }
  const seen = new Set<string>();
  return raw.map((row) => {
    const r = (row ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim() : "";
    const sheet = typeof r.sheet === "string" ? r.sheet.trim() : "";
    const cell = typeof r.cell === "string" ? r.cell.trim() : "";
    let question: OpenQuestion | undefined;
    if (id) {
      question = openById.get(id);
    } else if (sheet && cell) {
      const candidates = openByCell.get(`${sheet}!${cell}`);
      if (candidates && candidates.length === 1) {
        question = candidates[0];
      } else if (candidates && candidates.length > 1) {
        // Multiple questions on the same cell - ambiguous, reject
        throw httpError(400, "INVALID_ANSWER", { id: `${sheet}!${cell}`, reason: "AMBIGUOUS_QUESTION" });
      }
    }
    const matchedId = question?.id;
    if (!question || (matchedId && seen.has(matchedId))) {
      throw httpError(400, "INVALID_ANSWER");
    }
    const type = question.answerType ?? questionAnswerType(question.code ?? "");
    const value = normalizeAnswer(r.value, type);
    if (!value || value.length > 500 || !validAnswerValue(type, value, question.choices)) throw httpError(400, "INVALID_ANSWER", { id: matchedId, answerType: type });
    if (matchedId) seen.add(matchedId);
    return { sheet: question.sheet, cell: question.cell, value, id: question.id };
  });
}

// S1.35: the contract's room capacity is written to the room; an unreadable one is asked in the
// preview and the confirm is refused until the user supplies it. Nothing is written on refusal.
type CapacityInput = { hotel?: string; name: string; adults: number; children?: number; infants?: number };
function capacityFromBody(body: Record<string, unknown>): CapacityInput[] {
  const raw = body.capacities;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw httpError(400, "INVALID_CAPACITY");
  return raw.map((row) => {
    const r = (row ?? {}) as Record<string, unknown>;
    const adults = Number(r.adults), children = r.children === undefined ? 0 : Number(r.children), infants = r.infants === undefined ? 0 : Number(r.infants);
    if (typeof r.name !== "string" || !r.name.trim() || (r.hotel !== undefined && typeof r.hotel !== "string")
      || !Number.isInteger(adults) || adults < 1 || adults > 14 || !Number.isInteger(children) || children < 0 || children > 10
      || !Number.isInteger(infants) || infants < 0 || infants > 10) throw httpError(400, "INVALID_CAPACITY");
    return { hotel: r.hotel as string | undefined, name: r.name.trim(), adults, children, infants };
  });
}

// #1580 preview contract: an unread cell or a question keeps the import open until the user
// answers it on the import itself (PATCH /resolve) or in the confirm body.
type OpenCount = { unread: number; questions: number; capacityMissing: number };
const countOpen = (preview: { unread?: { resolution?: unknown }[]; questions?: { answer?: unknown }[]; capacityMissing?: { hotel: string; room: string }[] }): OpenCount => ({
  unread: (preview.unread ?? []).filter((u) => u.resolution == null).length,
  questions: (preview.questions ?? []).filter((q) => q.answer == null).length,
  capacityMissing: (preview.capacityMissing ?? []).length,
});
const EXCLUDED_UNKNOWN = "EXCLUDED_MARKET_UNKNOWN";
/** "NOTE" keeps the unresolved name as contract text; a country code writes the exclusion. */
const EXCLUDED_CHOICES = ["NOTE", ...COUNTRY_CODES];
type MarketExclusion = { countries: string[]; groups: string[] };

/** S1-379: excluded markets per hotel, aligned with the preview's hotel index. An unresolved name is a
 *  question and builds no rule by itself. */
async function readExclusions(file: Buffer, hotels: ContractHotel[], groups: MarketGroupRef[]) {
  const countries = hotels.some(h => h.markets.excluded.length)
    ? (await pool.query("SELECT code, name FROM countries")).rows as { code: string; name: string }[] : [];
  const sheets = countries.length ? parseSheets(file) : [];
  const exclusionQuestions: { sheet: string; cell: string; code: string; message: string; [extra: string]: unknown }[] = [];
  const marketExclusions: MarketExclusion[] = hotels.map((hotel, index) => {
    const found = { countries: new Set<string>(), groups: new Set<string>() };
    for (const text of hotel.markets.excluded) {
      let cell = "A1", next = "";
      for (const [r, cells] of sheets.find(s => s.name === hotel.sheet)?.rows ?? []) {
        for (const [c, v] of cells) if (v === text) { cell = columnName(c) + r; next = cells.get(c + 1) ?? ""; }
      }
      for (const name of excludedMarketNames(text, next)) {
        const market = resolveExcludedMarket(name, countries, groups);
        if (market?.kind === "country") found.countries.add(market.countryCode);
        else if (market) found.groups.add(market.marketGroupId);
        else {
          const n = exclusionQuestions.length;
          exclusionQuestions.push({ sheet: hotel.sheet, cell, id: `${hotel.sheet}!${cell}!${EXCLUDED_UNKNOWN}!${n}`,
            code: EXCLUDED_UNKNOWN, message: `Excluded market not recognised: ${name}`, answerType: "choice",
            choices: EXCLUDED_CHOICES, hotel: hotel.name, hotelIndex: index, room: null });
        }
      }
    }
    return { countries: [...found.countries].sort(), groups: [...found.groups].sort() };
  });
  return { marketExclusions, exclusionQuestions };
}
/** S1-380: the contract's checkable discounts, limited to the imported rooms. An identical offer is reused. */
async function writeOffers(client: PoolClient, hotelId: string, contractId: string, roomIds: string[], plan: HotelPlan, rules: OfferRule[]) {
  if (!roomIds.length) return 0;
  let written = 0, earlyBooking: string | null = null;
  // The reader lists a base discount before the ones calculated on top of it.
  for (const rule of rules) {
    const stayFrom = rule.stayFrom ?? plan.validFrom, stayTo = rule.stayTo ?? plan.validTo;
    if (!stayFrom || !stayTo) continue;
    // No stated booking period: bookable until the contract's stay period ends.
    const saleFrom = rule.saleFrom ?? "2000-01-01", saleTo = rule.saleTo ?? stayTo;
    const cascadesOn = rule.onEarlyBooking ? earlyBooking : null;
    if (rule.onEarlyBooking && !cascadesOn) continue;
    const values = [hotelId, rule.type, rule.pct, rule.minNights, stayFrom, stayTo, saleFrom, saleTo,
      rule.combineGroup, rule.applyOrder, cascadesOn, contractId];
    const same = (await client.query(
      `SELECT s.id, EXISTS (SELECT 1 FROM special_offer_rooms r WHERE r.special_offer_id = s.id) AS limited
         FROM special_offers s
        WHERE s.hotel_id = $1 AND s.type = $2 AND s.pct = $3 AND s.min_nights = $4 AND s.stay_from = $5 AND s.stay_to = $6
          AND s.sale_from = $7 AND s.sale_to = $8 AND s.combine_group = $9 AND s.apply_order = $10
          AND s.cascades_on IS NOT DISTINCT FROM $11::uuid AND s.contract_id = $12 AND s.active LIMIT 1`, values)).rows[0];
    const id: string = same?.id ?? randomUUID();
    if (!same) {
      await client.query(
        `INSERT INTO special_offers(id, hotel_id, type, pct, min_nights, stay_from, stay_to, sale_from, sale_to,
           combine_group, apply_order, cascades_on, contract_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [id, ...values]);
      written++;
    }
    // An existing offer with no room list already covers every room.
    if (!same || same.limited) {
      await client.query(
        `INSERT INTO special_offer_rooms(special_offer_id, room_id, hotel_id)
         SELECT $1, room, $2 FROM unnest($3::uuid[]) AS room ON CONFLICT DO NOTHING`, [id, hotelId, roomIds]);
    }
    if (rule.type === "early_booking") earlyBooking = id;
  }
  return written;
}
/** 1-based column number to the spreadsheet letters. */
const columnName = (column: number): string =>
  column > 26 ? columnName(Math.floor((column - 1) / 26)) + columnName((column - 1) % 26 + 1) : String.fromCharCode(64 + column);

const importShape = (imp: { id: string; file_sha256: string; status: string; preview: any }) => ({
  importId: imp.id, sha256: imp.file_sha256, status: imp.status,
  ...Object.fromEntries(Object.entries(imp.preview).filter(([key]) => key !== "sourceHotels")),
  hotels: summarize(imp.preview.plans ?? []), open: countOpen(imp.preview),
});
const RESOLUTIONS = new Set(["info", "not_loaded"]);

contractImportRouter.post("/api/contracts/import/preview", ...productWriters, raw, h(async (req, res) => {
  const owner = await ownerFor(req);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  let grid;
  let unread: { sheet: string; cell: string; value: string }[] = [];
  let questions: { sheet: string; cell: string; code: string; message: string }[] = [];
  let contractHotels: ContractHotel[] = [];
  try {
    // S1.36: one reader per layout. The five contract formats and the SEJOUR family that shares
    // their layout go through the layout-free reader; only a workbook none of those formats matches
    // keeps the legacy ALLOTMENT grid.
    grid = readGridPreview(file);
    if (!grid.hotels.length || isSejourLayout(file)) {
      const contract = readContract(file);
      if (contract.hotels.length) {
        grid = contractToGrid(contract);
        contractHotels = contract.hotels;
        unread = contract.hotels.flatMap((h) => h.unread);
        // The grid carries the questions the adapter had to ask; the reader's own list is copied
        // into it unchanged, so nothing is asked twice.
        questions = grid.hotels.flatMap((h) => h.questions ?? []);
      }
    }
  }
  catch (e) { const code = String((e as Error).message); throw httpError(422, code === "FILE_TOO_LARGE" ? code : "INVALID_XLSX"); }
  const plans = grid.hotels.map(h => planHotel(h));
  const sourceHotels = grid.hotels.some(h => h.rooms.some(r => r.pendingDoublePrices?.length)
    || h.questions?.some(q => q.code === "ALLOTMENT_WITHOUT_PERIOD" || q.code === "PERIODLESS_ALLOTMENT")) ? grid.hotels : undefined;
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
  const { marketExclusions, exclusionQuestions } = await readExclusions(file, contractHotels, groups);
  questions.push(...exclusionQuestions);
  // S1-375: compute capacityMissing for the preview so confirm can enforce it
  // Flag all rooms where capacity is missing (null), regardless of max_text presence
  const sheets = contractHotels.length ? parseSheets(file) : [];
  const offers = contractHotels.map(h => readOffers(h.sheet, sheets.find(s => s.name === h.sheet)?.rows ?? new Map()));
  const offerRules = offers.map(o => o.rules), offerNotes = offers.flatMap((o, hotelIndex) => o.notes.map(n => ({ ...n, hotelIndex })));
  const capacityMissing = plans.flatMap((p, index) => p.rooms.filter(r => !r.capacity).map(r => ({ hotel: p.name, room: r.name })));
  const id = (await pool.query(
    "INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [owner, req.auth!.sub, fileName, sha, JSON.stringify({ plans, sourceHotels, skipped: grid.skipped, readerWarnings: grid.warnings, unread, questions, capacityMissing, marketExclusions, offerRules, offerNotes })])).rows[0].id;
  res.status(201).json({ importId: id, sha256: sha, hotels: summarize(plans), skipped: grid.skipped, readerWarnings: grid.warnings.slice(0, 500),
    marketExclusions, offerRules, offerNotes,
    unread, questions, capacityMissing, open: { unread: unread.length, questions: questions.length } });
}));

contractImportRouter.get("/api/contracts/import/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req);
  const imp = (await pool.query("SELECT id, file_sha256, status, preview FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  res.json(importShape(imp));
}));

contractImportRouter.patch("/api/contracts/import/:id/resolve", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req), b = req.body || {};
  const imp = (await pool.query("SELECT id, file_sha256, status, preview FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  const preview = imp.preview;
  const now = new Date().toISOString();
  const unread: { id?: string; sheet: string; cell: string; resolution?: string | null; resolvedBy?: string; resolvedAt?: string }[] = preview.unread ?? [];
  const questions: { id?: string; sheet: string; cell: string; code: string; answer?: string | null; answerType?: string; choices?: string[]; answeredBy?: string; answeredAt?: string }[] = preview.questions ?? [];
  if (b.unread !== undefined) {
    if (!Array.isArray(b.unread)) throw httpError(400, "INVALID_RESOLUTION");
    for (const row of b.unread) {
      const r = (row ?? {}) as Record<string, unknown>;
      const target = unread.find((u) => (u.id !== undefined && u.id === r.id) || `${u.sheet}!${u.cell}` === r.id);
      if (!target) throw httpError(400, "INVALID_RESOLUTION", { id: r.id });
      if (r.resolution !== null && r.resolution !== undefined && !RESOLUTIONS.has(String(r.resolution)))
        throw httpError(400, "INVALID_RESOLUTION", { id: r.id });
      target.resolution = r.resolution === undefined ? null : (r.resolution as string | null);
      target.resolvedBy = req.auth!.sub;
      target.resolvedAt = now;
    }
  }
  if (b.questions !== undefined) {
    if (!Array.isArray(b.questions)) throw httpError(400, "INVALID_ANSWER");
    for (const row of b.questions) {
      const r = (row ?? {}) as Record<string, unknown>;
      const target = questions.find((q) => (q.id !== undefined && q.id === r.id) || `${q.sheet}!${q.cell}` === r.id);
      if (!target) throw httpError(400, "INVALID_ANSWER", { id: r.id });
      const type = target.answerType ?? questionAnswerType(target.code);
      const answer = normalizeAnswer(r.answer, type);
      if (!answer || answer.length > 500) throw httpError(400, "INVALID_ANSWER", { id: r.id });
      if (!validAnswerValue(type, answer, target.choices)) throw httpError(400, "INVALID_ANSWER", { id: r.id, answerType: type });
      target.answer = answer;
      target.answeredBy = req.auth!.sub;
      target.answeredAt = now;
    }
  }
  await pool.query("UPDATE contract_imports SET preview = $2 WHERE id = $1", [id, JSON.stringify(preview)]);
  res.json(importShape({ ...imp, preview }));
}));

contractImportRouter.get("/api/contracts/imports", ...productWriters, h(async (req, res) => {
  const s = await scope(req);
  const rows = (await pool.query(
    `SELECT id, owner_agency_id, file_name, status, created_at, confirmed_at, result FROM contract_imports
      WHERE ${s.sql === "true" ? "true" : "owner_agency_id = $1"} ORDER BY created_at DESC LIMIT 100`, s.sql === "true" ? [] : s.params)).rows;
  res.json({ items: rows });
}));

contractImportRouter.post("/api/contracts/import/:id/confirm", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req), b = req.body || {};
  const imp = (await pool.query("SELECT * FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  const errors: Record<string, string> = {};
  if (!validateRatePlanTerms(b.cancellationPolicy, b.paymentTerms, errors)) throw httpError(400, "INVALID_RATE_PLAN_TERMS", { fields: errors });
  // S1.36: a cell the reader could not map, or a question it had to ask, blocks the import.
  // S1-375: rooms with unreadable capacity also block the import.
  // Silence would either lose a contract line or invent one, so the confirm answers 400 with the list.
  const unreadRows: { sheet: string; cell: string; value: string; resolution?: string | null }[] =
    (imp.preview.unread ?? []).filter((u: { resolution?: string | null }) => u.resolution == null);
  const questionRows: { sheet: string; cell: string; id: string; code: string; message: string; answer?: string | null; answerType?: string; choices?: string[] }[] =
    (imp.preview.questions ?? []).filter((q: { answer?: string | null }) => q.answer == null);
  const answeredAt = new Date().toISOString();
  const answers = answersFromBody(b, questionRows).map((a) => ({ ...a, answeredBy: req.auth!.sub, answeredAt }));
  // Use full question ID (sheet!cell!code) to handle multiple questions on the same cell
  const answered = new Set(answers.map((a) => a.id));
  const openQuestions = questionRows.filter((q) => !answered.has(q.id));
  if (unreadRows.length || openQuestions.length) {
    throw httpError(400, "CONTRACT_UNRESOLVED", {
      open: { unread: unreadRows.length, questions: openQuestions.length, capacityMissing: (imp.preview.capacityMissing ?? []).length },
      unread: unreadRows.slice(0, 50), questions: openQuestions.slice(0, 50)
    });
  }
  let plans: HotelPlan[] = imp.preview.plans;
  const supplied = capacityFromBody(b);
  const byId = new Map(answers.map(a => [a.id, a.value]));
  const doubleAnswers = new Map<string, number>();
  const stockAnswers: (AllotmentResolution & { questionId: string; source: GridSource })[] = [];
  for (const q of (imp.preview.questions ?? []) as (OpenQuestion & { answer?: string | null })[]) {
    const raw = byId.get(q.id) ?? q.answer;
    if (q.code === "ALLOTMENT_WITHOUT_PERIOD" || q.code === "PERIODLESS_ALLOTMENT") {
      if (!q.roomSource || q.allotment === undefined) throw httpError(409, "CONTRACT_PREVIEW_REUPLOAD_REQUIRED", { id: q.id });
      if (!raw || !validAnswerValue("date_range", raw)) throw httpError(400, "INVALID_ALLOTMENT_RANGE", { id: q.id });
      const [from, to] = raw.split("..") as [string, string];
      stockAnswers.push({ questionId: q.id, source: { sheet: q.sheet, cell: q.cell },
        roomSource: q.roomSource, from, to, quantity: q.allotment });
      continue;
    }
    if (q.code !== "MISSING_DOUBLE_PRICE") continue;
    const value = Number(raw?.replace(",", "."));
    if (!raw || !validAnswerValue("number", raw) || !Number.isFinite(value) || value <= 0)
      throw httpError(400, "INVALID_ANSWER", { id: q.id, answerType: "number" });
    doubleAnswers.set(q.id, value);
  }
  if (doubleAnswers.size || stockAnswers.length) {
    const source = imp.preview.sourceHotels as GridHotel[] | undefined;
    const known = new Set(source?.flatMap(h => h.rooms.flatMap(r => (r.pendingDoublePrices ?? []).map(p => p.questionId))));
    if (!source || [...doubleAnswers.keys()].some(id => !known.has(id)))
      throw httpError(409, "CONTRACT_PREVIEW_REUPLOAD_REQUIRED");
    const roomExists = (a: AllotmentResolution) => source.some(h => h.rooms.some(room =>
      room.header?.source?.sheet === a.roomSource.sheet && room.header?.source?.cell === a.roomSource.cell));
    if (stockAnswers.some(a => !roomExists(a))) throw httpError(409, "CONTRACT_PREVIEW_REUPLOAD_REQUIRED");
    plans = source.map(h => planHotel(h, doubleAnswers, stockAnswers));
    const invalid = plans.flatMap(h => h.errors.filter(e => e.code === "INVALID_ALLOTMENT_RANGE"));
    if (invalid.length) throw httpError(400, "INVALID_ALLOTMENT_RANGE", { issues: invalid.slice(0, 50) });
    if (rowCount(plans) > MAX_ROWS_PER_IMPORT) throw httpError(413, "TOO_MANY_NIGHTS");
  }
  let selected: number[] = plans.map((_, i) => i);
  if (b.hotels !== undefined) {
    if (!Array.isArray(b.hotels) || !b.hotels.length || b.hotels.some((i: unknown) => !Number.isInteger(i) || (i as number) < 0 || (i as number) >= plans.length))
      throw httpError(400, "INVALID_HOTEL_SELECTION");
    selected = [...new Set(b.hotels as number[])];
  }
  // Recheck selected rooms, including previews saved before capacityMissing existed.
  const capacityFor = (hotel: string, room: string) => supplied.find(c => c.name === room && (c.hotel === undefined || c.hotel === hotel));
  const missing = selected.flatMap(index => plans[index]!.rooms
    .filter(r => r.dates.length && !r.capacity && !capacityFor(plans[index]!.name, r.name))
    .map(r => ({ hotel: plans[index]!.name, room: r.name })));
  if (missing.length) throw httpError(400, "ROOM_CAPACITY_REQUIRED", { rooms: missing });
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
      // S1-379: exclusions are only ever added; a re-import never lifts one.
      const exclusion = (imp.preview.marketExclusions as MarketExclusion[] | undefined)?.[index];
      const answeredCountries = ((imp.preview.questions ?? []) as { id: string; code?: string; hotelIndex?: number; answer?: string | null }[])
        .filter(q => q.code === EXCLUDED_UNKNOWN && q.hotelIndex === index)
        .map(q => byId.get(q.id) ?? q.answer).filter((v): v is string => !!v && v !== "NOTE");
      const excluded: [string | null, string | null][] = [
        ...[...(exclusion?.countries ?? []), ...answeredCountries].map((code): [string, null] => [code, null]),
        ...(exclusion?.groups ?? []).map((group): [null, string] => [null, group])];
      for (const [countryCode, marketGroupId] of excluded) {
        await client.query(
          `INSERT INTO contract_nationality_rules(id, contract_id, rule_type, country_code, market_group_id, created_by)
           VALUES ($1,$2,'exclude',$3::char(2),$4::uuid,$5) ON CONFLICT DO NOTHING`,
          [randomUUID(), contract.id, countryCode, marketGroupId, req.auth!.sub]);
      }
      let nightsWritten = 0, ratePlans = 0;
      const roomIds: string[] = [];
      const capacityKept: string[] = [];
      for (const r of p.rooms) {
        if (!r.dates.length) continue;
        const capacity = capacityFor(p.name, r.name) ?? r.capacity;
        if (!capacity) throw httpError(400, "ROOM_CAPACITY_REQUIRED", { rooms: [{ hotel: p.name, room: r.name }] });
        let room = (await client.query("SELECT id FROM rooms WHERE hotel_id = $1 AND lower(name) = lower($2) LIMIT 1", [hotel.id, r.name])).rows[0];
        if (!room) room = (await client.query("INSERT INTO rooms(hotel_id, name, description, max_adults, max_children, max_infants) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [hotel.id, r.name, r.description, capacity.adults, capacity.children ?? 0, capacity.infants ?? 0])).rows[0];
        else {
          // A re-import never overwrites a hand-entered description and never lowers a hand-entered
          // capacity: capacity is raised only, and a kept higher value is reported back.
          const kept = (await client.query(
            `UPDATE rooms SET description = COALESCE(NULLIF(btrim(description), ''), $5),
               max_adults = GREATEST(max_adults, $2), max_children = GREATEST(max_children, $3), max_infants = GREATEST(max_infants, $4)
             WHERE id = $1 RETURNING max_adults, max_children, max_infants`,
            [room.id, capacity.adults, capacity.children ?? 0, capacity.infants ?? 0, r.description])).rows[0];
          if (kept && (Number(kept.max_adults) > capacity.adults || Number(kept.max_children) > (capacity.children ?? 0)
            || Number(kept.max_infants) > (capacity.infants ?? 0))) capacityKept.push(r.name);
        }
        roomIds.push(room.id);
        let plan = (await client.query(
          "SELECT p.id FROM rate_plans p JOIN contract_rate_plans c ON c.rate_plan_id = p.id WHERE p.room_id = $1 AND c.contract_id = $2 LIMIT 1", [room.id, contract.id])).rows[0];
        if (!plan) {
          plan = (await client.query(
            `INSERT INTO rate_plans(room_id, board_name, currency, cancellation_policy, payment_terms, import_meta)
             VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb) RETURNING id`,
            [room.id, (p.concept || "Contract rate").slice(0, 200), p.currency, JSON.stringify(b.cancellationPolicy), JSON.stringify(b.paymentTerms),
             JSON.stringify({ source: "excel-import", importId: id, occupancyPrices: r.occupancyPrices, priceCells: r.priceCells ?? [], capacityEvidence: r.header?.capacityEvidence })])).rows[0];
          // A trigger attaches every new rate plan to the hotel's default contract; move it to this import's contract.
          await client.query("UPDATE contract_rate_plans SET contract_id = $2 WHERE rate_plan_id = $1", [plan.id, contract.id]);
          ratePlans++;
        } else {
          // Re-import of the same contract: the terms confirmed now apply to its rate plans too.
          await client.query(`UPDATE rate_plans SET cancellation_policy = $2::jsonb, payment_terms = $3::jsonb,
                      import_meta = COALESCE(import_meta, '{}'::jsonb) || $4::jsonb WHERE id = $1`,
            [plan.id, JSON.stringify(b.cancellationPolicy), JSON.stringify(b.paymentTerms),
              JSON.stringify({ source: "excel-import", importId: id, occupancyPrices: r.occupancyPrices, priceCells: r.priceCells ?? [], capacityEvidence: r.header?.capacityEvidence })]);
        }
        await client.query(
          `INSERT INTO inventory_daily(rate_plan_id, stay_date, price, allotment, occupancy_prices, min_stay, release_days)
           SELECT $1, d, p, a, o, m, rl FROM unnest($2::date[], $3::numeric[], $4::int[], $5::jsonb[], $6::smallint[], $7::smallint[]) AS t(d, p, a, o, m, rl)
           ON CONFLICT (rate_plan_id, stay_date) DO UPDATE SET price = EXCLUDED.price, allotment = GREATEST(EXCLUDED.allotment, inventory_daily.reserved),
             occupancy_prices = EXCLUDED.occupancy_prices, min_stay = EXCLUDED.min_stay, release_days = EXCLUDED.release_days`,
          [plan.id, r.dates, r.prices, r.allotments, (r.occupancy ?? []).map(o => o ? JSON.stringify(o) : null), r.minStays ?? [], r.releases ?? []]);
        nightsWritten += r.dates.length;
      }
      const offers = await writeOffers(client, hotel.id, contract.id, roomIds, p,
        (imp.preview.offerRules as OfferRule[][] | undefined)?.[index] ?? []);
      hotels.push({ index, name: p.name, hotelId: hotel.id, createdHotel, contractId: contract.id, rooms: p.rooms.length, ratePlans, nights: nightsWritten,
        market: p.market, nationalityRule, capacityKept, offers });
    }
    const out = { hotels, skipped, answers, datedAllotments: stockAnswers };
    await client.query("UPDATE contract_imports SET result = $2 WHERE id = $1", [id, JSON.stringify(out)]);
    await audit(client, req.auth!.sub, imp.owner_agency_id, "contract_import.confirmed", "contract_import", id, { targetAgencyId: imp.owner_agency_id, after: out });
    return out;
  }).catch((e: any) => { if (e?.code === "23505") throw httpError(409, "DUPLICATE_IMPORT"); throw e; });
  res.json({ importId: id, ...result });
}));
