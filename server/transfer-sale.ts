// Transfer sale (S1.27 §1/§8, S1.23): pricing, signed quote and module gate for selling a transfer
// product to a buyer agency. A transfer sale reuses the booking ledger: the sale is a `bookings` row
// with kind = 'transfer', the transfer facts live in `transfer_bookings` (1:1 on bookings.id), and the
// price snapshot, status history, audit, proforma and voucher all key on the same bookings.id.
//
// Pricing follows the hotel chain exactly: contract net → platform margin → buyer markup. The margin
// comes from marketplace_distribution_rules through marketplace_applicable_margin() with hotel = NULL,
// so one allow rule per seller (optionally per buyer) covers transfers without a hotel link.
import { createHash } from "node:crypto";
import { formatMinor, parseMinor, priceMarketplaceChain } from "./pricing";
import { openQuotePayload, sealQuotePayload } from "./quotes";
import { httpError } from "./http";

export const TRANSFER_QUOTE_TTL_SECONDS = 30 * 60;

export interface TransferQuotePayload {
  v: 1;
  kind: "transfer";
  agencyId: string;
  sellerAgencyId: string;
  contractId: string;
  productId: string;
  date: string;
  adults: number;
  children: number;
  infants: number;
  netMinor: number;
  totalMinor: number;
  currency: string;
  minorUnits: number;
  platformMarginPercent: string;
  buyerMarkupPercent: string;
  cancellationType: string;
  cancellationPolicy: unknown;
  /** fx_rate_history id of the contract currency at quote time; null for EUR. Rechecked at sale. */
  fxRateId: number | null;
  exp: number;
}

export interface TransferQuoteInput extends Omit<TransferQuotePayload, "v" | "exp"> {}

export function signTransferQuote(input: TransferQuoteInput, secret: string, now = Date.now()): string {
  return sealQuotePayload({ v: 1, ...input, exp: Math.floor(now / 1000) + TRANSFER_QUOTE_TTL_SECONDS }, secret);
}

/** Opens a transfer quote. A token signed for a hotel sale (or any other payload) is rejected. */
export function openTransferQuote(token: unknown, secret: string, now = Date.now()): TransferQuotePayload {
  const q = openQuotePayload(token, secret) as TransferQuotePayload | null;
  if (!q || q.kind !== "transfer" || q.v !== 1 || typeof q.productId !== "string" || typeof q.contractId !== "string" || !Number.isFinite(q.exp))
    throw httpError(400, "INVALID_QUOTE");
  if (q.exp <= Math.floor(now / 1000)) throw httpError(409, "QUOTE_EXPIRED");
  return q;
}

export interface TransferPax { adults: number; children: number; infants: number }

export const transferPaxCount = (p: TransferPax) => p.adults + p.children + p.infants;

/** Net price of one transfer product for the given passenger count. */
export function transferNetMinor(priceMinor: number, priceBasis: string, pax: TransferPax): number {
  return priceBasis === "per_person" ? priceMinor * transferPaxCount(pax) : priceMinor;
}

export interface TransferPrice {
  netMinor: number;
  platformMarginMinor: number;
  buyerMarkupMinor: number;
  totalMinor: number;
}

/** Net → platform margin → buyer markup, in contract currency minor units. */
export function priceTransfer(netMinor: number, platformMarginPercent: string, buyerMarkupPercent: string, digits: number): TransferPrice {
  const chain = priceMarketplaceChain(netMinor, platformMarginPercent, buyerMarkupPercent, digits);
  return { netMinor: chain.netMinor, platformMarginMinor: chain.platformMarginMinor, buyerMarkupMinor: chain.buyerMarkupMinor, totalMinor: chain.saleMinor };
}

/** Fixed two-decimal text for API responses. */
export const transferAmount = (minor: number, digits: number) => formatMinor(minor, digits);

export const asMinor = (value: unknown): number => parseMinor(String(value ?? "0"), 2);

export interface TransferScope {
  agencyId: string;
  type: "master" | "sub";
  parentAgencyId: string | null;
  sellerAgencyId: string;
  marketplaceMarkupPercent: string;
}

interface ScopeRow {
  id: string; type: "master" | "sub"; parent_agency_id: string | null;
  contract_services: unknown; marketplace_markup_percent: string | number;
  seller_markup_percent: string | number;
  package_ok: boolean; toggle: boolean | null;
}

/** Buyer context for a transfer sale, or 403 when the buyer may not see transfer products.
 *  The seller is the buyer's own DMC (a sub-agency's parent) or the master agency itself.
 *  Fail-closed like server/permissions.ts: no package row is off, and the contract must name transfer. */
