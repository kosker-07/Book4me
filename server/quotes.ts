// Confidential authenticated quote tokens (version 4). Search does not reserve inventory.
// AES-256-GCM hides contract, rate-plan, agency and rule identifiers from buyers.
// A token names its signing key id, so keys rotate without invalidating quotes already in flight:
// the keyring keeps old keys for verification and QUOTE_SIGNING_KID picks the signing key.
// When QUOTE_SIGNING_KEYS is unset the key still derives from SESSION_SECRET, so staging keeps working.
// Booking still revalidates every quote.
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
  exp: number; // unix seconds — price validity, not an inventory hold
}

/** `q3` tokens carry no key id; `q4` tokens carry one. Both stay verifiable during a rotation. */
export interface QuoteKeyring {
  readonly keys: ReadonlyMap<string, Buffer>;
  readonly activeKid: string;
  /** SESSION_SECRET used to verify q3 tokens issued before the keyring existed. */
  readonly legacySecret: string | null;
}

const LEGACY_PREFIX = "q3";
const TOKEN_PREFIX = "q4";
const SESSION_KID = "session";
const KID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

const aesKey = (bytes: Buffer) => createHash("sha256").update("bed4book-quote-key:" + bytes.toString("base64")).digest();
const legacyKey = (secret: string) => createHash("sha256").update("bed4book-quote-enc:" + secret).digest();

/**
 * Builds the keyring from the environment. Throws on a malformed configuration so a bad deploy fails at
 * startup instead of rejecting every quote at request time.
 */
export function quoteKeys(env: Record<string, string | undefined>): QuoteKeyring {
  const raw = env.QUOTE_SIGNING_KEYS?.trim();
  const kid = env.QUOTE_SIGNING_KID?.trim();
  const secret = env.SESSION_SECRET;
  const legacySecret = secret && secret.length >= 32 ? secret : null;

  if (!raw) {
    if (!legacySecret) throw new Error("SESSION_SECRET (32+ chars) is required when QUOTE_SIGNING_KEYS is unset.");
    return { keys: new Map([[SESSION_KID, legacyKey(legacySecret)]]), activeKid: SESSION_KID, legacySecret };
  }

  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("QUOTE_SIGNING_KEYS must be a JSON object of {kid: base64 key}."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("QUOTE_SIGNING_KEYS must be a JSON object of {kid: base64 key}.");

  const keys = new Map<string, Buffer>();
  for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!KID_PATTERN.test(name)) throw new Error(`QUOTE_SIGNING_KEYS has an invalid key id "${name}"; use 1-32 of A-Z a-z 0-9 _ -.`);
    if (typeof value !== "string") throw new Error(`QUOTE_SIGNING_KEYS["${name}"] must be a base64-encoded key.`);
    const bytes = Buffer.from(value, "base64");
    if (bytes.length < 32) throw new Error(`QUOTE_SIGNING_KEYS["${name}"] is too short; use a base64 key of at least 32 bytes.`);
    keys.set(name, aesKey(bytes));
  }
  if (!kid) throw new Error("QUOTE_SIGNING_KID is required when QUOTE_SIGNING_KEYS is set.");
  if (!keys.has(kid)) throw new Error(`QUOTE_SIGNING_KID "${kid}" is not present in QUOTE_SIGNING_KEYS.`);
  return { keys, activeKid: kid, legacySecret };
}

const seal = (payload: QuotePayload, key: Buffer, kid: string | null): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const body = `${iv.toString("base64url")}.${encrypted.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}`;
  return kid ? `${TOKEN_PREFIX}.${kid}.${body}` : `${LEGACY_PREFIX}.${body}`;
};

/**
 * The process-wide keyring from QUOTE_SIGNING_KEYS/QUOTE_SIGNING_KID, or SESSION_SECRET when unset.
 * Built once so a misconfiguration fails at first use, not on every request.
 */
let configured: QuoteKeyring | undefined;
export function configuredQuoteKeys(): QuoteKeyring {
  return (configured ??= quoteKeys(process.env));
}

/**
 * Signs a quote. Pass a string secret for the legacy q3 format, or a keyring for q4 tokens that name
 * their key id. `supplierValidUntil` (unix seconds) shortens the TTL; it never extends past QUOTE_TTL_SECONDS.
 */
export function signQuote(p: Omit<QuotePayload, "v" | "exp">, key: string | QuoteKeyring, now = Date.now(), supplierValidUntil?: number): string {
  const nowSec = Math.floor(now / 1000);
  const ttl = Number.isFinite(supplierValidUntil)
    ? Math.min(QUOTE_TTL_SECONDS, Math.floor(supplierValidUntil as number) - nowSec)
    : QUOTE_TTL_SECONDS;
  const payload: QuotePayload = { v: 2, ...p, exp: nowSec + Math.max(0, ttl) };
  if (typeof key === "string") return seal(payload, legacyKey(key), null);
  const material = key.keys.get(key.activeKid);
  if (!material) throw new Error(`QUOTE_SIGNING_KID "${key.activeKid}" is not present in QUOTE_SIGNING_KEYS.`);
  return seal(payload, material, key.activeKid);
}

export type QuoteCheck = { ok: true; quote: QuotePayload } | { ok: false; error: "INVALID_QUOTE" | "QUOTE_EXPIRED" };

const INVALID: QuoteCheck = { ok: false, error: "INVALID_QUOTE" };

export function verifyQuote(token: unknown, key: string | QuoteKeyring, now = Date.now()): QuoteCheck {
  if (typeof token !== "string") return INVALID;
  const parts = token.split(".");

  let material: Buffer | undefined;
  let ivPart: string | undefined, ciphertextPart: string | undefined, tagPart: string | undefined;
  if (parts[0] === TOKEN_PREFIX && parts.length === 5) {
    // An unknown key id is an invalid quote. Never fall back to the active key: that would hide a
    // misconfigured rotation behind forged tokens.
    material = typeof key === "string" ? undefined : key.keys.get(parts[1] as string);
    [, , ivPart, ciphertextPart, tagPart] = parts;
  } else if (parts[0] === LEGACY_PREFIX && parts.length === 4) {
    const secret = typeof key === "string" ? key : key.legacySecret;
    material = secret ? legacyKey(secret) : undefined;
    [, ivPart, ciphertextPart, tagPart] = parts;
  } else return INVALID;

  if (!material || !ivPart || !ciphertextPart || !tagPart) return INVALID;
  if (!/^[A-Za-z0-9_-]+$/.test(ivPart + ciphertextPart + tagPart)) return INVALID;

  let q: QuotePayload;
  try {
    const iv = Buffer.from(ivPart, "base64url");
    const ciphertext = Buffer.from(ciphertextPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return INVALID;
    const decipher = createDecipheriv("aes-256-gcm", material, iv);
    decipher.setAuthTag(tag);
    q = JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8"));
  } catch { return INVALID; }
  if (q?.v !== 2 || !Number.isFinite(q.exp) || !Array.isArray(q.nationalities) || !Array.isArray(q.roomOccupancies) || q.roomOccupancies.length !== q.rooms) return INVALID;
  if (q.exp <= Math.floor(now / 1000)) return { ok: false, error: "QUOTE_EXPIRED" };
  return { ok: true, quote: q };
}
