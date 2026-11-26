// F1 (S1-011, S1-052, S1-053): effective permission resolver.
// Effective permission = contract service scope ∩ package module ∩ role/department template
//                       ∩ per-user permission ∩ operator per-agency toggle.
// Pure and fail-closed: any missing input means "no". Re-checked on every request (S1-053); nothing is
// cached in the session, so switching a package module off closes already-open sessions.

export const MODULES = ["hotel", "transfer", "flight", "tour", "finance", "reservations", "reports", "agent", "crm"] as const;
export type Module = (typeof MODULES)[number];

/** S1.5 step 2: the contract scope is Hotel / Transfer / Flight / Tour only. Back-office modules
 *  (finance, reservations, reports, agent, crm) are never sold as contract services. */
export const CONTRACT_SERVICES = ["hotel", "transfer", "flight", "tour"] as const;

export interface PermissionInputs {
  /** Services in the active, signed contract (S1.5 step 2). Empty means the contract grants nothing. */
  contractServices: readonly string[];
  /** Package × module matrix row for the agency's package. */
  packageModuleEnabled: boolean;
  /** Department/role template: role → allowed modules. */
  roleTemplate: readonly string[];
  /** Per-user override. `undefined` = no row. A `false` row always wins over the template. */
  userPermission?: boolean;
  /** Operator per-agency module toggle (S1-013 Flight defaults to off). */
  agencyToggleEnabled: boolean;
}

/** One module for one agency+user. Fail-closed on every missing input. */
export function effectivePermission(module: string, i: PermissionInputs): boolean {
  const inContract = i.contractServices.includes(module);
  const inRole = i.roleTemplate.includes(module);
  // S1.6: a user row may only narrow the role template, never widen it. A denial is absolute.
  if (i.userPermission === false) return false;
  const roleAllows = inRole;
  return inContract && i.packageModuleEnabled && roleAllows && i.agencyToggleEnabled;
}

/** All modules that resolve to true, in spec order. */
export function effectiveModules(i: PermissionInputs): Module[] {
  return MODULES.filter(m => effectivePermission(m, i));
}

/** Display/nav gating: a menu entry is shown only if its module resolves. */
export const canAccess = (module: string, i: PermissionInputs): boolean => effectivePermission(module, i);

/** Modules the operator opens per agency (S1-013: Flight defaults to off, as do HR and benchmark).
 *  Every other module is open unless a toggle row turns it off. */
export const TOGGLE_GATED: readonly string[] = ["flight", "hr", "benchmark", "crm"];

export interface PermissionRow {
  module: string;
  in_contract: boolean;
  package_enabled: boolean;
  role_allows: boolean;
  user_permission: boolean | null;
  agency_toggle: boolean | null;
}

/** Maps one resolved database row to the pure predicate. A missing toggle row means "open" unless the
 *  module is toggle-gated, which keeps the fail-closed default for Flight while not requiring a row per
 *  module for every agency. */
export function fromRow(r: PermissionRow): boolean {
  const toggleEnabled = r.agency_toggle ?? !TOGGLE_GATED.includes(r.module);
  const userPermission = r.user_permission === null ? undefined : r.user_permission;
  if (userPermission === false) return false;
  const roleAllows = r.role_allows;
  return r.in_contract && r.package_enabled && roleAllows && toggleEnabled;
}

/** Single query that gathers every input for every module, so one request resolves the whole matrix. */
export const PERMISSION_SQL = `
WITH me AS (SELECT id, contract_services, package_id FROM agencies WHERE id = $1)
SELECT m.module AS module,
       (m.module = ANY (me.contract_services)) AS in_contract,
       COALESCE((SELECT pm.enabled FROM package_modules pm WHERE pm.package_id = me.package_id AND pm.module = m.module), false) AS package_enabled,
       EXISTS (SELECT 1 FROM department_permissions dp WHERE dp.role = $2 AND dp.module = m.module) AS role_allows,
       (SELECT up.allowed FROM user_permissions up WHERE up.user_id = $3 AND up.module = m.module) AS user_permission,
       (SELECT t.enabled FROM agency_module_toggles t WHERE t.agency_id = me.id AND t.module = m.module) AS agency_toggle
  FROM me CROSS JOIN (SELECT unnest($4::text[]) AS module) m`;

// Support is an explicit operator grant outside the DMC module matrix.
export const SUPPORT_PERMISSION = "operator_support";
export const canSupportDmc = (role: string, allowed: boolean) =>
  (role === "system_admin" || role === "back_office") && allowed;

// ---------------------------------------------------------------------------------------------
// S1.11 / S1-113: booking intervention rights. Each of the four actions is a separate per-user grant;
// the operator role alone never authorises one. Fail-closed: no row, or a false row, means "no".
// ---------------------------------------------------------------------------------------------
export const INTERVENTION_ACTIONS = ["takeover", "price_correction", "penalty_waiver", "supplier_change"] as const;
export type InterventionAction = (typeof INTERVENTION_ACTIONS)[number];

export const isInterventionAction = (action: string): action is InterventionAction =>
  (INTERVENTION_ACTIONS as readonly string[]).includes(action);

export interface InterventionInputs {
  role: string;
  action: string;
  /** Explicit rows for this user: action → granted. A missing action is a denial. */
  grants: Readonly<Record<string, boolean>>;
}

/** One intervention action for one user. Only an operator role may hold these grants (S1.11). */
export function canIntervene(i: InterventionInputs): boolean {
  if (i.role !== "system_admin" && i.role !== "back_office") return false;
  if (!isInterventionAction(i.action)) return false;
  return i.grants[i.action] === true;
}

/** Grant rows for one user, read on every request like the module matrix (S1-053). */
export const INTERVENTION_SQL = "SELECT action, granted FROM user_intervention_permissions WHERE user_id = $1";
