// S4-011..013: supplier hotel mapping service.
//
// matchSupplierHotel resolves a supplier hotel to a canonical hotel: a GIATA/JP code hit maps it
// directly; otherwise the name is scored against candidate hotels. A high score auto-matches, a mid
// score lands in the operator review queue (pending), a low score stays unmatched. Only a matched
// supplier row is sellable; a pending row blocks the suggested hotel through assertHotelSellable.
import { scoreHotelMatch, decideMatch, hotelTokens, MATCH_REVIEW_THRESHOLD, type MatchStatus } from "./engine";

/** Minimal query surface so the service works inside a pool or a transaction. */
export interface Queryable {
  query: <T extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: unknown[]) => Promise<{ rows: T[] }>;
}

export interface SupplierHotelInput {
  supplierId: string;
  supplierHotelCode: string;
  name: string;
  location: string;
  countryCode?: string | null;
  giataCode?: string | null;
  jpCode?: string | null;
  /** Supplier quote for this hotel, when the sync already knows it. */
  quotedPrice?: number | null;
  quotedCurrency?: string | null;
}

export interface SupplierQuote {
  supplierId: string;
  supplierHotelCode: string;
  quotedPrice: number;
  quotedCurrency: string;
}

/** A quote needs both an amount and a currency; a half quote must not overwrite a stored one. */
export function normalizeQuote(price: number | null | undefined, currency: string | null | undefined):
  { price: number | null; currency: string | null } {
  const amount = Number(price);
  const code = (currency ?? "").trim().toUpperCase();
  if (!(amount > 0) || code === "") return { price: null, currency: null };
  return { price: amount, currency: code };
}

export interface MatchResult {
  id: string;
  status: MatchStatus | "rejected";
  hotelId: string | null;
  score: number | null;
  method: "code" | "score" | null;
}

export interface PendingMapping {
  id: string;
  supplierId: string;
  supplierHotelCode: string;
  name: string;
  location: string;
  score: number | null;
  status: string;
  hotelId: string | null;
  hotelName: string | null;
  createdAt: Date;
  daysWaiting: number;
  urgent: boolean;
}

/** Overdue after three days without an operator decision; the daily notice turns urgent. */
export const NOTICE_OVERDUE_DAYS = 3;

/** Raised when a hotel with an unconfirmed or frozen supplier match is about to be sold (S4-012, S4-015). */
export class MappingSaleGateError extends Error {
  constructor(readonly hotelId: string,
              readonly code: "MAPPING_NOT_CONFIRMED" | "MAPPING_FROZEN" = "MAPPING_NOT_CONFIRMED") {
    super(`hotel ${hotelId} has an unconfirmed supplier mapping`);
    this.name = "MappingSaleGateError";
  }
}

type HotelCandidate = { id: string; name: string; location: string };

/** A code hit bypasses scoring. Duplicate code rows resolve to the oldest hotel, deterministically. */
const hotelByCode = async (db: Queryable, input: SupplierHotelInput): Promise<string | null> => {
  if (input.giataCode) {
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM hotels WHERE giata_code = $1 ORDER BY created_at, id LIMIT 1", [input.giataCode]);
    if (rows[0]) return rows[0].id;
  }
  if (input.jpCode) {
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM hotels WHERE jp_code = $1 ORDER BY created_at, id LIMIT 1", [input.jpCode]);
    if (rows[0]) return rows[0].id;
  }
  return null;
};

/** Candidate hotels share at least one significant name word; scoring then decides. */
const candidates = async (db: Queryable, input: SupplierHotelInput): Promise<HotelCandidate[]> => {
  const words = hotelTokens(input.name).slice(0, 2);
  if (words.length === 0) return [];
  const like = words.map((_, i) => `b4b_norm(name) LIKE $${i + 1}`).join(" OR ");
  const { rows } = await db.query<HotelCandidate>(
    `SELECT id, name, location FROM hotels WHERE (${like}) ORDER BY created_at, id LIMIT 50`,
    words.map(word => `%${word}%`));
  return rows;
};

