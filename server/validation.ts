// Backend validation for search and booking requests (no I/O).
import { isCountryCode } from "./reference";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{6,19}$/;
const MAX_ROOMS = 5, MAX_NIGHTS = 60, MAX_PER_ROOM = 10;

export type FieldErrors = Record<string, string>;

/** Real calendar date in YYYY-MM-DD (rejects 2027-02-30, 2027-13-01). */
export function isCalendarDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function nightsBetween(checkIn: string, checkOut: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(checkIn + "T00:00:00Z"); t < Date.parse(checkOut + "T00:00:00Z"); t += 86400000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;

export interface StayRequest { checkIn: string; checkOut: string; rooms: number; adults: number; children: number; childAges: number[]; roomOccupancies: Occupancy[] }

/** Validates dates, room count and occupancy. `today` is injectable for tests. */
export function validateStay(body: any, errors: FieldErrors, today = new Date().toISOString().slice(0, 10)): StayRequest | null {
  const { checkIn, checkOut, rooms, adults, children, childAges, roomOccupancies } = body || {};
  if (!isCalendarDate(checkIn)) errors.checkIn = "REQUIRED_VALID_DATE";
  else if (checkIn < today) errors.checkIn = "MUST_NOT_BE_IN_PAST";
  if (!isCalendarDate(checkOut)) errors.checkOut = "REQUIRED_VALID_DATE";
  if (isCalendarDate(checkIn) && isCalendarDate(checkOut)) {
    const n = nightsBetween(checkIn, checkOut).length;
    if (n < 1 || n > MAX_NIGHTS) errors.checkOut = "STAY_MUST_BE_1_TO_60_NIGHTS";
  }
  if (!isInt(rooms, 1, MAX_ROOMS)) errors.rooms = "INTEGER_1_TO_5";
  validateOccupancy({ adults, children, childAges }, errors);
  if (!errors.adults && isInt(rooms, 1, MAX_ROOMS) && adults < rooms) errors.adults = "AT_LEAST_ONE_ADULT_PER_ROOM";
  let cleanedRooms: Occupancy[] = [];
  if (isInt(rooms, 1, MAX_ROOMS) && (!Array.isArray(roomOccupancies) || roomOccupancies.length !== rooms)) {
    errors.roomOccupancies = "ONE_OCCUPANCY_PER_ROOM";
  } else if (isInt(rooms, 1, MAX_ROOMS)) {
    const list = roomOccupancies as unknown[];
    const validRooms: (Occupancy | null)[] = list.map((room: unknown, index: number) => validateOccupancy(room, errors, `roomOccupancies[${index}].`));
    if (validRooms.every(Boolean)) {
      cleanedRooms = validRooms as Occupancy[];
      const sumAdults = cleanedRooms.reduce((sum: number, room: Occupancy) => sum + room.adults, 0);
      const sumChildren = cleanedRooms.reduce((sum: number, room: Occupancy) => sum + room.children, 0);
      const ages = cleanedRooms.flatMap((room: Occupancy) => room.childAges).sort((a: number, b: number) => a - b);
      if (sumAdults !== adults) errors["roomOccupancies.adults"] = "MUST_MATCH_TOTAL_ADULTS";
      if (sumChildren !== children) errors["roomOccupancies.children"] = "MUST_MATCH_TOTAL_CHILDREN";
      if (!Array.isArray(childAges) || ages.join(",") !== [...childAges].sort((a, b) => a - b).join(","))
        errors["roomOccupancies.childAges"] = "MUST_MATCH_TOTAL_CHILD_AGES";
    }
  }
  return Object.keys(errors).length ? null : { checkIn, checkOut, rooms, adults, children, childAges, roomOccupancies: cleanedRooms };
}

export interface Occupancy { adults: number; children: number; childAges: number[] }

/** Adults (>= 1), children (>= 0) and one age (0-17) per child. Error keys are prefixed, e.g. "guest.adults". */
export function validateOccupancy(src: any, errors: FieldErrors, prefix = ""): Occupancy | null {
  const { adults, children, childAges } = src || {};
  const before = Object.keys(errors).length;
  if (!isInt(adults, 1, MAX_ROOMS * MAX_PER_ROOM)) errors[prefix + "adults"] = "INTEGER_AT_LEAST_1";
  if (!isInt(children, 0, MAX_ROOMS * MAX_PER_ROOM)) errors[prefix + "children"] = "INTEGER_AT_LEAST_0";
  if (!Array.isArray(childAges) || !childAges.every(a => isInt(a, 0, 17))) errors[prefix + "childAges"] = "ARRAY_OF_AGES_0_TO_17";
  else if (isInt(children, 0, MAX_ROOMS * MAX_PER_ROOM) && childAges.length !== children) errors[prefix + "childAges"] = "LENGTH_MUST_EQUAL_CHILDREN";
  return Object.keys(errors).length > before ? null : { adults, children, childAges };
}

export interface GuestDetails {
  firstName: string; lastName: string; email: string; phone: string; nationality: string; operationNote: string;
}

/** All nine guest fields are mandatory: name, surname, adults, children, child ages (in validateStay), e-mail, phone, nationality, operation note. */
export function validateGuest(body: any, errors: FieldErrors): GuestDetails | null {
  const g = body?.guest || {};
  if (!text(g.firstName, 100)) errors["guest.firstName"] = "REQUIRED";
  if (!text(g.lastName, 100)) errors["guest.lastName"] = "REQUIRED";
  if (typeof g.email !== "string" || g.email.length > 254 || !EMAIL_RE.test(g.email.trim())) errors["guest.email"] = "REQUIRED_VALID_EMAIL";
  if (typeof g.phone !== "string" || !PHONE_RE.test(g.phone.trim())) errors["guest.phone"] = "REQUIRED_VALID_PHONE";
  if (typeof g.nationality !== "string" || !isCountryCode(g.nationality.trim().toUpperCase())) errors["guest.nationality"] = "REQUIRED_ISO_3166_ALPHA2";
  if (!text(body?.operationNote, 2000)) errors.operationNote = "REQUIRED";
  if (Object.keys(errors).length) return null;
  return {
    firstName: g.firstName.trim(), lastName: g.lastName.trim(), email: g.email.trim().toLowerCase(),
    phone: g.phone.trim(), nationality: g.nationality.trim().toUpperCase(), operationNote: body.operationNote.trim()
  };
}

/** Passport nationality of every guest (ISO 3166-1 alpha-2), one entry per family, regardless of adults + children.
 *  Returns null and sets errors when invalid; `missing` is true when the field is absent or empty. */
export function validateNationalities(value: unknown, _guests: number, errors: FieldErrors): { nationalities: string[] | null; missing: boolean } {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) return { nationalities: null, missing: true };
  // One nationality represents the entire family, regardless of guest or room count.
  if (!Array.isArray(value) || value.length !== 1) {
    errors.nationalities = "ONE_NATIONALITY_PER_FAMILY";
    return { nationalities: null, missing: false };
  }
  const code = typeof value[0] === "string" ? value[0].trim().toUpperCase() : "";
  if (!isCountryCode(code)) {
    errors.nationalities = "ISO_3166_ALPHA2_REQUIRED";
    return { nationalities: null, missing: false };
  }
  return { nationalities: [code], missing: false };
}