export async function transferScope(db: { query: (...a: any[]) => Promise<any> }, agencyId: string): Promise<TransferScope> {
  const row: ScopeRow | undefined = (await db.query(
    `SELECT a.id, a.type, a.parent_agency_id, a.contract_services, a.marketplace_markup_percent::text AS marketplace_markup_percent,
            coalesce((SELECT pm.enabled FROM package_modules pm
                       WHERE pm.package_id = a.package_id AND pm.module = 'transfer'), false) AS package_ok,
            coalesce((SELECT pa.marketplace_markup_percent FROM agencies pa WHERE pa.id = a.parent_agency_id),
                     a.marketplace_markup_percent)::text AS seller_markup_percent,
            (SELECT t.enabled FROM agency_module_toggles t WHERE t.agency_id = a.id AND t.module = 'transfer') AS toggle
       FROM agencies a WHERE a.id = $1 AND a.active`, [agencyId])).rows[0];
  if (!row) throw httpError(403, "AGENCY_CONTEXT_REQUIRED");
  const services = Array.isArray(row.contract_services) ? row.contract_services.map(String) : [];
  const toggleOff = row.toggle === false;
  if (!row.package_ok || toggleOff || !services.includes("transfer"))
    throw httpError(403, "TRANSFER_MODULE_REQUIRED");
  const sellerAgencyId = row.type === "sub" ? row.parent_agency_id : row.id;
  if (!sellerAgencyId) throw httpError(404, "TRANSFER_SELLER_NOT_FOUND");
  return {
    agencyId: row.id, type: row.type, parentAgencyId: row.parent_agency_id,
    sellerAgencyId, marketplaceMarkupPercent: String(row.seller_markup_percent ?? "0")
  };
}

/** Buyer markup applies only when the buyer differs from the selling DMC. */
export const buyerMarkupFor = (scope: TransferScope) => scope.agencyId === scope.sellerAgencyId ? "0" : scope.marketplaceMarkupPercent;

export interface TransferProduct {
  product_id: string; contract_id: string; contract_code: string; contract_name: string;
  from_point: string; to_point: string; vehicle_type: string; service_class: string;
  capacity: number; price_minor: string; price_basis: string; currency: string; minor_units: number;
  valid_from: string; valid_to: string; cancellation_type: string; cancellation_policy: unknown;
  platform_margin_percent: string;
}

/** Sellable products for one route and date from the buyer's own DMC. */
export const TRANSFER_PRODUCT_COLUMNS = `p.id AS product_id, c.id AS contract_id, c.code AS contract_code, c.name AS contract_name,
            p.from_point, p.to_point, p.vehicle_type, p.service_class, p.capacity, p.price_minor::text AS price_minor,
            p.price_basis, c.currency, cur.minor_units, p.valid_from::text AS valid_from, p.valid_to::text AS valid_to,
            c.cancellation_type, c.cancellation_policy,
            coalesce(marketplace_applicable_margin(c.owner_agency_id, $2::uuid, NULL), 0)::text AS platform_margin_percent`;

const TRANSFER_PRODUCT_FROM = `FROM transfer_products p
       JOIN transfer_contracts c ON c.id = p.transfer_contract_id AND c.status = 'active'
       JOIN currencies cur ON cur.code = c.currency AND cur.active`;

/** $1 = seller agency, $2 = buyer agency, $3 = travel date, $4 = minimum capacity. */
export const TRANSFER_OFFERS_SQL = `SELECT ${TRANSFER_PRODUCT_COLUMNS} ${TRANSFER_PRODUCT_FROM}
      WHERE c.owner_agency_id = $1 AND p.status = 'active'
        AND p.valid_from <= $3::date AND p.valid_to >= $3::date
        AND c.valid_from <= $3::date AND c.valid_to >= $3::date
        AND p.capacity >= $4`;

export async function transferOffers(db: { query: (...a: any[]) => Promise<any> }, scope: TransferScope,
                                    from: string, to: string, date: string, minCapacity: number): Promise<TransferProduct[]> {
  return (await db.query(`${TRANSFER_OFFERS_SQL} AND p.from_point = $5 AND p.to_point = $6
      ORDER BY p.price_minor, p.vehicle_type, p.service_class`,
    [scope.sellerAgencyId, scope.agencyId, date, minCapacity, from, to])).rows as TransferProduct[];
}

/** One quoted product, re-read under the same sellability rules. Returns null when it is no longer on sale. */
export async function quotedTransferProduct(db: { query: (...a: any[]) => Promise<any> }, scope: TransferScope,
                                            productId: string, date: string, minCapacity: number): Promise<TransferProduct | null> {
  const row = (await db.query(`${TRANSFER_OFFERS_SQL} AND p.id = $5`,
    [scope.sellerAgencyId, scope.agencyId, date, minCapacity, productId])).rows[0];
  return (row as TransferProduct) ?? null;
}

/** Booking request fingerprint for the idempotency key. */
export const transferRequestHash = (body: unknown) => createHash("sha256").update(JSON.stringify(body)).digest("hex");
