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
 * A database migrated by 153 always has the row. This function restores it when something removed
 * it afterwards (the integration suites TRUNCATE agencies between tests, and a row trigger cannot
 * see a TRUNCATE). The unique index on is_platform_owner keeps the record single under a race.
 */
export async function platformOwnerAgency(client = pool): Promise<PlatformOwnerRow | null> {
  const select = "SELECT id, name, active FROM agencies WHERE is_platform_owner";
  const existing = (await client.query(select)).rows[0];
  if (existing) return existing;
  await client.query(`INSERT INTO agencies(name, type, parent_agency_id, active, is_platform_owner)
    SELECT 'BED4BOOK', 'master', NULL, true, true
    WHERE NOT EXISTS (SELECT 1 FROM agencies WHERE is_platform_owner)
    ON CONFLICT ((CASE WHEN is_platform_owner THEN 1 END)) DO NOTHING`);
  return (await client.query(select)).rows[0] ?? null;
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