export interface OtherGuest { firstName: string; lastName: string; type: "adult" | "child"; age: number | null; nationality: string }

/** All guests except the lead guest: (adults - 1) adults and one child per age in childAges, each with a name
 *  and an optional passport nationality (not used for pricing eligibility). */
export function validateOtherGuests(value: unknown, occupancy: Occupancy, errors: FieldErrors): OtherGuest[] | null {
  const expected = occupancy.adults - 1 + occupancy.children;
  if (!Array.isArray(value)) {
    if (expected === 0 && value === undefined) return [];
    errors.otherGuests = "REQUIRED_ARRAY"; return null;
  }
  if (value.length !== expected) { errors.otherGuests = `EXPECTED_${expected}_GUESTS`; return null; }
  const out: OtherGuest[] = [];
  value.forEach((g: any, i: number) => {
    const p = `otherGuests[${i}].`;
    if (!text(g?.firstName, 100)) errors[p + "firstName"] = "REQUIRED";
    if (!text(g?.lastName, 100)) errors[p + "lastName"] = "REQUIRED";
    if (g?.type !== "adult" && g?.type !== "child") errors[p + "type"] = "ADULT_OR_CHILD";
    if (g?.type === "child" && !isInt(g?.age, 0, 17)) errors[p + "age"] = "AGE_0_TO_17";
    if (g?.type === "adult" && g?.age !== undefined && g?.age !== null) errors[p + "age"] = "ONLY_FOR_CHILDREN";
    const nat = typeof g?.nationality === "string" ? g.nationality.trim().toUpperCase() : "";
    if (nat && !isCountryCode(nat)) errors[p + "nationality"] = "ISO_3166_ALPHA2_REQUIRED";
    out.push({ firstName: String(g?.firstName ?? "").trim(), lastName: String(g?.lastName ?? "").trim(), type: g?.type,
               age: g?.type === "child" ? g.age : null, nationality: nat });
  });
  if (Object.keys(errors).some(k => k.startsWith("otherGuests"))) return null;
  const adults = out.filter(g => g.type === "adult").length;
  const ages = out.filter(g => g.type === "child").map(g => g.age as number).sort((a, b) => a - b).join(",");
  if (adults !== occupancy.adults - 1 || ages !== [...occupancy.childAges].sort((a, b) => a - b).join(",")) {
    errors.otherGuests = "MUST_MATCH_ADULTS_AND_CHILD_AGES"; return null;
  }
  return out;
}


