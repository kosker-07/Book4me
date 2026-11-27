// S2 A3a T11: the owner changes the S4.15 query limits by command. The settings themselves belong to
// #1194 QUERY-LIMIT-1, so this module only defines the port it will plug into. Until that lands the port is
// empty and a limit command refuses with a clear reason instead of pretending to have changed anything.
import type { Db } from "./store";
import { recordOwnerNotification } from "./owner-notify";

export interface QueryLimits {
  perHour: number;
  perDay: number;
}

export interface QueryLimitPort {
  read(db: Db, agencyId: string): Promise<QueryLimits | null>;
  write(db: Db, agencyId: string, next: QueryLimits): Promise<void>;
}

let port: QueryLimitPort | null = null;
export const registerQueryLimitPort = (next: QueryLimitPort | null): void => { port = next; };
export const queryLimitsReady = (): boolean => port !== null;

const whole = (value: unknown, label: string): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${label} must be a positive whole number`);
  return n;
};

export function normalizeQueryLimits(input: { perHour?: unknown; perDay?: unknown } | null | undefined): QueryLimits {
  const perHour = whole(input?.perHour, "the hourly query limit");
  const perDay = whole(input?.perDay, "the daily query limit");
  if (perDay < perHour) throw new Error("the daily query limit cannot be below the hourly limit");
  return { perHour, perDay };
}

export async function applyQueryLimits(db: Db, agencyId: string, input: unknown): Promise<{ before: QueryLimits | null; after: QueryLimits }> {
  const after = normalizeQueryLimits(input as { perHour?: unknown; perDay?: unknown });
  if (!port) throw new Error("query-limit settings are not connected yet (#1194 QUERY-LIMIT-1)");
  if (!agencyId) throw new Error("a query-limit command needs an agency");
  const before = await port.read(db, agencyId);
  await port.write(db, agencyId, after);
  return { before, after };
}

export const QUERY_LIMIT_WARN_SHARE = 0.8;

export async function forwardQueryLimitWarning(db: Db, agencyId: string, used: number, now = new Date()): Promise<string | null> {
  if (!port || !agencyId) return null;
  const limits = await port.read(db, agencyId);
  if (!limits) return null;
  const share = Number(used) / limits.perHour;
  if (!Number.isFinite(share) || share < QUERY_LIMIT_WARN_SHARE) return null;
  const summary = `Query limit warning: ${Math.round(share * 100)} % of the hourly limit used (${used}/${limits.perHour}) for agency ${agencyId}.`;
  const hour = new Date(now);
  hour.setUTCMinutes(0, 0, 0);
  await recordOwnerNotification(db, `query_limit_warn:${agencyId}:${hour.toISOString()}`, { kind: "alert", function: "query_limits" }, summary, now);
  return summary;
}

export const captureQueryLimits = async (db: Db, agencyId: string): Promise<{ limits: QueryLimits | null }> =>
  ({ limits: port ? await port.read(db, agencyId) : null });

export async function restoreQueryLimits(db: Db, agencyId: string, limits: QueryLimits | null): Promise<void> {
  if (!port || !limits) return;
  await port.write(db, agencyId, limits);
}
