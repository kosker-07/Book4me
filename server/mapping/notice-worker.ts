// S4-013: daily operator digest on top of the per-match notices.
// The operator panel reads mapping_notices; this queues at most one summary mail per day
// (08:00 Istanbul or later) and repeats it only while matches are still pending.
import { enqueueMail, type Db } from "../mail/outbox";
import { NOTICE_OVERDUE_DAYS, runMappingNoticeJob } from "./service";

const owner = () => process.env.OWNER_EMAIL?.trim() || "";

const istanbulHour = (d: Date) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hourCycle: "h23" }).format(d));

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface DigestRun { sent: boolean; pending: number; urgent: number }

export async function runMappingNoticeDigest(db: Db, now: Date = new Date()): Promise<DigestRun> {
  await runMappingNoticeJob(db, now);
  const day = now.toISOString().slice(0, 10);
  const { rows } = await db.query(
    `SELECT count(*)::int AS pending, count(*) FILTER (WHERE n.urgent)::int AS urgent
     FROM mapping_notices n JOIN supplier_hotels sh ON sh.id = n.supplier_hotel_id
     WHERE n.notice_day = $1::date AND sh.status = 'pending'`, [day]);
  const pending = Number(rows[0]?.pending ?? 0), urgent = Number(rows[0]?.urgent ?? 0);
  if (pending === 0 || !owner() || istanbulHour(now) < 8) return { sent: false, pending, urgent };

  const subject = `BED4BOOK: ${pending} otel eşleşmesi operatör onayı bekliyor`;
  const text = `${pending} tedarikçi otel eşleşmesi onay bekliyor. ${urgent} tanesi ${NOTICE_OVERDUE_DAYS} günden uzun süredir bekliyor (acil).\n\nOperatör paneli: /operator/mappings`;
  const result = await enqueueMail(db, {
    tenantId: null, kind: "mapping_notice", to: owner(), functionName: "noreply",
    mail: { subject, text, html: `<p>${escapeHtml(text.split("\n\n")[0] ?? text)}</p><p>Operatör paneli: /operator/mappings</p>` },
    idempotencyKey: `mapping-digest:${day}`
  });
  return { sent: !result.deduplicated, pending, urgent };
}

let timer: NodeJS.Timeout | null = null;

/** Hourly tick; the digest itself is idempotent per day. */
export function startMappingNoticeWorker(db: Db, intervalMs = 60 * 60_000) {
  if (timer || process.env.MAPPING_NOTICE_WORKER === "off") return;
  const tick = () => runMappingNoticeDigest(db).catch(e => console.error("mapping notice worker", e?.message || e));
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
