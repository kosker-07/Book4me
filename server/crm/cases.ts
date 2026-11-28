// CRM4a (S1.21 §4, S1-185/S1-187): booking cases with SLA escalation and cross-DMC identity masking.
//
// A case is always tied to one booking and belongs to the DMC book that sold it; the DMC that owns the
// booked hotel is the other party. Stages move forward only:
//   opened → investigating → supplier_informed → resolved → closed
// The SLA target comes from crm_case_sla (operator setting, agency override or platform default) and the
// job escalates a past-due case twice: first to the assignee's manager ("authorised"), then — one SLA
// period later — to the DMC owner at the top of the reporting line. The job takes an injected clock and
// never repeats a level.
//
// When the two parties differ, neither sees the other's identity: the buyer sees a masked seller and the
// seller sees a masked buyer, and the process runs through the operator. Supplier and DMC scores go to
// the operator only. Every write appends one audit row; another tenant's case answers 404.
import { Router } from "express";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, Role, roles, uuidParam } from "../http";
import { h } from "../admin-routes";
import { UUID_RE } from "../validation";

export const crmCaseRouter = Router();

const readAccess = [authenticate, roles("master_agency", "system_admin", "back_office")] as const;
const dmcAccess = [authenticate, roles("master_agency")] as const;

export const CASE_STAGES = ["opened", "investigating", "supplier_informed", "resolved", "closed"] as const;
export type CaseStage = (typeof CASE_STAGES)[number];
export const CASE_PRIORITIES = ["low", "normal", "high"] as const;
/** Stages the escalation job still watches; resolved and closed are finished. */
export const OPEN_CASE_STAGES = ["opened", "investigating", "supplier_informed"] as const;
/** The only forward move from each stage. */
export const NEXT_CASE_STAGE: Record<string, string | null> = {
  opened: "investigating", investigating: "supplier_informed", supplier_informed: "resolved",
  resolved: "closed", closed: null
};

const isStage = (v: unknown): v is CaseStage =>
  typeof v === "string" && (CASE_STAGES as readonly string[]).includes(v);
const isPriority = (v: unknown): boolean =>
  typeof v === "string" && (CASE_PRIORITIES as readonly string[]).includes(v);

export type Db = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };
type Escalation = { caseId: string; level: "authorised" | "owner"; userId: string };

const CASE_SQL = `SELECT c.id, c.agency_id, c.counterpart_agency_id, c.booking_id, c.subject, c.description,
                         c.priority, c.stage, c.sla_hours, c.due_at, c.assignee_id, c.escalation_level,
                         c.escalation_at, c.resolved_at, c.closed_at, c.created_at, c.updated_at,
                         to_char(b.check_in, 'YYYY-MM-DD') AS check_in
                    FROM crm_cases c JOIN bookings b ON b.id = c.booking_id`;

