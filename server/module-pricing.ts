// S1.6 module pricing (S1-054, S1-055, S1-056).
//
// Price data is part of the F2 matrix: `package_modules` holds the per-package price and
// `agency_module_prices` holds one agency's override. When neither has a row, the seeded
// `module_price_catalogue` default applies. Every amount comes from those rows; nothing is hardcoded.
//
// S1-056: a confirmed rebooking is charged a success fee in the DMC's own book. A pending, failed,
// cancelled or reverted rebooking posts nothing, and one rebooking is charged at most once.
import { httpError } from "./http";
import { formatMinor, parseMinor } from "./pricing";

export const PRICE_TYPES = ["free", "monthly", "success_fee", "monthly_plus_success_fee"] as const;
export type PriceType = (typeof PRICE_TYPES)[number];

export interface PriceFields {
  priceType: PriceType;
  monthlyAmount: number | null;
  successFeePct: number | null;
  currency: string;
}

export interface ModulePrice extends PriceFields {
  module: string;
  enabled: boolean;
  /** Where the winning price came from: the agency override, the package row, or the seeded default. */
  source: "agency" | "package" | "catalogue";
}

interface Queryable { query: (...a: any[]) => Promise<any> }

const isPriceType = (v: unknown): v is PriceType => PRICE_TYPES.includes(v as PriceType);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const text = (v: unknown) => (v === null || v === undefined ? null : String(v).toUpperCase());

const PACKAGE_PRICE_COLUMNS = `
  c.price_type AS cat_type, c.monthly_amount AS cat_monthly, c.success_fee_pct AS cat_pct,
  c.currency AS cat_currency, c.enabled_default,
  pm.price_type AS pkg_type, pm.monthly_amount AS pkg_monthly, pm.success_fee_pct AS pkg_pct,
  pm.currency AS pkg_currency, pm.enabled AS pkg_enabled`;

const PRICE_COLUMNS = `${PACKAGE_PRICE_COLUMNS},
  ap.price_type AS ag_type, ap.monthly_amount AS ag_monthly, ap.success_fee_pct AS ag_pct,
  ap.currency AS ag_currency`;

/** Agency override first, then the package matrix row, then the seeded catalogue. */
function mapPrice(module: string, row: any): ModulePrice {
  const byAgency = row.ag_type != null;
  const byPackage = !byAgency && row.pkg_type != null;
  const source: ModulePrice["source"] = byAgency ? "agency" : byPackage ? "package" : "catalogue";
  const rawType = byAgency ? row.ag_type : byPackage ? row.pkg_type : row.cat_type;
  const rawMonthly = byAgency ? row.ag_monthly : byPackage ? row.pkg_monthly : row.cat_monthly;
  const rawPct = byAgency ? row.ag_pct : byPackage ? row.pkg_pct : row.cat_pct;
  const rawCurrency = byAgency ? row.ag_currency : byPackage ? row.pkg_currency : row.cat_currency;
  return {
    module,
    priceType: isPriceType(rawType) ? rawType : "free",
    monthlyAmount: num(rawMonthly),
    successFeePct: num(rawPct),
    currency: text(rawCurrency) ?? "EUR",
    // Access uses COALESCE(package_modules.enabled, false); a missing row is closed, not the
    // catalogue default, so the panel must report that same value.
    enabled: Boolean(row.pkg_enabled),
    source
  };
}

export async function resolveModulePrice(client: Queryable,
  { packageId, agencyId, module }: { packageId: string; agencyId?: string | null; module: string }): Promise<ModulePrice> {
  const row = (await client.query(
    `SELECT ${PRICE_COLUMNS} FROM module_price_catalogue c
       LEFT JOIN package_modules pm ON pm.package_id = $1 AND pm.module = c.module
       LEFT JOIN agency_module_prices ap ON ap.agency_id = $2 AND ap.module = c.module
      WHERE c.module = $3`, [packageId, agencyId ?? null, module])).rows[0];
  if (!row) return { module, priceType: "free", monthlyAmount: null, successFeePct: null, currency: "EUR", enabled: false, source: "catalogue" };
  return mapPrice(module, row);
}

/** Every catalogue module priced for one package, for the operator panel. */
export async function resolvePackageModulePrices(client: Queryable, packageId: string): Promise<Record<string, ModulePrice>> {
  const rows = (await client.query(
    `SELECT c.module, ${PACKAGE_PRICE_COLUMNS} FROM module_price_catalogue c
       LEFT JOIN package_modules pm ON pm.package_id = $1 AND pm.module = c.module
      ORDER BY c.module`, [packageId])).rows;
  const out: Record<string, ModulePrice> = {};
  for (const row of rows) out[row.module] = mapPrice(row.module, row);
  return out;
}

/** One agency's override rows, with no package fallback (the panel shows what is overridden). */
export async function resolveAgencyModulePrices(client: Queryable, agencyId: string): Promise<Record<string, ModulePrice>> {
  const rows = (await client.query(
    `SELECT module, price_type, monthly_amount, success_fee_pct, currency
       FROM agency_module_prices WHERE agency_id = $1 ORDER BY module`, [agencyId])).rows;
  const out: Record<string, ModulePrice> = {};
  for (const r of rows) {
    out[r.module] = {
      module: r.module, priceType: isPriceType(r.price_type) ? r.price_type : "free",
      monthlyAmount: num(r.monthly_amount), successFeePct: num(r.success_fee_pct),
      currency: text(r.currency) ?? "EUR", enabled: false, source: "agency"
    };
  }
  return out;
}

const toNumber = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

