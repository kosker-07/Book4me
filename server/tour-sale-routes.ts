// TOUR-1 part 2 routes (S1.29 §2/§3): search, sale, cancellation, departures and sale windows.
//
// The buyer side runs the Tour module gate before any read, exactly like the loading routes, so a
// DMC without the contract scope answers 403 TOUR_NOT_ENABLED. The owner side names its DMC only
// when the caller is platform-wide; an owner never comes from the body (S1.26).
import { Router } from "express";
import { pool } from "./db";
import { authenticate, AuthedRequest, httpError, isPlatformWide, requireAgency, roles, sessionSecret } from "./http";
import { h } from "./admin-routes";
import { signQuote, verifyQuote } from "./quotes";
import { tourAllowed } from "./tours";
import {
  bookTour, cancelTourBooking, createDeparture, listDepartures, parseTourSearch, searchTours, setSaleOpen, tourScope
} from "./tour-sale";

export const tourSaleRouter = Router();
const buyer = [authenticate, roles("sub_agency"), requireAgency] as const;
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function buyerScope(req: AuthedRequest) {
  const agencyId = req.auth!.agencyId!;
  if (!(await tourAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, "TOUR_NOT_ENABLED");
  return tourScope(pool, agencyId);
}

function ownerScope(req: AuthedRequest, source: any): string {
  const named = text(source?.ownerAgencyId) || text(req.query.ownerAgencyId);
  if (!isPlatformWide(req.auth!.role)) return req.auth!.agencyId ?? "";
  if (!named) throw httpError(400, "OWNER_AGENCY_REQUIRED");
  return named;
}

async function requireOwnerModule(req: AuthedRequest, agencyId: string) {
  if (!agencyId) throw httpError(403, "TOUR_NOT_ENABLED");
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await tourAllowed(agencyId, req.auth!.role, req.auth!.sub))) throw httpError(403, "TOUR_NOT_ENABLED");
}

function quoteFor(scope: Awaited<ReturnType<typeof tourScope>>, offer: any, input: any) {
  return signQuote({
    agencyId: scope.agencyId, ratePlanId: "", contractId: "", checkIn: offer.date, checkOut: offer.date,
    rooms: 1, adults: input.adults, children: input.childAges.length, childAges: input.childAges,
    roomOccupancies: [{ adults: input.adults, children: input.childAges.length, childAges: input.childAges }],
    nationalities: [], ruleIds: [], totalMinor: offer.price.total, currency: offer.currency, minorUnits: offer.minorUnits,
    fxRateId: offer.fx.historyId, paymentCurrency: offer.currency, paymentMinorUnits: offer.minorUnits,
    paymentAmountMinor: offer.price.total, paymentFxRateId: offer.fx.historyId,
    kind: "tour",
    tour: { tourId: offer.tourId, departureId: offer.departureId, date: offer.date, adults: input.adults,
            children: input.childAges.length, childAges: input.childAges, infants: input.infants,
            language: input.language, pickupHotelId: input.hotelId, pickupRegion: input.region,
            netMinor: offer.price.net, platformMarginPercent: offer.platformMarginPercent, buyerMarkupPercent: offer.buyerMarkupPercent }
  }, sessionSecret());
}

tourSaleRouter.post("/api/agency/tours/search", ...buyer, h(async (req: AuthedRequest, res) => {
  const scope = await buyerScope(req);
  const parsed = parseTourSearch(req.body);
  const input = parsed.value;
  if (!input) return res.status(400).json({ error: "VALIDATION_FAILED", fields: parsed.fields });
  const offers = await searchTours(pool, scope, input);
  res.json({ results: offers.map((offer) => ({
    tourId: offer.tourId, departureId: offer.departureId, date: offer.date, name: offer.name, region: offer.region,
    kind: offer.kind, durationMinutes: offer.durationMinutes, languages: offer.languages, startTime: offer.startTime,
    included: offer.included, excluded: offer.excluded, minPax: offer.minPax, maxPax: offer.maxPax,
    specialOffer: offer.specialOffer, capacity: offer.capacity, seatsLeft: offer.seatsLeft,
    pickupPoints: offer.pickupPoints, cancellation: offer.cancellation,
    currency: offer.currency, price: offer.price,
    quoteId: quoteFor(scope, offer, input)
  })) });
}));

