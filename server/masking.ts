// S1-121: shared masking for guest personal data in lists and exports.
// Every helper is pure, null-safe and idempotent, so a masked value can be masked again safely.

const empty = (v: unknown): v is null | undefined | "" => v === null || v === undefined || v === "";

export function maskEmail(value: string | null | undefined): string | null {
  if (empty(value) || typeof value !== "string") return null;
  const at = value.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = value.slice(0, at), domain = value.slice(at + 1);
  const dot = domain.indexOf(".");
  const label = dot === -1 ? domain : domain.slice(0, dot);
  const suffix = dot === -1 ? "" : domain.slice(dot);
  return `${local[0]}***@${label[0]}***${suffix}`;
}

export function maskPhone(value: string | null | undefined): string | null {
  if (empty(value) || typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  const tail = digits.slice(-2);
  return tail.length === 2 ? `*** *** ** ${tail}` : "***";
}

export function maskDocument(value: string | null | undefined): string | null {
  if (empty(value) || typeof value !== "string") return null;
  return value.length > 4 ? `*** ${value.slice(-4)}` : "***";
}

export function maskDateOfBirth(value: string | null | undefined): string | null {
  if (empty(value) || typeof value !== "string") return null;
  const year = /^\d{4}/.test(value) ? value.slice(0, 4) : null;
  return year ? `${year}-**-**` : "****-**-**";
}

export function maskGuestPii<T extends Record<string, any>>(guest: T): T {
  return {
    ...guest,
    email: maskEmail(guest.email),
    phone: maskPhone(guest.phone),
    documentNumber: maskDocument(guest.documentNumber),
    dateOfBirth: maskDateOfBirth(guest.dateOfBirth)
  };
}
