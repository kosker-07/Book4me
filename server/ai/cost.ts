// AI cost. Every model call is priced in EUR and booked on the operator's ledger book (Giderler), so the
// owner sees what the assistant costs.
import type { Db } from "./store";

interface Price { input: number; output: number }
// List prices per million tokens in EUR, per provider. An unknown model id must still be costed, never free:
// it falls back to its provider's default price.
type Provider = "anthropic" | "deepseek";
const PRICES: Record<Provider, Record<string, Price>> = {
  anthropic: {
    "claude-sonnet-5-5": { input: 3, output: 15 },
    "claude-opus-5": { input: 15, output: 75 },
    "claude-haiku-5": { input: 1, output: 5 },
  },
  deepseek: {
    "deepseek-chat": { input: 0.25, output: 1 },
    "deepseek-reasoner": { input: 0.55, output: 2.2 },
  },
};
const DEFAULT_PRICE: Record<Provider, Price> = {
  anthropic: { input: 3, output: 15 },
  deepseek: { input: 0.25, output: 1 },
};

/** A DeepSeek model id is recognisable on its own; anything else is billed as Anthropic. */
export function providerOfModel(model: string): Provider {
  return model.startsWith("deepseek") ? "deepseek" : "anthropic";
}

export function aiCostEur(model: string, inputTokens: number, outputTokens: number, provider: Provider = providerOfModel(model)): number {
  const price = PRICES[provider][model] ?? DEFAULT_PRICE[provider];
  const input = Number.isFinite(inputTokens) ? Math.max(0, inputTokens) : 0;
  const output = Number.isFinite(outputTokens) ? Math.max(0, outputTokens) : 0;
  return (input * price.input + output * price.output) / 1_000_000;
}

export interface CostScope { tenantId: string | null; from?: string; to?: string }

/** The AI expense line is part of the operator's book only; a DMC never sees platform AI spend. */
export async function listAiCosts(db: Db, scope: CostScope): Promise<{ items: any[]; totalEur: string }> {
  if (scope.tenantId !== null) throw new Error("OPERATOR_ONLY");
  const rows = (await db.query(
    `SELECT e.id, e.posted_at, e.description, l.debit::text AS cost_eur,
            round(sum(l.debit) OVER (), 2)::text AS period_total_eur
       FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
      WHERE e.kind = 'ai_cost' AND e.book_owner_id IS NULL AND l.debit > 0
        AND ($1::date IS NULL OR e.posted_at >= $1::date)
        AND ($2::date IS NULL OR e.posted_at < $2::date + interval '1 day')
      ORDER BY e.posted_at DESC, e.id DESC LIMIT 500`,
    [scope.from ?? null, scope.to ?? null])).rows;
  // The SQL window is evaluated before LIMIT; decimal ledger amounts never pass through JS floating point.
  return {
    items: rows.map(({ period_total_eur: _periodTotal, ...item }) => item),
    totalEur: rows[0]?.period_total_eur ?? "0.00",
  };
}