tourSaleRouter.post("/api/agency/tour-bookings", ...buyer, h(async (req: AuthedRequest, res) => {
  const idempotencyKey = String(req.header("Idempotency-Key") || "");
  if (!idempotencyKey || idempotencyKey.length > 128) return res.status(400).json({ error: "IDEMPOTENCY_KEY_REQUIRED" });
  const checked = verifyQuote(req.body?.quoteId, sessionSecret());
  if (!checked.ok) return res.status(checked.error === "QUOTE_EXPIRED" ? 409 : 400).json({ error: checked.error });
  const facts = checked.quote.tour;
  if (checked.quote.kind !== "tour" || !facts) return res.status(400).json({ error: "INVALID_QUOTE" });
  const scope = await buyerScope(req);
  if (checked.quote.agencyId !== scope.agencyId) return res.status(403).json({ error: "QUOTE_AGENCY_MISMATCH" });

  const guest = req.body?.guest ?? {};
  const fields: Record<string, string> = {};
  const firstName = text(guest.firstName), lastName = text(guest.lastName);
  if (!firstName || firstName.length > 100) fields["guest.firstName"] = "Required";
  if (!lastName || lastName.length > 100) fields["guest.lastName"] = "Required";
  const email = text(guest.email) || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fields["guest.email"] = "A valid e-mail";
  const parentBookingId = text(req.body?.parentBookingId) || null;
  if (parentBookingId && !UUID_RE.test(parentBookingId)) fields.parentBookingId = "A booking id";
  const pickupHotelId = text(req.body?.pickup?.hotelId) || facts.pickupHotelId;
  const pickupRegion = text(req.body?.pickup?.region) || facts.pickupRegion;
  if (pickupHotelId && !UUID_RE.test(pickupHotelId)) fields["pickup.hotelId"] = "A hotel id";
  if (Object.keys(fields).length) return res.status(400).json({ error: "VALIDATION_FAILED", fields });

  if (parentBookingId) {
    const parent = await pool.query("SELECT 1 FROM bookings WHERE id = $1 AND agency_id = $2 AND kind = 'hotel'", [parentBookingId, scope.agencyId]);
    if (!parent.rowCount) return res.status(404).json({ error: "PARENT_BOOKING_NOT_FOUND" });
  }
  const result = await bookTour(scope, {
    ...facts, firstName, lastName, email, phone: text(guest.phone) || null, nationality: text(guest.nationality) || null,
    operationNote: text(req.body?.operationNote).slice(0, 1000) || null, parentBookingId,
    language: text(req.body?.language).toUpperCase() || facts.language,
    pickupHotelId, pickupRegion
  }, idempotencyKey, req.auth!.sub);
  res.status(201).json(result);
}));

tourSaleRouter.post("/api/agency/tour-bookings/:id/cancel", ...buyer, h(async (req: AuthedRequest, res) => {
  const scope = await buyerScope(req);
  const id = String(req.params.id);
  if (!UUID_RE.test(id)) throw httpError(404, "BOOKING_NOT_FOUND");
  res.json(await cancelTourBooking(scope.agencyId, id, req.auth!.sub));
}));

const owner = [authenticate] as const;

tourSaleRouter.get("/api/admin/tours/:id/departures", ...owner, h(async (req: AuthedRequest, res) => {
  const ownerAgencyId = ownerScope(req, req.query);
  await requireOwnerModule(req, ownerAgencyId);
  const tourId = String(req.params.id);
  if (!UUID_RE.test(tourId)) throw httpError(404, "NOT_FOUND");
  const owned = await pool.query("SELECT 1 FROM tours WHERE id = $1 AND owner_agency_id = $2", [tourId, ownerAgencyId]);
  if (!owned.rowCount) throw httpError(404, "NOT_FOUND");
  const from = text(req.query.from) || null;
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw httpError(400, "INVALID_DATE");
  res.json({ departures: await listDepartures(pool, tourId, from) });
}));

tourSaleRouter.post("/api/admin/tours/:id/departures", ...owner, h(async (req: AuthedRequest, res) => {
  const ownerAgencyId = ownerScope(req, req.body);
  await requireOwnerModule(req, ownerAgencyId);
  const tourId = String(req.params.id);
  if (!UUID_RE.test(tourId)) throw httpError(404, "NOT_FOUND");
  const date = text(req.body?.date);
  const capacity = Number(req.body?.capacity);
  const fields: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) fields.date = "YYYY-MM-DD";
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) fields.capacity = "1..500";
  if (Object.keys(fields).length) return res.status(400).json({ error: "VALIDATION_FAILED", fields });
  res.status(201).json({ departure: await createDeparture(ownerAgencyId, tourId, date, capacity, req.auth!.sub) });
}));

/** Opens or closes sale for a whole tour, or for one departure when `departureId` is sent (S1-306). */
tourSaleRouter.patch("/api/admin/tours/:id/sale", ...owner, h(async (req: AuthedRequest, res) => {
  const ownerAgencyId = ownerScope(req, req.body);
  await requireOwnerModule(req, ownerAgencyId);
  const tourId = String(req.params.id);
  if (!UUID_RE.test(tourId)) throw httpError(404, "NOT_FOUND");
  if (typeof req.body?.saleOpen !== "boolean") return res.status(400).json({ error: "VALIDATION_FAILED", fields: { saleOpen: "BOOLEAN" } });
  const departureId = text(req.body?.departureId) || null;
  if (departureId && !UUID_RE.test(departureId)) return res.status(404).json({ error: "NOT_FOUND" });
  await setSaleOpen(ownerAgencyId, tourId, departureId, req.body.saleOpen, req.auth!.sub, null);
  res.json({ ok: true, saleOpen: req.body.saleOpen, departureId });
}));

