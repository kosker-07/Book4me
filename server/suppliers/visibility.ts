// Supplier product visibility (HB-GRANT #527). A supplier product is sold by the platform, so the
// operator opens it through the marketplace distribution rules (migration 126): a rule row with
// supplier set and no seller agency. Precedence is the stage-1 one: deny beats allow, a row with
// buyer_agency_id NULL applies to every buyer, and a granted DMC covers its sub-agencies.
import type { PoolClient } from "pg";

type Db = { query: PoolClient["query"] };

/** Agency + parent agency, or null when the agency does not exist or is inactive. */
export async function activeBuyerChain(db: Db, agencyId: string) {
  const row = (await db.query(
    `SELECT a.id, a.parent_agency_id, p.active AS parent_active, p.type AS parent_type
       FROM agencies a LEFT JOIN agencies p ON p.id = a.parent_agency_id
      WHERE a.id = $1 AND a.active`, [agencyId])).rows[0];
  if (!row) return null;
  if (row.parent_agency_id && (!row.parent_active || row.parent_type !== "master")) return null;
  return { agencyId: row.id as string, parentId: (row.parent_agency_id as string | null) ?? null };
}

/** True when the operator opened `supplier` to this agency (or its DMC), with no active deny. */
export async function supplierVisibleTo(db: Db, supplier: string, agencyId: string): Promise<boolean> {
  const chain = await activeBuyerChain(db, agencyId);
  if (!chain) return false;
  const buyers = [chain.agencyId, chain.parentId].filter((id): id is string => Boolean(id));
  const { rows } = await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM marketplace_distribution_rules r
                WHERE r.supplier = $1 AND r.active AND r.effect = 'allow'
                  AND (r.buyer_agency_id IS NULL OR r.buyer_agency_id = ANY($2::uuid[]))) AS allowed,
       EXISTS (SELECT 1 FROM marketplace_distribution_rules r
                WHERE r.supplier = $1 AND r.active AND r.effect = 'deny'
                  AND (r.buyer_agency_id IS NULL OR r.buyer_agency_id = ANY($2::uuid[]))) AS denied`,
    [supplier, buyers]);
  const row = rows[0] ?? { allowed: false, denied: false };
  return Boolean(row.allowed) && !row.denied;
}
