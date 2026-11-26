// S1.2b / S1-017: Management → Users and permissions. Read and write operator department membership,
// the department permission template and per-user overrides. system_admin only; every change is audited
// with before/after. The effective permission itself lives in operator-departments.ts.
import { Router } from "express";
import { pool, withTransaction } from "./db";
import { audit, authenticate, AuthedRequest, httpError, roles, uuidParam } from "./http";
import { h } from "./admin-routes";
import {
  isOperatorAction, isOperatorDepartment, OPERATOR_DEPARTMENTS, OperatorAction
} from "./operator-departments";

export const operatorDepartmentRouter = Router();
const admins = [authenticate, roles("system_admin")] as const;
const MODULE_RE = /^[a-z][a-z0-9_]{0,39}$/;

interface PermissionInput { module: string; action: OperatorAction; allowed: boolean }

function permissionList(body: unknown): PermissionInput[] {
  const raw = (body as { permissions?: unknown })?.permissions;
  if (!Array.isArray(raw) || !raw.length) throw httpError(400, "PERMISSIONS_REQUIRED");
  const seen = new Set<string>();
  return raw.map((row: any) => {
    const module = row?.module, action = row?.action, allowed = row?.allowed ?? true;
    if (typeof module !== "string" || !MODULE_RE.test(module) || typeof action !== "string" || !isOperatorAction(action)
        || typeof allowed !== "boolean") throw httpError(400, "INVALID_PERMISSION");
    const key = `${module}:${action}`;
    if (seen.has(key)) throw httpError(400, "DUPLICATE_PERMISSION");
    seen.add(key);
    return { module, action, allowed };
  });
}

function departmentParam(req: AuthedRequest): string {
  const department = String(req.params.department || "");
  if (!isOperatorDepartment(department)) throw httpError(404, "NOT_FOUND");
  return department;
}

async function operatorUser(client: any, id: string) {
  const user = (await client.query("SELECT id, role FROM users WHERE id = $1", [id])).rows[0];
  if (!user) throw httpError(404, "NOT_FOUND");
  if (user.role !== "back_office") throw httpError(400, "NOT_AN_OPERATOR_USER");
  return user;
}

operatorDepartmentRouter.get("/api/admin/operator/departments", ...admins, h(async (_req, res) => {
  const items = (await pool.query(
    "SELECT department, module, action, allowed FROM operator_departments ORDER BY department, module, action")).rows;
  res.json({ departments: OPERATOR_DEPARTMENTS, items });
}));

operatorDepartmentRouter.put("/api/admin/operator/departments/:department", ...admins, h(async (req, res) => {
  const department = departmentParam(req), permissions = permissionList(req.body);
  const after = await withTransaction(async client => {
    const before = (await client.query(
      "SELECT module, action, allowed FROM operator_departments WHERE department = $1 ORDER BY module, action",
      [department])).rows;
    for (const p of permissions)
      await client.query(
        `INSERT INTO operator_departments(department, module, action, allowed) VALUES ($1,$2,$3,$4)
           ON CONFLICT (department, module, action) DO UPDATE SET allowed = EXCLUDED.allowed`,
        [department, p.module, p.action, p.allowed]);
    const after = (await client.query(
      "SELECT module, action, allowed FROM operator_departments WHERE department = $1 ORDER BY module, action",
      [department])).rows;
    await audit(client, req.auth!.sub, null, "operator.template_updated", "operator_permission", department,
      { before, after });
    return after;
  });
  res.json({ department, items: after });
}));

operatorDepartmentRouter.get("/api/admin/operator/users/:id/departments", ...admins, h(async (req, res) => {
  const id = uuidParam(req);
  await operatorUser(pool, id);
  const departments = (await pool.query(
    "SELECT department FROM operator_department_members WHERE user_id = $1 ORDER BY department", [id]))
    .rows.map((r: any) => r.department);
  res.json({ userId: id, departments });
}));

operatorDepartmentRouter.put("/api/admin/operator/users/:id/departments", ...admins, h(async (req, res) => {
  const id = uuidParam(req);
  const raw = (req.body || {}).departments;
  if (!Array.isArray(raw) || raw.some(d => typeof d !== "string" || !isOperatorDepartment(d)))
    throw httpError(400, "INVALID_DEPARTMENTS");
  const departments = [...new Set(raw as string[])].sort();
  const after = await withTransaction(async client => {
    await operatorUser(client, id);
    const before = (await client.query(
      "SELECT department FROM operator_department_members WHERE user_id = $1 ORDER BY department", [id]))
      .rows.map((r: any) => r.department);
    await client.query("DELETE FROM operator_department_members WHERE user_id = $1", [id]);
    for (const department of departments)
      await client.query("INSERT INTO operator_department_members(user_id, department) VALUES ($1,$2)", [id, department]);
    await audit(client, req.auth!.sub, null, "operator.departments_updated", "operator_permission", id,
      { before, after: departments });
    return departments;
  });
  res.json({ userId: id, departments: after });
}));

operatorDepartmentRouter.get("/api/admin/operator/users/:id/overrides", ...admins, h(async (req, res) => {
  const id = uuidParam(req);
  await operatorUser(pool, id);
  const items = (await pool.query(
    `SELECT department, module, action, allowed FROM operator_permission_overrides
      WHERE user_id = $1 ORDER BY department, module, action`, [id])).rows;
  res.json({ userId: id, items });
}));

operatorDepartmentRouter.put("/api/admin/operator/users/:id/overrides", ...admins, h(async (req, res) => {
  const id = uuidParam(req);
  const raw = (req.body || {}).overrides;
  if (!Array.isArray(raw)) throw httpError(400, "OVERRIDES_REQUIRED");
  const rows: (PermissionInput & { department: string })[] = raw.map((row: any) => {
    if (typeof row?.department !== "string" || !isOperatorDepartment(row.department))
      throw httpError(400, "INVALID_OVERRIDE");
    const [permission] = permissionList({ permissions: [row] });
    if (!permission) throw httpError(400, "INVALID_PERMISSION");
    return { department: row.department, ...permission };
  });
  const after = await withTransaction(async client => {
    await operatorUser(client, id);
    const before = (await client.query(
      `SELECT department, module, action, allowed FROM operator_permission_overrides
        WHERE user_id = $1 ORDER BY department, module, action`, [id])).rows;
    await client.query("DELETE FROM operator_permission_overrides WHERE user_id = $1", [id]);
    for (const row of rows)
      await client.query(
        `INSERT INTO operator_permission_overrides(user_id, department, module, action, allowed)
         VALUES ($1,$2,$3,$4,$5)`, [id, row.department, row.module, row.action, row.allowed]);
    const after = (await client.query(
      `SELECT department, module, action, allowed FROM operator_permission_overrides
        WHERE user_id = $1 ORDER BY department, module, action`, [id])).rows;
    await audit(client, req.auth!.sub, null, "operator.overrides_updated", "operator_permission", id,
      { before, after });
    return after;
  });
  res.json({ userId: id, items: after });
}));
