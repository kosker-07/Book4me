// AG4 4LEDGER: read-only finance tools over the double-entry ledger (050) and the booking book.
// The book split is explicit: the operator book (book_owner_id NULL) settles with DMCs, each DMC's own
// book (book_owner_id = DMC) carries its sub-agencies. Nothing here posts or changes money; a collection
// reminder leaves as a medium-risk proposal that a human approves.
import type { AgentTool } from "../runtime";
import type { Db } from "../store";

export const LEDGER_AGENT_ID = "4ledger";

export const LEDGER_TOOL_RISKS = {
  overdueDmcBalances: "low",
  ledgerBookingMismatches: "low",
  supplierPayableGaps: "low",
  bookBalances: "low",
  proposeCollectionReminder: "medium",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

const uuid = (value: unknown): string => {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error("INVALID_UUID");
  return value;
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_INPUT");
  return value as Record<string, unknown>;
};
const allowedKeys = (value: Record<string, unknown>, keys: string[]): void => {
  if (Object.keys(value).some(key => !keys.includes(key))) throw new Error("INVALID_INPUT");
};
const dateOnly = (value: unknown): string => {
  if (value === undefined || value === null) return new Date().toISOString().slice(0, 10);
  if (typeof value !== "string" || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) throw new Error("INVALID_DATE");
  return value;
};
const currency = (value: unknown): string => {
  if (typeof value !== "string" || !CURRENCY_RE.test(value)) throw new Error("INVALID_CURRENCY");
  return value;
};
const amount = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 100_000_000) throw new Error("INVALID_AMOUNT");
  return value;
};
const note = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim() || value.length > 500) throw new Error("INVALID_INPUT");
  return value.trim();
};
const schema = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: "object", properties, required, additionalProperties: false });
const json = (value: unknown): string => JSON.stringify(value).slice(0, 8000);

/** The book a run may read: NULL = the operator book, a tenant id = that DMC's own book. */
const bookFilter = "((($1::uuid IS NULL AND le.book_owner_id IS NULL) OR le.book_owner_id = $1::uuid))";

// Age first, then sum: a not-yet-due booking must never inflate the overdue total.
const OVERDUE_SQL = `WITH open_lines AS (
    SELECT l.party_agency_id AS agency_id, le.currency, l.debit - l.credit AS amount,
           (b.check_in - ((rp.payment_terms->>'dueDaysBeforeCheckIn')::int)) AS due_date
      FROM ledger_entries le
      JOIN ledger_lines l ON l.entry_id = le.id
      JOIN bookings b ON b.id = le.booking_id
      JOIN rate_plans rp ON rp.id = b.rate_plan_id
     WHERE ${bookFilter}
       AND l.party_agency_id IS NOT NULL
       AND jsonb_typeof(rp.payment_terms->'dueDaysBeforeCheckIn') = 'number'
       AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.reverses_id = le.id)
       AND (b.check_in - ((rp.payment_terms->>'dueDaysBeforeCheckIn')::int)) < $2::date
  )
  SELECT agency_id, currency, SUM(amount)::text AS open_total, MIN(due_date)::text AS due_date,
         ($2::date - MIN(due_date))::int AS days_overdue
    FROM open_lines
   GROUP BY agency_id, currency
  HAVING SUM(amount) > 0
   ORDER BY days_overdue DESC, agency_id`;

const BALANCES_SQL = `SELECT l.party_agency_id AS party_agency_id, le.currency,
         SUM(l.debit - l.credit)::text AS balance
    FROM ledger_entries le
    JOIN ledger_lines l ON l.entry_id = le.id
   WHERE ${bookFilter} AND l.party_agency_id IS NOT NULL
   GROUP BY l.party_agency_id, le.currency
  HAVING SUM(l.debit - l.credit) <> 0
   ORDER BY l.party_agency_id, le.currency`;

/** A DMC book only holds buyers whose parent DMC is that tenant; the operator book holds every sale. */
const MISMATCH_DMC_SQL = `SELECT b.id AS booking_id, b.booking_no, b.status, b.currency, 'missing_entry' AS reason
    FROM bookings b
    JOIN agencies a ON a.id = b.agency_id
   WHERE b.status = 'approved'
     AND COALESCE(a.parent_agency_id, a.id) = $1::uuid
     AND EXISTS (SELECT 1 FROM booking_nights n WHERE n.booking_id = b.id AND n.sell_price * n.rooms > 0)
     AND NOT EXISTS (SELECT 1 FROM ledger_entries le WHERE le.booking_id = b.id AND le.book_owner_id = $1::uuid)
   ORDER BY b.id`;

const MISMATCH_OPERATOR_SQL = `SELECT b.id AS booking_id, b.booking_no, b.status, b.currency, 'missing_entry' AS reason
    FROM bookings b
   WHERE b.status = 'approved'
     AND EXISTS (SELECT 1 FROM booking_nights n WHERE n.booking_id = b.id AND n.sell_price * n.rooms > 0)
     AND NOT EXISTS (SELECT 1 FROM ledger_entries le WHERE le.booking_id = b.id AND le.book_owner_id IS NULL)
   ORDER BY b.id`;

const SUPPLIER_GAP_DMC_SQL = `SELECT b.id AS booking_id, b.booking_no, b.currency, sb.supplier_code, sb.state
    FROM supplier_bookings sb
    JOIN bookings b ON b.id = sb.booking_id
    JOIN agencies a ON a.id = b.agency_id
   WHERE sb.state = 'CONFIRMED'
     AND COALESCE(a.parent_agency_id, a.id) = $1::uuid
     AND NOT EXISTS (SELECT 1 FROM ledger_entries le WHERE le.booking_id = b.id AND le.book_owner_id = $1::uuid)
   ORDER BY b.id`;

