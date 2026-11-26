// S1.26 (owner decision 26 Nov, #897): products are owned by whoever loads them, so the operator needs
// one agency record of its own to own the products it loads and to parent the sub-agencies it opens.
// That record is seeded by migration 153 and guarded there: no API creates, deletes or re-parents it,
// so this module only reads it.
import { pool } from "./db";
import { isPlatformWide, Role } from "./http";

export interface PlatformOwnerRow { id: string; name: string; active: boolean }

/**
 * The single BED4BOOK owner record, or null on a database that has not run migration 153.
 *
 * Read-only by design: migration 153 seeds the record and no request may create, delete or re-parent
 * it. Recreating a missing row here would hide exactly the deletion the owner decision forbids, so a
 * caller that needs the record reports PLATFORM_OWNER_MISSING instead.
 */
export async function platformOwnerAgency(client = pool): Promise<PlatformOwnerRow | null> {
  return (await client.query("SELECT id, name, active FROM agencies WHERE is_platform_owner")).rows[0] ?? null;
}

/**
 * The one rule that decides whose sub-agencies a caller may open a product for sale to (S1-252, S1-253):
 * a DMC reaches the sub-agencies under itself, an operator reaches the sub-agencies the operator opened
 * itself, which hang off the BED4BOOK record. Null means the caller has no targets at all.
 *
 * The DMC market (S1.25) is not a target agency: a sub-agency buys a foreign DMC's product through
 * marketplace_distribution_rules (migration 010), so "the BED4BOOK market" never appears as a parent here.
 */
export async function saleTargetParentId(role: Role, callerAgencyId: string | null | undefined): Promise<string | null> {
  if (isPlatformWide(role)) return (await platformOwnerAgency())?.id ?? null;
  return callerAgencyId ?? null;
}
