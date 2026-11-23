// AG3 4DESK: read-only tools over reservations that need a human follow-up.
// Tenant scope is the hotel owner (a DMC's own book). The operator (tenantId null) sees every DMC.
// Nothing here changes a booking: proposals go through the approval gate in runtime.ts.
import type { AgentTool } from "../runtime";
import type { Db } from "../store";

export const DESK_AGENT_ID = "4desk";
export const DESK_TOOL_RISKS = {
  bookingsNeedingAttention: "low",
  bookingAttentionDetail: "low",
  dailyAttentionSummary: "low",
  proposeFollowUp: "medium",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const text = (value: unknown, max: number, required = true): string | null => {
  if (value === undefined || value === null) {
    if (required) throw new Error("INVALID_INPUT");
    return null;
  }
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new Error("INVALID_INPUT");
  return value.trim();
};
const instant = (value: unknown): string => {
  if (value === undefined) return new Date().toISOString();
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw new Error("INVALID_INPUT");
  return new Date(value).toISOString();
};
const schema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });
const idField = { type: "string", format: "uuid" };
const nowField = { type: "string", format: "date-time" };

type Sql = { sql: string; params: unknown[] };

const REASONS_SQL = `
  ARRAY_REMOVE(ARRAY[
    CASE WHEN b.status='pending' AND b.created_at < $2::timestamptz - interval '24 hours'
      THEN 'stale_pending' END,
    CASE WHEN b.status='awaiting_credit_approval' AND b.created_at < $2::timestamptz - interval '4 hours'
      THEN 'awaiting_approval' END,
    CASE WHEN b.status NOT IN ('approved','rejected','cancelled')
      AND b.check_in <= (($2::timestamptz AT TIME ZONE 'Europe/Istanbul') + interval '48 hours')::date
      THEN 'checkin_unconfirmed' END,
    CASE WHEN b.status NOT IN ('rejected','cancelled')
      AND b.check_in >= ($2::timestamptz AT TIME ZONE 'Europe/Istanbul')::date
      AND (btrim(b.guest_first_name)='' OR btrim(b.guest_last_name)='')
      THEN 'missing_guest' END,
    CASE WHEN f.supplier_unknown THEN 'supplier_unknown' END,
    CASE WHEN f.cancel_unknown THEN 'cancel_unknown' END
  ], NULL)`;

const FROM_SQL = `
  FROM bookings b
  JOIN hotels h ON h.id=b.hotel_id
  JOIN agencies a ON a.id=b.agency_id
  JOIN rate_plans rp ON rp.id=b.rate_plan_id
  JOIN rooms r ON r.id=rp.room_id
  LEFT JOIN (
    SELECT booking_id,
      bool_or(reason LIKE 'SUPPLIER_UNKNOWN%') AS supplier_unknown,
      bool_or(reason LIKE 'CANCEL_UNKNOWN%') AS cancel_unknown
    FROM ai_booking_flags WHERE agent_id=$1 GROUP BY booking_id
  ) f ON f.booking_id=b.id`;

const attentionSql = (tenantId: string | null, now: string): Sql => ({
  sql: `SELECT q.* FROM (
      SELECT b.id AS booking_id, b.booking_no, b.status, b.check_in::text AS check_in,
        b.check_out::text AS check_out, b.total::text AS total, b.currency,
        h.name AS hotel_name, r.name AS room_name, a.name AS agency_name, b.created_at,
        ${REASONS_SQL} AS reasons
      ${FROM_SQL}
      WHERE ($3::uuid IS NULL OR h.owner_agency_id=$3)
    ) q WHERE cardinality(q.reasons) > 0
    ORDER BY q.created_at DESC, q.booking_id`,
  params: [DESK_AGENT_ID, now, tenantId],
});

export const attentionRows = async (db: Db, tenantId: string | null, now: string): Promise<any[]> => {
  const q = attentionSql(tenantId, now);
  return (await db.query(q.sql, q.params)).rows;
};

const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);

const build = (
  name: keyof typeof DESK_TOOL_RISKS,
  input_schema: Record<string, unknown>,
  run: AgentTool["run"],
  validate: (input: any) => void,
  summarize?: AgentTool["summarize"],
): AgentTool => ({ name, description: name, input_schema, risk: DESK_TOOL_RISKS[name], validate, run, ...(summarize ? { summarize } : {}) });

export function deskTools(db: Db): AgentTool[] {
  return [
    build("bookingsNeedingAttention",
      schema({ now: nowField }),
      async (input, ctx) => {
        const v = object(input);
        return json(await attentionRows(db, ctx.tenantId, instant(v.now)));
      },
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => k !== "now")) throw new Error("INVALID_INPUT");
        instant(v.now);
      }),

    build("bookingAttentionDetail",
      schema({ booking_id: idField, now: nowField }, ["booking_id"]),
      async (input, ctx) => {
        const v = object(input);
        const bookingId = uuid(v.booking_id);
        const now = instant(v.now);
        const base = {
          SELECT: `SELECT b.id AS booking_id, b.booking_no, b.status, b.check_in::text AS check_in,
            b.check_out::text AS check_out, b.total::text AS total, b.currency, b.guest_first_name,
            b.guest_last_name, h.name AS hotel_name, r.name AS room_name, a.name AS agency_name,
            b.created_at, ${REASONS_SQL} AS reasons ${FROM_SQL}`,
          WHERE: `WHERE b.id=$4 AND ($3::uuid IS NULL OR h.owner_agency_id=$3)`,
        };
        const row = (await db.query(`${base.SELECT} ${base.WHERE}`, [DESK_AGENT_ID, now, ctx.tenantId, bookingId])).rows[0];
        if (!row) return json({ error: "NOT_FOUND" });
        const flags = (await db.query(
          "SELECT reason, created_at FROM ai_booking_flags WHERE booking_id=$1 AND agent_id=$2 ORDER BY created_at DESC LIMIT 20",
          [bookingId, DESK_AGENT_ID])).rows;
        return json({ ...row, flags });
      },
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => !["booking_id", "now"].includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.booking_id);
        instant(v.now);
      }),

    build("dailyAttentionSummary",
      schema({ now: nowField }),
      async (input, ctx) => {
        const v = object(input);
        const now = instant(v.now);
        const rows = await attentionRows(db, ctx.tenantId, now);
        const byReason: Record<string, number> = {};
        for (const row of rows) for (const reason of row.reasons ?? []) byReason[reason] = (byReason[reason] ?? 0) + 1;
        return json({ as_of: now, total: rows.length, by_reason: byReason, booking_ids: rows.map(r => r.booking_id) });
      },
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => k !== "now")) throw new Error("INVALID_INPUT");
        instant(v.now);
      }),

    build("proposeFollowUp",
      schema({ booking_id: idField, action: { type: "string", maxLength: 60 }, note: { type: "string", maxLength: 500 } },
        ["booking_id", "action"]),
      // A proposal is never executed by the agent. runtime.ts queues it for a human and the tool body
      // is never called; the explicit throw keeps direct callers honest too.
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => !["booking_id", "action", "note"].includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.booking_id);
        text(v.action, 60);
        text(v.note, 500, false);
      },
      input => {
        const v = object(input);
        return `Follow-up ${String(v.action)} for booking ${String(v.booking_id)}`;
      }),
  ];
}