export const TRANSFER_CANCELLATION_TYPES = ["no_show", "cancellable", "partially_cancellable"] as const;
export type TransferCancellationType = (typeof TRANSFER_CANCELLATION_TYPES)[number];

const TRANSFER_POLICY_KEYS = ["freeUntilDays", "penaltyType", "penaltyValue"] as const;

/** S1-202 c-f: a transfer cancellation policy must be read by the cancel SQL. no_show may be empty;
 *  cancellable and partially_cancellable need freeUntilDays >= 0, penaltyType in {percent,nights}
 *  and penaltyValue > 0 (percent capped at 100). Any other key is a field error, so a typo can
 *  never silently mean "free cancel". Returns the normalised policy, or null with errors filled. */
export function validateTransferCancellationPolicy(
  cancellationType: unknown, policy: unknown, errors: FieldErrors = {}): Record<string, unknown> | null {
  const given = policy === undefined || policy === null ? {} : policy;
  if (typeof given !== "object" || Array.isArray(given)) { errors.cancellationPolicy = "REQUIRED_OBJECT"; return null; }
  const p = given as Record<string, unknown>;
  const key = (field: string) => "cancellationPolicy." + field;
  const has = (field: string) => Object.prototype.hasOwnProperty.call(p, field);
  const before = Object.keys(errors).length;
  for (const field of Object.keys(p))
    if (!(TRANSFER_POLICY_KEYS as readonly string[]).includes(field)) errors[key(field)] = "UNKNOWN_KEY";

  const needsPenalty = cancellationType === "cancellable" || cancellationType === "partially_cancellable";
  if (needsPenalty || has("freeUntilDays")) {
    if (!Number.isInteger(p.freeUntilDays) || (p.freeUntilDays as number) < 0) errors[key("freeUntilDays")] = "INTEGER_AT_LEAST_0";
  }
  if (needsPenalty || has("penaltyType")) {
    if (p.penaltyType !== "percent" && p.penaltyType !== "nights") errors[key("penaltyType")] = "NIGHTS_OR_PERCENT";
  }
  if (needsPenalty || has("penaltyValue")) {
    const value = p.penaltyValue;
    const valid = typeof value === "number" && Number.isFinite(value) && value > 0
      && !(p.penaltyType === "percent" && value > 100);
    if (!valid) errors[key("penaltyValue")] = p.penaltyType === "percent" ? "NUMBER_1_TO_100" : "NUMBER_ABOVE_0";
  }
  return Object.keys(errors).length === before ? { ...p } : null;
}

export interface TransferProductInput {
  from: string; to: string; vehicleType: string; capacity: number; priceMinor: number;
  priceBasis: "per_vehicle"; validFrom: string; validTo: string;
}

export interface TransferContractInput {
  code: string; name: string; currency: string; cancellationType: TransferCancellationType;
  cancellationPolicy: Record<string, unknown>; validFrom: string | null; validTo: string | null;
  products: TransferProductInput[];
}

/** S1-200 a-f: pure validator for transfer contract form entry. Returns null and fills errors
 *  on invalid input, so a route can answer 400 before any INSERT. `availableCurrencies` is the
 *  list of active currency codes; an empty list skips the cross-check. */
