// RR2 (S1-131 immutable bid, S1-132 anonymity, S1-134 buyer lock, migration 120).
// Bids are append-only rows evaluated with the RR1 pure rules against the request's frozen current cost.
// Every read passes through the anonymiser: a counterparty never receives the bidder's agency id,
// name, bid count or ranking (S1-132).
import { randomUUID } from "node:crypto";
import { pool, withTransaction } from "../db";
import { evaluateBid, type BidAmount, type BidFx } from "./bidRules";
import { loadFreshRates } from "../fx";
import { convertMinor } from "../pricing";

export interface BidRow {
  id: string;
  request_id: string;
  bidder_agency_id: string;
  amount_minor: string;
  currency: string;
  digits: number;
  eligible: boolean;
  reason: string;
  created_at: Date;
}

/** What a counterparty may see of a bid: the number and the verdict, never the bidder (S1-132). */
export interface AnonymisedBid {
  id: string;
  amountMinor: number;
  currency: string;
  digits: number;
  eligible: boolean;
  reason: string;
  createdAt: string;
}

export const anonymise = (row: BidRow): AnonymisedBid => ({
  id: row.id, amountMinor: Number(row.amount_minor), currency: row.currency.trim(),
  digits: row.digits, eligible: row.eligible, reason: row.reason,
  createdAt: new Date(row.created_at).toISOString()
});

export interface NewRequest {
  bookingId: string;
  agencyId: string;
  hotelId: string;
  bookingNo: string;
  buyerTotal: string;
  buyerCurrency: string;
  currentCostMinor: number;
  currentCostCurrency: string;
  currentCostDigits: number;
}

export async function createRequest(input: NewRequest): Promise<{ id: string }> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO rate_relay_requests(id, booking_id, agency_id, hotel_id, booking_no, buyer_total, buyer_currency,
                                     current_cost_minor, current_cost_currency, current_cost_digits)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, input.bookingId, input.agencyId, input.hotelId, input.bookingNo, input.buyerTotal, input.buyerCurrency,
     input.currentCostMinor, input.currentCostCurrency, input.currentCostDigits]);
  return { id };
}

export type AppendStatus = "created" | "closed" | "not_found" | "own_request";
export interface AppendResult { status: AppendStatus; bid?: BidRow; evaluation?: { eligible: boolean; reason: string } }

const asBidAmount = (row: { amount_minor: string | number; currency: string; digits: number }): BidAmount =>
  ({ amountMinor: Number(row.amount_minor), currency: row.currency.trim(), digits: row.digits });

/** EUR minor units for a bid, so the "lowest comparable total cost" rule works across currencies. */
const eurMinor = (m: BidAmount, fx: BidFx): number | null => {
  const rate = m.currency === "EUR" ? 1 : Number(fx.rates.get(m.currency)?.eurPerUnit);
  return Number.isFinite(rate) && rate > 0 ? convertMinor(m.amountMinor, m.digits ?? 2, rate, 2, 1) : null;
};

/** Lowest comparable valid bid (spec: select the lowest valid total cost, not the newest). */
const lowestOf = (bids: BidAmount[], fx: BidFx): BidAmount | null => {
  let best: BidAmount | null = null, bestEur = Infinity;
  for (const b of bids) {
    const eur = eurMinor(b, fx);
    if (eur !== null && eur < bestEur) { bestEur = eur; best = b; }
  }
  return best;
};

