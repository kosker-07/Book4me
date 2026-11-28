// FX revalidation shared by the hotel and transfer sale paths. A quote freezes a rate history id;
// at sale the same fresh rate must still be current, otherwise the price changed.
import type { PoolClient } from "pg";
import { FxRate, loadFreshRates } from "./fx";
import { httpError } from "./http";

export interface FrozenFx { contract: FxRate; payment: FxRate; paymentMinorUnits: number }

export async function activeCurrency(db: { query: PoolClient["query"] }, code: string) {
  const row = (await db.query("SELECT code, minor_units FROM currencies WHERE code = $1 AND active", [code])).rows[0];
  return row ? { code: String(row.code).trim(), minorUnits: Number(row.minor_units) } : null;
}

/** The FX rates the quote was priced with must still be the current fresh rates; otherwise PRICE_CHANGED. */
export async function revalidateFx(client: PoolClient, contractCurrency: string, fxRateId: number | null,
                                    paymentCurrency: string, paymentFxRateId: number | null): Promise<FrozenFx> {
  const fx = await loadFreshRates(client);
  const contract = fx.get(contractCurrency), payment = fx.get(paymentCurrency);
  if (!contract || contract.historyId !== fxRateId) throw httpError(409, "PRICE_CHANGED", { reason: "FX_RATE_CHANGED" });
  if (!payment || payment.historyId !== paymentFxRateId) throw httpError(409, "PRICE_CHANGED", { reason: "FX_RATE_CHANGED" });
  const cur = await activeCurrency(client, paymentCurrency);
  if (!cur) throw httpError(409, "PAYMENT_CURRENCY_NOT_SUPPORTED");
  return { contract, payment, paymentMinorUnits: cur.minorUnits };
}
