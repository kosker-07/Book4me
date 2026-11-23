// Hotelbeds TEST-environment client (S4.14 spike). Operator-only: nothing here is sold to agencies.
// Every request is signed (Api-key + X-Signature), carries a per-operation timeout, and is never retried:
// a retry after a booking POST could duplicate a reservation.
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";

export const HOTELBEDS_TEST_BASE_URL = "https://api.test.hotelbeds.com";
const PRODUCTION_HOST = "api.hotelbeds.com";

export type HotelbedsErrorCode = "REQUEST" | "UNAVAILABLE" | "UNKNOWN";
export type BookingStatus = "CONFIRMED" | "CANCELLED" | "ON_REQUEST" | "FAILED" | "SUPPLIER_UNKNOWN";
export type RateType = "BOOKABLE" | "RECHECK";

export class HotelbedsError extends Error {
  readonly code: HotelbedsErrorCode;
  readonly operation: string;
  readonly status: number | null;
  constructor(code: HotelbedsErrorCode, operation: string, message: string, status?: number) {
    super(`${operation}: ${message}`);
    this.name = "HotelbedsError";
    this.code = code;
    this.operation = operation;
    this.status = status ?? null;
  }
}

/** S4-024: sha256 hex of apiKey + secret + unix seconds. */
export const hotelbedsSignature = (apiKey: string, secret: string, unixSeconds: number): string =>
  createHash("sha256").update(`${apiKey}${secret}${unixSeconds}`).digest("hex");

const paxList = (adults: number, childAges: number[]) => [
  ...Array.from({ length: adults }, () => ({ type: "AD" })),
  ...childAges.map((age) => ({ type: "CH", age })),
];

/**
 * S4-016: APItude wants one occupancy per room, each with its own pax list. A child must travel as
 * CH with an age, so an age-less child is refused here and the search skips the supplier.
 */
const availabilityOccupancies = (input: AvailabilityInput) => {
  const rooms = input.occupancies?.length
    ? input.occupancies.map((entry) => ({ ...entry, rooms: 1 }))
    : [{ adults: input.adults, children: input.children ?? 0, childAges: input.childAges ?? [], rooms: input.rooms ?? 1 }];
  return rooms.map((entry) => {
    const childAges = entry.childAges ?? [];
    if ((entry.children ?? childAges.length) !== childAges.length) {
      throw new HotelbedsError("REQUEST", "availability", "a child occupancy needs one age per child");
    }
    return { rooms: entry.rooms, adults: entry.adults, children: childAges.length, paxes: paxList(entry.adults, childAges) };
  });
};

/** `type`/`age` are sent as the APItude pax type: children must travel as CH with their age. */
export interface Guest { name: string; surname: string; type?: "AD" | "CH"; age?: number }
export interface BookInput {
  rateKey: string;
  rateType: RateType;
  clientReference: string;
  holder: Guest;
  guests: Guest[];
  remark?: string;
}
export interface BookingOutcome {
  state: BookingStatus;
  reference: string | null;
  clientReference: string;
}
export interface Rate {
  rateKey: string;
  rateType?: string;
  net?: string;
  rateClass?: string;
  [key: string]: unknown;
}
export interface OccupancyInput {
  adults: number;
  children?: number;
  childAges?: number[];
}
export interface AvailabilityInput {
  checkIn: string;
  checkOut: string;
  adults: number;
  rooms?: number;
  children?: number;
  childAges?: number[];
  /** One entry per room; replaces adults/children/childAges when the stay has more than one room. */
  occupancies?: OccupancyInput[];
  hotelCodes?: string[];
  destinationCode?: string;
}
export type CallOutcome = "ok" | "error" | "timeout";
export interface CallLog {
  supplier: string;
  operation: string;
  method: string;
  path: string;
  status: number | null;
  durationMs: number;
  outcome: CallOutcome;
}
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type CallSink = (entry: CallLog) => void | Promise<void>;

// S4-010b: the process-wide sink that server/app.ts installs at startup, so a client built without an
// explicit onCall still writes the supplier call log.
let defaultCallSink: CallSink | null = null;
export const setDefaultSupplierCallSink = (sink: CallSink | null): void => { defaultCallSink = sink; };

