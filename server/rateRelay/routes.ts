// RR2 (S1-131 immutable bid, S1-132 anonymity, S1-134 buyer lock).
// The source DMC offers its own reservation to the pool; other DMCs bid on it; the source DMC locks a winner.
// Every response goes through the anonymiser: no source agency, booking number, bidder identity, bid count or
// ranking reaches a counterparty (S1-132). Operator-only intervention is not part of this slice.
import { Router } from "express";
import { pool } from "../db";
import { authenticate, httpError, requireAgency, roles, uuidParam, type AuthedRequest } from "../http";
import { h } from "../admin-routes";
import { parseMinor } from "../pricing";
import { CURRENCIES } from "../reference";
import {
  anonymise, appendBid, bidsForRequest, createRequest, freshFx, lockBuyer, openPool, ownerOfRequest
} from "./bids";

export const rateRelayRouter = Router();

const bidder = [authenticate, roles("master_agency"), requireAgency] as const;
const anyAgency = [authenticate, roles("master_agency", "sub_agency"), requireAgency] as const;

const money = (v: unknown) => {
  if (!v || typeof v !== "object") return null;
  const body = v as Record<string, unknown>;
  if (!Number.isSafeInteger(body.amountMinor) || (body.amountMinor as number) <= 0) return null;
  if (typeof body.currency !== "string" || !/^[A-Z]{3}$/.test(body.currency)) return null;
  // A bidder cannot pick its own precision: digits must equal the currency's ISO 4217 minor units (Graphify P2).
  const canonical = CURRENCIES[body.currency]?.minorUnits;
  if (canonical === undefined) return null;
  if (body.digits !== undefined && body.digits !== canonical) return null;
  return { amountMinor: body.amountMinor as number, currency: body.currency, digits: canonical };
};

/** The source DMC offers one of its own reservations to the anonymous pool. */
rateRelayRouter.post("/api/rate-relay/requests", ...anyAgency, h(async (req: AuthedRequest, res) => {
  const body = req.body || {};
  const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
  if (!bookingId) throw httpError(400, "INVALID_REQUEST");
  const booking = (await pool.query(
    `SELECT id, agency_id, hotel_id, booking_no, total, currency FROM bookings WHERE id = $1 AND agency_id = $2`,
    [bookingId, req.auth!.agencyId])).rows[0];
  if (!booking) throw httpError(404, "BOOKING_NOT_FOUND");
  // bookings.total is numeric(14,2); parse the decimal text exactly, never via float (1.15 * 100 is not 115).
  // The current cost uses the booking currency's canonical minor units, so JPY/KWD are not scaled as cents.
  const costDigits = CURRENCIES[String(booking.currency).trim()]?.minorUnits;
  const cost = costDigits === undefined ? null : money({
    amountMinor: parseMinor(booking.total, costDigits), currency: String(booking.currency).trim(), digits: costDigits
  });
  if (!cost) throw httpError(422, "INVALID_CURRENT_COST");
  const created = await createRequest({
    bookingId: booking.id, agencyId: booking.agency_id, hotelId: booking.hotel_id, bookingNo: booking.booking_no,
    buyerTotal: Number(booking.total).toFixed(2), buyerCurrency: String(booking.currency).trim(),
    currentCostMinor: cost.amountMinor, currentCostCurrency: cost.currency, currentCostDigits: cost.digits
  });
  res.status(201).json(created);
}));

/** The pool as a bidding DMC sees it: anonymous, no source agency or booking number. */
rateRelayRouter.get("/api/rate-relay/requests", ...bidder, h(async (req: AuthedRequest, res) => {
  res.json({ items: await openPool(req.auth!.agencyId!) });
}));

/** Bids on one request, visible only to the source agency and always anonymised (S1-132). */
rateRelayRouter.get("/api/rate-relay/requests/:id/bids", ...anyAgency, h(async (req: AuthedRequest, res) => {
  const requestId = uuidParam(req, "REQUEST_NOT_FOUND");
  const owner = await ownerOfRequest(requestId);
  if (!owner || owner !== req.auth!.agencyId) throw httpError(404, "REQUEST_NOT_FOUND");
  const rows = await bidsForRequest(requestId);
  res.json({ items: rows.map(anonymise) });
}));

/** Submit a bid. Append-only: no endpoint updates or withdraws one (S1-131). */
rateRelayRouter.post("/api/rate-relay/requests/:id/bids", ...bidder, h(async (req: AuthedRequest, res) => {
  const requestId = uuidParam(req, "REQUEST_NOT_FOUND");
  const amount = money(req.body);
  if (!amount) throw httpError(400, "INVALID_BID_AMOUNT");
  const result = await appendBid(requestId, req.auth!.agencyId!, amount, await freshFx());
  if (result.status === "not_found") throw httpError(404, "REQUEST_NOT_FOUND");
  if (result.status === "closed") throw httpError(409, "REQUEST_LOCKED");
  if (result.status === "own_request") throw httpError(403, "OWN_REQUEST");
  res.status(201).json({ id: result.bid!.id, eligible: result.evaluation!.eligible, reason: result.evaluation!.reason });
}));

/** The source DMC locks the buyer record to a winning eligible bid. The winner is never named in the body. */
rateRelayRouter.post("/api/rate-relay/requests/:id/lock", ...anyAgency, h(async (req: AuthedRequest, res) => {
  const requestId = uuidParam(req, "REQUEST_NOT_FOUND");
  const owner = await ownerOfRequest(requestId);
  if (!owner) throw httpError(404, "REQUEST_NOT_FOUND");
  if (owner !== req.auth!.agencyId) throw httpError(404, "REQUEST_NOT_FOUND");
  const bidId = typeof req.body?.bidId === "string" ? req.body.bidId : "";
  if (!bidId) throw httpError(400, "BID_REQUIRED");
  const result = await lockBuyer(requestId, bidId, await freshFx());
  if (result.status === "not_found") throw httpError(404, "REQUEST_NOT_FOUND");
  if (result.status === "already_locked") throw httpError(409, "ALREADY_LOCKED");
  if (result.status === "invalid_bid") throw httpError(409, "BID_NOT_ELIGIBLE");
  if (result.status === "not_lowest") throw httpError(409, "NOT_LOWEST");
  res.json({ status: "locked" });
}));
