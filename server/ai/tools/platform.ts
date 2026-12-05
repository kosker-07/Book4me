import type { AgentTool, ToolContext } from "../runtime";
import type { Db } from "../store";
import { TOOL_RISKS } from "../agents/registry";
import { requiresApproval, approverFor } from "../../crm-approval";
import { createReportFile } from "../../export-files";
import type { Role } from "../../http";
import type { ExportFormat } from "../../export";

const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const string = (v: unknown, max: number): string => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error("INVALID_INPUT");
  return v.trim();
};
const platform = (ctx: ToolContext): void => {
  if (ctx.tenantId !== null) throw new Error("PLATFORM_ONLY");
};
const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);
// Defense in depth: never forward unexpected SQL columns into a model context.
const bookingSafe = (row: Record<string, unknown>): Record<string, unknown> => {
  const allowed = ["id","booking_no","status","check_in","check_out","total","currency","hotel_name","room_name","agency_name"];
  return Object.fromEntries(allowed.filter(k => Object.hasOwn(row,k)).map(k => [k,row[k]]));
};
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const idField = { type: "string", format: "uuid" };
const textField = { type: "string", maxLength: 500 };
const validate = (name: keyof typeof TOOL_RISKS, input: unknown): void => {
  const v = object(input);
  const allowed: Record<string, string[]> = {
    getBooking: ["bookingId"], listBookings: ["status","from","to","limit"],
    getAgencySummary: ["agencyId"], getInboxEmail: ["inboxId"],
    listOpenApprovals: ["limit"], getDailyStats: [],
    listTodayBookings: [], listDmcCredit: [], listCriticalAllotment: ["threshold"], getFinanceSummary: [],
    draftReply: ["inboxId","toAddress","subject","textBody"],
    flagBooking: ["bookingId","reason"],
    requestRefund: ["bookingId","amount","currency","reason"],
    changeBookingStatus: ["bookingId","status","reason"], exportReport: ["report","format","filters"],
  };
  if (Object.keys(v).some(k => !(allowed[name] ?? []).includes(k))) throw new Error("INVALID_INPUT");
  const required: Partial<Record<string, string[]>> = {
    getBooking: ["bookingId"], getAgencySummary: ["agencyId"], getInboxEmail: ["inboxId"],
    draftReply: ["inboxId","toAddress","subject","textBody"],
    flagBooking: ["bookingId","reason"], requestRefund: ["bookingId","amount","currency","reason"],
    changeBookingStatus: ["bookingId","status","reason"], exportReport: ["report","format"],
  };
  for (const k of required[name] ?? []) if (v[k] === undefined) throw new Error("INVALID_INPUT");
  for (const k of ["bookingId","agencyId","inboxId"]) if (v[k] !== undefined) uuid(v[k]);
  for (const [k,max] of [["reason",500],["toAddress",320],["subject",250],["textBody",8000],["currency",3],["status",40]] as const)
    if (v[k] !== undefined) string(v[k],max);
  if (v.limit !== undefined && (typeof v.limit !== "number" || !Number.isInteger(v.limit) || v.limit < 1 || v.limit > 50)) throw new Error("INVALID_LIMIT");
  for (const k of ["from","to"]) if (v[k] !== undefined && (typeof v[k] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v[k] as string) || Number.isNaN(Date.parse(v[k] as string)))) throw new Error("INVALID_DATE");
  if (name === "requestRefund" && (typeof v.amount !== "number" || !Number.isFinite(v.amount) || v.amount <= 0 || v.amount > 999999999999.99 || !/^[A-Za-z]{3}$/.test(v.currency as string))) throw new Error("INVALID_AMOUNT");
  if (name === "changeBookingStatus" && !["approved","rejected","cancelled"].includes(v.status as string)) throw new Error("INVALID_STATUS");
  if (name === "exportReport") {
    string(v.report, 40);
    if (!["pdf", "xlsx"].includes(v.format as string)) throw new Error("INVALID_EXPORT_FORMAT");
    if (v.filters !== undefined && (typeof v.filters !== "object" || Array.isArray(v.filters))) throw new Error("INVALID_INPUT");
  }
};
const build = (name: keyof typeof TOOL_RISKS, input_schema: Record<string, unknown>, run: AgentTool["run"], summarize?: AgentTool["summarize"], amountEur?: AgentTool["amountEur"], ownerOnly?: AgentTool["ownerOnly"]): AgentTool =>
  ({ name, description: name, input_schema, risk: TOOL_RISKS[name], validate: input => validate(name,input), run, ...(summarize ? { summarize } : {}), ...(amountEur ? { amountEur } : {}), ...(ownerOnly ? { ownerOnly } : {}) });

