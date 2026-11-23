// AG8 4CARE (Phase 8a+, S1.21): read-only CRM brief tools over a DMC's own book.
// Churn-risk accounts (S1-181), stalled pipeline (S1-183), overdue reminders (S1-184) and support
// items near SLA (S1-185/186). A DMC sees only its own book; the operator (tenantId null) sees all.
// A CRM change is never executed here: proposeCrmAction is medium risk and waits in the approval queue.
import type { AgentTool } from "../runtime";
import type { Db } from "../store";

export const CARE_AGENT_ID = "4care";
export const CARE_TOOL_RISKS = {
  crmBrief: "low",
  churnRiskAccounts: "low",
  stalledOpportunities: "low",
  overdueReminders: "low",
  supportItemsNearSla: "low",
  accountBrief: "low",
  proposeCrmAction: "medium",
  draftCrmFollowUp: "medium",
} as const;

const WINDOW_DAYS = 30;
const CHURN_DROP = 0.25;
const SLA_HOURS = 24;
const SLA_NEAR_HOURS = SLA_HOURS * 0.75;
const DEFAULT_STALL_DAYS = 14;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const string = (value: unknown, max: number, required = true): string | null => {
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
const json = (value: unknown): string => JSON.stringify(value);

const idField = { type: "string", format: "uuid" };
const nowField = { type: "string", format: "date-time" };

const churnRows = async (db: Db, tenantId: string | null, now: string): Promise<any[]> => {
  const { rows } = await db.query(
    `WITH scope AS (
       SELECT a.id, a.name
         FROM agencies a
        WHERE ($1::uuid IS NULL AND a.parent_agency_id IS NOT NULL)
           OR ($1::uuid IS NOT NULL AND a.parent_agency_id = $1::uuid)
     ),
     sales AS (
       SELECT b.agency_id,
              COALESCE(SUM(b.total) FILTER (WHERE b.created_at >= $2::timestamptz - interval '${WINDOW_DAYS} days'), 0) AS current_revenue,
              COALESCE(SUM(b.total) FILTER (WHERE b.created_at >= $2::timestamptz - interval '${WINDOW_DAYS * 2} days'
                                              AND b.created_at <  $2::timestamptz - interval '${WINDOW_DAYS} days'), 0) AS previous_revenue
         FROM bookings b
        WHERE b.created_at >= $2::timestamptz - interval '${WINDOW_DAYS * 2} days'
          AND b.status NOT IN ('cancelled','rejected')
        GROUP BY b.agency_id
     ),
     searches AS (
       SELECT q.agency_id,
              COUNT(*) FILTER (WHERE q.created_at >= $2::timestamptz - interval '${WINDOW_DAYS} days')::int AS current_searches,
              COUNT(*) FILTER (WHERE q.created_at >= $2::timestamptz - interval '${WINDOW_DAYS * 2} days'
                                 AND q.created_at <  $2::timestamptz - interval '${WINDOW_DAYS} days')::int AS previous_searches
         FROM query_log q
        WHERE q.created_at >= $2::timestamptz - interval '${WINDOW_DAYS * 2} days'
          AND q.agency_id IS NOT NULL
        GROUP BY q.agency_id
     ),
     joined AS (
       SELECT s.id AS account_id, s.name AS account_name,
              COALESCE(sa.current_revenue, 0)::numeric AS revenue_current,
              COALESCE(sa.previous_revenue, 0)::numeric AS revenue_previous,
              COALESCE(se.current_searches, 0)::int AS searches_current,
              COALESCE(se.previous_searches, 0)::int AS searches_previous,
              CASE WHEN COALESCE(sa.previous_revenue, 0) > 0
                   THEN ROUND(((COALESCE(sa.previous_revenue, 0) - COALESCE(sa.current_revenue, 0))
                               / sa.previous_revenue * 100)::numeric, 1)
                   ELSE 0 END AS sales_drop_pct,
              CASE WHEN COALESCE(se.previous_searches, 0) > 0
                   THEN ROUND(((COALESCE(se.previous_searches, 0) - COALESCE(se.current_searches, 0))::numeric
                               / se.previous_searches * 100), 1)
                   ELSE 0 END AS search_drop_pct,
              ARRAY_REMOVE(ARRAY[
                CASE WHEN COALESCE(sa.previous_revenue, 0) > 0
                      AND (COALESCE(sa.previous_revenue, 0) - COALESCE(sa.current_revenue, 0)) / sa.previous_revenue >= ${CHURN_DROP}
                     THEN 'sales_drop' END,
                CASE WHEN COALESCE(se.previous_searches, 0) > 0
                      AND (COALESCE(se.previous_searches, 0) - COALESCE(se.current_searches, 0))::numeric / se.previous_searches >= ${CHURN_DROP}
                     THEN 'search_drop' END
              ], NULL) AS reasons
         FROM scope s
         LEFT JOIN sales sa ON sa.agency_id = s.id
         LEFT JOIN searches se ON se.agency_id = s.id
     )
     SELECT *, ${WINDOW_DAYS} AS window_days
       FROM joined
      WHERE cardinality(reasons) > 0
      ORDER BY account_id`,
    [tenantId, now],
  );
  return rows;
};

const stalledRows = async (db: Db, tenantId: string | null, now: string): Promise<any[]> => {
  const { rows } = await db.query(
    `WITH base AS (
       SELECT o.id AS opportunity_id, o.name, o.stage, o.account_agency_id, o.stage_since, o.next_step,
              FLOOR(EXTRACT(EPOCH FROM ($1::timestamptz - o.stage_since)) / 86400)::int AS days_in_stage,
              COALESCE(cs.stall_days, ${DEFAULT_STALL_DAYS}) AS stall_days
         FROM crm_opportunities o
         LEFT JOIN crm_settings cs ON cs.agency_id = o.agency_id
        WHERE o.stage NOT IN ('lost','active_customer')
          AND ($2::uuid IS NULL OR o.agency_id = $2::uuid)
     )
     SELECT * FROM base
      WHERE days_in_stage >= stall_days
      ORDER BY days_in_stage DESC, opportunity_id`,
    [now, tenantId],
  );
  return rows;
};

const overdueRows = async (db: Db, tenantId: string | null, now: string): Promise<any[]> => {
  const { rows } = await db.query(
    `SELECT r.id AS reminder_id, rr.trigger, r.subject_type, r.subject_id, r.recipient_agency_id,
            r.period_key::text AS period_key, r.send_on::text AS send_on,
            (($1::timestamptz)::date - r.send_on)::int AS days_overdue
       FROM crm_reminders r
       JOIN crm_reminder_rules rr ON rr.id = r.rule_id
      WHERE r.state = 'scheduled'
        AND r.send_on <= ($1::timestamptz)::date
        AND ($2::uuid IS NULL OR r.owner_agency_id = $2::uuid)
      ORDER BY r.send_on, r.id`,
    [now, tenantId],
  );
  return rows;
};

const nearSlaRows = async (db: Db, tenantId: string | null, now: string): Promise<any[]> => {
  const { rows } = await db.query(
    `WITH base AS (
       SELECT e.id AS exception_id, e.reason, e.created_at, sb.booking_id, b.booking_no,
              b.check_in::text AS check_in, h.owner_agency_id,
              ROUND(EXTRACT(EPOCH FROM ($1::timestamptz - e.created_at)) / 3600.0, 1) AS hours_open
         FROM supplier_exceptions e
         JOIN supplier_bookings sb ON sb.id = e.supplier_booking_id
         JOIN bookings b ON b.id = sb.booking_id
         JOIN hotels h ON h.id = b.hotel_id
        WHERE e.resolved_at IS NULL
          AND (($2::uuid IS NULL OR h.owner_agency_id = $2::uuid)
               OR EXISTS (SELECT 1 FROM agencies a
                           WHERE a.parent_agency_id = $2::uuid AND a.id = b.agency_id))
     )
     SELECT * FROM base
      WHERE hours_open >= ${SLA_NEAR_HOURS}
      ORDER BY check_in ASC, exception_id`,
    [now, tenantId],
  );
  return rows;
};

const build = (
  name: keyof typeof CARE_TOOL_RISKS,
  description: string,
  input_schema: Record<string, unknown>,
  validate: (input: any) => void,
  run: AgentTool["run"],
  summarize?: AgentTool["summarize"],
): AgentTool => ({
  name, description, input_schema, risk: CARE_TOOL_RISKS[name], validate, run,
  ...(summarize ? { summarize } : {}),
});

const nowOnly = (input: unknown): string => {
  const v = object(input);
  if (Object.keys(v).some(k => k !== "now")) throw new Error("INVALID_INPUT");
  return instant(v.now);
};

export function careTools(db: Db): AgentTool[] {
  return [
    build(
      "crmBrief",
      "Daily CRM brief: churn-risk accounts, stalled deals, overdue reminders and support items near SLA. Read-only.",
      schema({ now: nowField }),
      input => { nowOnly(input); },
      async (input, ctx) => {
        const now = nowOnly(input);
        const [churn, stalled, overdue, sla] = await Promise.all([
          churnRows(db, ctx.tenantId, now),
          stalledRows(db, ctx.tenantId, now),
          overdueRows(db, ctx.tenantId, now),
          nearSlaRows(db, ctx.tenantId, now),
        ]);
        return json({
          tenant_id: ctx.tenantId,
          as_of: now,
          churn_risk: churn,
          stalled_deals: stalled,
          overdue_reminders: overdue,
          near_sla_items: sla,
          counts: {
            churn_risk: churn.length,
            stalled_deals: stalled.length,
            overdue_reminders: overdue.length,
            near_sla_items: sla.length,
          },
        });
      },
    ),

    build(
      "churnRiskAccounts",
      "Accounts whose sales or searches fell against the previous 30-day window. Read-only.",
      schema({ now: nowField }),
      input => { nowOnly(input); },
      async (input, ctx) => json(await churnRows(db, ctx.tenantId, nowOnly(input))),
    ),

    build(
      "stalledOpportunities",
      "Open pipeline deals that sat longer than the DMC's stall_days. Read-only.",
      schema({ now: nowField }),
      input => { nowOnly(input); },
      async (input, ctx) => json(await stalledRows(db, ctx.tenantId, nowOnly(input))),
    ),

    build(
      "overdueReminders",
      "Scheduled reminders whose send date has passed. Read-only.",
      schema({ now: nowField }),
      input => { nowOnly(input); },
      async (input, ctx) => json(await overdueRows(db, ctx.tenantId, nowOnly(input))),
    ),

    build(
      "supportItemsNearSla",
      "Open supplier cases that passed 75% of the 24-hour SLA, nearest check-in first. Read-only.",
      schema({ now: nowField }),
      input => { nowOnly(input); },
      async (input, ctx) => json(await nearSlaRows(db, ctx.tenantId, nowOnly(input))),
    ),

    build(
      "accountBrief",
      "One account's churn risk and stalled deals. Cross-tenant reads answer NOT_FOUND. Read-only.",
      schema({ account_id: idField, now: nowField }, ["account_id"]),
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => !["account_id", "now"].includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.account_id);
        instant(v.now);
      },
      async (input, ctx) => {
        const v = object(input);
        const accountId = uuid(v.account_id);
        const now = instant(v.now);
        const account = (await db.query(
          `SELECT a.id, a.name, a.type, a.parent_agency_id
             FROM agencies a
            WHERE a.id = $1
              AND ($2::uuid IS NULL OR a.id = $2::uuid OR a.parent_agency_id = $2::uuid)`,
          [accountId, ctx.tenantId],
        )).rows[0];
        if (!account) return json({ error: "NOT_FOUND" });
        const book = account.parent_agency_id ?? account.id;
        const churn = (await churnRows(db, ctx.tenantId, now)).find((r: any) => r.account_id === accountId) ?? null;
        const stalled = (await stalledRows(db, ctx.tenantId, now))
          .filter((r: any) => r.account_agency_id === accountId);
        return json({
          account_id: account.id,
          account_name: account.name,
          tenant_id: book,
          as_of: now,
          churn_risk: churn,
          stalled_deals: stalled,
        });
      },
    ),

    build(
      "proposeCrmAction",
      "Propose a CRM change for human approval. Never executes; the agent must not retry it.",
      schema({
        opportunity_id: idField,
        action: { type: "string", maxLength: 60 },
        note: { type: "string", maxLength: 500 },
      }, ["opportunity_id", "action"]),
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => !["opportunity_id", "action", "note"].includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.opportunity_id);
        string(v.action, 60);
        string(v.note, 500, false);
      },
      // A proposal is queued by runtime.ts and the tool body is never reached there. The explicit
      // throw keeps direct callers honest too: a CRM change never runs inside the agent.
      async (input, ctx) => {
        const v = object(input);
        const opportunityId = uuid(v.opportunity_id);
        const row = (await db.query(
          "SELECT agency_id FROM crm_opportunities WHERE id = $1", [opportunityId])).rows[0];
        if (!row) throw new Error("NOT_FOUND");
        if (ctx.tenantId !== null && row.agency_id !== ctx.tenantId) throw new Error("NOT_FOUND");
        throw new Error("APPROVAL_REQUIRED");
      },
      input => {
        const v = object(input);
        return `CRM change ${String(v.action)} for opportunity ${String(v.opportunity_id)}`;
      },
    ),

    build(
      "draftCrmFollowUp",
      "Draft a personal follow-up (reminder or follow-up) to one account's contacts. Queued for human approval; the agent never sends it.",
      schema({
        account_id: idField,
        subject: { type: "string", maxLength: 200 },
        body: { type: "string", maxLength: 4000 },
      }, ["account_id", "subject", "body"]),
      input => {
        const v = object(input);
        if (Object.keys(v).some(k => !["account_id", "subject", "body"].includes(k))) throw new Error("INVALID_INPUT");
        uuid(v.account_id);
        string(v.subject, 200);
        string(v.body, 4000);
      },
      async (input, ctx) => {
        const v = object(input);
        const accountId = uuid(v.account_id);
        const account = (await db.query(
          `SELECT a.id FROM agencies a
            WHERE a.id = $1
              AND ($2::uuid IS NULL OR a.id = $2::uuid OR a.parent_agency_id = $2::uuid)`,
          [accountId, ctx.tenantId],
        )).rows[0];
        if (!account) throw new Error("NOT_FOUND");
        throw new Error("APPROVAL_REQUIRED");
      },
      input => {
        const v = object(input);
        return `Follow-up draft "${String(v.subject).slice(0, 80)}" to account ${String(v.account_id)}`;
      },
    ),
  ];
}
