// S1.2b (S1-014, S1-016, S1-018): operator department membership and effective permission.
// Effective permission = (department template ∪ per-user grant) − per-user revocation, never outside an
// assigned department. A revocation always wins. Pure and fail-closed; the database inputs are read on
// every request so a change applies to open sessions (S1-053).
import { NextFunction, Response } from "express";
import { pool } from "./db";
import { AuthedRequest } from "./http";

const OPERATOR_ACTIONS = ["view", "create", "edit", "approve", "export"] as const;
export type OperatorAction = (typeof OPERATOR_ACTIONS)[number];

export const OPERATOR_DEPARTMENTS = [
  "product-contracts", "distribution-pricing", "reservations", "operations", "flight",
  "finance", "commercial", "hr", "integrations", "reports", "management"
] as const;
type OperatorDepartment = (typeof OPERATOR_DEPARTMENTS)[number];

export const isOperatorDepartment = (value: string): value is OperatorDepartment =>
  (OPERATOR_DEPARTMENTS as readonly string[]).includes(value);
export const isOperatorAction = (value: string): value is OperatorAction =>
  (OPERATOR_ACTIONS as readonly string[]).includes(value);

interface OperatorAccess {
  /** Departments the user is a member of. No membership means no department (fail-closed). */
  departments: string[];
  /** Template and per-user grants, keyed by department\0module\0action. */
  template: Set<string>;
  grants: Set<string>;
  /** Per-user revocations. Checked before any grant, so a revocation always wins. */
  revokes: Set<string>;
}

const key = (department: string, module: string, action: string) => `${department}\u0000${module}\u0000${action}`;
const parseKey = (k: string) => k.split("\u0000") as [string, string, string];

/** One module action for one operator user. Missing inputs mean "no". */
export function canOperator(access: OperatorAccess, department: string, module: string, action: string): boolean {
  if (!access.departments.includes(department)) return false;
  const k = key(department, module, action);
  if (access.revokes.has(k)) return false;
  return access.template.has(k) || access.grants.has(k);
}

/** Module names the user may view in an assigned department, in alphabetical order. The department
 *  template defines its own module vocabulary (for example `commercial`, `operations`), so this is
 *  deliberately not limited to the platform MODULES catalogue. */
export function visibleOperatorModules(access: OperatorAccess): string[] {
  const visible = new Set<string>();
  for (const department of access.departments)
    for (const source of [access.template, access.grants])
      for (const [dep, module, action] of [...source].map(parseKey))
        if (dep === department && action === "view" && canOperator(access, department, module, "view"))
          visible.add(module);
  return [...visible].sort();
}

export async function loadOperatorAccess(userId: string): Promise<OperatorAccess> {
  const [members, template, overrides] = await Promise.all([
    pool.query("SELECT department FROM operator_department_members WHERE user_id = $1", [userId]),
    pool.query(
      `SELECT t.department, t.module, t.action FROM operator_departments t
         JOIN operator_department_members m ON m.department = t.department AND m.user_id = $1
        WHERE t.allowed`, [userId]),
    pool.query("SELECT department, module, action, allowed FROM operator_permission_overrides WHERE user_id = $1", [userId])
  ]);
  const departments = (members.rows as { department: string }[]).map(r => r.department).sort();
  const granted = new Set((template.rows as any[]).map(r => key(r.department, r.module, r.action)));
  const grants = new Set<string>(), revokes = new Set<string>();
  for (const row of overrides.rows as any[])
    (row.allowed ? grants : revokes).add(key(row.department, row.module, row.action));
  return { departments, template: granted, grants, revokes };
}

/** Per-request department gate for a route group. Owner / system_admin is never restricted; DMC roles are
 *  governed by their own tenant and module rules, not by operator departments. */
export const requireDepartment = (department: OperatorDepartment, module: string, action: OperatorAction = "view") =>
  async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.auth) return res.status(403).json({ error: "FORBIDDEN" });
      if (req.auth.role === "system_admin") return next();
      if (req.auth.role !== "back_office") return next();
      const access = await loadOperatorAccess(req.auth.sub);
      if (!canOperator(access, department, module, action))
        return res.status(403).json({ error: "DEPARTMENT_FORBIDDEN", department });
      next();
    } catch (error) { next(error); }
  };

/** S1-018 binding: `/api/admin/users*` splits by the target user. Operator staff (no agency) are
 *  Management; an agency-bound (DMC or sub-agency) user is Commercial. An unknown target falls back to
 *  Management, and the handler still answers 404. */
const targetDepartment = async (userId?: string, agencyId?: unknown): Promise<OperatorDepartment> => {
  const target = userId
    ? (await pool.query("SELECT agency_id FROM users WHERE id::text = $1", [userId])).rows[0]?.agency_id
    : typeof agencyId === "string" ? agencyId : null;
  if (!target) return "management";
  const agency = (await pool.query("SELECT type FROM agencies WHERE id::text = $1", [target])).rows[0];
  return agency ? "commercial" : "management";
};

export const requireUserDepartment = (action: OperatorAction = "view") =>
  async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.auth) return res.status(403).json({ error: "FORBIDDEN" });
      if (req.auth.role !== "back_office") return next();
      const userId = typeof req.params?.id === "string" ? req.params.id : undefined;
      const department = await targetDepartment(userId, (req.body as { agencyId?: unknown } | undefined)?.agencyId);
      const access = await loadOperatorAccess(req.auth.sub);
      if (!canOperator(access, department, department, action))
        return res.status(403).json({ error: "DEPARTMENT_FORBIDDEN", department });
      next();
    } catch (error) { next(error); }
  };