const save = async (db: Queryable, input: SupplierHotelInput, result: MatchResult): Promise<MatchResult> => {
  // A row the operator already reviewed keeps its decision on re-sync; only the supplier's
  // descriptive fields (name, location, codes) refresh. Unreviewed rows re-match as before.
  const quote = normalizeQuote(input.quotedPrice, input.quotedCurrency);
  const { rows } = await db.query<{ id: string; status: MatchResult["status"]; hotel_id: string | null; match_score: string | number | null; match_method: MatchResult["method"] }>(
    `INSERT INTO supplier_hotels(supplier_code, supplier_hotel_code, name, location, country_code, giata_code, jp_code,
                                 hotel_id, status, match_score, match_method, quoted_price, quoted_currency)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (supplier_code, supplier_hotel_code) DO UPDATE SET
       name = EXCLUDED.name, location = EXCLUDED.location, country_code = EXCLUDED.country_code,
       giata_code = EXCLUDED.giata_code, jp_code = EXCLUDED.jp_code,
       hotel_id = CASE WHEN supplier_hotels.reviewed_at IS NOT NULL THEN supplier_hotels.hotel_id ELSE EXCLUDED.hotel_id END,
       status = CASE WHEN supplier_hotels.reviewed_at IS NOT NULL THEN supplier_hotels.status ELSE EXCLUDED.status END,
       match_score = CASE WHEN supplier_hotels.reviewed_at IS NOT NULL THEN supplier_hotels.match_score ELSE EXCLUDED.match_score END,
       match_method = CASE WHEN supplier_hotels.reviewed_at IS NOT NULL THEN supplier_hotels.match_method ELSE EXCLUDED.match_method END,
       quoted_price = COALESCE(EXCLUDED.quoted_price, supplier_hotels.quoted_price),
       quoted_currency = COALESCE(EXCLUDED.quoted_currency, supplier_hotels.quoted_currency),
       updated_at = now()
     RETURNING id, status, hotel_id, match_score, match_method`,
    [input.supplierId, input.supplierHotelCode, input.name, input.location, input.countryCode ?? null,
     input.giataCode ?? null, input.jpCode ?? null, result.hotelId, result.status, result.score, result.method,
     quote.price, quote.currency]);
  const row = rows[0];
  if (!row) throw new Error("supplier_hotels upsert returned no row");
  return {
    id: row.id, status: row.status, hotelId: row.hotel_id,
    score: row.match_score === null ? null : Number(row.match_score), method: row.match_method
  };
};

export async function matchSupplierHotel(db: Queryable, input: SupplierHotelInput): Promise<MatchResult> {
  const coded = await hotelByCode(db, input);
  if (coded) return save(db, input, { id: "", status: "matched", hotelId: coded, score: null, method: "code" });

  let best: { hotel: HotelCandidate; score: number } | null = null;
  for (const hotel of await candidates(db, input)) {
    const { score } = scoreHotelMatch(hotel, input);
    // Ties break toward the better name overlap, then the oldest row (candidates are already ordered).
    if (!best || score > best.score) best = { hotel, score };
  }
  if (!best) return save(db, input, { id: "", status: "unmatched", hotelId: null, score: null, method: "score" });

  const status = decideMatch({ score: best.score, codeMatch: false });
  const hotelId = status === "matched" || best.score >= MATCH_REVIEW_THRESHOLD ? best.hotel.id : null;
  return save(db, input, { id: "", status, hotelId, score: best.score, method: "score" });
}

export async function listPendingMappings(db: Queryable, limit = 100): Promise<PendingMapping[]> {
  const { rows } = await db.query<any>(
    `SELECT sh.id, sh.supplier_code, sh.supplier_hotel_code, sh.name, sh.location, sh.match_score,
            sh.status, sh.hotel_id, h.name AS hotel_name, sh.created_at,
            GREATEST(0, floor(EXTRACT(EPOCH FROM (now() - sh.created_at)) / 86400))::int AS days_waiting
     FROM supplier_hotels sh LEFT JOIN hotels h ON h.id = sh.hotel_id
     WHERE sh.status = 'pending'
     ORDER BY sh.created_at, sh.id LIMIT $1`, [Math.min(Math.max(limit, 1), 500)]);
  return rows.map(row => ({
    id: row.id, supplierId: row.supplier_code, supplierHotelCode: row.supplier_hotel_code,
    name: row.name, location: row.location, score: row.match_score === null ? null : Number(row.match_score),
    status: row.status, hotelId: row.hotel_id, hotelName: row.hotel_name, createdAt: row.created_at,
    daysWaiting: Number(row.days_waiting ?? 0), urgent: Number(row.days_waiting ?? 0) >= NOTICE_OVERDUE_DAYS
  }));
}

