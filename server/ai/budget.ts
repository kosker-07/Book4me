// GL5 (#415): platform-wide AI budget gate. Two operator-set daily caps, an aggregate token ceiling and an
// EUR spending cap, stop new nonessential agent runs before their first model call. Crossing 70, 90 or 100
// percent of either cap records one owner alert per level per day (ai_budget_events).
import type { Db } from "./store";
import { aiCostEur } from "./cost";

export const PLATFORM_HALT_REASON = "platform_budget_exceeded";
const ALERT_LEVELS = [70, 90, 100] as const;

export interface PlatformBudgetStatus {
  halted: boolean;
  reason: string | null;
  tokensToday: number;
  eurToday: number;
  tokenCeiling: number | null;
  eurCap: number | null;
}

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

/** Reads the operator caps; a missing row or NULL column means that cap is not configured. */
export async function readBudgetCaps(db: Db): Promise<{ tokenCeiling: number | null; eurCap: number | null }> {
  const row = (await db.query("SELECT ai_daily_token_ceiling, ai_daily_eur_cap FROM platform_settings WHERE id = 1")).rows[0] ?? {};
  return { tokenCeiling: num(row.ai_daily_token_ceiling), eurCap: num(row.ai_daily_eur_cap) };
}

/** Today's aggregate spend across every AI run, priced with the model each run's agent uses. */
async function todaysSpend(db: Db): Promise<{ tokens: number; eur: number }> {
  const rows = (await db.query(
    `SELECT r.input_tokens, r.output_tokens, COALESCE(a.model, '') AS model
       FROM ai_runs r LEFT JOIN ai_agents a ON a.id = r.agent_id
      WHERE r.started_at >= date_trunc('day', now())`)).rows;
  let tokens = 0;
  let eur = 0;
  for (const row of rows) {
    const input = Number(row.input_tokens ?? 0);
    const output = Number(row.output_tokens ?? 0);
    tokens += input + output;
    eur += aiCostEur(String(row.model ?? ""), input, output);
  }
  return { tokens, eur };
}

/** One alert row per (day, level), even when several checks cross the same level. */
async function recordAlerts(db: Db, pct: number): Promise<void> {
  for (const level of ALERT_LEVELS) {
    if (pct < level) continue;
    await db.query(
      "INSERT INTO ai_budget_events(level, pct) VALUES ($1, $2) ON CONFLICT (day, level) DO NOTHING",
      [String(level), pct]);
  }
}

/** The gate every platform run passes before it may call a model. */
export async function checkPlatformBudget(db: Db): Promise<PlatformBudgetStatus> {
  const { tokenCeiling, eurCap } = await readBudgetCaps(db);
  const { tokens, eur } = await todaysSpend(db);

  const ratios: number[] = [];
  if (tokenCeiling !== null && tokenCeiling > 0) ratios.push((tokens / tokenCeiling) * 100);
  if (eurCap !== null && eurCap > 0) ratios.push((eur / eurCap) * 100);
  if (ratios.length) await recordAlerts(db, Math.max(...ratios));

  const halted = (tokenCeiling !== null && tokens >= tokenCeiling) || (eurCap !== null && eur >= eurCap);
  return {
    halted,
    reason: halted ? PLATFORM_HALT_REASON : null,
    tokensToday: tokens,
    eurToday: eur,
    tokenCeiling,
    eurCap,
  };
}
