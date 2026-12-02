import { registerApprovalHandler } from "../approvals";
import { registerAtlasUndo } from "../atlas-policy";
import { applyQueryLimits, captureQueryLimits, restoreQueryLimits } from "../query-limits";
import { applyAllotmentRange, captureAllotmentRange, restoreAllotmentRange } from "../../inventory-daily";
import { deleteStopSales, insertStopSale, stopSaleIds, stopSaleInput } from "../../hotel-stop-sales";
import type { Db } from "../store";
import { transition } from "../../booking-transition";
import type { PoolClient } from "pg";

const uuid = (v: unknown): string => {
  if (typeof v !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)) throw new Error("INVALID_UUID");
  return v;
};
const text = (v: unknown, max: number): string => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error("INVALID_INPUT");
  return v.trim();
};
const REPLY_FUNCTIONS = new Set(["support","reservations","accounting","contracts"]);
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
export const replyHtml = (body: string) => `<div style="font-family:Arial,sans-serif;max-width:560px">${escapeHtml(body).replace(/\r?\n/g, "<br>")}</div>`;
const platform = (tenantId: string | null) => {
  if (tenantId !== null) throw new Error("PLATFORM_ONLY");
};
const isoDate = (v: unknown): string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new Error("INVALID_DATE");
  return v;
};
const allotmentCount = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 10000) throw new Error("INVALID_ALLOTMENT");
  return v;
};
/** A tenant may only touch its own rate plans; the platform scope (null) covers every tenant. */
const assertRatePlanInTenant = async (db: Db, ratePlanId: string, tenantId: string | null): Promise<void> => {
  const row = (await db.query(
    `SELECT rp.id FROM rate_plans rp JOIN rooms r ON r.id = rp.room_id JOIN hotels h ON h.id = r.hotel_id
      WHERE rp.id = $1 AND ($2::uuid IS NULL OR h.owner_agency_id = $2)`, [ratePlanId, tenantId])).rows[0];
  if (!row) throw new Error("NOT_FOUND");
};
/** A tenant may only stop sales of its own hotels. */
const assertHotelInTenant = async (db: Db, hotelId: string, tenantId: string | null): Promise<void> => {
  const row = (await db.query("SELECT id FROM hotels WHERE id = $1 AND ($2::uuid IS NULL OR owner_agency_id = $2)",
    [hotelId, tenantId])).rows[0];
  if (!row) throw new Error("NOT_FOUND");
};