const transition = async (db: Queryable, id: string, status: "matched" | "rejected",
                          actorId: string, note: string | null): Promise<MatchResult | null> => {
  const { rows: [row] } = await db.query<any>(
    `UPDATE supplier_hotels SET status = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4,
            hotel_id = CASE WHEN $2 = 'rejected' THEN NULL ELSE hotel_id END, updated_at = now()
     WHERE id = $1 AND status = 'pending'
     RETURNING id, status, hotel_id, match_score, match_method`, [id, status, actorId, note]);
  if (!row) return null;
  return {
    id: row.id, status: row.status, hotelId: row.hotel_id,
    score: row.match_score === null ? null : Number(row.match_score), method: row.match_method
  };
};

/** Store the quote that arrived for an already-seen supplier hotel; false when the row is unknown. */
export async function recordSupplierQuote(db: Queryable, quote: SupplierQuote): Promise<boolean> {
  const { price, currency } = normalizeQuote(quote.quotedPrice, quote.quotedCurrency);
  if (price === null || currency === null) return false;
  const { rows } = await db.query<{ id: string }>(
    `UPDATE supplier_hotels SET quoted_price = $3, quoted_currency = $4, updated_at = now()
     WHERE supplier_code = $1 AND supplier_hotel_code = $2 RETURNING id`,
    [quote.supplierId, quote.supplierHotelCode, price, currency]);
  return rows.length > 0;
}

export const approveMapping = (db: Queryable, id: string, actorId: string) =>
  transition(db, id, "matched", actorId, null);

export const rejectMapping = (db: Queryable, id: string, actorId: string, note: string | null) =>
  transition(db, id, "rejected", actorId, note);

export interface NoticeRun { created: number; urgent: number }

/** One notice per pending match per day; urgent once the match is older than NOTICE_OVERDUE_DAYS. */
export async function runMappingNoticeJob(db: Queryable, now: Date = new Date()): Promise<NoticeRun> {
  const day = now.toISOString().slice(0, 10);
  const { rows } = await db.query<any>(
    `INSERT INTO mapping_notices(supplier_hotel_id, notice_day, urgent)
     SELECT sh.id, $1::date, (sh.created_at <= $2::timestamptz)
     FROM supplier_hotels sh
     WHERE sh.status = 'pending'
       AND NOT EXISTS (SELECT 1 FROM mapping_notices n WHERE n.supplier_hotel_id = sh.id AND n.notice_day = $1::date)
     ON CONFLICT (supplier_hotel_id, notice_day) DO NOTHING
     RETURNING urgent`,
    [day, new Date(now.getTime() - NOTICE_OVERDUE_DAYS * 86_400_000).toISOString()]);
  return { created: rows.length, urgent: rows.filter(row => row.urgent === true || row.urgent === "true").length };
}

/** Sale gate (S4-012, S4-015): a pending or frozen supplier match blocks the hotel until an operator decides. */
export async function assertHotelSellable(db: Queryable, hotelId: string): Promise<void> {
  const { rows } = await db.query<{ status: string }>(
    "SELECT status FROM supplier_hotels WHERE hotel_id = $1 AND status IN ('pending', 'frozen') ORDER BY status LIMIT 1",
    [hotelId]);
  const blocked = rows[0];
  if (blocked) throw new MappingSaleGateError(hotelId, blocked.status === "frozen" ? "MAPPING_FROZEN" : "MAPPING_NOT_CONFIRMED");
}
