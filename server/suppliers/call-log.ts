// S4-010 / S4-019 / S4-020 (#318 step 2): supplier call log, performance report, threshold alert.
// The log stores operational metadata only. Credentials, signature headers, bodies and guest data
// never reach this module (S4-010).
import type { Db } from "../ai/store";
import { recordOwnerNotification } from "../ai/owner-notify";

export type SupplierCallOutcome = "ok" | "error" | "timeout";

export interface SupplierCallEntry {
  supplier: string;
  operation: string;
  method: string;
  path: string;
  status: number | null;
  durationMs: number;
  outcome: SupplierCallOutcome;
}

/** S4-020: a call at or above this duration counts as late. */
export const SUPPLIER_LATE_CALL_MS = 3_000;

/** S4-010: one row per external call, with exactly the documented fields. */
export const createSupplierCallSink = (db: Db) => async (entry: SupplierCallEntry): Promise<void> => {
  await db.query(
    `INSERT INTO supplier_call_log(supplier, operation, method, path, status_code, duration_ms, outcome)
     VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [entry.supplier, entry.operation, entry.method, entry.path, entry.status, entry.durationMs, entry.outcome],
  );
};

export interface SupplierCallReport {
  from: Date;
  to: Date;
  thresholdPercent: number;
  lateCallMs: number;
  suppliers: {
    supplier: string;
    calls: number;
    ok: number;
    errors: number;
    timeouts: number;
    avgMs: number;
    worstMs: number;
    lateCalls: number;
    lateRatePercent: number;
    missedSearches: number;
  }[];
}

export const readSupplierCallReport = async (db: Db, range: { from: Date; to: Date }): Promise<SupplierCallReport> => {
  const settings = await db.query(
    "SELECT supplier_late_call_threshold_percent AS threshold FROM platform_settings WHERE id = 1",
  );
  const thresholdPercent = Number(settings.rows[0]?.threshold ?? 20);
  const { rows } = await db.query(
    `SELECT supplier,
       count(*)::int AS calls,
       count(*) FILTER (WHERE outcome = 'ok')::int AS ok,
       count(*) FILTER (WHERE outcome = 'error')::int AS errors,
       count(*) FILTER (WHERE outcome = 'timeout')::int AS timeouts,
       round(avg(duration_ms)::numeric, 2) AS avg_ms,
       max(duration_ms)::int AS worst_ms,
       count(*) FILTER (WHERE duration_ms >= $3)::int AS late_calls,
       round((count(*) FILTER (WHERE duration_ms >= $3)) * 100.0 / count(*), 2) AS late_rate,
       count(*) FILTER (WHERE operation = 'availability' AND outcome <> 'ok')::int AS missed
     FROM supplier_call_log
     WHERE created_at >= $1 AND created_at < $2
     GROUP BY supplier
     ORDER BY supplier`,
    [range.from, range.to, SUPPLIER_LATE_CALL_MS],
  );
  return {
    from: range.from,
    to: range.to,
    thresholdPercent,
    lateCallMs: SUPPLIER_LATE_CALL_MS,
    suppliers: rows.map((row) => ({
      supplier: String(row.supplier),
      calls: Number(row.calls),
      ok: Number(row.ok),
      errors: Number(row.errors),
      timeouts: Number(row.timeouts),
      avgMs: Number(row.avg_ms ?? 0),
      worstMs: Number(row.worst_ms ?? 0),
      lateCalls: Number(row.late_calls),
      lateRatePercent: Number(row.late_rate ?? 0),
      missedSearches: Number(row.missed),
    })),
  };
};

/** Europe/Istanbul is a fixed UTC+3 offset; the alert window follows the operator's day. */
const istanbulDay = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

const dayBounds = (day: string): { from: Date; to: Date } => {
  const from = new Date(`${day}T00:00:00+03:00`);
  return { from, to: new Date(from.getTime() + 86_400_000) };
};

/**
 * S4-020: alert once per supplier per day when the late-call rate is above the platform threshold.
 * The alert goes through the existing owner notification and mail path.
 */
export const checkSupplierCallThreshold = async (
  db: Db,
  options: { day?: string; now?: Date } = {},
): Promise<{ alerts: string[] }> => {
  const now = options.now ?? new Date();
  const day = options.day ?? istanbulDay(now);
  const report = await readSupplierCallReport(db, dayBounds(day));
  const alerts: string[] = [];
  for (const supplier of report.suppliers) {
    if (supplier.calls === 0 || supplier.lateRatePercent <= report.thresholdPercent) continue;
    const result = await recordOwnerNotification(
      db,
      `supplier-call-threshold:${supplier.supplier}:${day}`,
      { kind: "alert", function: "suppliers" },
      `Supplier ${supplier.supplier}: ${supplier.lateRatePercent}% late calls (${supplier.lateCalls}/${supplier.calls}) today, above the ${report.thresholdPercent}% threshold`,
      now,
    );
    if (result.stored) alerts.push(supplier.supplier);
  }
  return { alerts };
};
