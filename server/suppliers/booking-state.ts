import { createHash, randomUUID } from "node:crypto";

// S4.8 (S4-028/029/031/033): the supplier side of a platform booking.
//
// Booking transitions use one conditional UPDATE from the expected state, like booking-transition.ts,
// so two workers can never apply the same transition twice. Every change is appended to
// supplier_booking_events, the supplier-side audit trail (a recovery job has no user actor).
export type SupplierState =
  | "SUPPLIER_CONFIRMING"
  | "CONFIRMED"
  | "FAILED"
  | "SUPPLIER_UNKNOWN"
  | "CANCEL_REQUESTED"
  | "CANCELLED"
  | "CANCEL_UNKNOWN";

export interface SupplierAdapter {
  book(input: { clientReference: string; bookingId?: string }): Promise<{ supplierRef: string }>;
  findByClientReference(clientReference: string): Promise<{ supplierRef: string } | null>;
}

export interface SupplierDb {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
}

export interface SupplierBookingRow {
  id: string;
  booking_id: string;
  supplier_code: string;
  client_reference: string;
  supplier_ref: string | null;
  customer_ref: string | null;
  state: SupplierState;
  raw_digest: string | null;
  confirmed_at: string | null;
  failed_at: string | null;
  last_polled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** S4.14: wait at least 60 s for the supplier before calling the outcome unknown. */
export const DEFAULT_TIMEOUT_MS = 60_000;

/** Ours. The B4B- prefix is what recovery searches by; the DB enforces it too. */
export function newClientReference(): string {
  return "B4B-" + randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
}

export function digest(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? null);
  return createHash("sha256").update(text).digest("hex");
}

type Outcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "timeout" }
  | { ok: false; reason: "error"; error: unknown };

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<Outcome<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settled = work.then(
    value => ({ ok: true as const, value }),
    error => ({ ok: false as const, reason: "error" as const, error })
  );
  const timeout = new Promise<Outcome<T>>(resolve => {
    timer = setTimeout(() => resolve({ ok: false, reason: "timeout" }), ms);
  });
  try {
    return await Promise.race([settled, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** One conditional UPDATE per allowed source state. Returns the state we moved from, or null if
 *  another worker already changed the row (the transition is then a no-op). */
export async function transitionSupplierBooking(db: SupplierDb, opts: {
  id: string;
  from: SupplierState[];
  to: SupplierState;
  supplierRef?: string | null;
  rawDigest?: string | null;
  reason?: string | null;
  detail?: unknown;
}): Promise<SupplierState | null> {
  for (const from of opts.from) {
    const sets = ["state = $2", "updated_at = now()"];
    const params: unknown[] = [opts.id, opts.to, from];
    if (opts.supplierRef !== undefined) {
      params.push(opts.supplierRef);
      sets.push(`supplier_ref = $${params.length}`);
    }
    if (opts.rawDigest !== undefined) {
      params.push(opts.rawDigest);
      sets.push(`raw_digest = $${params.length}`);
    }
    if (opts.to === "CONFIRMED") sets.push("confirmed_at = now()");
    if (opts.to === "FAILED") sets.push("failed_at = now()");
    const updated = await db.query(
      `UPDATE supplier_bookings SET ${sets.join(", ")} WHERE id = $1 AND state = $3 RETURNING id`,
      params
    );
    if ((updated.rowCount ?? 0) === 1) {
      await db.query(
        `INSERT INTO supplier_booking_events(supplier_booking_id, from_state, to_state, reason, detail)
         VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [opts.id, from, opts.to, opts.reason ?? null, opts.detail === undefined ? null : JSON.stringify(opts.detail)]
      );
      return from;
    }
  }
  return null;
}

async function currentState(db: SupplierDb, id: string): Promise<SupplierState> {
  const row = (await db.query("SELECT state FROM supplier_bookings WHERE id = $1", [id])).rows[0];
  return row.state as SupplierState;
}

export interface SubmitResult {
  id: string;
  state: SupplierState;
  clientReference: string;
}

/** Sends a booking to the supplier once. A timeout or a transport error leaves the outcome unknown;
 *  it is never resent here — recovery settles it by client reference. */
export async function submitSupplierBooking(db: SupplierDb, opts: {
  bookingId: string;
  supplierCode: string;
  customerRef?: string | null;
  adapter: SupplierAdapter;
  timeoutMs?: number;
}): Promise<SubmitResult> {
  const clientReference = newClientReference();
  const inserted = await db.query(
    `INSERT INTO supplier_bookings(booking_id, supplier_code, client_reference, customer_ref, state)
     VALUES ($1,$2,$3,$4,'SUPPLIER_CONFIRMING')
     ON CONFLICT (booking_id, supplier_code) DO NOTHING
     RETURNING id, client_reference`,
    [opts.bookingId, opts.supplierCode, clientReference, opts.customerRef ?? null]
  );
  const row = inserted.rows[0];
  if (!row) {
    // A supplier booking already exists for this booking: return it, never resend.
    const existing = (await db.query(
      "SELECT id, state, client_reference FROM supplier_bookings WHERE booking_id = $1 AND supplier_code = $2",
      [opts.bookingId, opts.supplierCode]
    )).rows[0];
    return { id: existing.id, state: existing.state as SupplierState, clientReference: existing.client_reference };
  }

  await db.query(
    "INSERT INTO supplier_booking_events(supplier_booking_id, from_state, to_state) VALUES ($1,NULL,'SUPPLIER_CONFIRMING')",
    [row.id]
  );

  const outcome = await withTimeout(
    opts.adapter.book({ clientReference: row.client_reference, bookingId: opts.bookingId }),
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );

  if (outcome.ok) {
    const from = await transitionSupplierBooking(db, {
      id: row.id,
      from: ["SUPPLIER_CONFIRMING"],
      to: "CONFIRMED",
      supplierRef: outcome.value.supplierRef,
      rawDigest: digest(outcome.value)
    });
    return { id: row.id, state: from ? "CONFIRMED" : await currentState(db, row.id), clientReference: row.client_reference };
  }

  const reason = outcome.reason === "timeout" ? "SUPPLIER_TIMEOUT" : "SUPPLIER_ERROR";
  await transitionSupplierBooking(db, {
    id: row.id,
    from: ["SUPPLIER_CONFIRMING"],
    to: "SUPPLIER_UNKNOWN",
    reason,
    detail: outcome.reason === "error"
      ? { message: String((outcome.error as { message?: unknown } | null)?.message ?? outcome.error) }
      : undefined
  });
  return { id: row.id, state: await currentState(db, row.id), clientReference: row.client_reference };
}
