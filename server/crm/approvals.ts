// CRM approvals (S1.21 / S1-189): a resolution that moves money out — refund, compensation, loss-making —
// is queued for approval instead of being applied. The owner decides on the operator book, that DMC's admin
// on the DMC book. Every other resolution step runs at once and is audited. Rows are tenant-scoped:
// another tenant's request answers 404 on both read and decide.
import { Router } from "express";
import { pool, withTransaction } from "../db";
import { audit, authenticate, AuthedRequest, httpError, isPlatformWide, roles, uuidParam } from "../http";
import { h } from "../admin-routes";
import { crmAllowed, accountBook } from "./pipeline";
import { Book, canApprove, requiresApproval } from "../crm-approval";
import { UUID_RE } from "../validation";
import { CURRENCIES } from "../reference";

export const crmApprovalsRouter = Router();

const access = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;
// payload is included so the approver can see the booking reference
const COLUMNS = `id, book, book_id, account_agency_id, action, amount, currency, note,
                 payload, status, requested_by, decided_by, decided_at, created_at`;

const publicItem = (r: any) => ({
  id: r.id, book: r.book, bookId: r.book_id, accountAgencyId: r.account_agency_id,
  action: r.action, amount: r.amount === null ? null : Number(r.amount), currency: r.currency,
  note: r.note, payload: r.payload, status: r.status, requestedBy: r.requested_by, decidedBy: r.decided_by,
  decidedAt: r.decided_at, createdAt: r.created_at
});

const requireCrmModule = async (req: AuthedRequest) => {
  if (isPlatformWide(req.auth!.role)) return;
  if (!(await crmAllowed(req.auth!.agencyId, req.auth!.role, req.auth!.sub)))
    throw httpError(403, "CRM_NOT_ENABLED");
}

crmApprovalsRouter.get("/api/crm/approvals", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const operator = isPlatformWide(req.auth!.role);
  const status = typeof req.query.status === "string" ? req.query.status : "pending";
  if (!["pending", "approved", "rejected", "all"].includes(status)) throw httpError(400, "INVALID_STATUS");
  const rows = (await pool.query(
    `SELECT ${COLUMNS} FROM crm_approvals
      WHERE ($1::boolean OR (book = 'dmc' AND book_id = $2))
        AND ($3::text = 'all' OR status = $3::text)
      ORDER BY created_at, id`,
    [operator, req.auth!.agencyId, status])).rows;
  res.json({ items: rows.map(publicItem) });
}));

