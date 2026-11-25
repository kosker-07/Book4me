// Critical threshold watch. Credit usage and allotment are checked against the owner's thresholds; a breach
// becomes a panel alert (owner_notifications, kind 'alert') and one owner e-mail. The same breach never
// alerts twice in one day: the event key carries the day and owner_notifications.event_key is unique.
import { pool } from "../db";
import type { Db } from "./store";
import { classifyImportance } from "./notify";
import type { NotifyRule } from "./notify";

export interface ThresholdOptions { now?: Date; creditRatio?: number; allotmentMin?: number }
export interface ThresholdAlert { kind: "credit" | "allotment"; eventKey: string; summary: string; channel: string }
export interface ThresholdResult { alerts: ThresholdAlert[] }

const CREDIT_RATIO = 0.9;
const ALLOTMENT_MIN = 3;

const dayOf = (d: Date): string => d.toISOString().slice(0, 10);
// In-process day guard, so a second sweep in the same process does not even hit the database.
let guardDay = "";
const guard = new Set<string>();
const alreadyRaised = (eventKey: string, day: string): boolean => {
  if (guardDay !== day) { guard.clear(); guardDay = day; }
  return guard.has(eventKey);
};

const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function notifyOwner(db: Db, eventKey: string, summary: string, day: string): Promise<ThresholdAlert | null> {
  if (alreadyRaised(eventKey, day)) return null;
  const seen = (await db.query("SELECT 1 FROM owner_notifications WHERE event_key = $1", [eventKey])).rows[0];
  if (seen) { guard.add(eventKey); return null; }
  const rules = (await db.query("SELECT match_kind, match_value, channel, active FROM notify_rules WHERE active ORDER BY position, id")).rows as NotifyRule[];
  const channel = classifyImportance({ kind: "alert", function: "accounting" }, rules);
  await db.query(
    `INSERT INTO owner_notifications(event_key, kind, function_name, summary, channel)
     VALUES ($1, 'alert', 'accounting', $2, $3)`,
    [eventKey, summary.slice(0, 500), channel]);
  const owner = process.env.OWNER_EMAIL?.trim();
  if (owner) {
    await db.query(
      `INSERT INTO email_outbox(tenant_id, kind, function_name, to_address, subject, html, text_body, idempotency_key)
       VALUES (NULL, 'owner_alert', 'accounting', $1, $2, $3, $4, $5)`,
      [owner, "BED4BOOK uyarı", "<p>" + escapeHtml(summary) + "</p>", summary, "ai-alert:" + eventKey]);
  }
  guard.add(eventKey);
  return { kind: eventKey.startsWith("credit:") ? "credit" : "allotment", eventKey, summary, channel };
}

/** Sub-agency credit usage against its limit, and stock whose free allotment fell to the threshold. */
export async function checkCriticalThresholds(db: Db, options: ThresholdOptions = {}): Promise<ThresholdResult> {
  const now = options.now ?? new Date();
  const creditRatio = options.creditRatio ?? CREDIT_RATIO;
  const allotmentMin = options.allotmentMin ?? ALLOTMENT_MIN;
  const day = dayOf(now);
  const alerts: ThresholdAlert[] = [];

  const credit = (await db.query(
    `SELECT a.id AS agency_id, a.name, a.parent_agency_id, a.credit_limit_eur::text AS credit_limit_eur,
            COALESCE(x.open_eur, 0)::text AS open_eur
       FROM agencies a
       LEFT JOIN LATERAL (
         SELECT SUM(b.total) AS open_eur FROM bookings b
          WHERE b.agency_id = a.id AND b.currency = 'EUR'
            AND b.status IN ('pending', 'approved', 'awaiting_credit_approval')) x ON true
      WHERE a.type = 'sub' AND a.credit_limit_eur > 0
      ORDER BY a.name`)).rows;
  for (const row of credit) {
    const limit = Number(row.credit_limit_eur ?? 0);
    if (!(limit > 0)) continue;
    const open = Number(row.open_eur ?? 0);
    const ratio = open / limit;
    if (ratio < creditRatio) continue;
    const key = "credit:" + String(row.agency_id) + ":" + day;
    const alert = await notifyOwner(db, key,
      `Kredi limiti kritik: ${row.name ?? row.agency_id} — ${Math.round(ratio * 100)}% dolu (${open.toFixed(2)} / ${limit.toFixed(2)} EUR)`, day);
    if (alert) alerts.push(alert);
  }

  const allotment = (await db.query(
    `SELECT d.rate_plan_id, d.stay_date::text AS stay_date, d.allotment, d.reserved
       FROM inventory_daily d
      WHERE (d.allotment - d.reserved) <= $1
      ORDER BY d.stay_date, d.rate_plan_id LIMIT 200`, [allotmentMin])).rows;
  for (const row of allotment) {
    const free = Number(row.allotment ?? 0) - Number(row.reserved ?? 0);
    const key = "allotment:" + String(row.rate_plan_id) + ":" + String(row.stay_date) + ":" + day;
    const alert = await notifyOwner(db, key,
      `Kontenjan kritik: ${row.rate_plan_id} / ${row.stay_date} — kalan ${free}`, day);
    if (alert) alerts.push(alert);
  }

  return { alerts };
}

// The API worker sweeps the thresholds on a timer. A breach is caught even when nobody opens the panel.
let sweepTimer: NodeJS.Timeout | null = null;
export function startCriticalThresholdWorker(intervalMs = 5 * 60 * 1000) {
  if (sweepTimer || process.env.AI_WORKER === "off") return;
  sweepTimer = setInterval(() => {
    void checkCriticalThresholds(pool).catch(e => console.error("AI threshold sweep", e));
  }, intervalMs);
  sweepTimer.unref();
}
