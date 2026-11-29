/** Test fixture for the S1-018 fail-closed department gate.
 *
 *  Production gets operator memberships from the 156 backfill, POST /api/admin/users and
 *  PUT /api/admin/operator/users/:id/departments. Older tests seed users with a direct INSERT and rely
 *  on the operator having every department, so they call this after seeding instead of the removed
 *  legacy bypass. */
import type { Pool } from "pg";

export const OPERATOR_DEPARTMENTS = [
  "product-contracts", "distribution-pricing", "reservations", "operations", "flight",
  "finance", "commercial", "hr", "integrations", "reports", "management"
] as const;

export async function grantAllDepartments(pool: Pool, role = "back_office"): Promise<void> {
  await pool.query(
    `INSERT INTO operator_department_members(user_id, department)
     SELECT u.id, d FROM users u CROSS JOIN unnest($1::text[]) AS d
      WHERE u.role = $2
     ON CONFLICT DO NOTHING`,
    [[...OPERATOR_DEPARTMENTS], role]);
}
