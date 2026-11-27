// Confidential authenticated quote tokens (version 3). Search does not reserve inventory.
// AES-256-GCM hides contract, rate-plan, agency and rule identifiers from buyers.
// Old q1/q2 tokens are intentionally invalidated; booking still revalidates every quote.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const QUOTE_TTL_SECONDS = 30 * 60;

export interface QuotePayload {
  v: 2;
  agencyId: string;
  ratePlanId: string;
  contractId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children: number;
  childAges: number[];
  roomOccupancies: { adults: number; children: number; childAges: number[] }[];
  /** Nationality of every guest, sorted. */
  nationalities: string[];
  /** Matched rule id per nationality (null = general market), same order as `nationalities`. */
  ruleIds: (string | null)[];
  /** S1 SPO: the special offer that priced this quote; absent when none applied. */
  specialOfferId?: string;
  /** Total in the contract currency, minor units. */
  totalMinor: number;
  currency: string;
  minorUnits: number;
  /** fx_rate_history id used for the contract currency (null for EUR). */
  fxRateId: number | null;
  paymentCurrency: string;
  paymentMinorUnits: number;
  paymentAmountMinor: number;
  /** fx_rate_history id used for the payment currency (null for EUR). */
  paymentFxRateId: number | null;
  /** S4-016: supplier TEST inventory quotes carry the raw rateKey verbatim (S4-027) and their codes. */
  source?: "supplier";
  rateKey?: string;
  supplierHotelCode?: string;
  supplierRoomCode?: string;
  /** Names, board, rate type and net are copied into the TEST booking row (#290 step 3). */
  supplierHotelName?: string;
  supplierRoomName?: string;
  supplierBoard?: string;
  supplierRateType?: "RECHECK" | "BOOKABLE";
  supplierNet?: number;
  supplierCancellationPolicy?: unknown[];
  /** LOG1a lookup: query_log row of the search that produced this quote. */
  searchId?: string;
  /** TOUR-1 (§2): a tour offer is signed with the same token, so the price cannot be edited by the client. */
  kind?: "tour";
  tour?: TourQuoteFacts;
  exp: number; // unix seconds — price validity, not an inventory hold
}

/** Everything a tour booking revalidates before it writes. Amounts are minor units in `currency`. */
export interface TourQuoteFacts {
  tourId: string;
  departureId: string;
  date: string;
  adults: number;
  children: number;
  childAges: number[];
  infants: number;
  language: string | null;
  pickupHotelId: string | null;
  pickupRegion: string | null;
  netMinor: number;
  platformMarginPercent: string;
  buyerMarkupPercent: string;
}

const encryptionKey = (secret: string) => createHash("sha256").update("bed4book-quote-enc:" + secret).digest();

/** Seals any JSON payload into the q3 envelope. Shared by hotel quotes and transfer quotes so both use
 *  one crypto path; each caller owns its payload type and its own validation after opening. */
export function sealQuotePayload(payload: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return `q3.${iv.toString("base64url")}.${encrypted.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;
}

/** Opens a q3 envelope. Returns null for any malformed or unauthentic token. */
export function openQuotePayload(token: unknown, secret: string): unknown | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "q3") return null;
  const [, ivPart, ciphertextPart, tagPart] = parts;
  if (!ivPart || !ciphertextPart || !tagPart || !/^[A-Za-z0-9_-]+$/.test(ivPart + ciphertextPart + tagPart)) return null;
  try {
    const iv = Buffer.from(ivPart, "base64url");
    const ciphertext = Buffer.from(ciphertextPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return null;
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), iv);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8"));
  } catch { return null; }
}

export function signQuote(p: Omit<QuotePayload, "v" | "exp">, secret: string, now = Date.now()): string {
  const payload: QuotePayload = { v: 2, ...p, exp: Math.floor(now / 1000) + QUOTE_TTL_SECONDS };
  return sealQuotePayload(payload, secret);
}

export type QuoteCheck = { ok: true; quote: QuotePayload } | { ok: false; error: "INVALID_QUOTE" | "QUOTE_EXPIRED" };

export function verifyQuote(token: unknown, secret: string, now = Date.now()): QuoteCheck {
  const q = openQuotePayload(token, secret) as QuotePayload | null;
  if (!q) return { ok: false, error: "INVALID_QUOTE" };
  if (q?.v !== 2 || !Number.isFinite(q.exp) || !Array.isArray(q.nationalities) || !Array.isArray(q.roomOccupancies) || q.roomOccupancies.length !== q.rooms) return { ok: false, error: "INVALID_QUOTE" };
  if (q.exp <= Math.floor(now / 1000)) return { ok: false, error: "QUOTE_EXPIRED" };
  return { ok: true, quote: q };
}
