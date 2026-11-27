// #1291 ASSIST-TENANT-1: read-only tools for a DMC / sub-agency personal assistant.
// Every query is scoped to the caller's own book. No tool accepts a tenant or agency id from
// the model: the scope comes from ToolContext.tenantId only (S2 A3a, S1.8).
import { randomUUID } from "node:crypto";
import type { AgentTool, ToolContext } from "../runtime";
import type { Db } from "../store";
import { recordOwnerNotification } from "../owner-notify";

export const TENANT_TOOL_RISKS = {
  tenantBookings: "low",
  tenantBookingDetail: "low",
  tenantHotels: "low",
  tenantLedger: "low",
  tenantSubAgencies: "low",
  tenantCrmRecords: "low",
  requestDevelopment: "low",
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
const only = (value: Record<string, unknown>, allowed: string[]): void => {
  if (Object.keys(value).some(k => !allowed.includes(k))) throw new Error("INVALID_INPUT");
};
const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);
const schema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });

// A row is in the caller's book when they sold it or they own the hotel. $1 is the tenant id.
const BOOK_SCOPE = "($1::uuid IS NULL OR b.agency_id=$1 OR h.owner_agency_id=$1)";
const BOOK_COLUMNS = `b.id AS booking_id, b.booking_no, b.status, b.check_in::text AS check_in,
  b.check_out::text AS check_out, b.total::text AS total, b.currency,
  h.name AS hotel_name, a.name AS agency_name`;

const build = (
  name: keyof typeof TENANT_TOOL_RISKS,
  input_schema: Record<string, unknown>,
  run: AgentTool["run"],
  validate: (input: unknown) => void,
): AgentTool => ({ name, description: name, input_schema, risk: TENANT_TOOL_RISKS[name], validate, run });

export function tenantTools(db: Db): AgentTool[] {
  return [
    build("tenantBookings", schema({}), async (input, ctx) => {
      only(object(input), []);
      const rows = (await db.query(
        `SELECT ${BOOK_COLUMNS} FROM bookings b JOIN hotels h ON h.id=b.hotel_id JOIN agencies a ON a.id=b.agency_id
         WHERE ${BOOK_SCOPE} ORDER BY b.created_at DESC LIMIT 100`, [ctx.tenantId])).rows;
      return json(rows);
    }, input => only(object(input), [])),

    build("tenantBookingDetail", schema({ booking_id: { type: "string", format: "uuid" } }, ["booking_id"]), async (input, ctx) => {
      const v = object(input);
      only(v, ["booking_id"]);
      const bookingId = uuid(v.booking_id);
      const row = (await db.query(
        `SELECT ${BOOK_COLUMNS} FROM bookings b JOIN hotels h ON h.id=b.hotel_id JOIN agencies a ON a.id=b.agency_id
         WHERE b.id=$2 AND ${BOOK_SCOPE}`, [ctx.tenantId, bookingId])).rows[0];
      return json(row ?? { error: "NOT_FOUND" });
    }, input => { const v = object(input); only(v, ["booking_id"]); uuid(v.booking_id); }),

    build("tenantHotels", schema({}), async (input, ctx) => {
      only(object(input), []);
      const rows = (await db.query(
        `SELECT h.id, h.name, h.location FROM hotels h WHERE h.owner_agency_id=$1
         UNION
         SELECT h.id, h.name, h.location FROM hotels h JOIN agency_hotel_sales s ON s.hotel_id=h.id WHERE s.agency_id=$1
         ORDER BY name LIMIT 200`, [ctx.tenantId])).rows;
      return json(rows);
    }, input => only(object(input), [])),

    build("tenantLedger", schema({}), async (input, ctx) => {
      only(object(input), []);
      const rows = (await db.query(
        `SELECT e.id, e.kind, e.currency, e.description, e.posted_at,
                COALESCE(SUM(l.debit - l.credit), 0)::text AS amount
         FROM ledger_entries e LEFT JOIN ledger_lines l ON l.entry_id=e.id
         WHERE e.book_owner_id=$1 GROUP BY e.id ORDER BY e.posted_at DESC LIMIT 100`, [ctx.tenantId])).rows;
      return json(rows);
    }, input => only(object(input), [])),

    build("tenantSubAgencies", schema({}), async (input, ctx) => {
      only(object(input), []);
      const rows = (await db.query(
        "SELECT id, name FROM agencies WHERE parent_agency_id=$1 AND type='sub' ORDER BY name", [ctx.tenantId])).rows;
      return json(rows);
    }, input => only(object(input), [])),

    build("tenantCrmRecords", schema({}), async (input, ctx) => {
      only(object(input), []);
      const rows = (await db.query(
        "SELECT id, name, stage, next_step FROM crm_opportunities WHERE agency_id=$1 ORDER BY stage_since DESC LIMIT 100",
        [ctx.tenantId])).rows;
      return json(rows);
    }, input => only(object(input), [])),

    // V1 has no write actions. An unsupported request files an owner notification instead.
    build("requestDevelopment", schema({ request: { type: "string", maxLength: 2000 } }, ["request"]), async (input, ctx) => {
      const v = object(input);
      only(v, ["request"]);
      const request = typeof v.request === "string" ? v.request.trim() : "";
      if (!request || request.length > 2000) throw new Error("INVALID_INPUT");
      if (ctx.tenantId === null) throw new Error("TENANT_REQUIRED");
      await recordOwnerNotification(db, `tenant-dev:${randomUUID()}`,
        { kind: "email", function: "development" }, `DMC development request: ${request}`);
      return json({ status: "SUBMITTED", screen: "/ai-center?tab=development" });
    }, input => {
      const v = object(input);
      only(v, ["request"]);
      if (typeof v.request !== "string" || !v.request.trim() || v.request.length > 2000) throw new Error("INVALID_INPUT");
    }),
  ];
}