/** The call log must never break a supplier call: a failing sink is swallowed here. */
const emitCall = (sink: CallSink | null | undefined, entry: CallLog) => {
  if (!sink) return;
  try {
    const result = sink(entry);
    if (result && typeof (result as Promise<void>).catch === "function") (result as Promise<void>).catch(() => {});
  } catch {
    // Fire-and-forget, by design.
  }
};

export interface ClientOptions {
  apiKey: string;
  secret: string;
  fetch?: FetchLike;
  now?: () => number;
  baseUrl?: string;
  onCall?: CallSink;
}

// S4-024: search 3 s, CheckRate 10 s, booking 60 s, cancel 30 s.
const TIMEOUT_MS = {
  status: 10_000,
  availability: 3_000,
  checkRate: 10_000,
  book: 60_000,
  lookup: 10_000,
  cancel: 30_000,
} as const;

const API_ROOT = "/hotel-api/1.0";

const mapStatus = (value: unknown): BookingStatus => {
  switch (String(value ?? "").toUpperCase()) {
    case "CONFIRMED": return "CONFIRMED";
    case "CANCELLED": return "CANCELLED";
    default: return "ON_REQUEST";
  }
};

const timedOut = (err: unknown): boolean => {
  const name = (err as { name?: string } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
};

const transportFailure = (err: unknown): HotelbedsError =>
  new HotelbedsError("UNKNOWN", "transport", timedOut(err) ? "request timed out" : "network failure");

export function createHotelbedsClient(options: ClientOptions) {
  const baseUrl = (options.baseUrl ?? HOTELBEDS_TEST_BASE_URL).replace(/\/+$/, "");
  if (baseUrl.includes(PRODUCTION_HOST)) throw new Error("Hotelbeds client: the production URL is not allowed, use the test environment");
  const fetchImpl: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;

  async function readJson(res: Response): Promise<Record<string, any>> {
    // Node's fetch already decompresses a gzip body but keeps the header, so sniff the magic bytes.
    const bytes = Buffer.from(await res.arrayBuffer());
    const body = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes;
    return JSON.parse(body.toString("utf8"));
  }

  async function request(operation: string, method: string, path: string, body: unknown, timeoutMs: number): Promise<Record<string, any>> {
    const seconds = Math.floor(now() / 1000);
    const headers: Record<string, string> = {
      "Api-key": options.apiKey,
      "X-Signature": hotelbedsSignature(options.apiKey, options.secret, seconds),
      "Accept": "application/json",
      "Accept-Encoding": "gzip",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const startedAt = Date.now();
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      // S4-019: a transport timeout reaches the call log as its own outcome, so the report can count it.
      emitCall(options.onCall ?? defaultCallSink, {
        supplier: "hotelbeds", operation, method, path, status: null,
        durationMs: Date.now() - startedAt, outcome: timedOut(err) ? "timeout" : "error",
      });
      const failure = transportFailure(err);
      throw new HotelbedsError(failure.code, operation, failure.message);
    }
    emitCall(options.onCall ?? defaultCallSink, {
      supplier: "hotelbeds", operation, method, path, status: res.status,
      durationMs: Date.now() - startedAt, outcome: res.ok ? "ok" : "error",
    });
    if (!res.ok) {
      // 400-class: our request was rejected. 500-class: supplier is down. Neither is retried.
      const code: HotelbedsErrorCode = res.status >= 500 ? "UNAVAILABLE" : "REQUEST";
      throw new HotelbedsError(code, operation, `HTTP ${res.status}`, res.status);
    }
    try {
      return await readJson(res);
    } catch {
      throw new HotelbedsError("UNKNOWN", operation, "unreadable response body", res.status);
    }
  }

  async function checkRate(rateKey: string): Promise<Rate> {
    // S4-027: the rateKey is sent byte-identical, never re-encoded.
    const data = await request("checkRate", "POST", `${API_ROOT}/checkrates`, { rooms: [{ rates: [{ rateKey }] }] }, TIMEOUT_MS.checkRate);
    const rates: Rate[] = (data.hotel?.rooms ?? []).flatMap((room: any) => room?.rates ?? []);
    const match = rates.find((rate) => rate.rateKey === rateKey) ?? null;
    if (!match) throw new HotelbedsError("REQUEST", "checkRate", "supplier returned no rate for the requested rateKey");
    return match;
  }

  async function book(input: BookInput): Promise<BookingOutcome> {
    // S4-026: CheckRate only for RECHECK, booking only after a 200 CheckRate.
    if (input.rateType === "RECHECK") {
      const checked = await checkRate(input.rateKey);
      if (String(checked.rateType ?? "").toUpperCase() !== "BOOKABLE") {
        throw new HotelbedsError("REQUEST", "book", "rate is no longer bookable after CheckRate");
      }
    }
    const body = {
      holder: input.holder,
      rooms: [{ rateKey: input.rateKey, paxes: input.guests.map((guest) => ({ roomId: 1, type: "AD", ...guest })) }],
      clientReference: input.clientReference,
      ...(input.remark ? { remark: input.remark } : {}),
    };
    try {
      const data = await request("book", "POST", `${API_ROOT}/bookings`, body, TIMEOUT_MS.book);
      const booking = data.booking ?? {};
      return { state: mapStatus(booking.status), reference: booking.reference ?? null, clientReference: input.clientReference };
    } catch (err) {
      // S4-028: a timed-out booking may exist at the supplier. Report it as unknown, never resend.
      if (err instanceof HotelbedsError && err.code === "UNKNOWN") {
        return { state: "SUPPLIER_UNKNOWN", reference: null, clientReference: input.clientReference };
      }
      throw err;
    }
  }

  async function findByClientReference(clientReference: string): Promise<BookingOutcome> {
    try {
      const data = await request("findByClientReference", "GET", `${API_ROOT}/bookings?clientReference=${encodeURIComponent(clientReference)}`, undefined, TIMEOUT_MS.lookup);
      const booking = data.booking ?? data.bookings?.bookings?.[0] ?? null;
      if (!booking) return { state: "FAILED", reference: null, clientReference };
      return { state: mapStatus(booking.status), reference: booking.reference ?? null, clientReference };
    } catch (err) {
      // S4-029: the supplier does not know this clientReference, so the booking never landed.
      if (err instanceof HotelbedsError && err.code === "REQUEST" && err.status === 404) {
        return { state: "FAILED", reference: null, clientReference };
      }
      throw err;
    }
  }

  return {
    signatureFor: (unixSeconds: number): string => hotelbedsSignature(options.apiKey, options.secret, unixSeconds),
    checkRate,
    book,
    findByClientReference,
    status: (): Promise<Record<string, any>> => request("status", "GET", `${API_ROOT}/status`, undefined, TIMEOUT_MS.status),
    availability: (input: AvailabilityInput): Promise<Record<string, any>> => {
      const body = {
        stay: { checkIn: input.checkIn, checkOut: input.checkOut },
        occupancies: availabilityOccupancies(input),
        ...(input.hotelCodes?.length ? { hotels: { hotel: input.hotelCodes } } : {}),
        ...(input.destinationCode ? { destination: { code: input.destinationCode } } : {}),
      };
      return request("availability", "POST", `${API_ROOT}/hotels`, body, TIMEOUT_MS.availability);
    },
    bookingDetail: async (reference: string): Promise<Record<string, any>> => {
      const data = await request("bookingDetail", "GET", `${API_ROOT}/bookings/${encodeURIComponent(reference)}`, undefined, TIMEOUT_MS.lookup);
      return data.booking ?? {};
    },
    cancel: async (reference: string): Promise<BookingOutcome> => {
      const data = await request("cancel", "DELETE", `${API_ROOT}/bookings/${encodeURIComponent(reference)}?cancellationFlag=CANCELLATION`, undefined, TIMEOUT_MS.cancel);
      const booking = data.booking ?? {};
      return { state: mapStatus(booking.status), reference: booking.reference ?? reference, clientReference: booking.clientReference ?? "" };
    },
  };
}

export type HotelbedsClient = ReturnType<typeof createHotelbedsClient>;
