// S1-170: tenant-bound read tools for a user's assistant. Every query is filtered by the asking
// user's agency, so another agency's record answers NOT_FOUND instead of leaking data.
import type { AgentTool, ToolContext } from "../runtime";
import type { Db } from "../store";
import { TOOL_RISKS } from "../agents/registry";
import { proposeAssistantAction } from "../assistant-actions";

const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);
const tenant = (ctx: ToolContext): string => {
  if (!ctx.tenantId) throw new Error("TENANT_REQUIRED");
  return ctx.tenantId;
};
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

export function userTools(db: Db): AgentTool[] {
  const columns = `b.id, b.booking_no, b.status, b.check_in::text, b.check_out::text,
    b.total, b.currency, h.name AS hotel_name, r.name AS room_name, a.name AS agency_name`;
  const joins = `FROM bookings b JOIN hotels h ON h.id=b.hotel_id
    JOIN agencies a ON a.id=b.agency_id JOIN rate_plans rp ON rp.id=b.rate_plan_id
    JOIN rooms r ON r.id=rp.room_id`;
  return [
    {
      name: "getBooking", description: "Read one booking of the user's own agency",
      input_schema: schema({ bookingId: { type: "string", format: "uuid" } }, ["bookingId"]),
      risk: TOOL_RISKS.getBooking,
      validate: input => { uuid((input as Record<string, unknown>)?.bookingId) },
      run: async (input, ctx) => {
        const id = uuid((input as Record<string, unknown>).bookingId);
        const rows = (await db.query(`SELECT ${columns} ${joins} WHERE b.id=$1 AND b.agency_id=$2`, [id, tenant(ctx)])).rows;
        return rows.length ? json(rows[0]) : json({ error: "NOT_FOUND" });
      },
    },
    {
      name: "listBookings", description: "List bookings of the user's own agency",
      input_schema: schema({
        status: { type: "string", maxLength: 40 }, from: { type: "string", format: "date" },
        to: { type: "string", format: "date" }, limit: { type: "integer", minimum: 1, maximum: 50 },
      }),
      risk: TOOL_RISKS.listBookings,
      run: async (input, ctx) => {
        const v = input as Record<string, unknown>;
        const limit = typeof v.limit === "number" ? v.limit : 20;
        if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("INVALID_LIMIT");
        const status = typeof v.status === "string" ? v.status : null;
        const from = typeof v.from === "string" ? v.from : null;
        const to = typeof v.to === "string" ? v.to : null;
        const rows = (await db.query(`SELECT ${columns} ${joins}
          WHERE b.agency_id=$1 AND ($2::text IS NULL OR b.status=$2)
            AND ($3::date IS NULL OR b.check_in >= $3::date) AND ($4::date IS NULL OR b.check_out <= $4::date)
          ORDER BY b.created_at DESC LIMIT $5`, [tenant(ctx), status, from, to, limit])).rows;
        return json(rows);
      },
    },
    {
      name: "proposeBookingChange",
      description: "Propose a booking status or price change. A human must approve it before it is applied",
      input_schema: schema({
        bookingId: { type: "string", format: "uuid" },
        kind: { type: "string", enum: ["booking_status", "booking_price"] },
        value: { type: ["string", "number"] },
        lossMaking: { type: "boolean" },
        reason: { type: "string", maxLength: 300 },
      }, ["bookingId", "kind", "value"]),
      risk: TOOL_RISKS.proposeBookingChange,
      validate: input => { uuid((input as Record<string, unknown>)?.bookingId) },
      run: async (input, ctx) => {
        const v = input as Record<string, unknown>;
        if (!ctx.actorId) throw new Error("ACTOR_REQUIRED");
        const { approvalId } = await proposeAssistantAction(db, {
          actorId: ctx.actorId, tenantId: tenant(ctx), scope: "read_action",
          kind: v.kind as "booking_status" | "booking_price", bookingId: uuid(v.bookingId),
          value: v.value as string | number, lossMaking: v.lossMaking === true,
          reason: typeof v.reason === "string" ? v.reason : undefined,
        });
        return json({ approvalId, state: "pending" });
      },
    },
  ];
}