const SUPPLIER_GAP_OPERATOR_SQL = `SELECT b.id AS booking_id, b.booking_no, b.currency, sb.supplier_code, sb.state
    FROM supplier_bookings sb
    JOIN bookings b ON b.id = sb.booking_id
   WHERE sb.state = 'CONFIRMED'
     AND NOT EXISTS (SELECT 1 FROM ledger_entries le WHERE le.booking_id = b.id AND le.book_owner_id IS NULL)
   ORDER BY b.id`;

/** The package gate: the agent row must exist and the tenant must own the `agent` module. NULL = operator. */
export async function ledgerAvailable(db: Db, tenantId: string | null): Promise<boolean> {
  const agent = (await db.query("SELECT enabled FROM ai_agents WHERE id=$1", [LEDGER_AGENT_ID])).rows[0];
  if (!agent || agent.enabled !== true) return false;
  if (tenantId === null) return true;
  const agency = (await db.query(
    "SELECT type, package_id FROM agencies WHERE id=$1", [tenantId])).rows[0];
  if (!agency || agency.type !== "master" || !agency.package_id) return false;
  const module = (await db.query(
    "SELECT enabled FROM package_modules WHERE package_id=$1 AND module='agent'", [agency.package_id])).rows[0];
  return module?.enabled === true;
}

const build = (
  name: keyof typeof LEDGER_TOOL_RISKS,
  description: string,
  input_schema: Record<string, unknown>,
  run: AgentTool["run"],
  validate?: (input: any) => void,
  extra?: Pick<AgentTool, "summarize" | "amountEur" | "ownerOnly">,
): AgentTool => ({
  name, description, input_schema, risk: LEDGER_TOOL_RISKS[name], run,
  ...(validate ? { validate } : {}), ...(extra ?? {}),
});

export function ledgerTools(db: Db): AgentTool[] {
  return [
    build("overdueDmcBalances",
      "List open debit balances with a due date in the past, aged by the rate plan's due days. " +
      "The operator reads the operator book; a DMC reads its own book.",
      schema({ asOf: { type: "string", format: "date" } }),
      async (input, ctx) => {
        const v = object(input);
        if (!(await ledgerAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
        return json((await db.query(OVERDUE_SQL, [ctx.tenantId, dateOnly(v.asOf)])).rows);
      },
      input => {
        const v = object(input);
        allowedKeys(v, ["asOf"]);
        dateOnly(v.asOf);
      }),

    build("bookBalances",
      "List every party's open balance in this book (debit minus credit), per currency.",
      schema({}),
      async (_input, ctx) => {
        if (!(await ledgerAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
        return json((await db.query(BALANCES_SQL, [ctx.tenantId])).rows);
      },
      input => allowedKeys(object(input), [])),

    build("ledgerBookingMismatches",
      "Name approved, priced bookings that should have a ledger entry in this book but have none.",
      schema({}),
      async (_input, ctx) => {
        if (!(await ledgerAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
        const sql = ctx.tenantId === null ? MISMATCH_OPERATOR_SQL : MISMATCH_DMC_SQL;
        const params = ctx.tenantId === null ? [] : [ctx.tenantId];
        return json((await db.query(sql, params)).rows);
      },
      input => allowedKeys(object(input), [])),

    build("supplierPayableGaps",
      "Name CONFIRMED supplier bookings with no journal entry in this book, so a payable may be missing.",
      schema({}),
      async (_input, ctx) => {
        if (!(await ledgerAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
        const sql = ctx.tenantId === null ? SUPPLIER_GAP_OPERATOR_SQL : SUPPLIER_GAP_DMC_SQL;
        const params = ctx.tenantId === null ? [] : [ctx.tenantId];
        return json((await db.query(sql, params)).rows);
      },
      input => allowedKeys(object(input), [])),

    build("proposeCollectionReminder",
      "Propose a collection reminder for an overdue balance. A human decides; the agent never sends e-mail.",
      schema({
        agency_id: { type: "string", format: "uuid" },
        currency: { type: "string", pattern: "^[A-Z]{3}$" },
        amount: { type: "number", exclusiveMinimum: 0 },
        note: { type: "string", maxLength: 500 },
      }, ["agency_id", "currency", "amount"]),
      async (input, ctx) => {
        if (!(await ledgerAvailable(db, ctx.tenantId))) throw new Error("AGENT_LOCKED");
        // Reaching run() means something tried to execute the proposal directly. Only the approval queue applies it.
        const v = object(input);
        throw new Error(`APPROVAL_REQUIRED:proposeCollectionReminder:${String(v.agency_id)}`);
      },
      input => {
        const v = object(input);
        allowedKeys(v, ["agency_id", "currency", "amount", "note"]);
        uuid(v.agency_id);
        currency(v.currency);
        amount(v.amount);
        if (v.note !== undefined) note(v.note);
      },
      {
        summarize: input => {
          const v = input as Record<string, unknown>;
          return `Collection reminder ${String(v.amount)} ${String(v.currency)} to agency ${String(v.agency_id)}`;
        },
        amountEur: input => {
          const v = input as Record<string, unknown>;
          return v.currency === "EUR" && typeof v.amount === "number" ? v.amount : undefined;
        },
      }),
  ];
}
