// Operator ATLAS can search its own operational data and fetch the matching records. Read-only, and every
// query is scoped to the caller's tenant when one exists; the operator (tenant null) sees the whole platform.
import type { Db } from "../store";
import type { AgentTool } from "../runtime";

export const ATLAS_DATA_KINDS = [
  "booking", "hotel", "contract", "price", "allotment", "agency",
  "ledger", "credit", "crm", "case", "audit", "query_log", "report",
] as const;
export type AtlasDataKind = (typeof ATLAS_DATA_KINDS)[number];

/** Operator-only tables. A DMC-scoped caller never sees them, even when the row names its own tenant. */
const OPERATOR_ONLY = new Set<AtlasDataKind>(["audit", "query_log"]);

interface QueryArgs { query: string | null; id: string | null; tenantId: string | null; limit: number }

const like = (query: string | null): string => "%" + (query ?? "").replace(/[%_]/g, ch => "\\" + ch) + "%";

const SQL: Record<Exclude<AtlasDataKind, never>, (a: QueryArgs) => { sql: string; params: any[] }> = {
  booking: a => ({
    sql: `SELECT b.id, b.booking_no, b.status, b.check_in, b.check_out, b.total, b.currency,
            b.created_at, h.name AS hotel_name, ag.name AS agency_name
      FROM bookings b JOIN hotels h ON h.id = b.hotel_id JOIN agencies ag ON ag.id = b.agency_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR b.id = $2)
        AND ($3::text IS NULL OR b.booking_no ILIKE $3 OR h.name ILIKE $3 OR ag.name ILIKE $3)
      ORDER BY b.created_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  hotel: a => ({
    sql: `SELECT h.id, h.name, h.location, h.status, h.owner_agency_id, ag.name AS owner_name
      FROM hotels h JOIN agencies ag ON ag.id = h.owner_agency_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR h.id = $2)
        AND ($3::text IS NULL OR h.name ILIKE $3 OR h.location ILIKE $3)
      ORDER BY h.name LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  contract: a => ({
    sql: `SELECT c.id, c.code, c.name, c.status, c.valid_from, c.valid_to, c.currency, h.id AS hotel_id, h.name AS hotel_name
      FROM hotel_contracts c JOIN hotels h ON h.id = c.hotel_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR c.id = $2)
        AND ($3::text IS NULL OR c.code ILIKE $3 OR c.name ILIKE $3 OR h.name ILIKE $3)
      ORDER BY c.valid_from DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  price: a => ({
    sql: `SELECT i.rate_plan_id, i.stay_date, i.price, rp.currency, rp.board_name,
            h.id AS hotel_id, h.name AS hotel_name
      FROM inventory_daily i JOIN rate_plans rp ON rp.id = i.rate_plan_id
        JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR i.rate_plan_id = $2)
        AND ($3::text IS NULL OR h.name ILIKE $3 OR rp.board_name ILIKE $3)
      ORDER BY i.stay_date DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  allotment: a => ({
    sql: `SELECT i.rate_plan_id, i.stay_date, i.allotment, rp.board_name,
            h.id AS hotel_id, h.name AS hotel_name
      FROM inventory_daily i JOIN rate_plans rp ON rp.id = i.rate_plan_id
        JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR i.rate_plan_id = $2)
        AND ($3::text IS NULL OR h.name ILIKE $3 OR rp.board_name ILIKE $3)
      ORDER BY i.stay_date DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  agency: a => ({
    sql: `SELECT ag.id, ag.name, ag.type, ag.active, ag.created_at
      FROM agencies ag
      WHERE ($1::uuid IS NULL OR ag.id = $1) AND ($2::uuid IS NULL OR ag.id = $2)
        AND ($3::text IS NULL OR ag.name ILIKE $3)
      ORDER BY ag.name LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  ledger: a => ({
    sql: `SELECT e.id, e.kind, e.currency, e.description, e.posted_at, e.book_owner_id
      FROM ledger_entries e
      WHERE ($1::uuid IS NULL OR e.book_owner_id = $1) AND ($2::uuid IS NULL OR e.id = $2)
        AND ($3::text IS NULL OR e.description ILIKE $3)
      ORDER BY e.posted_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  credit: a => ({
    sql: `SELECT ag.id, ag.name, ag.type, ag.credit_limit_eur, ag.active
      FROM agencies ag
      WHERE ($1::uuid IS NULL OR ag.id = $1 OR ag.parent_agency_id = $1) AND ($2::uuid IS NULL OR ag.id = $2)
        AND ($3::text IS NULL OR ag.name ILIKE $3)
      ORDER BY ag.name LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  crm: a => ({
    sql: `SELECT o.id, o.name, o.stage, o.agency_id, o.account_agency_id, o.created_at
      FROM crm_opportunities o
      WHERE ($1::uuid IS NULL OR o.agency_id = $1) AND ($2::uuid IS NULL OR o.id = $2)
        AND ($3::text IS NULL OR o.name ILIKE $3)
      ORDER BY o.created_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  case: a => ({
    sql: `SELECT s.id, s.tenant_id, s.operator_id, s.token_version, s.expires_at
      FROM operator_support_sessions s
      WHERE ($1::uuid IS NULL OR s.tenant_id = $1) AND ($2::uuid IS NULL OR s.id = $2)
        AND ($3::text IS NULL OR s.token_digest ILIKE $3)
      ORDER BY s.expires_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  audit: a => ({
    sql: `SELECT a.id, a.agent_id, a.tenant_id, a.action, a.detail, a.created_at
      FROM ai_audit a
      WHERE ($1::uuid IS NULL OR a.tenant_id = $1) AND ($2::text IS NULL OR a.id::text = $2)
        AND ($3::text IS NULL OR a.action ILIKE $3)
      ORDER BY a.created_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  query_log: a => ({
    sql: `SELECT q.id, q.actor_kind, q.agency_id, q.result_count, q.created_at
      FROM query_log q
      WHERE ($1::uuid IS NULL OR q.agency_id = $1) AND ($2::uuid IS NULL OR q.id = $2)
        AND ($3::text IS NULL OR q.actor_kind ILIKE $3
          OR EXISTS (SELECT 1 FROM agencies ag WHERE ag.id = q.agency_id AND ag.name ILIKE $3))
      ORDER BY q.created_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
  report: a => ({
    sql: `SELECT p.id, p.number, p.version, p.booking_status, p.payment_amount, p.payment_currency,
            p.issued_at, h.name AS hotel_name
      FROM proformas p JOIN bookings b ON b.id = p.booking_id JOIN hotels h ON h.id = b.hotel_id
      WHERE ($1::uuid IS NULL OR h.owner_agency_id = $1) AND ($2::uuid IS NULL OR p.id = $2)
        AND ($3::text IS NULL OR p.number ILIKE $3)
      ORDER BY p.issued_at DESC LIMIT $4`,
    params: [a.tenantId, a.id, a.query ? like(a.query) : null, a.limit],
  }),
};

export function atlasTools(db: Db): AgentTool[] {
  return [{
    name: "findRecord",
    description: "Search and fetch one kind of record: booking, hotel, contract, price, allotment, agency, ledger, credit, crm, case, audit, query_log, report. Always scoped to your tenant.",
    risk: "low",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...ATLAS_DATA_KINDS] },
        query: { type: "string", description: "Free text to search" },
        id: { type: "string", description: "Exact record id" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["kind"],
      additionalProperties: false,
    },
    async run(input: any, ctx: any): Promise<string> {
      const kind = String(input?.kind ?? "");
      if (!(ATLAS_DATA_KINDS as readonly string[]).includes(kind)) throw new Error("INVALID_KIND");
      if (typeof input?.id === "string" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.id))
        throw new Error("INVALID_ID");
      const tenantId: string | null = ctx?.tenantId ?? null;
      if (tenantId !== null && OPERATOR_ONLY.has(kind as AtlasDataKind)) {
        return JSON.stringify({ kind, found: false, items: [], message: "not found" });
      }
      const queryText = typeof input?.query === "string" ? input.query.trim().slice(0, 200) || null : null;
      const limit = Math.min(Math.max(Number(input?.limit) || 20, 1), 100);
      const built = SQL[kind as AtlasDataKind]({
        query: queryText, id: typeof input?.id === "string" ? input.id : null, tenantId, limit,
      });
      const rows = (await db.query(built.sql, built.params)).rows;
      const out: Record<string, unknown> = { kind, found: rows.length > 0, items: rows };
      if (!rows.length) out.message = "not found";
      return JSON.stringify(out);
    },
  }];
}

export const ATLAS_COMMAND_TOOL_RISKS = {
  closeDmcForSale: "medium",
  openDmcForSale: "medium",
  setQueryLimits: "medium",
} as const;

/** A command tool is medium risk: the runtime queues it and the approval handler applies it. */
const commandTool = (name: string, description: string, input_schema: Record<string, unknown>): AgentTool => ({
  name, description, risk: "medium", input_schema,
  summarize: input => `${name}: ${JSON.stringify(input).slice(0, 200)}`,
  run: async () => { throw new Error(`APPROVAL_REQUIRED:${name}`); },
});

const AGENCY_SCOPE = {
  type: "object",
  properties: {
    agencyId: { type: "string", format: "uuid" },
    scope: { type: "string", enum: ["market", "distribution", "both"] },
  },
  required: ["agencyId"],
  additionalProperties: false,
};

/**
 * S2 A3a T10/T11: the owner-command surface. Each call becomes one approval_queue row with
 * command_source='owner_command', which applyOwnerCommand decides because the owner typed it.
 */
export function atlasCommandTools(_db: Db): AgentTool[] {
  return [
    commandTool("closeDmcForSale", "Close a DMC for sale: switch its market and BED4BOOK allow rules off and deny its sub-agencies the products other sellers open to everyone.", AGENCY_SCOPE),
    commandTool("openDmcForSale", "Open a DMC for sale again: switch previously closed allow rules back on.", AGENCY_SCOPE),
    commandTool("setQueryLimits", "Set the hourly and daily query limits for one agency.", {
      type: "object",
      properties: {
        agencyId: { type: "string", format: "uuid" },
        limits: {
          type: "object",
          properties: { perHour: { type: "integer", minimum: 1 }, perDay: { type: "integer", minimum: 1 } },
          required: ["perHour", "perDay"],
          additionalProperties: false,
        },
      },
      required: ["agencyId", "limits"],
      additionalProperties: false,
    }),
  ];
}
