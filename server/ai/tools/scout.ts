// AG6 (#334): read-only search analytics tools for the 4SCOUT agent.
// Every query is scoped by the run tenant: a DMC sees only its own and its sub-agencies' searches.
// A change is never executed here; proposeSearchAction is medium risk and must pass the approval gate.
import type { AgentTool, ToolContext } from "../runtime";
import type { Db } from "../store";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIONS = ["request_allotment", "adjust_price", "open_sale", "flag_demand"] as const;

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const string = (value: unknown, max: number): string => {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("INVALID_INPUT");
  return value.trim();
};
const date = (value: unknown): string => {
  if (typeof value !== "string" || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) throw new Error("INVALID_DATE");
  return value;
};
const isoDay = (value: Date): string => value.toISOString().slice(0, 10);
const schema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });
const json = (rows: unknown): string => JSON.stringify(rows);

interface Period { from: string; to: string }
const period = (input: unknown): Period => {
  const value = object(input);
  if (Object.keys(value).some(key => key !== "from" && key !== "to")) throw new Error("INVALID_INPUT");
  const to = value.to === undefined ? isoDay(new Date()) : date(value.to);
  const from = value.from === undefined ? isoDay(new Date(Date.now() - 7 * 86_400_000)) : date(value.from);
  if (from > to) throw new Error("INVALID_DATE_RANGE");
  return { from, to };
};
const weeks = (input: unknown): number => {
  const value = object(input);
  if (Object.keys(value).some(key => key !== "weeks")) throw new Error("INVALID_INPUT");
  const count = value.weeks === undefined ? 1 : value.weeks;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 12) throw new Error("INVALID_WEEKS");
  return count;
};

/** Adds the tenant predicate and its parameter. Operator runs (tenantId null) see every DMC. */
const tenantScope = (ctx: ToolContext, params: unknown[]): string => {
  if (ctx.tenantId === null) return "";
  params.push(ctx.tenantId);
  const n = params.length;
  return `AND (q.agency_id = $${n}::uuid OR q.agency_id IN (SELECT a.id FROM agencies a WHERE a.parent_agency_id = $${n}::uuid))`;
};

const build = (
  name: string,
  description: string,
  input_schema: Record<string, unknown>,
  validate: (input: unknown) => void,
  run: AgentTool["run"],
  risk: AgentTool["risk"] = "low",
  summarize?: AgentTool["summarize"],
): AgentTool => ({ name, description, input_schema, risk, validate, run, ...(summarize ? { summarize } : {}) });

const periodTool = (name: string, description: string, query: (from: string, to: string, scope: string, params: unknown[]) => Promise<any[]>) =>
  build(name, description, schema({ from: { type: "string", format: "date" }, to: { type: "string", format: "date" } }),
    period,
    async (input, ctx) => {
      const { from, to } = period(input);
      const params: unknown[] = [from, to];
      const scope = tenantScope(ctx, params);
      return json(await query(from, to, scope, params));
    });