export function validateTransferContract(
  body: any, errors: FieldErrors = {}, availableCurrencies: readonly string[] = []): TransferContractInput | null {

  const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const dateError = (value: unknown, field: string) => {
    if (value === undefined || value === null) return null;
    if (!isCalendarDate(value)) { errors[field] = "REQUIRED_VALID_DATE"; return null; }
    return value;
  };
  const requiredDate = (value: unknown, field: string) => {
    if (!isCalendarDate(value)) { errors[field] = "REQUIRED_VALID_DATE"; return null; }
    return value;
  };

  if (!text(body?.code, 40)) errors.code = "REQUIRED";
  else if (!/^[A-Z0-9_-]{1,40}$/.test(body.code)) errors.code = "A_Z_0_9_DASH_UNDERSCORE";
  if (!text(body?.name, 200)) errors.name = "REQUIRED";

  let currency = "";
  if (typeof body?.currency !== "string" || !body.currency.trim()) errors.currency = "REQUIRED";
  else {
    currency = body.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) errors.currency = "UNKNOWN_CURRENCY";
    else if (availableCurrencies.length && !availableCurrencies.includes(currency)) errors.currency = "UNKNOWN_CURRENCY";
  }

  const cancellationType = body?.cancellationType;
  if (!(TRANSFER_CANCELLATION_TYPES as readonly unknown[]).includes(cancellationType))
    errors.cancellationType = "NO_SHOW_OR_CANCELLABLE_OR_PARTIALLY_CANCELLABLE";

  const validFrom = dateError(body?.validFrom, "validFrom");
  const validTo = dateError(body?.validTo, "validTo");
  if (validFrom && validTo && validTo < validFrom) errors.validTo = "MUST_NOT_BE_BEFORE_VALID_FROM";

  const policy = validateTransferCancellationPolicy(cancellationType, body?.cancellationPolicy, errors) ?? {};

  const products: TransferProductInput[] = [];
  const rawProducts = body?.products;
  if (!Array.isArray(rawProducts) || rawProducts.length === 0) errors.products = "AT_LEAST_ONE_PRODUCT";
  else rawProducts.forEach((p: any, i: number) => {
    const at = (field: string) => `products[${i}].${field}`;
    const from = typeof p?.from === "string" ? p.from.trim() : "";
    const to = typeof p?.to === "string" ? p.to.trim() : "";
    const vehicleType = typeof p?.vehicleType === "string" ? p.vehicleType.trim() : "";
    if (!from) errors[at("from")] = "REQUIRED";
    if (!to) errors[at("to")] = "REQUIRED";
    if (!vehicleType) errors[at("vehicleType")] = "REQUIRED";
    if (!isInt(p?.capacity, 1, 100)) errors[at("capacity")] = "INTEGER_1_TO_100";
    if (!isInt(p?.priceMinor, 0, Number.MAX_SAFE_INTEGER)) errors[at("priceMinor")] = "INTEGER_AT_LEAST_0";
    const pFrom = requiredDate(p?.validFrom, at("validFrom"));
    const pTo = requiredDate(p?.validTo, at("validTo"));
    if (pFrom && pTo && pTo < pFrom) errors[at("validTo")] = "MUST_NOT_BE_BEFORE_VALID_FROM";
    if (pFrom && pTo) products.push({ from, to, vehicleType, capacity: p.capacity, priceMinor: p.priceMinor,
      priceBasis: "per_vehicle", validFrom: pFrom, validTo: pTo });
  });

  if (Object.keys(errors).length) return null;
  return {
    code: body.code.trim(), name: body.name.trim(), currency,
    cancellationType: cancellationType as TransferCancellationType,
    cancellationPolicy: policy,
    validFrom: (validFrom as string | null) ?? null, validTo: (validTo as string | null) ?? null,
    products
  };
}

export interface RatePlanTerms {
  cancellationPolicy: {
    freeUntilDays: number;
    penaltyType: "nights" | "percent";
    penaltyValue: number;
    noShowPenaltyType: "nights" | "percent";
    noShowPenaltyValue: number;
  };
  paymentTerms: { dueDaysBeforeCheckIn: number };
}

/** Shared validation for rate-plan writes and legacy publication eligibility. */
export function validateRatePlanTerms(cancellationPolicy: unknown, paymentTerms: unknown, errors: FieldErrors = {}): boolean {
  const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  if (!obj(cancellationPolicy)) {
    errors.cancellationPolicy = "REQUIRED_OBJECT";
  } else {
    if (!int(cancellationPolicy.freeUntilDays, 0, 365)) errors["cancellationPolicy.freeUntilDays"] = "INTEGER_0_TO_365";
    for (const prefix of ["penalty", "noShowPenalty"] as const) {
      const type = cancellationPolicy[prefix + "Type"];
      const value = cancellationPolicy[prefix + "Value"];
      if (type !== "nights" && type !== "percent") errors["cancellationPolicy." + prefix + "Type"] = "NIGHTS_OR_PERCENT";
      if (!int(value, 1, type === "nights" ? 30 : 100)) errors["cancellationPolicy." + prefix + "Value"] = type === "nights" ? "INTEGER_1_TO_30" : "INTEGER_1_TO_100";
    }
  }
  if (!obj(paymentTerms)) errors.paymentTerms = "REQUIRED_OBJECT";
  else if (!int(paymentTerms.dueDaysBeforeCheckIn, 0, 365)) errors["paymentTerms.dueDaysBeforeCheckIn"] = "INTEGER_0_TO_365";
  return Object.keys(errors).length === 0;
}
