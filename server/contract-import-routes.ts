// Excel contract import. Step 1 (preview): upload the workbook as raw bytes, only the preview and original workbook are stored.
// No hotel or inventory writes occur until confirmation. Step 2 (confirm): with mandatory cancellation and payment terms, hotels/rooms/rate plans/contracts and
// nightly inventory are created or updated in one transaction. The loader is the platform's own code (no AI).
// Access: master_agency for its own DMC; a sub-agency whose parent DMC has can_load_products (S1-347);
// system_admin/back_office as the BED4BOOK owner record (migration 153). The owner is always the parent DMC.
// Neither the query nor the body selects an owner. Another DMC's import answers exactly like a missing one (404).
import express, { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import { pool, withTransaction } from "./db";
import { audit, AuthedRequest, httpError, isPlatformWide, uuidParam } from "./http";
import { h, ownedHotel, productParentAgencyId, productReaders, productWriters, uploadOwnerAgencyId } from "./admin-routes";
import { compareContractRevision, revisionDecimalIdentity, type RevisionRate } from "./contract-import/revision-diff";
import { identifyRevisionChange, planApprovedRevision, revisionPreviewVersion, revisionSelectionVersion } from "./contract-import/revision-approval";
import { commitApprovedExcelPrices, ExcelRevisionStopped } from "./contract-import/revision-transaction";
import { prepareRevisionNightlyPrices, revisionOccupancyKey } from "./contract-import/revision-nightly";
import { finalizeApprovedRevisionVersion, projectApprovedRevision } from "./contract-import/revision-version";
import { UUID_RE, validateRatePlanTerms } from "./validation";
import { detectPriceAnomalies, type ComparablePrice, type PriceAnomaly } from "./contract-import/price-review";
import { contractToGrid, isSejourLayout, questionAnswerType, readContract, readGridPreview, type GridHotel, type GridSource } from "./contract-import/grid-reader";
import { HotelPlan, MAX_ROWS_PER_IMPORT, MarketGroupRef, nights, planHotel, resolveMarket, rowCount, type AllotmentResolution } from "./contract-import/plan";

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
const importShape = (imp: { id: string; file_sha256: string; status: string; preview: any }) => ({
  importId: imp.id, sha256: imp.file_sha256, status: imp.status,
  ...Object.fromEntries(Object.entries(imp.preview).filter(([key]) => !["sourceHotels", "approvedPlans", "manualPriceFingerprint"].includes(key))),
  hotels: summarize(imp.preview.plans ?? []), open: countOpen(imp.preview),
});
const RESOLUTIONS = new Set(["info", "not_loaded"]);

async function previousApprovedPrices(owner: string, plans: HotelPlan[]) {
  const prior = new Map<number, ComparablePrice[]>();
  const keys = plans.flatMap((p, hotelIndex) => p.rooms.some(r => r.priceCells?.length)
    ? [{ hotelIndex, name: p.name, concept: p.concept || "", currency: p.currency }] : []);
  if (!keys.length) return prior;
  const { rows } = await pool.query(`
    SELECT k.hotel_index, approved.plan->'rooms' AS rooms
    FROM jsonb_to_recordset($2::jsonb) k(hotel_index int, name text, concept text, currency text)
    CROSS JOIN LATERAL (
      SELECT p.plan FROM contract_imports i
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(i.preview->'approvedPlans', i.preview->'plans')) WITH ORDINALITY p(plan, ordinal)
      WHERE i.owner_agency_id = $1 AND i.status = 'confirmed' AND i.result IS NOT NULL
        AND lower(btrim(p.plan->>'name')) = lower(btrim(k.name))
        AND lower(btrim(COALESCE(p.plan->>'concept', ''))) = lower(btrim(COALESCE(k.concept, '')))
        AND p.plan->>'currency' = k.currency
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(i.result->'hotels') h
          JOIN hotel_contracts c ON c.id::text = h->>'contractId' AND c.status = 'active'
          WHERE h->>'index' = (p.ordinal - 1)::text)
      ORDER BY i.confirmed_at DESC, i.id DESC LIMIT 1
    ) approved`, [owner, JSON.stringify(keys.map(({hotelIndex, ...p}) => ({hotel_index: hotelIndex, ...p})))]);
  for (const row of rows) prior.set(row.hotel_index, (row.rooms ?? []).flatMap((r: HotelPlan["rooms"][number]) =>
    (r.priceCells ?? []).map(cell => ({ room: r.name, cell }))));
  return prior;
}

contractImportRouter.post("/api/contracts/import/preview", ...productWriters, raw, h(async (req, res) => {
  const owner = await ownerFor(req);
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  let grid;
  let unread: { sheet: string; cell: string; value: string }[] = [];
  let questions: { sheet: string; cell: string; code: string; message: string }[] = [];
  try {
    // S1.36: one reader per layout. The five contract formats and the SEJOUR family that shares
    // their layout go through the layout-free reader; only a workbook none of those formats matches
    // keeps the legacy ALLOTMENT grid.
    grid = readGridPreview(file);
    if (!grid.hotels.length || isSejourLayout(file)) {
      const contract = readContract(file);
      if (contract.hotels.length) {
        grid = contractToGrid(contract);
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
  // S1-375: compute capacityMissing for the preview so confirm can enforce it
  // Flag all rooms where capacity is missing (null), regardless of max_text presence
  const capacityMissing = plans.flatMap((p, index) => p.rooms.filter(r => !r.capacity).map(r => ({ hotel: p.name, room: r.name })));
  const priceAnomalies = detectPriceAnomalies(plans, await previousApprovedPrices(owner, plans));
  const id = await withTransaction(async client => {
    const { rows: [imported] } = await client.query(
      "INSERT INTO contract_imports(owner_agency_id, uploaded_by, file_name, file_sha256, preview) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [owner, req.auth!.sub, fileName, sha, JSON.stringify({ plans, sourceHotels, skipped: grid.skipped, readerWarnings: grid.warnings, unread, questions, capacityMissing, priceAnomalies })]);
    await client.query("INSERT INTO contract_import_originals(import_id, workbook) VALUES ($1,$2)", [imported.id, file]);
    return imported.id;
  });
  res.status(201).json({ importId: id, sha256: sha, hotels: summarize(plans), skipped: grid.skipped, readerWarnings: grid.warnings.slice(0, 500),
    priceAnomalies,
    unread, questions, capacityMissing, open: { unread: unread.length, questions: questions.length } });
}));


const REVISION_TARGET_SQL = `SELECT c.hotel_id, h.owner_agency_id FROM hotel_contracts c
  JOIN hotels h ON h.id = c.hotel_id WHERE c.id = $1`;

// S1.41 §3: compare only. This is not the new-import endpoint and deliberately has no write path.
function decodeRevisionWorkbook(file:Buffer) {
  let grid, unread: unknown[] = [];
  try {
    grid = readGridPreview(file);
    if (!grid.hotels.length || isSejourLayout(file)) {
      const parsed = readContract(file);
      if (parsed.hotels.length) { grid = contractToGrid(parsed); unread = parsed.hotels.flatMap(h => h.unread); }
    }
  } catch (e: any) {
    if (e?.message === "FILE_TOO_LARGE") throw httpError(413, "FILE_TOO_LARGE");
    if (e?.message === "NO_HOTELS_FOUND") throw httpError(400, "NO_HOTELS_FOUND");
    throw httpError(400, "INVALID_XLSX");
  }
  return {grid,unread};
}

type ArchivedPlan = { plan:HotelPlan; id:string; workbook:Buffer|null; kind?:string|null; hotelIndex:number;
  questions?:{id:string;answer?:string|null}[]; answers?:{id:string;value:string}[]; datedAllotments?:AllotmentResolution[] };
function revalidateRevisionBaseline(cached:ArchivedPlan):HotelPlan {
  // A previously finalized revision already stores a full verified projection with per-row lineage.
  // An older ordinary import might have consumed shadow cells. Rebuild it from the original bytes.
  if(cached.kind==="target-contract-revision")return cached.plan;
  if(!Buffer.isBuffer(cached.workbook))throw httpError(409,"REVISION_BASELINE_UNVERIFIED");
  let grid: ReturnType<typeof decodeRevisionWorkbook>["grid"];
  try { ({grid}=decodeRevisionWorkbook(cached.workbook)); }
  catch { throw httpError(409,"REVISION_BASELINE_UNVERIFIED"); }
  const hotel=grid.hotels[cached.hotelIndex];
  if(!hotel || hotel.name.trim()!==cached.plan.name||hotel.concept.trim()!==cached.plan.concept ||
      hotel.currency.trim().toUpperCase()!==cached.plan.currency)throw httpError(409,"REVISION_BASELINE_UNVERIFIED");
  const answers=new Map<string,string>();
  for(const row of cached.questions??[])if(row.answer)answers.set(row.id,row.answer);
  for(const row of cached.answers??[])answers.set(row.id,row.value);
  const doubles=new Map<string,number>();
  for(const q of hotel.questions??[]){
    if(q.code!=="MISSING_DOUBLE_PRICE")continue;
    const answer=answers.get(q.id), value=answer?Number(answer.replace(",",".")):NaN;
    if(!answer||!validAnswerValue("number",answer)||!Number.isFinite(value)||value<=0)
      throw httpError(409,"REVISION_BASELINE_UNVERIFIED");
    doubles.set(q.id,value);
  }
  const plan=planHotel(hotel,doubles,cached.datedAllotments??[]);
  if(rowCount([plan])>MAX_ROWS_PER_IMPORT)throw httpError(409,"REVISION_BASELINE_UNVERIFIED");
  return plan;
}

async function readRevisionComparison(db: { query: import("pg").PoolClient["query"] }, id: string, owner: string, file: Buffer) {
  if (!file.length) throw httpError(400, "FILE_REQUIRED");
  if (file.length > MAX_BYTES) throw httpError(413, "FILE_TOO_LARGE");
  const target = (await db.query(`SELECT c.id, c.name, c.status, h.name AS hotel FROM hotel_contracts c
    JOIN hotels h ON h.id = c.hotel_id WHERE c.id = $1 AND h.owner_agency_id = $2`, [id, owner])).rows[0];
  if (!target) throw httpError(404, "NOT_FOUND");
  const baseline = (await db.query(`SELECT
      COALESCE(i.preview->'approvedPlans', i.preview->'plans')->((j.hotel->>'index')::int) AS plan, i.id, o.workbook,
      i.preview->>'kind' AS kind, (j.hotel->>'index')::int AS "hotelIndex", i.preview->'questions' AS questions,
      i.result->'answers' AS answers, i.result->'datedAllotments' AS "datedAllotments"
    FROM contract_imports i LEFT JOIN contract_import_originals o ON o.import_id=i.id
      CROSS JOIN LATERAL jsonb_array_elements(i.result->'hotels') j(hotel)
    WHERE i.owner_agency_id = $1 AND i.status = 'confirmed' AND j.hotel->>'contractId' = $2
    ORDER BY i.confirmed_at DESC, i.id DESC LIMIT 1`, [owner, id])).rows[0] as ArchivedPlan | undefined;
  if (!baseline?.plan) throw httpError(409, "REVISION_BASELINE_UNVERIFIED");
  const previous = revalidateRevisionBaseline(baseline);
  const ratePlans = (await db.query(`SELECT p.id, p.board_name, p.currency, p.active, p.cancellation_policy, p.payment_terms, p.import_meta->>'importId' AS "importId",
      r.name, r.max_adults AS adults, r.max_children AS children, r.max_infants AS infants
    FROM contract_rate_plans cp JOIN rate_plans p ON p.id = cp.rate_plan_id JOIN rooms r ON r.id = p.room_id
    JOIN hotels h ON h.id = r.hotel_id
    WHERE cp.contract_id = $1 AND h.owner_agency_id = $2 ORDER BY p.id LIMIT $3`, [id, owner, previous.rooms.length + 1])).rows;
  const planned = previous.rooms.filter(room => room.dates.length);
  const boardName = (previous.concept || "Contract rate").slice(0, 200);
  const key = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const byRoom = new Map(planned.map(room => [key(room.name), room]));
  if (!planned.length || ratePlans.length !== planned.length || byRoom.size !== planned.length ||
    new Set(ratePlans.map(row => key(row.name))).size !== ratePlans.length ||
    ratePlans.some(row => row.importId !== baseline.id || !byRoom.get(key(row.name))?.priceCells?.length ||
      row.board_name !== boardName || String(row.currency).trim() !== previous.currency))
    throw httpError(409, "REVISION_BASELINE_UNVERIFIED");

  const daily = (await db.query(`SELECT d.rate_plan_id, d.stay_date::text AS day, d.price::text AS amount,
      d.occupancy_prices AS occupancy, d.allotment,d.min_stay,d.release_days
    FROM inventory_daily d JOIN contract_rate_plans cp ON cp.rate_plan_id = d.rate_plan_id
    JOIN rate_plans p ON p.id = d.rate_plan_id JOIN rooms r ON r.id = p.room_id JOIN hotels h ON h.id = r.hotel_id
    WHERE cp.contract_id = $1 AND h.owner_agency_id = $2 LIMIT $3`, [id, owner, MAX_ROWS_PER_IMPORT + 1])).rows;
  const byPlan = new Map<string, Map<string, typeof daily[number]>>();
  for (const live of daily) {
    const lookup = byPlan.get(live.rate_plan_id) ?? new Map();
    lookup.set(live.day, live); byPlan.set(live.rate_plan_id, lookup);
  }
  const occupancy = (data: Record<string, number> | null) => JSON.stringify(Object.entries(data ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  if (daily.length > MAX_ROWS_PER_IMPORT || ratePlans.some(row => {
    const room = byRoom.get(key(row.name))!, days = byPlan.get(row.id);
    return !days || days.size !== room.dates.length || room.dates.some((d, i) => {
      const live = days.get(d);
      if (!live) return true;
      const amount = revisionDecimalIdentity(live.amount);
      return amount === null || amount !== revisionDecimalIdentity(room.prices[i]!) ||
        occupancy(live.occupancy) !== occupancy(room.occupancy[i] ?? null);
    });
  })) throw httpError(409, "REVISION_LIVE_PRICE_DRIFT");

  const { grid, unread } = decodeRevisionWorkbook(file);
  if (grid.hotels.length !== 1 || key(grid.hotels[0]!.name) !== key(target.hotel))
    throw httpError(400, "REVISION_HOTEL_MISMATCH");
  const workbook = grid.hotels[0]!;
  const next = planHotel(workbook);
  if (rowCount([next]) > MAX_ROWS_PER_IMPORT) throw httpError(413, "TOO_MANY_NIGHTS");
  const intoRows = (plan: HotelPlan): RevisionRate[] => plan.rooms.flatMap(room => (room.priceCells ?? []).map(cell => ({
    ...cell, room: room.name, board: plan.concept, combination: cell.combination.label
  })));
  const before = intoRows(previous), after = intoRows(next);
  if (!previous.concept || !next.concept || !before.length || !after.length)
    throw httpError(409, "REVISION_BASELINE_UNVERIFIED", { unread, questions: workbook.questions ?? [] });
  const capacities = ratePlans.flatMap(row => {
    const proposed = next.rooms.find(room => key(room.name) === key(row.name))?.capacity;
    if (!proposed) return [];
    const current = { adults: row.adults, children: row.children, infants: row.infants };
    return proposed.adults === current.adults && proposed.children === current.children && proposed.infants === current.infants
      ? [] : [{ room: row.name, current, proposed }];
  });
  const differences = compareContractRevision(before, after);
  const questions = workbook.questions ?? [];
  const inventory = ratePlans.flatMap(rate => [...(byPlan.get(rate.id)?.values() ?? [])].map(n => ({
    contractId: target.id, ratePlanId: rate.id, room: rate.name, board: rate.board_name, currency: String(rate.currency).trim(),
    date: n.day, price: n.amount, occupancy: n.occupancy,
    sourceRates:(byRoom.get(key(rate.name))?.priceCells??[]).map(cell=>({...cell,room:rate.name,board:rate.board_name,combination:cell.combination.label})),
  })));
  // Bind the human review to prices and terms in the authoritative version, not merely the visible diff.
  // Reservation counters are intentionally excluded: a new reservation does not redefine the approved tariff.
  const fingerprint=createHash("sha256");
  fingerprint.update(JSON.stringify([baseline.id,target.status,ratePlans.map(p=>[p.id,p.board_name,p.currency,p.active,
    p.cancellation_policy,p.payment_terms,p.adults,p.children,p.infants])])+"\n");
  for(const n of [...daily].sort((a,b)=>a.rate_plan_id.localeCompare(b.rate_plan_id)||a.day.localeCompare(b.day)))
    fingerprint.update(JSON.stringify([n.rate_plan_id,n.day,revisionDecimalIdentity(n.amount),occupancy(n.occupancy),n.allotment,n.min_stay,n.release_days])+"\n");
  const snapshot = { contractId: target.id, workbookHash: createHash("sha256").update(file).digest("hex"),
    baselineIdentity:fingerprint.digest("hex"),differences,
    unresolvedCount: unread.length + questions.length + grid.warnings.length + next.errors.length + capacities.length };
  return { snapshot, previous, inventory, priorImportId: baseline.id, expectedRatePlans: ratePlans.map(r => r.id),
    response: { contractId: target.id, contract: target.name, hotel: target.hotel, readOnly: true,
      version: revisionPreviewVersion(snapshot), unresolvedCount: snapshot.unresolvedCount, differences: differences.map(row => ({ ...row, rowId: identifyRevisionChange(row),
        supportedPrice:row.kind==='price' && row.system.length===1 && row.workbook.length===1 && Boolean(revisionOccupancyKey(row.system[0]!.combination)) })),
      capacities, unread, questions, warnings: grid.warnings } };
}

contractImportRouter.post("/api/admin/contracts/:id/excel-revision-preview", ...productReaders, raw, h(async (req, res) => {
  const id = uuidParam(req), file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const compared = await withTransaction(async client => {
    const scope = await ownedHotel(client, req, REVISION_TARGET_SQL, id);
    return readRevisionComparison(client, id, scope.owner_agency_id, file);
  });
  res.json(compared.response);
}));


const REVISION_DRAFT_KIND = "target-contract-revision";
const revisionHash = /^[0-9a-f]{64}$/;
const revisionIdAndVersion = (body: any) => {
  if (typeof body?.revisionId !== "string" || !UUID_RE.test(body.revisionId)
      || typeof body?.version !== "string" || !revisionHash.test(body.version))
    throw httpError(400, "REVISION_SELECTION_INVALID");
  return { revisionId: body.revisionId, version: body.version };
};
const authorizeRevision = async (db: { query: import("pg").PoolClient["query"] }, req: AuthedRequest, id: string) => {
  const target = await ownedHotel(db, req, REVISION_TARGET_SQL, id);
  return { contractId: id, ownerAgencyId: target.owner_agency_id, hotelId: target.hotel_id, actorId: req.auth!.sub };
};

contractImportRouter.post("/api/admin/contracts/:id/excel-revision-prepare", ...productWriters, raw, h(async (req, res) => {
  const id = uuidParam(req), version = req.get("x-revision-version") ?? "";
  const file = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  let uploadedName = "";
  try { uploadedName = decodeURIComponent(req.get("x-file-name") ?? ""); } catch { /* keep the safe fallback */ }
  const cleanName = uploadedName.replace(/[\/\\\x00-\x1f\x7f]/g, "_").trim();
  const fileName = /\.xlsx$/i.test(cleanName)
    ? Array.from(cleanName.slice(0,-5)).slice(0,195).join("") + cleanName.slice(-5)
    : "excel-revision.xlsx";
  let rowIds: unknown;
  try { rowIds = JSON.parse(req.get("x-revision-selection") ?? "null"); } catch { rowIds = null; }
  if (!revisionHash.test(version) || !Array.isArray(rowIds) || !rowIds.length || rowIds.length > 64 ||
      rowIds.some(id => typeof id !== "string" || !revisionHash.test(id))) throw httpError(400, "REVISION_SELECTION_INVALID");
  const selectedRowIds = [...rowIds] as string[];
  const stored = await withTransaction(async client => {
    const scope = await authorizeRevision(client, req, id);
    const read = await readRevisionComparison(client, id, scope.ownerAgencyId, file);
    const input = { approve:true, contractId:id, previewVersion:version, selectedRowIds };
    const checked = planApprovedRevision(read.snapshot, input);
    const needsSecond = !checked.ok && checked.error === "REVISION_PRICE_REVIEW_REQUIRED";
    if (!checked.ok && !needsSecond) throw httpError(409, checked.error);
    const proof = revisionSelectionVersion(read.snapshot,selectedRowIds);
    // Validate the write scope before archiving a pending change. This does not grant the second approval.
    const candidates=planApprovedRevision(read.snapshot,{...input,verifiedSecondApproval:proof});
    if(!candidates.ok)throw httpError(409,candidates.error);
    const projected=prepareRevisionNightlyPrices(id,new Date().toISOString().slice(0,10),candidates.changes,read.inventory);
    if(!projected.ok)throw httpError(409,projected.error);
    const metadata = { kind:REVISION_DRAFT_KIND, targetContractId:id, version, selectedRowIds, proof, needsSecond };
    const row = (await client.query(`INSERT INTO contract_imports(owner_agency_id,uploaded_by,file_name,file_sha256,preview)
      VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id`,
      [scope.ownerAgencyId,scope.actorId,fileName,read.snapshot.workbookHash,JSON.stringify(metadata)])).rows[0];
    await client.query("INSERT INTO contract_import_originals(import_id,workbook) VALUES($1,$2)",[row.id,file]);
    await audit(client,scope.actorId,scope.ownerAgencyId,"contract.revision.prepared","hotel_contract",id,
      {targetAgencyId:scope.ownerAgencyId,after:{revisionId:row.id, version, selectedRowIds, needsSecond}});
    return {revisionId:row.id,version,needsSecond,applied:false};
  });
  res.status(201).json(stored);
}));

contractImportRouter.post("/api/admin/contracts/:id/excel-revision-price-review", ...productWriters, h(async (req,res) => {
  const id = uuidParam(req), input = revisionIdAndVersion(req.body);
  if (req.body?.approve !== true) throw httpError(400,"REVISION_APPROVAL_REQUIRED");
  await withTransaction(async client => {
    const scope = await authorizeRevision(client,req,id);
    const changed = await client.query(`UPDATE contract_imports SET preview=jsonb_set(preview,'{secondApproval}',
        jsonb_build_object('proof',preview->>'proof','actorId',$5::text,'approvedAt',now()))
      WHERE id=$1 AND owner_agency_id=$2 AND status='preview' AND preview->>'kind'='target-contract-revision'
        AND preview->>'targetContractId'=$3 AND preview->>'version'=$4 AND (preview->>'needsSecond')::boolean
        AND NOT (preview ? 'secondApproval') AND EXISTS(SELECT 1 FROM contract_import_originals o WHERE o.import_id=contract_imports.id)`,
      [input.revisionId,scope.ownerAgencyId,id,input.version,scope.actorId]);
    if (changed.rowCount!==1) throw httpError(409,"REVISION_PRICE_REVIEW_UNAVAILABLE");
    await audit(client,scope.actorId,scope.ownerAgencyId,"contract.revision.second_approved","hotel_contract",id,
      {targetAgencyId:scope.ownerAgencyId,after:{revisionId:input.revisionId,version:input.version}});
  });
  res.json({revisionId:input.revisionId,version:input.version,approved:true,applied:false});
}));

contractImportRouter.post("/api/admin/contracts/:id/excel-revision-apply", ...productWriters, h(async (req,res) => {
  const id=uuidParam(req), input=revisionIdAndVersion(req.body);
  if (req.body?.approve!==true) throw httpError(400,"REVISION_APPROVAL_REQUIRED");
  const scope=await authorizeRevision(pool,req,id);
  const load = async (db: {query: import("pg").PoolClient["query"]}) => {
    const result = (await db.query(`SELECT i.preview,o.workbook FROM contract_imports i
      JOIN contract_import_originals o ON o.import_id=i.id
      WHERE i.id=$1 AND i.owner_agency_id=$2 AND i.status='preview' AND i.preview->>'kind'='target-contract-revision'
        AND i.preview->>'targetContractId'=$3 AND i.preview->>'version'=$4`,
      [input.revisionId,scope.ownerAgencyId,id,input.version])).rows[0];
    if (!result) throw httpError(404,"REVISION_NOT_FOUND");
    return result;
  };
  // Exact retry of a committed approval must not write the same nights or create a new audit version.
  const completed = async () => {
    const row=(await pool.query(`SELECT result->>'updatedNights' AS "updatedNights" FROM contract_imports
      WHERE id=$1 AND owner_agency_id=$2 AND status='confirmed' AND preview->>'kind'='target-contract-revision'
        AND preview->>'targetContractId'=$3 AND preview->>'version'=$4`,[input.revisionId,scope.ownerAgencyId,id,input.version])).rows[0];
    const count=Number(row?.updatedNights);
    return Number.isSafeInteger(count)&&count>0 ? {contractId:id,versionId:input.revisionId,updatedNights:count,replayed:true} : null;
  };
  const prior=await completed();
  if(prior){res.json(prior);return;}
  let before: Awaited<ReturnType<typeof load>>;
  try { before=await load(pool); }
  catch(e){
    const retry=await completed();
    if(retry){res.json(retry);return;}
    throw e;
  }
  if (!Array.isArray(before.preview.selectedRowIds)) throw httpError(409,"REVISION_SELECTION_INVALID");
  const selectedRowIds: string[] = before.preview.selectedRowIds;
  let compared: Awaited<ReturnType<typeof readRevisionComparison>> | null = null;
  try {
    const applied = await commitApprovedExcelPrices({
      transaction:withTransaction,
      loadAuthorizedSnapshot:async (client: import("pg").PoolClient) => {
        const current=await authorizeRevision(client,req,id);
        if (current.ownerAgencyId!==scope.ownerAgencyId || current.hotelId!==scope.hotelId)
          throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
        const row=await load(client);
        if (JSON.stringify(row.preview.selectedRowIds)!==JSON.stringify(selectedRowIds))
          throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
        compared=await readRevisionComparison(client,id,scope.ownerAgencyId,row.workbook);
        return {snapshot:compared.snapshot,inventory:compared.inventory,effectiveFrom:new Date().toISOString().slice(0,10),
          separatelyApprovedVersion:row.preview.secondApproval?.proof};
      },
      archiveAndAudit:async (client, data) => {
        if (!compared) throw new ExcelRevisionStopped("REVISION_PREVIEW_STALE");
        const result = await finalizeApprovedRevisionVersion(client,{
          reviewId:input.revisionId,ownerAgencyId:scope.ownerAgencyId,contractId:id,hotelId:scope.hotelId,version:input.version,
          priorImportId:compared.priorImportId,ratePlanIds:compared.expectedRatePlans,
          projected:projectApprovedRevision(compared.previous,data.changes),changes:data.changes,updatedNights:data.updatedNights,
        });
        await audit(client,scope.actorId,scope.ownerAgencyId,"contract.revision.applied","hotel_contract",id,
          {targetAgencyId:scope.ownerAgencyId,after:{revisionId:result.versionId,updatedNights:data.updatedNights,changes:data.changes}});
        return result;
      },
    },scope,{approve:true,contractId:id,previewVersion:input.version,selectedRowIds});
    res.json({...applied,contractId:id});
  } catch(e: any) {
    const retry=await completed();
    if(retry){res.json(retry);return;}
    if (e instanceof ExcelRevisionStopped) throw httpError(409,e.code);
    if (e?.code==="23505") throw httpError(409,"REVISION_FILE_ALREADY_APPLIED");
    throw e;
  }
}));

contractImportRouter.get("/api/contracts/import/:id", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req);
  const imp = (await pool.query("SELECT id, file_sha256, status, preview FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  res.json(importShape(imp));
}));

// Use the same owner and product permissions as reading an individual import.
contractImportRouter.get("/api/contracts/import/:id/original", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req);
  const original = (await pool.query(
    `SELECT i.file_name, o.workbook FROM contract_imports i
      JOIN contract_import_originals o ON o.import_id = i.id
      WHERE i.id = $1 AND i.owner_agency_id = $2`, [id, owner])).rows[0];
  if (!original) throw httpError(404, "IMPORT_NOT_FOUND");
  const sourceName = String(original.file_name ?? "").replace(/[\/\\\x00-\x1f\x7f]/g, "_").trim();
  const filename = /\.xlsx$/i.test(sourceName) ? sourceName : "contract.xlsx";
  res.attachment(filename);
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.send(original.workbook);
}));

contractImportRouter.patch("/api/contracts/import/:id/resolve", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req), b = req.body || {};
  const imp = (await pool.query("SELECT id, file_sha256, status, preview FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  const preview = imp.preview;
  if (preview.kind === REVISION_DRAFT_KIND) throw httpError(409,"REVISION_USE_SEPARATE_APPROVAL");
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
  const updated = (await pool.query(
    `UPDATE contract_imports SET preview = preview || $2::jsonb
      WHERE id = $1 AND status = 'preview' RETURNING preview`,
    [id, JSON.stringify({ unread, questions })])).rows[0];
  if (!updated) throw httpError(409, "ALREADY_CONFIRMED");
  res.json(importShape({ ...imp, preview: updated.preview }));
}));

contractImportRouter.get("/api/contracts/imports", ...productWriters, h(async (req, res) => {
  const s = await scope(req);
  const rows = (await pool.query(
    `SELECT i.id, i.owner_agency_id, i.file_name, i.status, i.created_at, i.confirmed_at, i.result,
        (EXISTS (SELECT 1 FROM contract_import_originals o WHERE o.import_id = i.id)
          ${s.sql === "true" ? "AND EXISTS (SELECT 1 FROM agencies a WHERE a.id = i.owner_agency_id AND a.is_platform_owner)" : ""}) AS has_original
      FROM contract_imports i
      WHERE ${s.sql === "true" ? "true" : "i.owner_agency_id = $1"} ORDER BY i.created_at DESC LIMIT 100`, s.sql === "true" ? [] : s.params)).rows;
  res.json({ items: rows });
}));

// Deliberately separate from ordinary import confirmation. Never creates sales rows.
contractImportRouter.post("/api/contracts/import/:id/price-review", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req);
  // The browser opens review as its normal next step rather than forcing a conflict response.
  // Direct ordinary confirmation still refuses writes until the separate approval exists.
  if (req.body?.request === true && req.body?.approve !== true) {
    const imp = (await pool.query(
      `UPDATE contract_imports SET preview = jsonb_set(preview, '{priceReview}',
          COALESCE(preview->'priceReview', '{"state":"required"}'::jsonb))
        WHERE id = $1 AND owner_agency_id = $2 AND status = 'preview'
          AND preview->>'kind' IS DISTINCT FROM 'target-contract-revision'
          AND jsonb_array_length(COALESCE(preview->'priceAnomalies', '[]'::jsonb)) > 0
        RETURNING preview->'priceReview' AS review`, [id, owner])).rows[0];
    if (!imp) {
      const scoped = await pool.query("SELECT id FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner]);
      if (!scoped.rowCount) throw httpError(404, "IMPORT_NOT_FOUND");
      throw httpError(409, "PRICE_REVIEW_NOT_REQUESTED");
    }
    res.json({ priceReview: imp.review });
    return;
  }
  if (req.body?.approve !== true || req.body?.request === true) throw httpError(400, "PRICE_REVIEW_APPROVAL_REQUIRED");
  const review = await withTransaction(async client => {
    const decision = { state: "approved", approvedBy: req.auth!.sub, approvedAt: new Date().toISOString() };
    const changed = (await client.query(
      `UPDATE contract_imports SET preview = jsonb_set(preview, '{priceReview}', $3::jsonb ||
          CASE WHEN preview ? 'manualPriceFingerprint' THEN jsonb_build_object('fingerprint', preview->>'manualPriceFingerprint') ELSE '{}'::jsonb END)
        WHERE id = $1 AND owner_agency_id = $2 AND status = 'preview'
          AND preview->'priceReview'->>'state' = 'required'
          AND preview->>'kind' IS DISTINCT FROM 'target-contract-revision'
          AND jsonb_array_length(COALESCE(preview->'priceAnomalies', '[]'::jsonb)) > 0
        RETURNING jsonb_array_length(preview->'priceAnomalies') AS count`,
      [id, owner, JSON.stringify(decision)])).rows[0];
    if (!changed) {
      const scoped = await client.query("SELECT id FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner]);
      if (!scoped.rowCount) throw httpError(404, "IMPORT_NOT_FOUND");
      throw httpError(409, "PRICE_REVIEW_NOT_REQUESTED");
    }
    await audit(client, req.auth!.sub, owner, "contract_import.price_review_approved", "contract_import", id,
      { targetAgencyId: owner, after: { ...decision, count: changed.count } });
    return decision;
  });
  res.json({ priceReview: review });
}));

contractImportRouter.post("/api/contracts/import/:id/confirm", ...productWriters, h(async (req, res) => {
  const id = uuidParam(req, "IMPORT_NOT_FOUND"), owner = await ownerFor(req), b = req.body || {};
  const imp = (await pool.query("SELECT * FROM contract_imports WHERE id = $1 AND owner_agency_id = $2", [id, owner])).rows[0];
  if (!imp) throw httpError(404, "IMPORT_NOT_FOUND");
  if (imp.status === "confirmed") throw httpError(409, "ALREADY_CONFIRMED");
  if (imp.preview.kind === REVISION_DRAFT_KIND) throw httpError(409,"REVISION_USE_SEPARATE_APPROVAL");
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
  const allPriceAnomalies: PriceAnomaly[] = doubleAnswers.size
    ? detectPriceAnomalies(plans, await previousApprovedPrices(owner, plans))
    : (imp.preview.manualPriceFingerprint ? [] : imp.preview.priceAnomalies ?? []);
  const priceAnomalies = allPriceAnomalies.filter(a => selected.includes(a.hotelIndex));
  // A separate approval is bound to the exact manually supplied prices, selected hotels and comparison evidence.
  const manualFingerprint = doubleAnswers.size && priceAnomalies.length ? createHash("sha256").update(JSON.stringify([
    [...selected].sort((a, b) => a - b), [...doubleAnswers].sort(([a], [b]) => a.localeCompare(b)),
    priceAnomalies.map(a => [a.hotelIndex, a.room, a.price.source.sheet, a.price.source.cell, a.price.from, a.price.to,
      a.price.combination.label, a.price.currency, a.price.amount, a.reference, a.method]),
  ])).digest("hex") : null;
  const review = imp.preview.priceReview;
  if (priceAnomalies.length && (review?.state !== "approved" || (review.fingerprint ?? null) !== manualFingerprint)) {
    if (manualFingerprint) {
      await pool.query(`UPDATE contract_imports
        SET preview = preview || jsonb_build_object('priceAnomalies', $3::jsonb, 'manualPriceFingerprint', $4::text,
            'priceReview', '{"state":"required"}'::jsonb)
        WHERE id = $1 AND owner_agency_id = $2 AND status = 'preview'
          AND ((preview->>'manualPriceFingerprint') IS DISTINCT FROM $4::text OR NOT (preview ? 'priceReview'))`,
        [id, owner, JSON.stringify(allPriceAnomalies), manualFingerprint]);
    } else {
      await pool.query(`UPDATE contract_imports
        SET preview = jsonb_set(preview, '{priceReview}', '{"state":"required"}'::jsonb)
        WHERE id = $1 AND owner_agency_id = $2 AND status = 'preview' AND NOT (preview ? 'priceReview')`, [id, owner]);
    }
    throw httpError(409, "CONTRACT_PRICE_REVIEW_REQUIRED", { priceAnomalies });
  }
  const ownerAgency = (await pool.query("SELECT name FROM agencies WHERE id = $1", [imp.owner_agency_id])).rows[0];
  const code = "XLS-" + String(imp.file_sha256).slice(0, 12).toUpperCase();
  const result = await withTransaction(async (client): Promise<{ hotels: unknown[]; skipped: unknown[] }> => {
    const lock = await client.query(`UPDATE contract_imports SET status = 'confirmed', confirmed_at = now()
      WHERE id = $1 AND status = 'preview'
        AND ($2::text IS NULL OR (preview->'priceReview'->>'state' = 'approved' AND preview->'priceReview'->>'fingerprint' = $2::text))
      RETURNING id`, [id, manualFingerprint]);
    if (!lock.rowCount) throw httpError(409, manualFingerprint ? "CONTRACT_PRICE_REVIEW_REQUIRED" : "ALREADY_CONFIRMED");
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
      hotels.push({ index, name: p.name, hotelId: hotel.id, createdHotel, contractId: contract.id, rooms: p.rooms.length, ratePlans, nights: nightsWritten,
        market: p.market, nationalityRule, capacityKept });
    }
    const out = { hotels, skipped, answers, datedAllotments: stockAnswers };
    if (doubleAnswers.size) {
      await client.query("UPDATE contract_imports SET result = $2, preview = preview || jsonb_build_object('approvedPlans', $3::jsonb) WHERE id = $1", [id, JSON.stringify(out), JSON.stringify(plans)]);
    } else {
      await client.query("UPDATE contract_imports SET result = $2 WHERE id = $1", [id, JSON.stringify(out)]);
    }
    await audit(client, req.auth!.sub, imp.owner_agency_id, "contract_import.confirmed", "contract_import", id, { targetAgencyId: imp.owner_agency_id, after: out });
    return out;
  }).catch((e: any) => { if (e?.code === "23505") throw httpError(409, "DUPLICATE_IMPORT"); throw e; });
  res.json({ importId: id, ...result });
}));
