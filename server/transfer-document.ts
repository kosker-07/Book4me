// Transfer lines shared by the voucher and proforma. Pure text so the same rules cannot drift
// between the two PDFs and the behaviour is directly testable.

/** Flight line: show whatever of number/time is present, and never leave a trailing separator. */
export function transferFlightText(number: string | null | undefined, at: string | null | undefined, missing: string): string {
  const parts: string[] = [];
  if (number) parts.push(number);
  if (at) parts.push(`${at.slice(0, 16).replace("T", " ")} UTC`);
  return parts.length ? parts.join(" · ") : missing;
}

/** Passenger line with the document language's adult/child/infant labels. */
export function transferPassengersText(
  adults: number, children: number, infants: number,
  label: (key: string) => string
): string {
  return `${adults} ${label("adult")}, ${children} ${label("child")}, ${infants} ${label("infant")}`;
}

/** Cancellation line: the saved type plus the saved policy (not the type string alone). */
export function transferCancellationText(
  type: string | null | undefined, policy: unknown,
  label: (key: string, params?: Record<string, string>) => string
): string {
  const p = policy && typeof policy === "object" ? policy as Record<string, unknown> : {};
  const parts: string[] = [];
  if (typeof type === "string" && type.trim()) parts.push(type.trim());
  const freeHours = Number(p.freeUntilHours);
  if (Number.isFinite(freeHours)) parts.push(label("freeUntilHours", { h: String(freeHours) }));
  const percents = Array.isArray(p.percents) ? p.percents.filter(v => typeof v === "number") : [];
  if (percents.length) parts.push(label("penaltyPercents", { p: percents.join("/") }));
  return parts.length ? parts.join(" · ") : label("termsNotDefined");
}
