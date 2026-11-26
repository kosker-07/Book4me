// Shared Back Office scope and booking-list filters. The scope is the single source of truth for "which
// bookings a request may see"; department monitors reuse it so a count always matches the list it opens.
import { authenticate, AuthedRequest, httpError, isPlatformWide, roles } from "./http";
import { isCalendarDate } from "./validation";

export const backoffice = [authenticate, roles("system_admin", "back_office", "master_agency")] as const;

// Back Office and system administrator: platform-wide. Master agency: bookings of its own hotels only.
export const backofficeScope = (req: AuthedRequest) => isPlatformWide(req.auth!.role)
  ? { sql: "true", params: [] as unknown[] }
  : { sql: "EXISTS (SELECT 1 FROM hotels hs WHERE hs.id = b.hotel_id AND hs.owner_agency_id = $X) AND b.status <> 'awaiting_credit_approval'", params: [req.auth!.agencyId] as unknown[] };

export const withParamIndex = (sql: string, index: number) => sql.replace("$X", `$${index}`);

export const BOOKING_LIST_STATUSES = ["pending", "approved", "rejected", "cancelled", "draft", "awaiting_credit_approval"];

/** S1-114 drill-down filters; validated before any query, like the report filters. */
export function bookingListFilters(q: Record<string, unknown>) {
  const str = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
  const f = { status: str(q.status), from: str(q.from), to: str(q.to), created: str(q.created), checkOut: str(q.check_out) };
  if ((f.from && !isCalendarDate(f.from)) || (f.to && !isCalendarDate(f.to)) || (f.from && f.to && f.to < f.from)
      || (f.created && !isCalendarDate(f.created)) || (f.checkOut && !isCalendarDate(f.checkOut))
      || (f.status && !BOOKING_LIST_STATUSES.includes(f.status))) throw httpError(400, "INVALID_FILTER");
  return f;
}