/** Shared validation for one price cell. Anything off answers 400 INVALID_PRICE, never a silent write. */
export function parsePriceFields(raw: unknown): PriceFields {
  const b = (raw || {}) as Record<string, unknown>;
  if (!isPriceType(b.priceType)) throw httpError(400, "INVALID_PRICE");
  const priceType = b.priceType;
  const needsMonthly = priceType === "monthly" || priceType === "monthly_plus_success_fee";
  const allowsPct = priceType === "success_fee" || priceType === "monthly_plus_success_fee";

  let monthlyAmount: number | null = null;
  if (needsMonthly) {
    monthlyAmount = toNumber(b.monthlyAmount);
    if (!Number.isFinite(monthlyAmount) || monthlyAmount <= 0) throw httpError(400, "INVALID_PRICE");
  } else if (b.monthlyAmount !== undefined && b.monthlyAmount !== null) throw httpError(400, "INVALID_PRICE");

  let successFeePct: number | null = null;
  if (allowsPct) {
    // A success-fee type always needs a valid percentage; saving one without it would price nothing.
    successFeePct = toNumber(b.successFeePct);
    if (!Number.isFinite(successFeePct) || successFeePct <= 0 || successFeePct > 100) throw httpError(400, "INVALID_PRICE");
  } else if (b.successFeePct !== undefined && b.successFeePct !== null) throw httpError(400, "INVALID_PRICE");

  const currency = b.currency === undefined || b.currency === null ? "EUR" : String(b.currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw httpError(400, "INVALID_PRICE");
  return { priceType, monthlyAmount, successFeePct, currency };
}

export type PackagePriceChange = PriceFields & { enabled: boolean };

function moduleEntries(body: unknown): [string, unknown][] {
  const modules = (body as any)?.modules;
  if (!modules || typeof modules !== "object" || Array.isArray(modules) || !Object.keys(modules).length)
    throw httpError(400, "INVALID_MODULES");
  return Object.entries(modules);
}

/** The package panel edits the cell as a whole: enable flag plus price. */
export function parsePackagePriceChanges(body: unknown): [string, PackagePriceChange][] {
  return moduleEntries(body).map(([module, raw]) => {
    const enabled = (raw as any)?.enabled;
    if (typeof enabled !== "boolean") throw httpError(400, "INVALID_PRICE");
    return [module, { ...parsePriceFields(raw), enabled }];
  });
}

/** A per-DMC override changes the price only; access stays on the agency toggle row. */
export function parseAgencyPriceChanges(body: unknown): [string, PriceFields][] {
  return moduleEntries(body).map(([module, raw]) => [module, parsePriceFields(raw)]);
}

export interface RebookingFeeInput {
  bookOwnerId: string;
  currency: string;
  /** Realised saving or profit of the rebooking, in major units. */
  saving: number;
  /** Success-fee percentage resolved from the price rows; null means "not priced yet". */
  pct: number | null | undefined;
  /** The flow's rebooking record, used as the idempotency key. */
  rebookingRef: string;
  state: string;
  description?: string;
}

export interface RebookingFeeResult { posted: boolean; entryId?: string; fee?: number; reason?: string }

/** S1-056: posts one balanced DMC debit / platform revenue credit entry, only for a confirmed rebooking. */
export async function postRebookingSuccessFee(client: Queryable, input: RebookingFeeInput): Promise<RebookingFeeResult> {
  if (input.state !== "confirmed") return { posted: false, reason: "NOT_CONFIRMED" };
  if (!input.rebookingRef) return { posted: false, reason: "NO_REF" };
  if (!(input.saving > 0)) return { posted: false, reason: "NO_SAVING" };
  if (typeof input.pct !== "number" || !Number.isFinite(input.pct) || input.pct <= 0)
    return { posted: false, reason: "NO_FEE_PCT" };

  const currency = String(input.currency || "").toUpperCase();
  const minorRow = (await client.query("SELECT minor_units FROM currencies WHERE code = $1", [currency])).rows[0];
  const digits = minorRow ? Number(minorRow.minor_units) : 2;
  // Compute in the currency's minor units as integers, then format back to a major-unit decimal.
  const feeMinor = Math.round(parseMinor(input.saving, digits) * input.pct / 100);
  if (!(feeMinor > 0)) return { posted: false, reason: "NO_FEE" };
  const feeText = formatMinor(feeMinor, digits);

  // One statement: the entry and both lines commit together or not at all, so a failure can never
  // leave a fee entry without its lines (and a retry with the same ref is safe).
  const row = (await client.query(
    `WITH entry AS (
       INSERT INTO ledger_entries(book_owner_id, kind, currency, description, rebooking_ref)
       VALUES ($1, 'rebooking_success_fee', $2, $3, $4)
       ON CONFLICT (rebooking_ref) WHERE kind = 'rebooking_success_fee' DO NOTHING
       RETURNING id
     ), lines AS (
       INSERT INTO ledger_lines(entry_id, party_kind, party_agency_id, debit, credit)
       SELECT id, 'dmc', $1, $5::numeric, 0::numeric FROM entry
       UNION ALL
       SELECT id, 'platform_revenue', NULL, 0::numeric, $5::numeric FROM entry
       RETURNING entry_id
     )
     SELECT DISTINCT entry_id AS id FROM lines`,
    [input.bookOwnerId, currency, input.description ?? "Rebooking success fee", input.rebookingRef, feeText])).rows[0];
  if (!row) return { posted: false, reason: "ALREADY_POSTED" };
  return { posted: true, entryId: row.id, fee: Number(feeText) };
}
