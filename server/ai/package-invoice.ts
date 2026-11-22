import type { Db } from "./store";

// S1-218: a DMC is invoiced the package fee only. AI usage, model price and margin stay on the operator's
// book (S1-217), so this builder deliberately has no input for them and no such field in its output.
export interface DmcAiInvoiceLine { kind: "package_fee"; description: string; amountEur: number }
export interface DmcAiInvoice { currency: "EUR"; lines: DmcAiInvoiceLine[]; totalEur: string }

export interface DmcAiSettings {
  packageName: string | null;
  packageFeeEur: number;
  monthlyTokenQuota: number | null;
  maxModelTier: number | null;
}

/** The operator assigns the package; a DMC without a row has no package fee and no caps. */
export async function loadDmcAiSettings(db: Db, agencyId: string): Promise<DmcAiSettings> {
  const row = (await db.query(
    `SELECT package_name, package_fee_eur::text AS package_fee_eur, monthly_token_quota, max_model_tier
       FROM dmc_ai_settings WHERE agency_id = $1`, [agencyId])).rows[0];
  if (!row) return { packageName: null, packageFeeEur: 0, monthlyTokenQuota: null, maxModelTier: null };
  return {
    packageName: row.package_name ?? null,
    packageFeeEur: Number(row.package_fee_eur ?? 0),
    monthlyTokenQuota: row.monthly_token_quota === null ? null : Number(row.monthly_token_quota),
    maxModelTier: row.max_model_tier === null ? null : Number(row.max_model_tier),
  };
}

export function buildDmcAiInvoice(input: { packageFeeEur: number; packageName?: string }): DmcAiInvoice {
  const fee = input?.packageFeeEur;
  if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0) throw new Error("INVALID_PACKAGE_FEE");
  const amountEur = Math.round(fee * 100) / 100;
  const name = typeof input.packageName === "string" ? input.packageName.trim() : "";
  return {
    currency: "EUR",
    lines: [{ kind: "package_fee", description: name ? `${name} package fee` : "AI package fee", amountEur }],
    totalEur: amountEur.toFixed(2),
  };
}