/** The platform operator may read every BED4BOOK booking, but never DMC-private mail or credentials. */
export function platformTools(db: Db): AgentTool[] {
  const bookingColumns = `b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text,
    b.total, b.currency, h.name AS hotel_name, r.name AS room_name, a.name AS agency_name`;
  const bookingJoin = `FROM bookings b JOIN hotels h ON h.id=b.hotel_id
    JOIN agencies a ON a.id=b.agency_id JOIN rate_plans rp ON rp.id=b.rate_plan_id
    JOIN rooms r ON r.id=rp.room_id`;
  return [
    build("getBooking", schema({ bookingId: idField }, ["bookingId"]), async (input, ctx) => {
      platform(ctx); const id = uuid(object(input).bookingId);
      const rows = (await db.query(`SELECT ${bookingColumns} ${bookingJoin} WHERE b.id=$1`, [id])).rows;
      if (!rows.length) return json({ error: "NOT_FOUND" });
      const history = (await db.query("SELECT from_status,to_status,created_at FROM booking_status_history WHERE booking_id=$1 ORDER BY id DESC LIMIT 5", [id])).rows;
      return json({ ...bookingSafe(rows[0] as Record<string, unknown>), history });
    }),
    build("listBookings", schema({ status: { type: "string", maxLength: 40 }, from: { type: "string", format: "date" }, to: { type: "string", format: "date" }, limit: { type: "integer", minimum: 1, maximum: 50 } }), async (input, ctx) => {
      platform(ctx); const v = object(input);
      const limit = v.limit === undefined ? 20 : v.limit;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("INVALID_LIMIT");
      const status = v.status === undefined ? null : string(v.status, 40);
      const date = (x: unknown): string | null => {
        if (x === undefined) return null;
        if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x) || Number.isNaN(Date.parse(x))) throw new Error("INVALID_DATE");
        return x;
      };
      const from = date(v.from), to = date(v.to);
      return json((await db.query(`SELECT ${bookingColumns} ${bookingJoin}
        WHERE ($1::text IS NULL OR b.status=$1) AND ($2::date IS NULL OR b.check_in >= $2::date)
          AND ($3::date IS NULL OR b.check_out <= $3::date)
        ORDER BY b.created_at DESC LIMIT $4`, [status, from, to, limit])).rows.map(r => bookingSafe(r as Record<string, unknown>)));
    }),
    build("getAgencySummary", schema({ agencyId: idField }, ["agencyId"]), async (input, ctx) => {
      platform(ctx); const id = uuid(object(input).agencyId);
      const rows = (await db.query(`SELECT a.id,a.name,a.active,COUNT(b.id)::int AS booking_count,
        COALESCE(SUM(b.total),0)::text AS booking_total
        FROM agencies a LEFT JOIN bookings b ON b.agency_id=a.id
          AND b.created_at >= date_trunc('month',now())
        WHERE a.id=$1 AND a.type='master'
        GROUP BY a.id,a.name,a.active`, [id])).rows;
      return json(rows[0] ?? { error: "NOT_FOUND" });
    }),
    build("getInboxEmail", schema({ inboxId: idField }, ["inboxId"]), async (input, ctx) => {
      platform(ctx); const id = uuid(object(input).inboxId);
      const rows = (await db.query(`SELECT id,to_address,from_address,subject,text_body,function_name,status,received_at
        FROM email_inbox WHERE id=$1 AND tenant_id IS NULL`, [id])).rows;
      if (!rows.length) return json({ error: "NOT_FOUND" });
      const attachments = (await db.query("SELECT filename,content_type,size_bytes FROM inbound_attachments WHERE inbox_id=$1", [id])).rows;
      return json({ ...rows[0], attachments });
    }),
    build("listOpenApprovals", schema({ limit: { type: "integer", minimum: 1, maximum: 50 } }), async (input, ctx) => {
      platform(ctx); const v = object(input), limit = v.limit ?? 20;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("INVALID_LIMIT");
      return json((await db.query(`SELECT id,agent_id,action,summary,risk,amount_eur,created_at
        FROM approval_queue WHERE tenant_id IS NULL AND state='pending' ORDER BY created_at DESC LIMIT $1`, [limit])).rows);
    }),
    build("listTodayBookings", schema({}), async (input, ctx) => {
      platform(ctx); object(input);
      const rows = (await db.query(`SELECT ${bookingColumns} ${bookingJoin}
        WHERE b.check_in = CURRENT_DATE OR b.check_out = CURRENT_DATE
        ORDER BY b.check_in, b.booking_no LIMIT 100`)).rows;
      return json({ bookings: rows.map(r => bookingSafe(r as Record<string, unknown>)) });
    }),
    build("listDmcCredit", schema({}), async (input, ctx) => {
      platform(ctx); object(input);
      const rows = (await db.query(`SELECT d.id AS dmc_id, d.name,
          COALESCE(SUM(a.credit_limit_eur), 0)::text AS credit_limit_eur,
          COALESCE(SUM(x.open_eur), 0)::text AS open_eur
        FROM agencies d JOIN agencies a ON a.parent_agency_id = d.id
        LEFT JOIN LATERAL (
          SELECT SUM(b.total) AS open_eur FROM bookings b
           WHERE b.agency_id = a.id AND b.currency = 'EUR'
             AND b.status IN ('pending','approved','awaiting_credit_approval')) x ON true
        WHERE d.parent_agency_id IS NULL AND d.type = 'master'
        GROUP BY d.id, d.name ORDER BY d.name`)).rows;
      return json({ agencies: rows });
    }),
    build("listCriticalAllotment", schema({ threshold: { type: "integer", minimum: 0, maximum: 100 } }), async (input, ctx) => {
      platform(ctx); const v = object(input);
      const threshold = v.threshold === undefined ? 3 : v.threshold;
      if (typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < 0 || threshold > 100) throw new Error("INVALID_LIMIT");
      const rows = (await db.query(`SELECT d.rate_plan_id, rp.name AS rate_plan_name, h.name AS hotel_name,
          d.stay_date::text AS stay_date, d.allotment, d.reserved, (d.allotment - d.reserved) AS free
        FROM inventory_daily d JOIN rate_plans rp ON rp.id = d.rate_plan_id
        JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
        WHERE (d.allotment - d.reserved) <= $1
        ORDER BY free, d.stay_date LIMIT 100`, [threshold])).rows;
      return json({ ratePlans: rows });
    }),
    build("getFinanceSummary", schema({}), async (input, ctx) => {
      platform(ctx); object(input);
      const revenue = (await db.query(`SELECT COALESCE(SUM(total), 0)::text AS revenue_eur FROM bookings
        WHERE currency = 'EUR' AND status = 'approved'`)).rows[0]?.revenue_eur ?? "0.00";
      const ai = (await db.query(`SELECT COALESCE(SUM(l.debit), 0)::text AS ai_cost_eur
        FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
        WHERE e.kind = 'ai_cost' AND e.book_owner_id IS NULL AND l.debit > 0`)).rows[0]?.ai_cost_eur ?? "0.00";
      return json({ revenueEur: String(revenue), aiCostEur: String(ai) });
    }),
    build("getDailyStats", schema({}), async (input, ctx) => {
      platform(ctx); object(input);
      const rows = (await db.query(`SELECT
        (SELECT COUNT(*)::int FROM bookings WHERE created_at >= CURRENT_DATE) AS bookings_today,
        (SELECT COUNT(*)::int FROM email_inbox WHERE tenant_id IS NULL AND received_at >= CURRENT_DATE) AS platform_emails_today,
        (SELECT COUNT(*)::int FROM approval_queue WHERE tenant_id IS NULL AND state='pending') AS pending_approvals`)).rows;
      return json(rows[0]);
    }),
    build("exportReport", schema({ report: { type: "string", maxLength: 40 }, format: { type: "string", enum: ["pdf", "xlsx"] }, filters: { type: "object" } }, ["report", "format"]),
      async (input, ctx) => {
        platform(ctx);
        if (!ctx.actor) return json({ error: "NO_ACTOR" });
        const v = object(input);
        try {
          return json(await createReportFile({ userId: ctx.actor.sub, role: ctx.actor.role as Role, agencyId: ctx.actor.agencyId },
            String(v.report).trim(), v.format as ExportFormat, object(v.filters ?? {})));
        } catch (error: any) {
          if (error?.status === 403) return json({ error: "REPORT_FORBIDDEN", reason: "Bu raporu görme yetkiniz yok." });
          if (error?.status === 404) return json({ error: "UNKNOWN_REPORT" });
          if (error?.status === 413) return json({ error: "REPORT_TOO_LARGE" });
          if (error?.status === 400) return json({ error: String(error.message) });
          throw error;
        }
      },
      input => `Export ${object(input).report} as ${object(input).format}`),
    build("draftReply", schema({ inboxId: idField, toAddress: { type: "string", maxLength: 320 }, subject: { type: "string", maxLength: 250 }, textBody: { type: "string", maxLength: 8000 } }, ["inboxId","toAddress","subject","textBody"]),
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      input => `Draft reply for ${string(object(input).toAddress,320)}`),
    build("flagBooking", schema({ bookingId: idField, reason: textField }, ["bookingId","reason"]),
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      input => `Flag booking ${uuid(object(input).bookingId)}`),
    build("requestRefund", schema({ bookingId: idField, amount: { type: "number", exclusiveMinimum: 0 }, currency: { type: "string", maxLength: 3 }, reason: textField }, ["bookingId","amount","currency","reason"]),
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      input => `Request refund for booking ${uuid(object(input).bookingId)}`,
      input => { const amount = object(input).amount; if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) throw new Error("INVALID_AMOUNT"); return amount; },
      // S1-189: money out needs approval; on the operator book the owner is that approver.
      () => requiresApproval("refund", "operator") && approverFor("operator") === "owner"),
    build("changeBookingStatus", schema({ bookingId: idField, status: { type: "string", enum: ["approved","rejected","cancelled"] }, reason: textField }, ["bookingId","status","reason"]),
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      input => `Change booking ${uuid(object(input).bookingId)} status`),
  ];
}