/** Call this once during server startup. The approval gate owns exactly-once claims. */
export function registerPlatformApprovalHandlers(): void {
  registerApprovalHandler("draftReply", async (db, a) => {
    platform(a.tenant_id);
    const inboxId = uuid(a.payload.inboxId);
    const toAddress = text(a.payload.toAddress, 320);
    const subject = text(a.payload.subject, 250);
    const textBody = text(a.payload.textBody, 8000);
    const inbox = (await db.query("SELECT id, function_name FROM email_inbox WHERE id=$1 AND tenant_id IS NULL", [inboxId])).rows[0];
    if (!inbox) throw new Error("NOT_FOUND");
    // A human approval queues exactly one platform-owned email; the outbox worker sends it.
    // Idempotency is enforced by email_outbox_idem_idx even if the handler is retried.
    const outbox = await db.query(`INSERT INTO email_outbox
      (tenant_id,kind,function_name,to_address,subject,html,text_body,idempotency_key)
      VALUES(NULL,'ai_approved_reply',$5,$1,$2,$3,$6,$4)
      ON CONFLICT DO NOTHING RETURNING id`,
      // Reply from the address the mail came to; the body is plain text, escaped for the HTML part.
      [toAddress,subject,replyHtml(textBody),`ai-reply:${a.id}`,REPLY_FUNCTIONS.has(inbox.function_name) ? inbox.function_name : "support",textBody]);
    const result = await db.query(`INSERT INTO ai_reply_drafts(inbox_id,agent_id,to_address,subject,text_body,approval_id,state)
      SELECT $1,$2,$3,$4,$5,$6,'approved'
      WHERE NOT EXISTS (SELECT 1 FROM ai_reply_drafts WHERE approval_id=$6)
      RETURNING id`, [inboxId,a.agent_id,toAddress,subject,textBody,a.id]);
    return result.rows[0]?.id ?? outbox.rows[0]?.id ?? a.id;
  });
  registerApprovalHandler("flagBooking", async (db, a) => {
    platform(a.tenant_id);
    const bookingId = uuid(a.payload.bookingId), reason = text(a.payload.reason,500);
    const exists = (await db.query("SELECT id FROM bookings WHERE id=$1", [bookingId])).rows[0];
    if (!exists) throw new Error("NOT_FOUND");
    const result = await db.query("INSERT INTO ai_booking_flags(booking_id,agent_id,reason) VALUES($1,$2,$3) RETURNING id", [bookingId,a.agent_id,reason]);
    return result.rows[0]?.id;
  });
  // K2: the operator sets the allotment of one rate plan for a range. It never invents a price and never cuts a
  // night below what is already booked. The captured nights are exactly the range, so undo leaves later
  // out-of-range changes alone.
  const allotmentRange = (a: { payload: any }) => {
    const dateFrom = isoDate(a.payload.dateFrom), dateTo = isoDate(a.payload.dateTo);
    if (dateTo < dateFrom) throw new Error("INVALID_DATE_RANGE");
    return { ratePlanId: uuid(a.payload.ratePlanId), dateFrom, dateTo, allotment: allotmentCount(a.payload.allotment) };
  };
  registerApprovalHandler("setAllotment", async (db, a) => {
    const { ratePlanId, dateFrom, dateTo, allotment } = allotmentRange(a);
    await assertRatePlanInTenant(db, ratePlanId, a.tenant_id);
    await applyAllotmentRange(db, ratePlanId, dateFrom, dateTo, allotment);
    return `allotment ${allotment} from ${dateFrom} to ${dateTo}`;
  });
  registerAtlasUndo("setAllotment", {
    capture: async (db, a) => {
      const { ratePlanId, dateFrom, dateTo } = allotmentRange(a);
      return captureAllotmentRange(db, ratePlanId, dateFrom, dateTo);
    },
    undo: async (db, row) => { await restoreAllotmentRange(db, row.before_state as any); },
  });
  // K1: stop sales for one room, or every room, of a hotel over an inclusive range. The rows are the only
  // state (inventory_daily is never written), so undo deletes exactly the rows this action created.
  const stopSaleRange = (a: { payload: any }) => ({
    hotelId: uuid(a.payload.hotelId),
    input: stopSaleInput(a.payload.roomId, isoDate(a.payload.dateFrom), isoDate(a.payload.dateTo), a.payload.reason),
  });
  registerApprovalHandler("setStopSale", async (db, a) => {
    const { hotelId, input } = stopSaleRange(a);
    await assertHotelInTenant(db, hotelId, a.tenant_id);
    await insertStopSale(db, hotelId, input, null);
    return `stop sale ${input.fromDate} to ${input.toDate}`;
  });
  registerAtlasUndo("setStopSale", {
    capture: async (db, a) => ({ stopSaleIds: await stopSaleIds(db, uuid(a.payload.hotelId)) }),
    undo: async (db, row) => {
      const before = new Set<string>(((row.before_state as any)?.stopSaleIds ?? []).map(String));
      const after: string[] = Array.isArray((row.after_state as any)?.stopSaleIds) ? (row.after_state as any).stopSaleIds : [];
      await deleteStopSales(db, after.filter(id => !before.has(String(id))));
    },
  });
  // Undo of an automatic flag removes exactly the flags this action created (after - before), so flags
  // from other actions, including later ones, stay in place.
  registerAtlasUndo("flagBooking", {
    capture: async (db, a) => {
      const rows = await db.query("SELECT id FROM ai_booking_flags WHERE booking_id=$1 AND agent_id=$2",
        [uuid(a.payload.bookingId), (a as any).agent_id]);
      return { flagIds: rows.rows.map((r: any) => r.id) };
    },
    undo: async (db, row) => {
      const before = new Set(Array.isArray((row.before_state as any)?.flagIds) ? (row.before_state as any).flagIds : []);
      const after = Array.isArray((row.after_state as any)?.flagIds) ? (row.after_state as any).flagIds : [];
      const created = after.filter((id: unknown) => typeof id === "string" && !before.has(id));
      if (!created.length) return;
      await db.query("DELETE FROM ai_booking_flags WHERE id = ANY($1::uuid[])", [created]);
    },
  });
  // S2 A3a T10: close/open a DMC for sale. "market" switches the rules that sell this DMC's products
  // (S1.26 item 7); "distribution" switches the BED4BOOK rules this DMC buys through (item 5). The DMC
  // panel, its sub-agency sales and existing bookings are never touched, and undo restores each rule's
  // exact previous active flag.
  const dmcRules = (db: Db, agencyId: string) =>
    db.query(`SELECT id, seller_agency_id, buyer_agency_id, hotel_id, effect, active
        FROM marketplace_distribution_rules
       WHERE seller_agency_id=$1 OR buyer_agency_id=$1 ORDER BY id`, [agencyId]);
  const setDmcSale = (open: boolean) => async (db: Db, a: any) => {
    platform(a.tenant_id);
    const agencyId = uuid(a.payload.agencyId);
    const agency = (await db.query("SELECT id, type, is_platform_owner FROM agencies WHERE id=$1", [agencyId])).rows[0];
    if (!agency) throw new Error("NOT_FOUND");
    if (agency.is_platform_owner) throw new Error("PLATFORM_OWNER_NOT_A_DMC");
    if (agency.type !== "master") throw new Error("NOT_A_DMC");
    const scope = a.payload.scope === undefined ? "both" : a.payload.scope;
    if (scope !== "market" && scope !== "distribution" && scope !== "both") throw new Error("INVALID_SCOPE");
    let changed = 0;
    const bump = (r: unknown) => { changed += (r as { rowCount?: number }).rowCount ?? 0; };

    if (scope !== "distribution") {
      // Market side: switch off the allow rules that let this DMC sell its products. Migration 010 keeps one
      // row per scope (effect and active edited in place), so a deny cannot sit beside an allow; closing
      // switches the allow rows off and undo restores their exact previous flag.
      bump(await db.query(
        `UPDATE marketplace_distribution_rules SET active=$2, updated_at=now()
          WHERE seller_agency_id=$1 AND effect='allow' AND active=$3`, [agencyId, open, !open]));
    }
    if (scope !== "market") {
      // BED4BOOK side: switch off the allow rules through which this DMC buys from other sellers.
      bump(await db.query(
        `UPDATE marketplace_distribution_rules SET active=$2, updated_at=now()
          WHERE buyer_agency_id=$1 AND effect='allow' AND active=$3`, [agencyId, open, !open]));
      // A NULL-buyer allow rule still opens those products to this DMC's sub-agencies (010 effective_agency_sales),
      // so closing needs an explicit deny for this buyer. Only the deny rows created here are new; undo deletes them.
      if (!open) {
        bump(await db.query(
          `INSERT INTO marketplace_distribution_rules(seller_agency_id,buyer_agency_id,hotel_id,effect,active,note)
           SELECT DISTINCT r.seller_agency_id,$1::uuid,NULL::uuid,'deny'::text,true,'closed for sale'::text
             FROM marketplace_distribution_rules r
            WHERE r.effect='allow' AND r.active AND r.buyer_agency_id IS NULL AND r.seller_agency_id <> $1
           ON CONFLICT DO NOTHING`, [agencyId]));
        // A close after an earlier open re-activates the deny rows this feature already wrote.
        bump(await db.query(
          `UPDATE marketplace_distribution_rules SET active=true, updated_at=now()
            WHERE buyer_agency_id=$1 AND hotel_id IS NULL AND effect='deny' AND note='closed for sale' AND NOT active`,
          [agencyId]));
      } else {
        // An open command lifts exactly the deny rows this feature wrote for this buyer.
        bump(await db.query(
          `UPDATE marketplace_distribution_rules SET active=false, updated_at=now()
            WHERE buyer_agency_id=$1 AND hotel_id IS NULL AND effect='deny' AND note='closed for sale' AND active`,
          [agencyId]));
      }
    }
    return changed ? `sale ${open ? "opened" : "closed"} (${changed} rules)` : "no rules to change";
  };
  const saleUndo = {
    capture: async (db: Db, a: { payload: any }) => ({ rules: (await dmcRules(db, uuid(a.payload.agencyId))).rows }),
    undo: async (db: Db, row: any) => {
      const beforeRows = (row.before_state?.rules ?? []) as any[];
      const before = new Map<string, boolean>(beforeRows.map(r => [String(r.id), !!r.active]));
      const after = (row.after_state?.rules ?? []) as any[];
      // Undo removes exactly the rows this command created and restores the exact flag of every row it changed.
      const created = after.filter(r => !before.has(String(r.id))).map(r => String(r.id));
      if (created.length) await db.query("DELETE FROM marketplace_distribution_rules WHERE id = ANY($1::uuid[])", [created]);
      const changed = after.filter(r => before.has(String(r.id)) && before.get(String(r.id)) !== !!r.active);
      if (changed.length) await db.query(
        `UPDATE marketplace_distribution_rules d SET active=v.active, updated_at=now()
           FROM (SELECT * FROM unnest($1::uuid[],$2::boolean[]) AS t(id,active)) v WHERE d.id=v.id`,
        [changed.map(r => String(r.id)), changed.map(r => before.get(String(r.id)))]);
    },
  };
  registerApprovalHandler("closeDmcForSale", setDmcSale(false));
  registerApprovalHandler("openDmcForSale", setDmcSale(true));
  registerAtlasUndo("closeDmcForSale", saleUndo);
  registerAtlasUndo("openDmcForSale", saleUndo);

  // K3 margin proposals from the DMC's 4YIELD agent carry no agency id (the tenant is the DMC); an owner
  // command carries the agency explicitly. Both write the one sale row the plan publishes to.
  const marginTarget = (a: any): string => {
    const agencyId = typeof a.payload?.agencyId === "string" ? a.payload.agencyId
      : (typeof a.tenant_id === "string" ? a.tenant_id : null);
    if (!agencyId) throw new Error("INVALID_AGENCY");
    return uuid(agencyId);
  };
  const captureMargin = async (db: Db, a: any) => {
    const agencyId = marginTarget(a);
    const rows = (await db.query(
      `SELECT id, markup_type, markup_value::text AS markup_value, active FROM agency_hotel_sales
        WHERE agency_id=$1 AND rate_plan_id=$2`, [agencyId, uuid(a.payload.ratePlanId)])).rows;
    return { agencyId, rows };
  };
  registerApprovalHandler("proposeMarginChange", async (db, a) => {
    const { agencyId, rows } = await captureMargin(db, a);
    const pct = Number(a.payload.percent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 1000) throw new Error("INVALID_PERCENT");
    if (!rows.length) throw new Error("NOT_FOUND");
    // A margin change edits the sale row; it never re-opens a row the owner closed for sale.
    await db.query(`UPDATE agency_hotel_sales SET markup_type='percent', markup_value=$3
       WHERE agency_id=$1 AND rate_plan_id=$2`, [agencyId, uuid(a.payload.ratePlanId), pct]);
    return `margin set to ${pct}% on rate plan ${String(a.payload.ratePlanId)}`;
  });
  registerAtlasUndo("proposeMarginChange", {
    capture: captureMargin,
    undo: async (db: Db, row: any) => {
      for (const r of (row.before_state?.rows ?? []) as any[]) {
        await db.query(`UPDATE agency_hotel_sales SET markup_type=$2, markup_value=$3, active=$4 WHERE id=$1`,
          [r.id, r.markup_type, r.markup_value, !!r.active]);
      }
    },
  });

  const queryLimitUndo = {
    capture: async (db: Db, a: { payload: any }) => captureQueryLimits(db, uuid(a.payload.agencyId)),
    undo: async (db: Db, row: any) => {
      const agencyId = String(row.payload?.agencyId ?? "");
      if (!agencyId) return;
      await restoreQueryLimits(db, agencyId, row.before_state?.limits ?? null);
    },
  };
  registerApprovalHandler("setQueryLimits", async (db, a) => {
    const agencyId = uuid(a.payload.agencyId);
    const { after } = await applyQueryLimits(db, agencyId, a.payload.limits);
    return `query limits set to ${after.perHour}/hour and ${after.perDay}/day`;
  });
  registerAtlasUndo("setQueryLimits", queryLimitUndo);
  registerApprovalHandler("requestRefund", async (db, a, approverId) => {
    platform(a.tenant_id);
    const bookingId = uuid(a.payload.bookingId), currency = text(a.payload.currency,3).toUpperCase(), reason = text(a.payload.reason,500);
    const amount = a.payload.amount;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99 || !/^[A-Z]{3}$/.test(currency)) throw new Error("INVALID_INPUT");
    const booking = (await db.query("SELECT id FROM bookings WHERE id=$1", [bookingId])).rows[0];
    if (!booking) throw new Error("NOT_FOUND");
    const result = await db.query(`INSERT INTO refund_requests(booking_id,amount,currency,reason,state,requested_by_agent,approved_by)
      VALUES($1,$2,$3,$4,'requested',$5,$6) RETURNING id`, [bookingId,amount,currency,reason,a.agent_id,uuid(approverId)]);
    // This creates a request only. No payment, refund transfer, or ledger posting occurs.
    return result.rows[0]?.id;
  });
  registerApprovalHandler("changeBookingStatus", async (db, a, approverId) => {
    platform(a.tenant_id);
    const bookingId = uuid(a.payload.bookingId), status = text(a.payload.status,30);
    if (!["approved","rejected","cancelled"].includes(status)) throw new Error("INVALID_STATUS");
    const reason = text(a.payload.reason,500);
    const from = status === "cancelled" ? ["draft","pending","approved"] : ["pending"];
    const changed = await transition(db as PoolClient, { bookingId, to: status, from, scopeSql: "true", scopeParams: [], actorId: uuid(approverId), note: reason });
    if (!changed) throw new Error("BOOKING_TRANSITION_NOT_ALLOWED");
    return changed;
  });
}