/** Appends a bid. Never updates an earlier one (S1-131). A locked request accepts no new bids. */
export async function appendBid(
  requestId: string, bidderAgencyId: string, amount: BidAmount, fx: BidFx
): Promise<AppendResult> {
  return withTransaction(async (client) => {
    const request = (await client.query(
      `SELECT status, agency_id, current_cost_minor, current_cost_currency, current_cost_digits
         FROM rate_relay_requests WHERE id = $1 FOR UPDATE`, [requestId])).rows[0];
    if (!request) return { status: "not_found" as const };
    if (request.status === "awarded") return { status: "closed" as const };
    // The source agency cannot bid on its own reservation (no hold/match right).
    if (request.agency_id === bidderAgencyId) return { status: "own_request" as const };

    const eligible = (await client.query(
      "SELECT amount_minor, currency, digits FROM rate_relay_bids WHERE request_id = $1 AND eligible", [requestId])).rows;
    const bestAmount = lowestOf(eligible.map(asBidAmount), fx);

    const evaluation = evaluateBid(
      { amountMinor: Number(request.current_cost_minor), currency: request.current_cost_currency.trim(),
        digits: request.current_cost_digits },
      bestAmount, amount, fx);

    const id = randomUUID();
    const bid = (await client.query(
      `INSERT INTO rate_relay_bids(id, request_id, bidder_agency_id, amount_minor, currency, digits, eligible, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, requestId, bidderAgencyId, amount.amountMinor, amount.currency, amount.digits ?? 2,
       evaluation.eligible, evaluation.reason])).rows[0] as BidRow;
    return { status: "created" as const, bid, evaluation };
  });
}

export type LockStatus = "locked" | "already_locked" | "not_found" | "invalid_bid" | "not_lowest";

/** Locks the buyer record to the lowest eligible bid (spec: lowest comparable valid total cost, S1-134).
 *  A higher eligible bid is refused with NOT_LOWEST so the source agency cannot pick an arbitrary winner. */
export async function lockBuyer(requestId: string, bidId: string, fx: BidFx): Promise<{ status: LockStatus }> {
  return withTransaction(async (client) => {
    const request = (await client.query(
      "SELECT status FROM rate_relay_requests WHERE id = $1 FOR UPDATE", [requestId])).rows[0];
    if (!request) return { status: "not_found" as const };
    if (request.status === "awarded") return { status: "already_locked" as const };
    const bid = (await client.query(
      "SELECT id, amount_minor, currency, digits FROM rate_relay_bids WHERE id = $1 AND request_id = $2 AND eligible",
      [bidId, requestId])).rows[0];
    if (!bid) return { status: "invalid_bid" as const };

    const eligible = (await client.query(
      "SELECT amount_minor, currency, digits FROM rate_relay_bids WHERE request_id = $1 AND eligible", [requestId])).rows;
    const lowest = lowestOf(eligible.map(asBidAmount), fx);
    const chosen = asBidAmount(bid);
    const chosenEur = eurMinor(chosen, fx), lowestEur = lowest ? eurMinor(lowest, fx) : null;
    if (chosenEur === null || lowestEur === null) return { status: "invalid_bid" as const };
    if (chosenEur !== lowestEur) return { status: "not_lowest" as const };

    await client.query(
      "UPDATE rate_relay_requests SET status = 'awarded', winner_bid_id = $2, locked_at = now() WHERE id = $1",
      [requestId, bidId]);
    return { status: "locked" as const };
  });
}

export async function bidsForRequest(requestId: string): Promise<BidRow[]> {
  return (await pool.query(
    "SELECT * FROM rate_relay_bids WHERE request_id = $1 ORDER BY created_at ASC", [requestId])).rows as BidRow[];
}

/** The open bid pool as another DMC sees it: no source agency, no booking identity (S1-132). */
export interface PoolRequest {
  id: string;
  hotelName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  roomCount: number;
  adults: number;
  children: number;
  currentCostMinor: number;
  currentCostCurrency: string;
  currentCostDigits: number;
  expiresAt: string;
}

export async function openPool(excludeAgencyId: string): Promise<PoolRequest[]> {
  return (await pool.query(
    `SELECT r.id, h.name AS hotel_name, b.check_in::text AS check_in, b.check_out::text AS check_out,
            (b.check_out - b.check_in) AS nights, b.room_count, COALESCE(b.adults, 2) AS adults,
            COALESCE(b.children, 0) AS children, r.current_cost_minor, r.current_cost_currency,
            r.current_cost_digits, r.created_at + interval '24 hours' AS expires_at
       FROM rate_relay_requests r
       JOIN bookings b ON b.id = r.booking_id
       JOIN hotels h ON h.id = r.hotel_id
      WHERE r.status = 'open' AND r.agency_id <> $1
      ORDER BY r.created_at DESC LIMIT 100`, [excludeAgencyId])).rows.map((r: any) => ({
    id: r.id, hotelName: r.hotel_name, checkIn: r.check_in, checkOut: r.check_out, nights: Number(r.nights),
    roomCount: r.room_count, adults: r.adults, children: r.children,
    currentCostMinor: Number(r.current_cost_minor), currentCostCurrency: String(r.current_cost_currency).trim(),
    currentCostDigits: r.current_cost_digits, expiresAt: new Date(r.expires_at).toISOString()
  }));
}

export const ownerOfRequest = async (requestId: string): Promise<string | null> =>
  (await pool.query("SELECT agency_id FROM rate_relay_requests WHERE id = $1", [requestId])).rows[0]?.agency_id ?? null;

export const freshFx = async (): Promise<BidFx> => ({
  rates: await loadFreshRates(pool), capturedAt: new Date().toISOString()
});