export function scoutTools(db: Db): AgentTool[] {
  return [
    periodTool(
      "topSearchedDestinations",
      "Top searched destinations with search and zero-result counts. Read-only.",
      (from, to, scope, params) => db.query(
        `SELECT q.region_id,
                COUNT(*)::int AS searches,
                COUNT(*) FILTER (WHERE q.zero_result)::int AS zero_results,
                COUNT(*) FILTER (WHERE q.booked_booking_id IS NOT NULL)::int AS booked
           FROM query_log q
          WHERE q.region_id IS NOT NULL
            AND q.created_at >= $1::date AND q.created_at < ($2::date + INTERVAL '1 day')
            ${scope}
          GROUP BY q.region_id
          ORDER BY searches DESC, q.region_id
          LIMIT 20`,
        params,
      ).then(r => r.rows),
    ),
    periodTool(
      "topSearchedHotels",
      "Top searched hotels with search and zero-result counts. Read-only.",
      (from, to, scope, params) => db.query(
        `SELECT q.hotel_id, h.name AS hotel_name,
                COUNT(*)::int AS searches,
                COUNT(*) FILTER (WHERE q.zero_result)::int AS zero_results
           FROM query_log q
           LEFT JOIN hotels h ON h.id = q.hotel_id
          WHERE q.hotel_id IS NOT NULL
            AND q.created_at >= $1::date AND q.created_at < ($2::date + INTERVAL '1 day')
            ${scope}
          GROUP BY q.hotel_id, h.name
          ORDER BY searches DESC, hotel_name
          LIMIT 20`,
        params,
      ).then(r => r.rows),
    ),
    periodTool(
      "zeroResultSearches",
      "Searches that returned no result, grouped by destination and check-in date. Read-only.",
      (from, to, scope, params) => db.query(
        `SELECT q.region_id, q.check_in::text AS check_in,
                COUNT(*)::int AS searches,
                MAX(q.created_at) AS last_searched_at
           FROM query_log q
          WHERE q.zero_result
            AND q.created_at >= $1::date AND q.created_at < ($2::date + INTERVAL '1 day')
            ${scope}
          GROUP BY q.region_id, q.check_in
          ORDER BY searches DESC, q.region_id, q.check_in
          LIMIT 50`,
        params,
      ).then(r => r.rows),
    ),
    periodTool(
      "lostDemand",
      "Searched but not booked (lost demand) per destination and check-in date. Read-only.",
      (from, to, scope, params) => db.query(
        `SELECT q.region_id, q.check_in::text AS check_in,
                COUNT(*)::int AS searches,
                COUNT(*) FILTER (WHERE q.zero_result)::int AS zero_results
           FROM query_log q
          WHERE q.region_id IS NOT NULL AND q.booked_booking_id IS NULL
            AND q.created_at >= $1::date AND q.created_at < ($2::date + INTERVAL '1 day')
            ${scope}
          GROUP BY q.region_id, q.check_in
          ORDER BY searches DESC, q.region_id, q.check_in
          LIMIT 50`,
        params,
      ).then(r => r.rows),
    ),
    build(
      "weeklySearchSummary",
      "Weekly summary of searches, zero results, bookings and lost demand. Read-only.",
      schema({ weeks: { type: "integer", minimum: 1, maximum: 12 } }),
      weeks,
      async (input, ctx) => {
        const count = weeks(input);
        const params: unknown[] = [count];
        const scope = tenantScope(ctx, params);
        const rows = (await db.query(
          `SELECT date_trunc('week', q.created_at)::date::text AS week_start,
                  COUNT(*)::int AS searches,
                  COUNT(*) FILTER (WHERE q.zero_result)::int AS zero_results,
                  COUNT(*) FILTER (WHERE q.booked_booking_id IS NOT NULL)::int AS booked,
                  COUNT(*) FILTER (WHERE q.booked_booking_id IS NULL)::int AS lost
             FROM query_log q
            WHERE q.created_at >= now() - ($1::int * INTERVAL '1 week')
              ${scope}
            GROUP BY 1
            ORDER BY 1`,
          params,
        )).rows;
        return json(rows);
      },
    ),
    build(
      "proposeSearchAction",
      "Propose a commercial action from search demand. Never executes; it waits for owner or DMC admin approval.",
      schema({
        action: { type: "string", enum: ACTIONS },
        region_id: { type: "string", maxLength: 200 },
        check_in: { type: "string", format: "date" },
        reason: { type: "string", maxLength: 500 },
      }, ["action", "region_id", "check_in", "reason"]),
      input => {
        const value = object(input);
        const allowed = ["action", "region_id", "check_in", "reason"];
        if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error("INVALID_INPUT");
        if (typeof value.action !== "string" || !(ACTIONS as readonly string[]).includes(value.action)) throw new Error("INVALID_INPUT");
        string(value.region_id, 200);
        date(value.check_in);
        string(value.reason, 500);
      },
      async () => { throw new Error("APPROVAL_REQUIRED"); },
      "medium",
      input => `Search action for ${string(object(input).region_id, 200)}`,
    ),
  ];
}