/** Reads one case the caller may see: its own book's or one it sells; anything else is a 404. */
async function visibleCase(db: Db, req: AuthedRequest, id: string) {
  const row = (await db.query(`${CASE_SQL} WHERE c.id = $1`, [id])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  if (!isPlatformWide(req.auth!.role) && row.agency_id !== req.auth!.agencyId
      && row.counterpart_agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  return row;
}

function listItem(row: any) {
  return {
    id: row.id, bookingId: row.booking_id, subject: row.subject, priority: row.priority, stage: row.stage,
    dueAt: row.due_at, checkIn: row.check_in, assigneeId: row.assignee_id,
    escalationLevel: row.escalation_level, createdAt: row.created_at
  };
}

/** A party as one side of the case sees it; the other side's identity never leaves the server. */
function party(name: string | null, agencyId: string | null, masked: boolean) {
  return masked ? { name: null, agencyId: null, masked: true } : { name, agencyId, masked: false };
}

/**
 * Derived operational score for one agency: share of its finished cases that closed without escalation
 * (0–100). It is a case-outcome metric, not a supplier scorecard, and stays operator-only.
 */
async function outcomeScore(db: Db, agencyId: string): Promise<number> {
  const row = (await db.query(
    `SELECT count(*)::int AS finished,
            count(*) FILTER (WHERE escalation_level = 'none')::int AS clean
       FROM crm_cases
      WHERE (agency_id = $1 OR counterpart_agency_id = $1) AND stage IN ('resolved', 'closed')`,
    [agencyId])).rows[0];
  return row.finished ? Math.round((row.clean * 100) / row.finished) : 100;
}

async function detail(db: Db, row: any, auth: { role: Role; agencyId: string | null }) {
  const operator = isPlatformWide(auth.role);
  const sameTenant = row.agency_id === row.counterpart_agency_id;
  const buyer = (await db.query("SELECT name FROM agencies WHERE id = $1", [row.agency_id])).rows[0];
  const seller = sameTenant ? buyer
    : (await db.query("SELECT name FROM agencies WHERE id = $1", [row.counterpart_agency_id])).rows[0];
  // S1-187: masking hides the other party, never the DMC's own side.
  const mask = !operator && !sameTenant;
  const buyerMasked = mask && row.agency_id !== auth.agencyId;
  const body: Record<string, unknown> = {
    ...listItem(row), description: row.description, slaHours: Number(row.sla_hours),
    escalationAt: row.escalation_at, resolvedAt: row.resolved_at, closedAt: row.closed_at,
    updatedAt: row.updated_at,
    buyer: party(buyer?.name ?? null, row.agency_id, buyerMasked),
    seller: party(seller?.name ?? null, row.counterpart_agency_id, mask && !buyerMasked)
  };
  if (operator) {
    body.scores = {
      supplier: await outcomeScore(db, row.counterpart_agency_id),
      dmc: await outcomeScore(db, row.agency_id)
    };
  }
  return body;
}

crmCaseRouter.get("/api/crm/cases", ...readAccess, h(async (req, res) => {
  const operator = isPlatformWide(req.auth!.role);
  const rows = (await pool.query(operator
    ? `${CASE_SQL} ORDER BY b.check_in ASC, c.created_at ASC, c.id`
    : `${CASE_SQL} WHERE c.agency_id = $1 OR c.counterpart_agency_id = $1
        ORDER BY b.check_in ASC, c.created_at ASC, c.id`,
    operator ? [] : [req.auth!.agencyId])).rows;
  res.json({ items: rows.map(listItem) });
}));

crmCaseRouter.get("/api/crm/cases/:id", ...readAccess, h(async (req, res) => {
  const row = await visibleCase(pool, req, uuidParam(req));
  res.json(await detail(pool, row, req.auth!));
}));

crmCaseRouter.post("/api/crm/cases", ...dmcAccess, h(async (req, res) => {
  const b = req.body || {};
  if (typeof b.bookingId !== "string" || !UUID_RE.test(b.bookingId)
      || typeof b.subject !== "string" || !b.subject.trim() || b.subject.length > 200
      || !isPriority(b.priority)
      || (b.description !== undefined && (typeof b.description !== "string" || b.description.length > 4000))
      || (b.assigneeId !== undefined && (typeof b.assigneeId !== "string" || !UUID_RE.test(b.assigneeId))))
    throw httpError(400, "INVALID_CASE");

  const booking = (await pool.query(
    `SELECT b.id, b.agency_id, a.type AS agency_type, a.parent_agency_id, h.owner_agency_id
       FROM bookings b JOIN agencies a ON a.id = b.agency_id JOIN hotels h ON h.id = b.hotel_id
      WHERE b.id = $1`, [b.bookingId])).rows[0];
  if (!booking) throw httpError(404, "NOT_FOUND");
  // The case belongs to the DMC book that sold the booking (the sub-agency's parent, or the DMC itself).
  const buyerAgency = booking.agency_type === "sub" ? booking.parent_agency_id : booking.agency_id;
  if (!buyerAgency) throw httpError(404, "NOT_FOUND");
  if (req.auth!.agencyId !== buyerAgency) throw httpError(404, "NOT_FOUND");
  const sellerAgency = booking.owner_agency_id;

  // S1-185: the assignee must be a user of the buyer's book, so escalation never leaves the tenant.
  if (b.assigneeId !== undefined) {
    const user = (await pool.query(
      `SELECT 1 FROM users u JOIN agencies ua ON ua.id = u.agency_id
        WHERE u.id = $1 AND (ua.id = $2 OR ua.parent_agency_id = $2)`, [b.assigneeId, buyerAgency])).rows[0];
    if (!user) throw httpError(404, "NOT_FOUND");
  }

  // The SLA target is the operator setting: agency override first, platform default second.
  const sla = (await pool.query(
    `SELECT hours FROM crm_case_sla WHERE priority = $1 AND (agency_id = $2 OR agency_id IS NULL)
      ORDER BY agency_id NULLS LAST LIMIT 1`, [b.priority, buyerAgency])).rows[0];
  if (!sla) throw httpError(400, "SLA_NOT_CONFIGURED", { reason: "NO_SLA_FOR_PRIORITY" });
  const hours = Number(sla.hours);

  const row = await withTransaction(async client => {
    const inserted = (await client.query(
      `INSERT INTO crm_cases(agency_id, counterpart_agency_id, booking_id, subject, description, priority,
                             sla_hours, due_at, assignee_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7, now() + ($7::int * interval '1 hour'), $8, $9) RETURNING *`,
      [buyerAgency, sellerAgency, booking.id, b.subject.trim(), b.description?.trim() || null, b.priority,
       hours, b.assigneeId ?? null, req.auth!.sub])).rows[0];
    await client.query(
      `INSERT INTO crm_case_events(case_id, actor_id, kind, to_stage) VALUES ($1,$2,'created',$3)`,
      [inserted.id, req.auth!.sub, inserted.stage]);
    await audit(client as PoolClient, req.auth!.sub, buyerAgency, "crm.case.created", "crm_case", inserted.id,
      { after: { stage: inserted.stage, priority: inserted.priority, slaHours: hours, bookingId: booking.id } });
    return inserted;
  });
  const view = await visibleCase(pool, req, row.id);
  res.status(201).json(await detail(pool, view, req.auth!));
}));

crmCaseRouter.patch("/api/crm/cases/:id", ...dmcAccess, h(async (req, res) => {
  const current = await visibleCase(pool, req, uuidParam(req));
  if (current.agency_id !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  const b = req.body || {};
  if (!isStage(b.stage)) throw httpError(400, "INVALID_CASE");
  if (b.stage === current.stage || NEXT_CASE_STAGE[current.stage] !== b.stage)
    throw httpError(400, "INVALID_STAGE_TRANSITION");

  const row = await withTransaction(async client => {
    const updated = (await client.query(
      `UPDATE crm_cases
          SET stage = $1, updated_at = now(),
              resolved_at = CASE WHEN $1 = 'resolved' THEN now() ELSE resolved_at END,
              closed_at = CASE WHEN $1 = 'closed' THEN now() ELSE closed_at END
        WHERE id = $2 AND stage = $3 RETURNING *`,
      [b.stage, current.id, current.stage])).rows[0];
    if (!updated) throw httpError(409, "STAGE_CHANGED");
    await client.query(
      `INSERT INTO crm_case_events(case_id, actor_id, kind, from_stage, to_stage) VALUES ($1,$2,'stage_changed',$3,$4)`,
      [updated.id, req.auth!.sub, current.stage, updated.stage]);
    await audit(client as PoolClient, req.auth!.sub, current.agency_id, "crm.case.stage_changed", "crm_case",
      updated.id, { before: { stage: current.stage }, after: { stage: updated.stage } });
    return updated;
  });
  const view = await visibleCase(pool, req, row.id);
  res.json(await detail(pool, view, req.auth!));
}));

/**
 * S1-185: the SLA targets are an operator setting, not a code constant. The platform rows are the
 * default; an agency row overrides them for that DMC's own book. Hours are 1–720 and every change is
 * audited, so a pilot can retune the targets without a deploy.
 */
const slaOperator = [authenticate, roles("system_admin")] as const;
const PLATFORM_SLA_ENTITY = "00000000-0000-4000-8000-000000000001";

type SlaHours = { low: number | null; normal: number | null; high: number | null };
const emptySla = (): SlaHours => ({ low: null, normal: null, high: null });

async function readSla(agencyId: string | null) {
  const rows = (await pool.query(
    `SELECT s.agency_id, s.priority, s.hours, s.updated_at, a.name AS agency_name
       FROM crm_case_sla s LEFT JOIN agencies a ON a.id = s.agency_id
      WHERE ($1::uuid IS NULL OR s.agency_id = $1::uuid)
      ORDER BY s.agency_id NULLS FIRST, s.priority`, [agencyId])).rows;
  const platform = emptySla();
  const agencies: { agencyId: string; agencyName: string | null; priority: string; hours: number;
    updatedAt: Date }[] = [];
  for (const r of rows) {
    if (r.agency_id === null) platform[r.priority as keyof SlaHours] = Number(r.hours);
    else agencies.push({ agencyId: r.agency_id, agencyName: r.agency_name, priority: r.priority,
      hours: Number(r.hours), updatedAt: r.updated_at });
  }
  return { platform, agencies };
}

crmCaseRouter.get("/api/crm/case-sla", ...slaOperator, h(async (req, res) => {
  const raw = req.query.agencyId;
  const agencyId = raw === undefined || raw === "" ? null : String(raw);
  if (agencyId !== null && !UUID_RE.test(agencyId)) throw httpError(400, "INVALID_SLA");
  res.json(await readSla(agencyId));
}));

crmCaseRouter.put("/api/crm/case-sla", ...slaOperator, h(async (req, res) => {
  const b = req.body || {};
  const agencyId = b.agencyId === undefined || b.agencyId === null ? null : String(b.agencyId);
  if (agencyId !== null && !UUID_RE.test(agencyId)) throw httpError(400, "INVALID_SLA");
  const changes: Partial<Record<string, number>> = {};
  for (const priority of CASE_PRIORITIES) {
    if (b[priority] === undefined) continue;
    const hours = b[priority];
    if (!Number.isInteger(hours) || hours < 1 || hours > 720)
      throw httpError(400, "INVALID_SLA", { reason: "HOURS_OUT_OF_RANGE", priority });
    changes[priority] = hours;
  }
  if (!Object.keys(changes).length) throw httpError(400, "INVALID_SLA", { reason: "NOTHING_TO_UPDATE" });
  if (agencyId) {
    const agency = (await pool.query("SELECT 1 FROM agencies WHERE id = $1 AND type = 'master'", [agencyId])).rows[0];
    if (!agency) throw httpError(404, "NOT_FOUND");
  }

  await withTransaction(async client => {
    for (const [priority, hours] of Object.entries(changes)) {
      const before = (await client.query(
        `SELECT hours FROM crm_case_sla WHERE priority = $1 AND agency_id IS NOT DISTINCT FROM $2::uuid`,
        [priority, agencyId])).rows[0];
      await client.query(agencyId
        ? `INSERT INTO crm_case_sla(agency_id, priority, hours, updated_at) VALUES ($1,$2,$3,now())
           ON CONFLICT (agency_id, priority) WHERE agency_id IS NOT NULL
           DO UPDATE SET hours = EXCLUDED.hours, updated_at = now()`
        : `INSERT INTO crm_case_sla(agency_id, priority, hours, updated_at) VALUES (NULL,$1,$2,now())
           ON CONFLICT (priority) WHERE agency_id IS NULL
           DO UPDATE SET hours = EXCLUDED.hours, updated_at = now()`,
        agencyId ? [agencyId, priority, hours] : [priority, hours]);
      await audit(client as PoolClient, req.auth!.sub, agencyId, "crm.case_sla.updated", "crm_case_sla",
        agencyId ?? PLATFORM_SLA_ENTITY,
        { before: { hours: before ? Number(before.hours) : null }, after: { agencyId, priority, hours } });
    }
  });
  const saved = await readSla(agencyId);
  res.json({ agencyId, scope: agencyId ? "agency" : "platform",
    hours: agencyId ? Object.fromEntries(saved.agencies.map(a => [a.priority, a.hours])) : saved.platform });
}));

/**
 * S1-185: escalates past-due open cases, once per level. The first level goes to the assignee's manager
 * ("authorised"); the second, one SLA period later, to the DMC owner at the top of the reporting line.
 */
export async function escalateBreachedCases(db: Db, now: Date = new Date()): Promise<Escalation[]> {
  const rows = (await db.query(
    `SELECT c.id, c.agency_id, c.assignee_id, c.sla_hours, u.manager_id,
            e_a.escalated_at AS authorised_at, e_a.id AS authorised_done, e_o.id AS owner_done,
            (SELECT o.id FROM users o
              WHERE o.agency_id = c.agency_id AND o.role = 'master_agency' AND o.active
                AND o.manager_id IS NULL
              ORDER BY o.created_at, o.id LIMIT 1) AS owner_id
       FROM crm_cases c
       LEFT JOIN users u ON u.id = c.assignee_id
       LEFT JOIN crm_case_escalations e_a ON e_a.case_id = c.id AND e_a.level = 'authorised'
       LEFT JOIN crm_case_escalations e_o ON e_o.case_id = c.id AND e_o.level = 'owner'
      WHERE c.stage = ANY ($2::text[]) AND c.due_at <= $1
      ORDER BY c.id`, [now, [...OPEN_CASE_STAGES]])).rows;

  const out: Escalation[] = [];
  for (const r of rows) {
    try {
      // One transaction per case: the level row, the case level, the timeline entry and the audit record
      // land together or not at all. A half-written escalation would mark the level as done, and the next
      // run would skip it forever with the case stuck on the old level and no timeline entry.
      const done = await withTransaction<Escalation | null>(async client => {
        // The row lock closes the window between the SELECT above and this transaction: a case resolved
        // in between is no longer open, so it must not escalate.
        const locked = await client.query(`SELECT stage FROM crm_cases WHERE id = $1 FOR UPDATE`, [r.id]);
        const stage: string | undefined = locked.rows[0]?.stage;
        if (!stage || !(OPEN_CASE_STAGES as readonly string[]).includes(stage)) return null;
        const ownerId: string | null = r.owner_id;
        if (!r.authorised_done) {
          // Without an assignee there is no manager to inform, so the case goes straight to the owner.
          const target = r.manager_id ?? ownerId;
          if (!target) return null;
          const level = r.manager_id ? "authorised" : "owner";
          const inserted = await client.query(
            `INSERT INTO crm_case_escalations(case_id, level, user_id, escalated_at) VALUES ($1,$2,$3,$4)
             ON CONFLICT (case_id, level) DO NOTHING RETURNING id`, [r.id, level, target, now]);
          if (!inserted.rows.length) return null;
          await client.query(`UPDATE crm_cases SET escalation_level = $1, escalation_at = $2, updated_at = now() WHERE id = $3`,
            [level, now, r.id]);
          await client.query(`INSERT INTO crm_case_events(case_id, actor_id, kind, note) VALUES ($1,$2,'escalated',$3)`,
            [r.id, target, `SLA breach → ${level}`]);
          await audit(client, target, r.agency_id, "crm.case.escalated", "crm_case", r.id,
            { after: { level, userId: target } });
          return { caseId: r.id, level, userId: target };
        }
        if (r.owner_done || !ownerId) return null;
        // The owner gets the next SLA period after the first escalation, not the same instant.
        if (now.getTime() - new Date(r.authorised_at).getTime() < Number(r.sla_hours) * 3_600_000) return null;
        const inserted = await client.query(
          `INSERT INTO crm_case_escalations(case_id, level, user_id, escalated_at) VALUES ($1,'owner',$2,$3)
           ON CONFLICT (case_id, level) DO NOTHING RETURNING id`, [r.id, ownerId, now]);
        if (!inserted.rows.length) return null;
        await client.query(`UPDATE crm_cases SET escalation_level = 'owner', escalation_at = $1, updated_at = now() WHERE id = $2`,
          [now, r.id]);
        await client.query(`INSERT INTO crm_case_events(case_id, actor_id, kind, note) VALUES ($1,$2,'escalated',$3)`,
          [r.id, ownerId, "SLA breach → owner"]);
        await audit(client, ownerId, r.agency_id, "crm.case.escalated", "crm_case", r.id,
          { after: { level: "owner", userId: ownerId } });
        return { caseId: r.id, level: "owner", userId: ownerId };
      });
      if (done) out.push(done);
    } catch (e) {
      // One failing case must not stop the other breaches; the next tick retries it from a clean state.
      console.error("crm case escalation", r.id, (e as Error)?.message || e);
    }
  }
  return out;
}

let timer: NodeJS.Timeout | null = null;
export function startCrmCaseWorker(db: Db, intervalMs = 30 * 60_000) {
  if (timer || process.env.CRM_CASE_WORKER === "off") return;
  const tick = () => { escalateBreachedCases(db).catch(e => console.error("crm case worker", e?.message || e)); };
  timer = setInterval(tick, intervalMs);
  timer.unref();
}
