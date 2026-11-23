// AG8 4CARE slice B (S1.21 §3 CRM3, S1-174/S1-206): a human approval turns a CRM follow-up draft into
// one outbox mail per active contact of the account. The agent never sends; the handler does, exactly once,
// through the DMC's own verified settings (S1-184) — never platform mail, never another DMC's book.
import { registerApprovalHandler } from "../approvals";
import type { Db } from "../store";
import { enqueueMail } from "../../mail/outbox";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string => {
  if (typeof v !== "string" || !UUID_RE.test(v)) throw new Error("INVALID_UUID");
  return v;
};
const text = (v: unknown, max: number): string => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error("INVALID_INPUT");
  return v.trim();
};
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const mailHtml = (subject: string, body: string) =>
  `<div style="font-family:Arial,sans-serif;max-width:560px"><p><strong>${escapeHtml(subject)}</strong></p>${escapeHtml(body).replace(/\r?\n/g, "<br>")}</div>`;

/** Call this once during server startup, next to the platform handlers. */
export function registerCareApprovalHandlers(): void {
  registerApprovalHandler("draftCrmFollowUp", async (db, a) => {
    const accountId = uuid(a.payload.account_id);
    const subject = text(a.payload.subject, 200);
    const body = text(a.payload.body, 4000);
    // Defence in depth: the approval may only reach an account of the book that owns the approval.
    const account = (await db.query(
      `SELECT a.id, a.type, a.parent_agency_id
         FROM agencies a
        WHERE a.id = $1
          AND ($2::uuid IS NULL OR a.id = $2::uuid OR a.parent_agency_id = $2::uuid)`,
      [accountId, a.tenant_id],
    )).rows[0];
    if (!account) throw new Error("NOT_FOUND");
    const book = account.parent_agency_id ?? account.id;
    const contacts = (await db.query(
      "SELECT id, email FROM users WHERE agency_id = $1 AND active ORDER BY email", [accountId])).rows;
    if (!contacts.length) return "NO_RECIPIENT";
    // enqueueMail refuses platform mail when the book has no verified settings and keeps the attempt
    // visible as a failed row; the idempotency key keeps a handler retry from sending twice.
    let queued = 0;
    for (const c of contacts) {
      const sent = await enqueueMail(db as any, {
        tenantId: book,
        kind: "crm_ai_draft",
        to: c.email,
        mail: { subject, html: mailHtml(subject, body), text: body },
        idempotencyKey: `crm-ai-draft:${a.id}:${c.id}`,
      });
      if (sent.status === "queued") queued++;
    }
    return queued ? `queued:${queued}` : "MAIL_NOT_CONFIGURED";
  });
}