crmApprovalsRouter.post("/api/crm/approvals", ...access, h(async (req, res) => {
  await requireCrmModule(req);
  const b = req.body ?? {};
  const action = typeof b.action === "string" ? b.action.trim() : "";
  if (!action) throw httpError(400, "ACTION_REQUIRED");
  
  // Amount validation: accept only finite number or numeric string
  let amount: number | null = null;
  if (b.amount !== undefined && b.amount !== null) {
    const parsed = typeof b.amount === "string" ? Number(b.amount) : b.amount;
    if (!Number.isFinite(parsed)) throw httpError(400, "INVALID_AMOUNT");
    amount = parsed;
  }
  if (amount !== null && amount < 0) throw httpError(400, "INVALID_AMOUNT");
  
  let currency: string | null = null;
  if (typeof b.currency === "string") {
    const upper = b.currency.toUpperCase();
    if (upper.length !== 3) throw httpError(400, "INVALID_CURRENCY");
    currency = upper;
  }
  const note = typeof b.note === "string" ? b.note.slice(0, 2000) : null;
  
  // UUID guard for accountAgencyId
  let accountAgencyId: string | null = null;
  if (b.accountAgencyId !== undefined && b.accountAgencyId !== null) {
    if (typeof b.accountAgencyId !== "string" || !UUID_RE.test(b.accountAgencyId)) {
      throw httpError(400, "INVALID_ACCOUNT");
    }
    accountAgencyId = b.accountAgencyId;
  }
  
  const payload = b.payload && typeof b.payload === "object" ? b.payload : {};
  
  // Use accountBook from pipeline.ts so the book always follows the account's ledger
  const bookInfo = accountAgencyId ? await accountBook(accountAgencyId) : { book: null as string | null };
  let book: Book;
  let bookId: string | null;
  
  if (!accountAgencyId) {
    if (!isPlatformWide(req.auth!.role)) { book = "dmc"; bookId = req.auth!.agencyId; }
    else { book = "operator"; bookId = null; }
  } else if (!bookInfo) {
    throw httpError(404, "NOT_FOUND");
  } else {
    book = isPlatformWide(req.auth!.role) ? "operator" : "dmc";
    bookId = isPlatformWide(req.auth!.role) ? null : bookInfo.book;
    // A DMC only reaches accounts on its own book
    if (!isPlatformWide(req.auth!.role) && bookId !== req.auth!.agencyId) throw httpError(404, "NOT_FOUND");
  }

  if (!requiresApproval(action, book)) {
    await audit(pool, req.auth!.sub, book === "dmc" ? bookId : null, "crm.resolution_applied",
      "crm_resolution", bookId ?? "operator", { targetAgencyId: accountAgencyId, before: b.before, after: b.after });
    res.json({ status: "applied", action, book });
    return;
  }

  // For money-out actions, require amount > 0 and a 3-letter currency from CURRENCIES
  if (amount === null || amount <= 0) throw httpError(400, "INVALID_AMOUNT");
  if (!currency || currency.length !== 3) throw httpError(400, "INVALID_CURRENCY");
  if (!(currency in CURRENCIES)) throw httpError(400, "INVALID_CURRENCY");

  const row = await withTransaction(async (client) => {
    const inserted = (await client.query(
      `INSERT INTO crm_approvals(book, book_id, account_agency_id, action, amount, currency, note, payload, requested_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING ${COLUMNS}`,
      [book, bookId, accountAgencyId, action, amount, currency, note, JSON.stringify(payload), req.auth!.sub])).rows[0];
    await audit(client, req.auth!.sub, book === "dmc" ? bookId : null, "crm.approval_requested",
      "crm_approval", inserted.id, { targetAgencyId: accountAgencyId, after: publicItem(inserted) });
    return inserted;
  });
  res.status(202).json(publicItem(row));
}));

const decide = (status: "approved" | "rejected") => h(async (req, res) => {
  await requireCrmModule(req);
  const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 2000) : null;
  const result = await withTransaction(async (client) => {
    const row = await visibleRequest(client, req, uuidParam(req), true);
    if (!canApprove(req.auth!, row.book as Book, row.book_id)) throw httpError(403, "NOT_APPROVER");
    if (row.status !== "pending") throw httpError(409, "ALREADY_DECIDED");
    const updated = (await client.query(
      `UPDATE crm_approvals SET status = $2, decided_by = $3, decided_at = now(),
              note = COALESCE($4, note)
        WHERE id = $1 RETURNING ${COLUMNS}`,
      [row.id, status, req.auth!.sub, note])).rows[0];
    await audit(client, req.auth!.sub, row.book === "dmc" ? row.book_id : null, `crm.approval_${status}`,
      "crm_approval", row.id, { targetAgencyId: row.account_agency_id, before: publicItem(row), after: publicItem(updated) });

    // When approved, execute the money-out resolution
    if (status === "approved" && requiresApproval(row.action, row.book as Book)) {
      await audit(client, req.auth!.sub, row.book === "dmc" ? row.book_id : null, "crm.resolution_applied",
        "crm_resolution", row.book_id ?? "operator", {
          targetAgencyId: row.account_agency_id,
          after: {
            action: row.action,
            amount: row.amount === null ? null : Number(row.amount),
            currency: row.currency,
            note: row.note,
            payload: row.payload
          }
        });
    }

    return updated;
  });
  res.json(publicItem(result));
});

/** Reads one request the caller may see; anything else is a 404. */
async function visibleRequest(client: { query: (...a: any[]) => Promise<any> }, req: AuthedRequest, id: string, lock = false) {
  const operator = isPlatformWide(req.auth!.role);
  const row = (await client.query(
    `SELECT ${COLUMNS} FROM crm_approvals
      WHERE id = $1 AND ($2::boolean OR (book = 'dmc' AND book_id = $3))${lock ? " FOR UPDATE" : ""}`,
    [id, operator, req.auth!.agencyId])).rows[0];
  if (!row) throw httpError(404, "NOT_FOUND");
  return row;
}

crmApprovalsRouter.post("/api/crm/approvals/:id/approve", ...access, decide("approved"));
crmApprovalsRouter.post("/api/crm/approvals/:id/reject", ...access, decide("rejected"));
