// Proforma issuer identity (PRODUCTION_READINESS §7). A proforma is always issued by the BED4BOOK
// legal entity, never by the hidden supplier DMC.
//
// Configuration entries, in precedence order per field:
//   1. platform_settings row, written by PUT /api/admin/platform-settings (system_admin);
//   2. deployment environment (PROFORMA_ISSUER_*), used until an admin saves the row.
// The database wins field by field, so a later admin edit is never overridden by stale env values.

export const PROFORMA_ISSUER_REQUIRED_FIELDS = ["legal_name", "address", "tax_office", "tax_number"] as const;
export type ProformaIssuerField = (typeof PROFORMA_ISSUER_REQUIRED_FIELDS)[number];

export interface ProformaIssuerIdentity {
  legal_name: string | null;
  address: string | null;
  tax_office: string | null;
  tax_number: string | null;
  phone: string | null;
  email: string | null;
}

const IDENTITY_FIELDS = [...PROFORMA_ISSUER_REQUIRED_FIELDS, "phone", "email"] as const;

export const PROFORMA_ISSUER_ENV: Record<keyof ProformaIssuerIdentity, string> = {
  legal_name: "PROFORMA_ISSUER_LEGAL_NAME",
  address: "PROFORMA_ISSUER_ADDRESS",
  tax_office: "PROFORMA_ISSUER_TAX_OFFICE",
  tax_number: "PROFORMA_ISSUER_TAX_NUMBER",
  phone: "PROFORMA_ISSUER_PHONE",
  email: "PROFORMA_ISSUER_EMAIL"
};

const clean = (value: unknown): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  return text || null;
};

/** Issuer fields supplied by the deployment environment. Blank and whitespace-only values count as unset. */
export function issuerFromEnv(env: NodeJS.ProcessEnv = process.env): ProformaIssuerIdentity {
  return Object.fromEntries(IDENTITY_FIELDS.map(field => [field, clean(env[PROFORMA_ISSUER_ENV[field]])])) as unknown as ProformaIssuerIdentity;
}

/** Merge the configured settings row over the env fallback and report which required fields are still missing. */
export function resolveIssuerIdentity(settings: Record<string, unknown> | undefined, env: NodeJS.ProcessEnv = process.env):
  { identity: ProformaIssuerIdentity; missing: ProformaIssuerField[] } {
  const fromEnv = issuerFromEnv(env);
  const identity = Object.fromEntries(
    IDENTITY_FIELDS.map(field => [field, clean(settings?.[field]) ?? fromEnv[field]])
  ) as unknown as ProformaIssuerIdentity;
  const missing = PROFORMA_ISSUER_REQUIRED_FIELDS.filter(field => !identity[field]);
  return { identity, missing };
}
